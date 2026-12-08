# Design

## Context

See `proposal.md` for motivation. The current deck entry point is `/d/[deckId]`, and `DeckLoader` reads the credential from `window.location.hash`, so the token never reaches the server. The session and unlock APIs (`POST /api/decks/[deckId]/session`, `POST /api/decks/[deckId]/unlock`) already resolve both edit and view credentials and report `requiresPin` for protected decks, so the new route can reuse them without API changes.

`apps/web/src/proxy.ts` currently applies `Referrer-Policy: no-referrer` and `Cache-Control: no-store` only to `/d/` and `/api/` paths, and handles `?lang=` redirects only for `/d/`.

## Goals / Non-Goals

**Goals:**

- A single URL `/view/<deckId>/<viewToken>` that opens a deck in the existing read-only experience.
- Reuse the existing session, unlock, viewer UI, and localization flows.
- Preserve existing fragment-based links and their privacy behavior.
- Keep the new route from escalating to editing when given an edit credential.

**Non-Goals:**

- Changing the share dialog or making the path URL the default copiable link.
- Changing token derivation, the database schema, or any API route.
- Supporting a numeric "document number" separate from the existing deck id.
- Removing the view PIN requirement or introducing a token-only bypass.

## Decisions

### Direct route, not a redirect to the fragment link

Add `apps/web/src/app/view/[deckId]/[viewToken]/page.tsx` as a server component that renders `DeckLoader` with the path token and a viewer-role requirement.

- **Why:** The user asked for a URL that opens the document for viewing directly. Rendering the existing loader keeps one viewer implementation and one session flow. A redirect to `/d/<deckId>#<token>` was considered and rejected: it still exposes the token on the first request, adds a round trip, and the fragment is not reliably preserved by intermediaries.
- **Alternative considered:** `/d/<deckId>?view=<token>`. Rejected because query strings are more likely to be cached by CDNs, logged by default, and copied into analytics than a path segment, and the route should be unambiguously read-only.

### Extend `DeckLoader` with an explicit token and role requirement

`DeckLoader` gains optional props such as `linkToken?: string` and `requiredRole?: "viewer"`. When `linkToken` is provided, the loader MUST use it instead of reading the fragment and MUST ignore `hashchange`. When `requiredRole` is set, every resolution path checks the returned role:

- A ready session with a different role renders the generic not-found state and does not open the workspace.
- A `pin_required` response with a different role renders not-found.
- An unlock result with a different role clears the unlock session and renders not-found.

This prevents an edit token placed in the path from opening the editor. The session API remains the single source of truth for credential validity and PIN state.

- **Why:** This is the smallest change that reuses all existing access, PIN, and error behavior. A separate loader would duplicate the flow and drift.
- **Alternative considered:** Derive the viewer role on the server with a database lookup before rendering. Rejected as unnecessary: the client already validates the credential through the session API, and server-side validation would add a second authorization path.

### Treat path-token exposure as an accepted, mitigated trade-off

A path token is visible to the web server, reverse proxy, and request logs, unlike a fragment token. The route therefore relies on the proxy for `Referrer-Policy: no-referrer` and adds `Cache-Control: no-store` for `/view/`; the existing CSP (`default-src 'self'`) prevents the token from being sent to third-party script origins except the pre-approved image hosts, and `no-referrer` prevents it from appearing in image request referrers.

- **Why:** The user explicitly asked for an id-plus-code URL that third-party systems can construct. Keeping fragment links unchanged gives users a private option while exposing a convenient URL for integrations.
- **Alternative considered:** Strip the token from the address bar after load with `history.replaceState` and keep it only in memory. Rejected because the URL would stop working on reload or copy, defeating the purpose of a shareable link.

### Extend the proxy's deck-path handling to `/view/`

The proxy's locale redirect and `Cache-Control: no-store` condition include `/view/` in addition to `/d/`. The `lang` query redirect clones the request URL, so the token path is preserved and the locale cookie is set exactly as for deck links.

- **Why:** Without this, the new route would skip locale selection and could be cached. Sharing the code path keeps the two entry points behaviorally aligned.

## Risks / Trade-offs

- **Token leakage through server logs and browser history** → `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, no third-party analytics on the page, and documented guidance to prefer fragment links for sensitive sharing. Deployers should review access-log retention.
- **A user pastes an edit token into a view URL and expects editing** → the route returns the generic not-found state, which is consistent with the route's read-only contract; the existing `/d/<id>#<editToken>` link remains the editing path.
- **Path segments need encoding** → deck ids and tokens are nanoid/base64url values without slashes, and the route passes the already-decoded Next.js params straight through.
- **Duplicated role logic between fragment and path entry** → both go through the same loader; only token selection and the optional role assertion differ, and unit tests cover both branches.

## Migration Plan

No data migration. Deploy the new route and proxy change; existing links continue to work. Rollback is removing the route and the loader props, leaving existing behavior untouched.

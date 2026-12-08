# Design

## Context

See `proposal.md` for motivation and `specs/link-sharing/spec.md` for the behaviour contract.

Current state that shapes the approach:

- `apps/web/src/app/view/[deckId]/[viewToken]/page.tsx` is a server component that renders the client `DeckLoader` with an explicit `linkToken` and `requiredRole="viewer"`. The loader then calls `POST /api/decks/{deckId}/session` with the token as Bearer.
- `apps/web/src/server/auth.ts` already owns every authorization primitive: `loadDeck`, `isProtectedDeck`, `verifyDeckPin` (loads the deck and verifies against `viewPinHash` or `editPinHash`), and `issueDeckSession` (stateless signed `v1.` token bound to `deckId` and `pinVersion`, 30-day lifetime).
- `apps/web/src/server/rate-limit.ts` exposes in-memory token buckets; `PIN_ATTEMPT_RATE_LIMIT` and `PIN_DECK_ATTEMPT_RATE_LIMIT` both default to 1000 with a 60-second refill window. That is acceptable while a link token is the primary secret, but not when a six-digit PIN is the only secret.
- `apps/web/src/proxy.ts` special-cases `/d/`, `/view/`, and `/api/` for `Cache-Control: no-store` and the `lang` redirect; `"/view/"` does not prefix-match `/view-ro/`.
- `apps/web/src/components/deck-loader.tsx` always resolves a session on mount, even when the page already knows the outcome, and owns the "This link can't open the deck" state.
- `PIN_PATTERN` is `/^\d{6}$/u`; PINs are salted scrypt hashes and are never stored or returned in plaintext.

## Goals / Non-Goals

**Goals:**

- One public GET URL, `/view-ro/{deckId}/{readOnlyPin}`, that authenticates during the request and renders the viewer without a second client authorization call.
- Reuse the existing viewer shell, session token format, and not-found copy.
- A dedicated, configurable attempt limit so the PIN-only auth path cannot be ground at the general 1000-per-minute rate.

**Non-Goals:**

- Changing `/d/` or `/view/` behaviour, token derivation, the database schema, or collaboration authorization.
- Accepting the PIN in a query string or fragment; the requested URL shape is a path.
- Adding a per-viewer identity, expiry, or revocation mechanism.
- Making this route usable for editing.

## Decisions

### Authenticate in the server component, not through a client form

The page is an async server component. It derives the client IP from request headers, runs a single authorization helper, and renders either the viewer or a terminal state. Issuing a session token is stateless (`issueDeckSession` only reads `pinVersion`), so the GET changes no database state and remains a safe, idempotent request. The only mutable side effect is incrementing the in-memory rate-limit buckets, which is intended.

- **Why:** The user asked for a URL that authenticates on GET. It also avoids a flash of a PIN form and removes the client-side "PIN then session" round trip.
- **Alternative considered:** A client component that POSTs to a new API route. Rejected: the URL would render an empty shell first, bots and unfurlers would see a form, and the flow would still need a second request.

### One authorization helper with a single deck read

Add `resolveViewPinAccess(deckId, pin, ip)` in `apps/web/src/server/auth.ts` (or a sibling module) returning a discriminated result: `ready` with `{ title, token, expiresAt, protected }`, `not-found`, `rate-limited` with `retryAfterMs`, or `not-configured` when `DECK_SESSION_SECRET` is missing. It loads the deck once, then:

1. Missing deck → `not-found`.
2. `isProtectedDeck(deck)` false → issue a viewer session immediately; the PIN segment is not evaluated.
3. Protected → enforce `isSixDigitPin(pin)` before any hashing, then `verifyPin(pin, deck.viewPinHash)` (not `editPinHash`), then issue a viewer session.

- **Why one deck read:** `verifyDeckPin` reloads the deck; calling it after `loadDeck` doubles the query and makes rate-limit ordering harder to reason about. Reusing `verifyPin` from `server/pins.ts` keeps the scrypt comparison identical.
- **Why view hash only:** This is what makes an edit PIN useless on the route and guarantees the viewer role without relying on client-side role checks.
- **Alternative considered:** Reusing `POST /api/decks/{deckId}/unlock` server-to-server. Rejected: it requires a link token to resolve a role and adds an internal HTTP hop.

### Dedicated attempt limiter for PIN-only authentication

Add two env-configurable buckets, `VIEW_PIN_IP_RATE_LIMIT` (default 10) and `VIEW_PIN_DECK_RATE_LIMIT` (default 30), both refilled over 60 seconds, plus `getViewPinIpLimiter()` / `getViewPinDeckLimiter()`. Both are consumed before PIN verification; an exhausted bucket returns `rate-limited` with the larger `retryAfterMs`.

- **Why not reuse the existing 1000/minute limiters:** at that rate a single source can try the entire six-digit space in roughly 17 hours. At 10/minute it takes about 69 days per address, and the per-deck bucket bounds distributed attempts.
- **Trade-off:** the per-deck bucket lets an attacker deny access to a deck by exhausting it. Defaults keep legitimate opens (a handful per minute) well inside the budget, and operators can raise the deck limit.
- **Alternative considered:** exponential backoff stored per deck. Rejected as a larger state change than the in-memory bucket pattern the project already uses.

### Avoid the redundant session request

Add an optional `initialSession?: { title: string; role: Role; protected: boolean; token: string }` prop to `DeckLoader`. When present, the loader seeds its ready state and skips the resolve effect (and therefore `POST /session`). The page passes the session it just minted, so the GET response renders the deck with no second authorization call.

- **Why:** It is the smallest change that keeps one rendering path and satisfies "authenticated on GET". The token is already a valid `v1.` session token that `DeckProvider` and the collaboration client accept.
- **Alternative considered:** Rendering `DeckProvider` + `EditorWorkspace` directly from the page. Rejected: it duplicates the loader's ready branch and bypasses future loader behaviour.
- **Note:** no recent entry is added because recents are only written by the loader's editor branches, and this route never resolves the editor role.

### Shared not-found component and explicit rate-limit state

Extract the loader's `status === "not-found"` markup into `apps/web/src/components/deck-not-found.tsx` and use it from both `DeckLoader` and the new page, so a wrong PIN, malformed PIN, and unknown deck all render the same copy. For an exhausted limit, render a dedicated state using the existing `errors.api.rate_limited` string rather than adding new dictionary keys.

- **Why:** The spec requires indistinguishable rejection; reusing one component guarantees it.

### Extend the proxy to `/view-ro/`

Add `/view-ro/` to the `no-store` condition and to the supported-`lang` redirect condition, preserving the path across the 307. Add `X-Robots-Tag: noindex` for `/view-ro/` specifically, alongside the existing `Referrer-Policy: no-referrer` and CSP.

- **Why:** Without the prefix addition the route silently loses security headers and locale handling. Adding `noindex` matters because the URL contains a credential and will be pasted into chat tools that unfurl links.

## Risks / Trade-offs

- **Six-digit PIN becomes the only secret** → dedicated 10/min per-IP and 30/min per-deck buckets; view-hash-only comparison; no editing role ever issued; documented operator guidance to raise limits only deliberately.
- **PIN in the request path lands in access logs, browser history, and proxy logs** → `no-store`, `no-referrer`, `noindex`, no third-party origins in the CSP; documentation states the exposure and recommends `/view/{deckId}/{viewToken}` when the URL itself must stay secret.
- **Link unfurlers and crawlers hit the URL** → safe because the GET is idempotent, and `noindex` plus `no-store` keep it out of caches and indexes; unfurl traffic still consumes rate-limit budget, so the per-IP default is not set too low.
- **Per-deck bucket enables denial of service against a deck** → configurable `VIEW_PIN_DECK_RATE_LIMIT`, and retry metadata returned to the client; recommend the default in the docs.
- **Open decks have no secret to check** → the route issues a viewer session without PIN verification, which matches the existing open-deck contract (link alone grants access).
- **Session tokens issued by this route live 30 days** → same lifetime and `pinVersion` binding as existing unlock sessions; resetting access invalidates them.

## Migration Plan

No schema or data migration. Deploy the route, helper, limiter, proxy change, and docs. Existing routes are untouched. Set `VIEW_PIN_IP_RATE_LIMIT` / `VIEW_PIN_DECK_RATE_LIMIT` only if the defaults are unsuitable. Rollback removes the route and helper and leaves all existing links working.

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

Add two env-configurable buckets, `VIEW_PIN_IP_RATE_LIMIT` (default 10) and `VIEW_PIN_DECK_RATE_LIMIT` (default 30), both refilled over 60 seconds, plus `getViewPinIpLimiter()` / `getViewPinDeckLimiter()`. The route reserves a token from each bucket synchronously before `verifyPin` and refunds the reservation when the PIN is valid (`RateLimiter.refund`). Tokens are therefore held for the whole hash computation, so a parallel burst cannot slip past the limit, while honest visits end with an unchanged budget.

- **Why reserve then refund:** debiting only after an awaited verification would let N parallel guesses all pass the check and run scrypt, turning a 10/minute budget into N evaluations per window. Debiting before the `await` bounds the burst, and refunding on success keeps the "successful opens never consume the budget" guarantee.
- **Open decks and unknown deck ids:** open decks skip both buckets entirely, so they are never throttled. An unknown deck id charges only the per-address bucket, because no per-deck bucket can exist for it.
- **Why not reuse the existing 1000/minute limiters:** at that rate a single source can try the entire six-digit space in roughly 17 hours. At 10/minute it takes about 69 days per address, and the per-deck bucket bounds distributed attempts.
- **Trade-off:** the per-deck bucket lets an attacker deny access to a deck by burning its failures. Honest opens do not contribute to the budget, and operators can raise the deck limit. A simultaneous honest burst larger than a bucket (more than 10 opens from one address, or 30 on one deck, in the same second) is briefly throttled because reservations are held through the hash; retrying within seconds succeeds.
- **Alternative considered:** a non-consuming `peek` followed by a `take` on failure. Rejected because the gap between `peek` and `take` spans `await loadDeck` and `await verifyPin`, so concurrent guesses are not bounded.

### Render the rate-limited state instead of returning `Retry-After`

An exhausted budget renders the `DeckRateLimited` page with the retry window in seconds. The route is an async server component, which cannot set a response status or arbitrary headers, so it does not emit `429` or `Retry-After`. The delta specifies a rendered rate-limited page, not an HTTP header contract.

- **Alternative considered:** a route handler that returns `429` plus `Retry-After`, with the page fetching it client-side. Rejected: it restores the empty-shell flash and the second authorization call the change exists to remove, and no consumer of this HTML route needs the header.
- **Scope note:** the JSON API routes keep their existing `429` + `Retry-After` behaviour; this decision applies only to the server-rendered PIN URL.

### Avoid the redundant session request

Add an optional `initialSession?: { title: string; role: Role; protected: boolean; token: string }` prop to `DeckLoader`. When present, the loader seeds its ready state and skips the resolve effect (and therefore `POST /session`). The page passes the session it just minted, so the GET response renders the deck with no second authorization call.

- **Why:** It is the smallest change that keeps one rendering path and satisfies "authenticated on GET". The token is already a valid `v1.` session token that `DeckProvider` and the collaboration client accept.
- **Alternative considered:** Rendering `DeckProvider` + `EditorWorkspace` directly from the page. Rejected: it duplicates the loader's ready branch and bypasses future loader behaviour.
- **Note:** no recent entry is added because recents are only written by the loader's editor branches, and this route never resolves the editor role.

### Shared not-found component and explicit rate-limit state

Extract the loader's `status === "not-found"` markup into `apps/web/src/components/deck-not-found.tsx` and use it from both `DeckLoader` and the new page, so a wrong PIN, malformed PIN, and unknown deck all render the same copy. For an exhausted limit, render a dedicated `deck-rate-limited` component with new `deckShell.rateLimited.*` strings in both dictionaries instead of overloading an API error message.

- **Why:** The spec requires indistinguishable rejection; reusing one component guarantees it. A dedicated rate-limit copy reads correctly on a rendered page, where `errors.api.rate_limited` (an API error string) does not.

### Extend the proxy to `/view-ro/`

Add `/view-ro/` to the `no-store` condition and to the supported-`lang` redirect condition, preserving the path across the 307. Add `X-Robots-Tag: noindex` for `/view-ro/` specifically, alongside the existing `Referrer-Policy: no-referrer` and CSP.

- **Why:** Without the prefix addition the route silently loses security headers and locale handling. Adding `noindex` matters because the URL contains a credential and will be pasted into chat tools that unfurl links.

## Risks / Trade-offs

- **Six-digit PIN becomes the only secret** → dedicated 10/min per-IP and 30/min per-deck buckets; view-hash-only comparison; no editing role ever issued; documented operator guidance to raise limits only deliberately.
- **PIN in the request path lands in access logs, browser history, and proxy logs** → `no-store`, `no-referrer`, `noindex`, no third-party origins in the CSP; documentation states the exposure and recommends `/view/{deckId}/{viewToken}` when the URL itself must stay secret.
- **Link unfurlers and crawlers hit the URL** → safe because the GET is idempotent, and `noindex` plus `no-store` keep it out of caches and indexes; unfurl traffic does not consume the failed-attempt budget.
- **Timing side channel for deck existence** → an unknown deck returns before the scrypt comparison while a wrong PIN on an existing deck pays that cost. Deck ids are 126-bit random values, so an attacker cannot enumerate ids to exploit it; the visible state is still the same generic not-found page.
- **Per-deck bucket enables denial of service against a deck** → only by burning failed attempts; defaults are configurable with `VIEW_PIN_DECK_RATE_LIMIT`, and honest opens do not contribute to the budget.
- **Open decks have no secret to check** → the route issues a viewer session without PIN verification, which matches the existing open-deck contract (link alone grants access).
- **Session tokens issued by this route live 30 days** → same lifetime and `pinVersion` binding as existing unlock sessions; resetting access invalidates them.

## Migration Plan

No schema or data migration. Deploy the route, helper, limiter, proxy change, and docs. Existing routes are untouched. Set `VIEW_PIN_IP_RATE_LIMIT` / `VIEW_PIN_DECK_RATE_LIMIT` only if the defaults are unsuitable. Rollback removes the route and helper and leaves all existing links working.

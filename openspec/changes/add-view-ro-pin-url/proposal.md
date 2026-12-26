# Proposal

## Why

External systems already store a deck id and the deck's six-digit read-only PIN, but the product has no URL those two values can open. Today the PIN is only a second factor: `POST /api/decks/{deckId}/unlock` also requires a link token, so an integration holding only `(deckId, viewPin)` cannot produce a working read-only link. Integrations need one public URL they can construct from those two fields.

## What Changes

- Add a public read-only route `/view-ro/{deckId}/{readOnlyPin}` that authenticates server-side during the GET and renders the existing viewer experience. No form, no client-side PIN exchange, no link token.
- The six-digit view PIN becomes a primary credential on this route only. It MUST match the deck's `viewPinHash` and MUST never grant editing; the route always opens the viewer role.
- Open decks (no PIN hashes) open directly on this route; the PIN segment is accepted but not checked.
- Reject unknown deck ids, non-six-digit PIN values, and wrong PINs with the existing generic not-found state, without revealing which value was wrong.
- Rate-limit the route per IP and per deck with a dedicated, stricter limiter than the existing 1000-attempt PIN limiter, because the PIN is now the only secret.
- Extend `apps/web/src/proxy.ts` so `/view-ro/` receives the same `lang` redirect, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, and an added `X-Robots-Tag: noindex` as the existing deck routes.
- Document the route, its exposure, and its difference from `/view/{deckId}/{viewToken}` in `docs/sharing.md`, `AGENTS.md`, and `README.md`.
- Existing `/d/{deckId}#{token}` and `/view/{deckId}/{viewToken}` routes and their PIN behaviour are unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `link-sharing`: adds a requirement for a public PIN-authenticated read-only URL, including its authentication, role, rejection, exposure, and rate-limit behaviour.

## Impact

- New route: `apps/web/src/app/view-ro/[deckId]/[readOnlyPin]/page.tsx`.
- Modified: `apps/web/src/server/auth.ts` (a PIN-authorization helper), `apps/web/src/server/rate-limit.ts` and `apps/web/src/server/env.ts` (a dedicated view-PIN limiter), `apps/web/src/proxy.ts` (path handling and `noindex`).
- Possibly modified: `apps/web/src/components/deck-loader.tsx` (accept a pre-resolved session so the GET does not repeat the session request).
- Tests: new route/helper unit and integration tests, proxy tests, and Playwright coverage in `e2e/sharing.spec.ts`.
- No database, schema, or collaboration changes. The PIN appears in the request path, so it is visible to the web server, reverse proxy, and access logs; this is an accepted trade-off for an integration-constructible URL.

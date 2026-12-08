# Proposal

## Why

View links today put the read-only token in the URL fragment (`/d/<deckId>#<viewToken>`), so an integration that only knows a deck identifier and a read-only code has no single URL it can construct to open the deck for viewing. Recipients must also have the complete link, which makes it awkward to hand a deck to external tools or document systems that store an id plus a code separately.

## What Changes

- Add a read-only route `/view/<deckId>/<viewToken>` that opens the deck directly in the existing viewer experience when `<viewToken>` is the deck's valid view credential.
- Keep the existing `/d/<deckId>#<token>` edit and view links working unchanged.
- Enforce the view PIN on the new route for PIN-protected decks; a raw view token must not bypass it.
- Reject edit credentials, unknown deck ids, and tampered tokens on the new route with the existing generic not-found state.
- Extend the proxy so the new route gets the same `lang` handling, `no-store` caching, and security headers as deck routes, including `Referrer-Policy: no-referrer`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `link-sharing`: adds a requirement for a path-based read-only view URL, including its access, PIN, credential-role, and rejection behavior.

## Impact

- New route: `apps/web/src/app/view/[deckId]/[viewToken]/page.tsx`.
- Modified: `apps/web/src/components/deck-loader.tsx` (accept an explicit link token and enforce viewer role), `apps/web/src/proxy.ts` (locale redirect, caching, headers).
- Affected tests: deck loader unit tests, proxy tests, sharing and access Playwright specs.
- No API, database, schema, or collaboration changes. The view token becomes visible to the server and access logs on this route; the fragment-based view link remains the privacy-preserving option.

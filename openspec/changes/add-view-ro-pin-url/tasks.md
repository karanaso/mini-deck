# Tasks

## 1. PIN authorization helper and dedicated limiter

- [x] 1.1 Add `VIEW_PIN_IP_RATE_LIMIT` (default 10) and `VIEW_PIN_DECK_RATE_LIMIT` (default 30) to `apps/web/src/server/env.ts`, the same keys to `.env.example`, and `getViewPinIpLimiter()` / `getViewPinDeckLimiter()` to `apps/web/src/server/rate-limit.ts`; verify `pnpm typecheck` resolves the new getters and `pnpm exec vitest run apps/web/test/env.test.ts`.
- [x] 1.2 Add `resolveViewPinAccess(deckId, pin, ip)` to `apps/web/src/server/auth.ts` returning `ready | not-found | rate-limited | not-configured`, loading the deck once, skipping the PIN check for open decks, enforcing `isSixDigitPin` before hashing, and comparing only against `viewPinHash`; verify with `pnpm exec vitest run --config vitest.integration.config.mts apps/web/test/view-ro.integration.test.ts`.
- [x] 1.3 Add integration tests covering an open deck, a protected deck with the correct view PIN, the edit PIN, a wrong PIN, a malformed PIN, an unknown deck id, an exhausted per-IP limit, an exhausted per-deck limit, a parallel burst of wrong PINs, successful opens that refund their reservation, an open deck that skips the limiter, and a missing `DECK_SESSION_SECRET`; verify with `pnpm exec vitest run --config vitest.integration.config.mts apps/web/test/view-ro.integration.test.ts`.

## 1b. Limiter reservation

- [x] 1.4 Add `RateLimiter.refund(key, cost)` with a capacity cap in `packages/deck/src/rate-limit.ts`, and unit tests for refunding and capping; verify `pnpm exec vitest run packages/deck/test/rate-limit.test.ts`.

## 2. Read-only PIN route

- [x] 2.1 Extract the loader's not-found markup from `apps/web/src/components/deck-loader.tsx` into `apps/web/src/components/deck-not-found.tsx` and render it from `DeckLoader`; verify existing not-found behaviour with `pnpm exec vitest run apps/web/test/deck-loader.test.tsx`.
- [x] 2.2 Add the optional `initialSession` prop to `DeckLoader` so a supplied `{ title, role, protected, token }` seeds the ready state and skips the session request and hash listener; add loader tests for the seeded ready state, a seeded non-viewer role rejection, and unchanged behaviour when the prop is absent; verify with `pnpm exec vitest run apps/web/test/deck-loader.test.tsx`.
- [x] 2.3 Add `apps/web/src/app/view-ro/[deckId]/[readOnlyPin]/page.tsx` as an async server component with `dynamic = "force-dynamic"` that derives the client IP from `headers()`, calls `resolveViewPinAccess`, and renders `DeckLoader` with `initialSession`, `requiredRole="viewer"`, `DeckNotFound` for invalid input, the shared `DeckRateLimited` state with a retry window for exhausted limits, and an unavailable state when the session secret is missing; verify the route compiles and renders by opening `/view-ro/{deckId}/{viewPin}` against a running dev server.
- [x] 2.4 Add page tests in `apps/web/test/view-ro-page.test.tsx` asserting a valid PIN renders the viewer shell with the server session, an invalid value renders the shared not-found copy, a rate-limited attempt renders the retry copy, and a missing session secret renders the unavailable copy; verify with `pnpm exec vitest run apps/web/test/view-ro-page.test.tsx`.
- [x] 2.5 Update `docs/sharing.md` with the `/view-ro/{deckId}/{readOnlyPin}` URL shape, the PIN-only trust model, the 10/30 attempt defaults, the log exposure, and when to prefer `/view/{deckId}/{viewToken}`; verify every documented example matches the implemented route and the new end-to-end test.

## 3. Proxy and response protections

- [x] 3.1 Extend `apps/web/src/proxy.ts` so `/view-ro/` receives the supported-`lang` redirect, `Cache-Control: no-store`, and `X-Robots-Tag: noindex`, keeping `Referrer-Policy: no-referrer`; verify with `pnpm exec vitest run apps/web/test/proxy.test.ts`.
- [x] 3.2 Add proxy tests for a `/view-ro/...?lang=el` redirect that preserves the deck id and PIN path, sets the locale cookie, and for a non-redirect request returning `no-store`, `no-referrer`, and `noindex`; verify with `pnpm exec vitest run apps/web/test/proxy.test.ts`.

## 4. End-to-end coverage

- [x] 4.1 Add Playwright coverage in `e2e/sharing.spec.ts` for the read-only PIN URL: a valid view PIN opens the viewer with no editor controls, the edit PIN is rejected, a malformed and a wrong PIN render the generic not-found copy, and an open deck opens read-only; verify with `bash scripts/with-db.sh "pnpm build && pnpm exec playwright test e2e/sharing.spec.ts"`.
- [x] 4.2 Add Playwright assertions that the PIN URL response carries `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, and `X-Robots-Tag: noindex`, and that no editable recent entry appears after the visit; verify in the same `e2e/sharing.spec.ts` run.
- [x] 4.3 Document the route in `AGENTS.md` ("Read-only deck URLs") and `README.md`; verify the documented shape and PIN-as-credential warning match the implemented behaviour.

## 5. Integration verification

- [x] 5.1 Run `pnpm lint` and confirm no lint errors.
- [x] 5.2 Run `pnpm typecheck` and confirm no type errors.
- [x] 5.3 Run `pnpm test` and confirm the unit suite passes.
- [ ] 5.4 Run `pnpm test:integration` and confirm the integration suite passes.
- [x] 5.5 Run `bash scripts/with-db.sh "pnpm build && pnpm exec playwright test"` and confirm the full Playwright suite passes with the new route.

## Workflow follow-up

- Create `opsx/add-view-ro-pin-url` from the commit that adds this change, implement there, and open a pull request with the verification commands.
- Archive the change only after the pull request is merged.

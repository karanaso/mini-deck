# Tasks

## 1. Read-only path route

- [x] 1.1 Add `apps/web/src/app/view/[deckId]/[viewToken]/page.tsx` that renders `DeckLoader` with the path token and a viewer-role requirement; verify the route typechecks with `pnpm --filter @mini-deck/web typecheck`.
- [x] 1.2 Extend `DeckLoader` with optional explicit `linkToken` and `requiredRole` props so a path visit uses the supplied token instead of the fragment, ignores `hashchange`, and renders the generic not-found state when the session or unlock result is not the viewer role; verify existing behavior with `pnpm exec vitest run apps/web/test/deck-loader.test.tsx`.
- [x] 1.3 Add deck-loader unit tests for a valid path view token, a path edit token being rejected, a protected deck requesting the view PIN, and an unchanged fragment-token link; verify with `pnpm exec vitest run apps/web/test/deck-loader.test.tsx`.
- [x] 1.4 Document the `/view/{deckId}/{viewToken}` URL, its read-only contract, PIN behavior, and log-exposure trade-off in `docs/sharing.md`; verify the documented example matches the implemented route and the new end-to-end test.

## 2. Proxy and response protections

- [x] 2.1 Extend `apps/web/src/proxy.ts` so `/view/` receives the same supported-`lang` redirect and `Cache-Control: no-store` treatment as `/d/`; verify `pnpm exec vitest run apps/web/test/proxy.test.ts`.
- [x] 2.2 Add proxy tests for a `/view/...?lang=el` redirect that preserves the token path, sets the locale cookie, keeps `Referrer-Policy: no-referrer`, and marks the response `no-store`; verify with `pnpm exec vitest run apps/web/test/proxy.test.ts`.

## 3. End-to-end coverage

- [x] 3.1 Add a Playwright helper that converts a share-dialog view link (`/d/{deckId}#{viewToken}`) into `/view/{deckId}/{viewToken}`.
- [x] 3.2 Add Playwright coverage in `e2e/sharing.spec.ts` for a valid path view URL opening read-only, a protected deck asking for the view PIN, an edit token being rejected with the generic not-found state, and an unknown or tampered path token being rejected; verify with `bash scripts/with-db.sh "pnpm build && pnpm exec playwright test e2e/sharing.spec.ts"`.
- [x] 3.3 Add a Playwright assertion that the path view response carries `Referrer-Policy: no-referrer` and `Cache-Control: no-store`; verify in the same `e2e/sharing.spec.ts` run.

## 4. Integration verification

- [x] 4.1 Run `pnpm lint` and confirm no lint errors.
- [x] 4.2 Run `pnpm typecheck` and confirm no type errors.
- [x] 4.3 Run `pnpm test` and confirm the full unit suite passes.
- [x] 4.4 Run the full Playwright suite with `pnpm build && pnpm exec playwright test` (equivalent to `pnpm test:e2e`; the wrapper's local `.env` points `DATABASE_URL` at a separate Postgres on 5432) and confirm it passes with the new route (71 tests).

## Workflow follow-up

- Create `opsx/add-read-only-view-url`, commit the change, push it, and open a pull request with the verification commands.
- Archive the change only after the pull request is merged.

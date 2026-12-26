# Tasks

## 1. Deck slide operations

- [x] 1.1 Verify `reorderSlide` in `packages/deck/src/operations.ts` already clamps `toIndex` to the valid insertion range so moving the first slide to the last position works (no operation change required); verify with `pnpm exec vitest run packages/deck/test/document.test.ts`.
- [x] 1.2 Extend `packages/deck/test/document.test.ts` with cases for moving the first slide to the last position, moving the last slide to the first position, and out-of-range/no-op moves, plus confirm cloning a middle slide of five inserts immediately after it and preserves elements, background, transition, and ownership; verify with `pnpm exec vitest run packages/deck/test/document.test.ts`.

## 2. Per-slide clone action

- [x] 2.1 Add localized English and Greek strings in `apps/web/src/lib/i18n/dictionaries/en.ts` and `el.ts` for the clone-slide control (with slide number), clone success/failure, and slide-limit error; verify dictionary parity with `pnpm exec vitest run apps/web/test/i18n.test.ts`.
- [x] 2.2 Restructure each slide item in `apps/web/src/components/editor/slide-rail.tsx` so the thumbnail selection button and a sibling clone button are separate interactive elements; clicking clone calls `duplicateSlide(doc, slideId, owner)`, selects the new copy, calls `undoManager.stopCapturing()`, reports success, shows the localized limit error on `DeckLimitError`, and hides the control for viewers; verify `pnpm typecheck` and manual keyboard navigation through the rail.
- [x] 2.3 Add Playwright coverage in `e2e/editor.spec.ts` that clones slide 3 of a five-slide deck, asserts the order and copy content/selection, verifies undo restores the previous order, and verifies the clone control is absent in a view-only session; verify with `bash scripts/with-db.sh "pnpm build && pnpm exec playwright test e2e/editor.spec.ts"`.

## 3. Drag-and-drop and keyboard reordering

- [x] 3.1 Extract pure slide reorder helpers (slot resolution from pointer position against item rects, before/after placement, and target-index resolution with no-op detection) into a module next to `slide-rail.tsx` and add unit tests for midpoint placement, dropping after the last slide, and no-op/removed-target cases in `apps/web/test/slide-reorder.test.ts`; verify with `pnpm exec vitest run apps/web/test/slide-reorder.test.ts`.
- [x] 3.2 Replace HTML5 drag handlers in `apps/web/src/components/editor/slide-rail.tsx` with Pointer Event handling on the drag handle (mouse, touch, pen), `setPointerCapture`, a movement threshold, an insertion indicator with before/after placement data, Escape and `pointercancel` cancellation, remote-reorder-safe drop resolution, and a single `reorderSlide` call followed by `undoManager.stopCapturing()`; keep reordering disabled for viewers; verify `pnpm typecheck` and the unit tests from 3.1.
- [x] 3.3 Add `Alt+ArrowUp` / `Alt+ArrowDown` reordering on the focused slide item (selection and clone controls), prevent the event from reaching canvas nudge/slide navigation including at boundary positions, and preserve focus on the moved slide; verify with Playwright keyboard tests and confirm selected elements do not move during the shortcut.
- [x] 3.4 Add Playwright coverage in `e2e/editor.spec.ts` for dragging slide 3 above slide 1 with the insertion indicator visible during the drag, dropping the first slide after the last slide, cancelling a drag with Escape without changing order, keyboard reordering with `Alt+ArrowUp`/`Alt+ArrowDown` keeping focus, and viewers being unable to drag or reorder; verify with `bash scripts/with-db.sh "pnpm build && pnpm exec playwright test e2e/editor.spec.ts"`.

## 4. Integration verification

- [x] 4.1 Run `pnpm lint` and confirm no lint errors.
- [x] 4.2 Run `pnpm typecheck` and confirm no type errors.
- [x] 4.3 Run `pnpm test` and `pnpm test:integration` and confirm unit and integration suites pass.
- [x] 4.4 Run `bash scripts/with-db.sh "pnpm build && pnpm exec playwright test"` and confirm the full Playwright suite passes.

## Workflow follow-up

- Create branch `opsx/clone-and-reorder-pages`, implement there, commit, push, and open a pull request with the verification commands.
- Archive the change only after the pull request is merged.

# Design

## Context

See `proposal.md` for motivation and `specs/deck-authoring/spec.md` for the behavior contract.

Current state that shapes the approach:

- `packages/deck/src/operations.ts` already provides `duplicateSlide(doc, slideId, owner)` and `reorderSlide(doc, slideId, toIndex)`. `duplicateSlide` copies background, transition, elements (with no offset), reassigns ownership to the supplied owner, inserts the copy immediately after the source, and enforces `MAX_SLIDES` with `DeckLimitError`.
- `reorderSlide` clamps `toIndex` to `0..order.length - 1` before removing the slide and returns early when the clamped index equals the current index. That range is equivalent to the post-removal insertion range, so moving the first slide to the last position already works; regression tests now lock in end-position moves and no-ops.
- `apps/web/src/components/editor/slide-rail.tsx` has a three-button footer (add, duplicate current, delete current) and HTML5 `draggable` handlers on each thumbnail. The drag shows only a ring on the hovered item, has no before/after indicator, does not respond to touch or pen, and has no keyboard path. The rail is rendered at `md` and above in `EditorWorkspace`.
- The slide thumbnail is a `<button>`, so any per-slide action must be a sibling control rather than a nested button.
- All mutations run inside `withLocalTransaction(..., LOCAL_ORIGIN)`, tracked by the shared `Y.UndoManager`; callers call `undoManager.stopCapturing()` after an operation to keep it as its own undo step.

## Goals / Non-Goals

**Goals:**

- Clone any slide from its own thumbnail with the same data and ownership semantics as the existing duplicate operation, without duplicating deck logic.
- Make slide reordering work with mouse, touch, and pen, show a precise before/after insertion indicator, allow dropping after the last slide, cancel with Escape, and support `Alt+ArrowUp` / `Alt+ArrowDown`.
- Keep reordering a pure slide-order change: one Yjs transaction on drop, one undo entry, no changes to slide content or the current selection.
- Preserve viewers' read-only behavior and the existing footer duplicate/add/delete controls.

**Non-Goals:**

- Multi-slide selection, drag-to-clone with a modifier key, or dragging between decks.
- Reordering slides from the presentation overlay or from the canvas.
- Changing the Yjs document schema, collab server, or persistence format.
- Showing the slide rail on small screens where it is currently hidden.

## Decisions

### Reuse the existing deck operations

Use `duplicateSlide(doc, slideId, owner)` unchanged for per-slide cloning. Keep `reorderSlide` unchanged: its pre-removal clamp to `0..order.length - 1` is equivalent to the valid insertion range after removal, and unit tests confirm moving the first slide to the last position and no-op moves. Callers translate visual "before slide X" to `X`'s index and "after slide X" to `X`'s index + 1, then adjust for the removed slide; the pure reorder helper returns the final index, or `null` for no-op and missing targets.

- **Why:** The operation already owns ownership, limits, transaction origin, and transition copying.
- **Alternative considered:** Reimplement cloning/reordering in the component or add a new "clone" operation. Rejected: it duplicates logic and risks diverging ownership and limit behavior.
- **Alternative considered:** Pass a target slide id and "before/after" into `reorderSlide`. Rejected for now; the existing index-based API is simpler to test and callers can resolve the slot.

### Pointer Events with a dedicated drag handle

Replace HTML5 `draggable` handlers with Pointer Events (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`) initiated from the always-present grip handle on each editable thumbnail. The handle has `touch-action: none` so touch dragging does not scroll the rail, while the rest of the thumbnail still scrolls and selects normally on touch. A small movement threshold (about 5px) distinguishes a drag from a click. Use `setPointerCapture` on the handle, listen for `keydown` on `window` for Escape, and clean up on `pointercancel` or unmount.

During `pointermove`, measure the current thumbnails' bounding rects, find the hovered item, and determine before/after placement by comparing the pointer Y with the item's vertical midpoint. Store the pending drop as `{ targetSlideId, placement }` rather than a numeric index; on drop, look up both slides in the latest `slideIds` order, skip if the drop is a no-op, and call `reorderSlide` once. Remote reorders during a local drag therefore do not produce stale indexes.

- **Why pointer events + handle:** One code path covers mouse, touch, and pen, avoids breaking vertical touch scrolling on the rail, and keeps thumbnail selection a plain click. No new dependency is needed.
- **Alternative considered:** Adding `@dnd-kit/core`. Rejected: it adds a dependency for a single vertical list and still needs custom accessibility handling.
- **Alternative considered:** Keeping HTML5 drag-and-drop. Rejected: it does not support touch and gives no reliable cross-browser drop coordinates.
- **Indicator:** Render an absolutely positioned line at the top or bottom edge of the hovered item (or below the last item for an end drop) with a `data-testid` and `data-placement` so tests and assistive text can assert the target. Expose the pending placement through an `aria-live` status message or item label if practical.

### Per-slide clone control as a sibling button

Restructure each slide item so the thumbnail selection remains its own `<button>` and the clone control is a sibling `<button>` positioned in the item's top-right corner, always visible for pointer and touch users and present in the accessibility tree. It calls `duplicateSlide(doc, slideId, owner)`, selects the new copy via `setCurrentSlide`, calls `undoManager.stopCapturing()`, and shows a toast. On `DeckLimitError`, show a localized limit message; on other errors, show the localized `editor.cloneSlideError` toast. The footer duplicate-current button keeps its current behavior.

- **Why sibling:** Nested interactive elements are invalid HTML and break keyboard and screen-reader behavior.
- **Accessible name:** `editor.cloneSlide` takes `{ number }` so each control is announced as "Clone slide 3", localized in English and Greek.

### Keyboard reorder on the focused thumbnail

Handle `onKeyDown` on each slide item so the shortcut works from its selection or clone button: when `Alt+ArrowUp` or `Alt+ArrowDown` (without Ctrl, Meta, or Shift) is pressed for an editable role, call `reorderSlide` for `index - 1` or `index + 1`, call `stopCapturing`, and keep focus on the moved thumbnail (via a ref or stable keyed DOM node; explicitly refocus after reordering if the browser drops focus during reordering). Always prevent default and stop propagation when the shortcut is recognized, including boundary positions where the move is a no-op, so the canvas element nudge handler never fires. Viewers skip both pointer and keyboard reordering. The drag grip is a non-focusable, `aria-hidden` pointer handle; keyboard users reorder from the slide buttons.

- **Why:** Keyboard parity is cheap once index-based reordering is correct and avoids requiring drag precision.
- **Alternative considered:** Dedicated "Move up"/"Move down" buttons. Rejected: extra UI in a narrow rail; modifier keys match common list-reorder conventions.
- **Note:** `useEditorShortcuts` handles arrow keys without checking `altKey`, so stopping propagation at the slide item is required even at the first/last slide. Verify this interaction in tests.

### Localization and feedback

Add dictionary keys in both `en.ts` and `el.ts`: clone-slide label with number, clone success/failure, slide-limit error, drag instruction/status, and keyboard move hints. Update the keyboard shortcuts dialog only if the project already lists slide navigation there; otherwise document the reorder shortcut in the rail title/aria text.

- **Why:** The project keeps English and Greek dictionaries in lockstep, enforced by typechecking/tests.

## Risks / Trade-offs

- **Accidental drag on touch or click vs. drag ambiguity** → Require the drag handle and a 5px threshold; `touch-action: none` only on the handle; `pointercancel` and Escape reset state.
- **Remote reorders or deletions during a local drag** → Store target slide ids and placement, resolve indexes from the latest order on drop, and skip if either slide disappeared or the resulting position is unchanged.
- **Long slide lists** → The rail already scrolls; recomputing rects on each move uses the scrolled positions. Optional edge auto-scroll can be added if testing shows it is needed, without changing the contract.
- **Keyboard reorder conflicts with canvas nudge or slide navigation** → Handle the event on the focused thumbnail, stop propagation, and assert in Playwright that elements do not move while reordering slides.
- **Nested button or focus loss** → Clone control is a sibling; reorder preserves the focused slide's keyed node or refocuses it after the transaction.
- **Undo granularity** → Each clone or reorder is one local transaction followed by `stopCapturing()`; repeated keyboard moves become separate undo steps.
- **Viewer bypass** → Pointer/keyboard handlers and clone controls are gated by `role === "editor"`; existing collaboration authorization still rejects writes server-side.

## Migration Plan

No data migration or schema change. Deploying the web app updates the rail behavior; existing decks and collaboration sessions are unaffected. Rollback is a normal web deployment revert.

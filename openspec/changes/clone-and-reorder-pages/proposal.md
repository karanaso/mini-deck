# Proposal

## Why

Editors can only clone the currently selected slide from the rail's footer, and slide reordering relies on desktop-only HTML5 drag events with minimal feedback. A user with five slides who wants to clone slide 3 must first select it, and moving slides by drag is unreliable on touch devices, announces no clear insertion point, and has no keyboard equivalent.

## What Changes

- Add a per-slide clone action on every slide thumbnail in the slide rail. Activating it duplicates exactly that slide immediately after itself, selects the copy, preserves its background, transition, elements, and element stacking order, and assigns the copy and its elements to the cloning editor. The existing footer duplicate-current control remains.
- Replace the slide rail's HTML5-only drag handling with pointer-based drag-and-drop (mouse, touch, and pen) using an explicit insertion indicator showing whether the slide will land before or after the hovered thumbnail. Dropping after the last slide is supported, Escape cancels an in-progress drag, and the current slide stays selected.
- Add keyboard slide reordering from the focused slide thumbnail (`Alt+ArrowUp` / `Alt+ArrowDown`), moving the slide one position and keeping focus on it.
- Keep all slide cloning and reordering synchronized through Yjs for every participant, grouped as a single undoable local action, disabled for view-only participants, and reflected in presentation, thumbnails, and PDF export.
- Add localized English and Greek labels for the new clone and reorder controls.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deck-authoring`: extends slide management with a per-slide clone action and strengthens slide reordering with pointer/touch drag-and-drop, visible insertion feedback, cancel behavior, and keyboard reordering.

## Impact

- `packages/deck/src/operations.ts`: reuse `duplicateSlide` and `reorderSlide`; adjust or add helpers only if slot-based insertion and validation require it, with unit tests in `packages/deck/test/document.test.ts`.
- `apps/web/src/components/editor/slide-rail.tsx`: per-slide clone button, pointer drag state, insertion indicator, and keyboard reorder controls.
- `apps/web/src/lib/i18n/dictionaries/en.ts` and `el.ts`: new labels and accessible names.
- Playwright coverage in `e2e/editor.spec.ts` for cloning a middle slide, drag reordering with the insertion indicator, cancel, and keyboard reordering; component tests if the drag logic is extracted.
- No database, schema, API, or collaboration-protocol changes.

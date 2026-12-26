export type DropPlacement = "before" | "after";

export interface SlideRect {
  id: string;
  top: number;
  bottom: number;
}

export interface DropTarget {
  targetSlideId: string;
  placement: DropPlacement;
}

export const DRAG_THRESHOLD = 5;

export function resolveDropTarget(
  pointerY: number,
  rects: readonly SlideRect[],
): DropTarget | null {
  if (rects.length === 0) return null;
  const first = rects[0];
  if (pointerY < first.top) {
    return { targetSlideId: first.id, placement: "before" };
  }

  for (const rect of rects) {
    if (pointerY < rect.top) {
      return { targetSlideId: rect.id, placement: "before" };
    }
    if (pointerY <= rect.bottom) {
      const midpoint = rect.top + (rect.bottom - rect.top) / 2;
      return {
        targetSlideId: rect.id,
        placement: pointerY <= midpoint ? "before" : "after",
      };
    }
  }

  const last = rects[rects.length - 1];
  return { targetSlideId: last.id, placement: "after" };
}

export function resolveDropIndex(
  orderedSlideIds: readonly string[],
  draggedSlideId: string,
  target: DropTarget | null,
): number | null {
  if (!target) return null;
  const fromIndex = orderedSlideIds.indexOf(draggedSlideId);
  const targetIndex = orderedSlideIds.indexOf(target.targetSlideId);
  if (fromIndex === -1 || targetIndex === -1) return null;

  let insertionIndex = target.placement === "before" ? targetIndex : targetIndex + 1;
  if (fromIndex < insertionIndex) insertionIndex -= 1;
  if (insertionIndex === fromIndex) return null;
  return insertionIndex;
}

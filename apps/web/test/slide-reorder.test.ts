import { describe, expect, it } from "vitest";

import {
  resolveDropIndex,
  resolveDropTarget,
  type SlideRect,
} from "@/components/editor/slide-reorder";

describe("slide reorder helpers", () => {
  const rects: SlideRect[] = [
    { id: "a", top: 0, bottom: 100 },
    { id: "b", top: 110, bottom: 210 },
    { id: "c", top: 220, bottom: 320 },
  ];

  it("resolves before and after using each item's midpoint", () => {
    expect(resolveDropTarget(40, rects)).toEqual({
      targetSlideId: "a",
      placement: "before",
    });
    expect(resolveDropTarget(60, rects)).toEqual({
      targetSlideId: "a",
      placement: "after",
    });
    expect(resolveDropTarget(50, rects)).toEqual({
      targetSlideId: "a",
      placement: "before",
    });
    expect(resolveDropTarget(180, rects)).toEqual({
      targetSlideId: "b",
      placement: "after",
    });
  });

  it("handles gaps and dropping beyond the ends", () => {
    expect(resolveDropTarget(-10, rects)).toEqual({
      targetSlideId: "a",
      placement: "before",
    });
    expect(resolveDropTarget(105, rects)).toEqual({
      targetSlideId: "b",
      placement: "before",
    });
    expect(resolveDropTarget(500, rects)).toEqual({
      targetSlideId: "c",
      placement: "after",
    });
    expect(resolveDropTarget(50, [])).toBeNull();
  });

  it("resolves target indexes and detects no-op drops", () => {
    const order = ["a", "b", "c", "d", "e"];
    expect(
      resolveDropIndex(order, "c", { targetSlideId: "a", placement: "before" }),
    ).toBe(0);
    expect(
      resolveDropIndex(order, "a", { targetSlideId: "e", placement: "after" }),
    ).toBe(4);
    expect(
      resolveDropIndex(order, "a", { targetSlideId: "b", placement: "after" }),
    ).toBe(1);
    expect(
      resolveDropIndex(order, "c", { targetSlideId: "b", placement: "after" }),
    ).toBeNull();
    expect(
      resolveDropIndex(order, "c", { targetSlideId: "d", placement: "before" }),
    ).toBeNull();
    expect(
      resolveDropIndex(order, "c", { targetSlideId: "c", placement: "after" }),
    ).toBeNull();
    expect(
      resolveDropIndex(order, "e", { targetSlideId: "d", placement: "after" }),
    ).toBeNull();
  });

  it("returns null when the dragged slide or target is missing", () => {
    const order = ["a", "b", "c"];
    expect(resolveDropIndex(order, "missing", { targetSlideId: "a", placement: "after" })).toBeNull();
    expect(resolveDropIndex(order, "a", { targetSlideId: "missing", placement: "after" })).toBeNull();
    expect(resolveDropIndex(order, "a", null)).toBeNull();
  });
});

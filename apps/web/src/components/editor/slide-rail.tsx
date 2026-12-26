"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Copy,
  FilePlus2,
  GripVertical,
  Loader2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import {
  DeckLimitError,
  LastSlideError,
  createSlide,
  deleteSlide,
  duplicateSlide,
  reorderSlide,
  type Role,
} from "@mini-deck/deck";

import { useDeckContext } from "@/components/editor/deck-provider";
import { useDeletionGuard } from "@/components/editor/deletion-guard";
import {
  DRAG_THRESHOLD,
  resolveDropIndex,
  resolveDropTarget,
  type DropTarget,
  type SlideRect,
} from "@/components/editor/slide-reorder";
import { useI18n } from "@/components/i18n/locale-provider";
import { useSlideData, useSlideIds } from "@/hooks/use-deck";
import { renderSlideToDataUrl } from "@/lib/render-slide";
import { cn } from "@/lib/utils";
import { useEditorStore } from "@/store/editor-store";

interface ActiveDrag {
  pointerId: number;
  slideId: string;
  startY: number;
  active: boolean;
  element: HTMLElement | null;
}

export function SlideRail({ role }: { role: Role }) {
  const { t } = useI18n();
  const { doc, owner, undoManager } = useDeckContext();
  const slideIds = useSlideIds(doc);
  const currentSlideId = useEditorStore((state) => state.currentSlideId);
  const setCurrentSlide = useEditorStore((state) => state.setCurrentSlide);
  const { guardSlideDeletion } = useDeletionGuard();
  const editable = role === "editor";
  const reorderInstructionsId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocusRef = useRef<string | null>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
  const dropTargetRef = useRef<DropTarget | null>(null);
  const [dragSlideId, setDragSlideId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    const element = itemRefs.current.get(pending);
    if (!element) return;
    pendingFocusRef.current = null;
    element.focus();
  }, [slideIds]);

  function addSlide() {
    try {
      const id = createSlide(doc, currentSlideId ?? undefined, owner ?? undefined);
      setCurrentSlide(id);
      undoManager.stopCapturing();
    } catch {
      toast.error(t("editor.addSlideError"));
    }
  }

  function duplicateCurrent() {
    if (!currentSlideId) return;
    try {
      const id = duplicateSlide(doc, currentSlideId, owner ?? undefined);
      setCurrentSlide(id);
      undoManager.stopCapturing();
    } catch {
      toast.error(t("editor.duplicateSlideError"));
    }
  }

  function cloneSlide(slideId: string) {
    try {
      const id = duplicateSlide(doc, slideId, owner ?? undefined);
      setCurrentSlide(id);
      undoManager.stopCapturing();
      toast.success(t("editor.cloneSlideSuccess"));
    } catch (error) {
      if (error instanceof DeckLimitError) {
        toast.error(t("editor.slideLimitError"));
      } else {
        toast.error(t("editor.cloneSlideError"));
      }
    }
  }

  function removeCurrent() {
    if (!currentSlideId) return;
    if (!guardSlideDeletion(currentSlideId)) return;
    const index = slideIds.indexOf(currentSlideId);
    try {
      deleteSlide(doc, currentSlideId);
      const remaining = slideIds.filter((id) => id !== currentSlideId);
      setCurrentSlide(remaining[Math.min(index, remaining.length - 1)]);
      undoManager.stopCapturing();
      toast.success(t("editor.slideDeleted"));
    } catch (error) {
      if (error instanceof LastSlideError) {
        toast.error(t("editor.lastSlideError"));
      } else {
        toast.error(t("editor.deleteSlideError"));
      }
    }
  }

  function getSlideRects(): SlideRect[] {
    const root = listRef.current;
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLElement>("[data-reorder-slide]"))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        const id = element.dataset.reorderSlide;
        return id ? { id, top: rect.top, bottom: rect.bottom } : null;
      })
      .filter((rect): rect is SlideRect => rect !== null);
  }

  function updateDropTarget(next: DropTarget | null) {
    const current = dropTargetRef.current;
    if (
      current?.targetSlideId === next?.targetSlideId &&
      current?.placement === next?.placement
    ) {
      return;
    }
    dropTargetRef.current = next;
    setDropTarget(next);
  }

  function finishDrag() {
    dragRef.current = null;
    updateDropTarget(null);
    setDragSlideId(null);
  }

  function cancelDrag() {
    const drag = dragRef.current;
    const element = drag?.element;
    const pointerId = drag?.pointerId;
    finishDrag();
    if (element && pointerId !== undefined && element.hasPointerCapture(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
  }

  useEffect(() => {
    if (!dragSlideId) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancelDrag();
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [dragSlideId]);

  useEffect(
    () => () => {
      dragRef.current = null;
      dropTargetRef.current = null;
    },
    [],
  );

  function startDrag(event: ReactPointerEvent<HTMLElement>, slideId: string) {
    if (!editable || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      slideId,
      startY: event.clientY,
      active: false,
      element: event.currentTarget,
    };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.active) {
      if (Math.abs(event.clientY - drag.startY) < DRAG_THRESHOLD) return;
      drag.active = true;
      setDragSlideId(drag.slideId);
    }
    updateDropTarget(resolveDropTarget(event.clientY, getSlideRects()));
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const active = drag.active;
    const draggedSlideId = drag.slideId;
    const target = active
      ? resolveDropTarget(event.clientY, getSlideRects())
      : null;
    finishDrag();
    if (!active) return;
    const toIndex = resolveDropIndex(slideIds, draggedSlideId, target);
    const fromIndex = slideIds.indexOf(draggedSlideId);
    if (toIndex === null || fromIndex === -1) return;
    reorderSlide(doc, draggedSlideId, toIndex);
    undoManager.stopCapturing();
    setStatusMessage(
      t("editor.slideReorderStatus", {
        from: fromIndex + 1,
        to: toIndex + 1,
      }),
    );
  }

  function handlePointerCancel(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    finishDrag();
  }

  function handleItemKeyDown(
    event: ReactKeyboardEvent<HTMLDivElement>,
    slideId: string,
    index: number,
  ) {
    if (
      !editable ||
      !event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      (event.key !== "ArrowUp" && event.key !== "ArrowDown")
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    moveSlideWithKeyboard(slideId, index, event.key === "ArrowUp" ? -1 : 1);
  }

  function moveSlideWithKeyboard(slideId: string, index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= slideIds.length) return;
    pendingFocusRef.current = slideId;
    reorderSlide(doc, slideId, targetIndex);
    undoManager.stopCapturing();
    setStatusMessage(
      t("editor.slideReorderStatus", {
        from: index + 1,
        to: targetIndex + 1,
      }),
    );
  }

  return (
    <aside className="flex h-full w-[188px] shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex items-center justify-between px-3 pb-2 pt-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-600">
          {t("editor.slides")}
        </span>
        <span className="text-[11px] tabular-nums text-slate-600">{slideIds.length}</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        <div ref={listRef} className="flex flex-col gap-2">
          {slideIds.map((slideId, index) => (
            <div
              key={slideId}
              data-reorder-slide={slideId}
              onKeyDown={(event) => handleItemKeyDown(event, slideId, index)}
              className={cn(
                "group relative rounded-xl border p-1 transition-all",
                currentSlideId === slideId
                  ? "border-indigo-500 bg-indigo-50 shadow-sm"
                  : "border-slate-200 bg-white hover:border-slate-300",
                dragSlideId === slideId && "opacity-60",
              )}
              data-testid={`slide-${index}`}
              data-current={currentSlideId === slideId ? "true" : "false"}
            >
              {dropTarget?.targetSlideId === slideId ? (
                <div
                  data-testid="reorder-indicator"
                  data-placement={dropTarget.placement}
                  className={cn(
                    "pointer-events-none absolute left-0 right-0 z-10 h-0.5 rounded bg-indigo-500",
                    dropTarget.placement === "before" ? "-top-1.5" : "-bottom-1.5",
                  )}
                />
              ) : null}
              <button
                type="button"
                ref={(element) => {
                  if (element) itemRefs.current.set(slideId, element);
                  else itemRefs.current.delete(slideId);
                }}
                onClick={() => setCurrentSlide(slideId)}
                className="block w-full rounded-lg text-left focus:outline-none focus:ring-2 focus:ring-indigo-500"
                aria-label={t("editor.goToSlide", { number: index + 1 })}
                aria-describedby={editable ? reorderInstructionsId : undefined}
              >
                <SlideThumbnail slideId={slideId} />
                <div className="flex items-center justify-between px-1 pt-1">
                  <span
                    className={cn(
                      "text-[10px] font-semibold tabular-nums",
                      currentSlideId === slideId ? "text-indigo-700" : "text-slate-600",
                    )}
                  >
                    {index + 1}
                  </span>
                </div>
              </button>
              {editable ? (
                <>
                  <button
                    type="button"
                    onClick={() => cloneSlide(slideId)}
                    className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white/90 text-slate-500 shadow-sm transition-colors hover:bg-white hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    aria-label={t("editor.cloneSlide", { number: index + 1 })}
                    title={t("editor.cloneSlide", { number: index + 1 })}
                    data-testid={`clone-slide-${index}`}
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  <span
                    aria-hidden="true"
                    onPointerDown={(event) => startDrag(event, slideId)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerCancel}
                    className="absolute bottom-1 right-1 flex h-5 w-5 touch-none select-none cursor-grab items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 active:cursor-grabbing"
                    title={t("editor.reorderInstructions")}
                    data-testid={`reorder-handle-${index}`}
                  >
                    <GripVertical className="h-3 w-3" />
                  </span>
                </>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {editable ? (
        <span id={reorderInstructionsId} className="sr-only">
          {t("editor.reorderInstructions")}
        </span>
      ) : null}
      <div className="sr-only" aria-live="polite" data-testid="reorder-status">
        {statusMessage}
      </div>

      {editable ? (
        <div className="grid grid-cols-3 gap-1 border-t border-slate-200 p-2">
          <RailButton label={t("editor.addSlide")} onClick={addSlide}>
            <FilePlus2 className="h-4 w-4" />
          </RailButton>
          <RailButton label={t("editor.duplicateSlide")} onClick={duplicateCurrent}>
            <Copy className="h-4 w-4" />
          </RailButton>
          <RailButton
            label={t("editor.deleteSlide")}
            onClick={removeCurrent}
            disabled={slideIds.length <= 1}
          >
            <Trash2 className="h-4 w-4" />
          </RailButton>
        </div>
      ) : null}
    </aside>
  );
}

function RailButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-30 focus:outline-none focus:ring-2 focus:ring-indigo-500"
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}

function SlideThumbnail({ slideId }: { slideId: string }) {
  const { doc } = useDeckContext();
  const slide = useSlideData(doc, slideId);
  const [url, setUrl] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!slide) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      renderSlideToDataUrl(slide, { outputWidth: 320, outputHeight: 180 })
        .then(setUrl)
        .catch(() => setUrl(null));
    }, 220);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [slide]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-md border border-slate-200 bg-white">
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-slate-50">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-300" />
        </div>
      )}
    </div>
  );
}

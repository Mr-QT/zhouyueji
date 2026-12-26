import { useEffect, useRef, useState } from 'react';
import { triggerKeyHaptic } from './dateAndMoney';

/**
 * 450ms Long-Press Drag-to-Reorder Hook with Edge Auto-Scroll & Viewport Clamping.
 * - Normal tap (< 450ms) works untouched.
 * - Normal scroll (vertical move > 8px before 450ms) cancels long-press immediately.
 * - Holding still for 450ms activates drag mode with haptic feedback.
 * - While dragging in the middle, background scroll is frozen.
 * - When dragging near the top/bottom edge of the scroll container, the container smoothly
 *   auto-scrolls while keeping the dragged card's top/bottom edges inside the visible viewport!
 */
export function useLongPressReorder<T extends { id: string }>(
  items: T[],
  onReorder: (nextIds: string[]) => void,
  holdMs = 450
) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const currentTouchYRef = useRef(0);
  const lastSwapYRef = useRef(0);
  const activeIdRef = useRef<string | null>(null);
  const scrollElRef = useRef<HTMLElement | null>(null);
  const cardElRef = useRef<HTMLElement | null>(null);
  const suppressClickRef = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopAutoScroll = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const trySwap = (dir: 1 | -1): boolean => {
    const currentList = itemsRef.current;
    const idx = currentList.findIndex((it) => it.id === activeIdRef.current);
    if (idx === -1) return false;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= currentList.length) return false;
    const nextOrder = currentList.map((it) => it.id);
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(nextIdx, 0, moved);
    onReorderRef.current(nextOrder);
    triggerKeyHaptic();
    return true;
  };

  const clampOffsetToContainer = (rawDy: number): number => {
    const scrollEl = scrollElRef.current;
    const cardEl = cardElRef.current;
    if (!scrollEl || !cardEl) {
      return Math.max(-68, Math.min(68, rawDy));
    }
    const containerRect = scrollEl.getBoundingClientRect();
    const cardRect = cardEl.getBoundingClientRect();
    // Base card top/bottom without current translateY
    const baseTop = cardRect.top - dragOffsetY;
    const baseBottom = cardRect.bottom - dragOffsetY;
    const minDy = containerRect.top + 4 - baseTop;
    const maxDy = containerRect.bottom - 4 - baseBottom;
    return Math.max(Math.min(rawDy, maxDy), minDy);
  };

  // Non-passive global touchmove blocker + edge auto-scroll loop while dragging
  useEffect(() => {
    if (!draggingId) {
      stopAutoScroll();
      return;
    }
    const blockScroll = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    window.addEventListener('touchmove', blockScroll, { passive: false });

    let accumulatedScroll = 0;
    const EDGE_ZONE = 72;
    const SWAP_STEP = 64;

    const tick = () => {
      const scrollEl = scrollElRef.current;
      if (scrollEl && activeIdRef.current) {
        const rect = scrollEl.getBoundingClientRect();
        const y = currentTouchYRef.current;
        let delta = 0;

        if (y < rect.top + EDGE_ZONE && scrollEl.scrollTop > 0) {
          const ratio = Math.min(1, (rect.top + EDGE_ZONE - y) / EDGE_ZONE);
          delta = -Math.max(2, Math.round(ratio * 10));
        } else if (
          y > rect.bottom - EDGE_ZONE &&
          scrollEl.scrollTop < scrollEl.scrollHeight - scrollEl.clientHeight
        ) {
          const ratio = Math.min(1, (y - (rect.bottom - EDGE_ZONE)) / EDGE_ZONE);
          delta = Math.max(2, Math.round(ratio * 10));
        }

        if (delta !== 0) {
          const prevTop = scrollEl.scrollTop;
          scrollEl.scrollTop += delta;
          const actualScrolled = scrollEl.scrollTop - prevTop;
          if (actualScrolled !== 0) {
            accumulatedScroll += actualScrolled;
            if (Math.abs(accumulatedScroll) >= SWAP_STEP) {
              const dir: 1 | -1 = accumulatedScroll > 0 ? 1 : -1;
              if (trySwap(dir)) {
                accumulatedScroll = 0;
                lastSwapYRef.current = currentTouchYRef.current;
                setDragOffsetY(0);
              }
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('touchmove', blockScroll);
      stopAutoScroll();
    };
  }, [draggingId]);

  const endDrag = () => {
    clearTimer();
    stopAutoScroll();
    if (activeIdRef.current) {
      activeIdRef.current = null;
      cardElRef.current = null;
      setDraggingId(null);
      setDragOffsetY(0);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
    }
  };

  const getHandlers = (id: string) => ({
    onTouchStart: (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      startYRef.current = y;
      currentTouchYRef.current = y;
      lastSwapYRef.current = y;
      const targetCard = e.currentTarget as HTMLElement;
      cardElRef.current = targetCard;
      scrollElRef.current = targetCard.closest('[data-smart-scroll]') as HTMLElement | null;

      clearTimer();
      timerRef.current = window.setTimeout(() => {
        triggerKeyHaptic();
        activeIdRef.current = id;
        suppressClickRef.current = true;
        setDraggingId(id);
        setDragOffsetY(0);
      }, holdMs);
    },
    onTouchMove: (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      currentTouchYRef.current = y;

      if (!activeIdRef.current) {
        if (Math.abs(y - startYRef.current) > 8) {
          clearTimer();
        }
        return;
      }

      const rawDy = y - lastSwapYRef.current;
      const clampedDy = clampOffsetToContainer(rawDy);
      setDragOffsetY(clampedDy);

      const SWAP_STEP = 64;
      if (Math.abs(rawDy) >= SWAP_STEP) {
        const dir: 1 | -1 = rawDy > 0 ? 1 : -1;
        if (trySwap(dir)) {
          lastSwapYRef.current = y;
          setDragOffsetY(0);
        }
      }
    },
    onTouchEnd: endDrag,
    onTouchCancel: endDrag,
  });

  const shouldSuppressClick = () => suppressClickRef.current;

  return {
    draggingId,
    dragOffsetY,
    getHandlers,
    shouldSuppressClick,
  };
}

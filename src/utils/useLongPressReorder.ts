import { useEffect, useRef, useState } from 'react';
import { triggerKeyHaptic } from './dateAndMoney';

/**
 * 450ms Long-Press Drag-to-Reorder Hook for Mobile Touch & Pointer.
 * - Normal tap (< 450ms) works untouched.
 * - Normal scroll (vertical move > 8px before 450ms) cancels long-press immediately.
 * - Holding still for 450ms activates drag mode with haptic feedback and lets the user
 *   drag the card up/down to swap positions smoothly.
 */
export function useLongPressReorder<T extends { id: string }>(
  items: T[],
  onReorder: (nextIds: string[]) => void,
  holdMs = 450
) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const timerRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const lastSwapYRef = useRef(0);
  const activeIdRef = useRef<string | null>(null);
  const suppressClickRef = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Non-passive global touchmove blocker while actively dragging a card
  // (React synthetic onTouchMove is passive in Chromium/Android WebView, so native listener is required!)
  useEffect(() => {
    if (!draggingId) return;
    const blockScroll = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    window.addEventListener('touchmove', blockScroll, { passive: false });
    return () => {
      window.removeEventListener('touchmove', blockScroll);
    };
  }, [draggingId]);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const endDrag = () => {
    clearTimer();
    if (activeIdRef.current) {
      activeIdRef.current = null;
      setDraggingId(null);
      setDragOffsetY(0);
      // Prevent the release touch from firing the card's onClick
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
      lastSwapYRef.current = y;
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

      if (!activeIdRef.current) {
        // User started scrolling before long-press threshold -> cancel drag!
        if (Math.abs(y - startYRef.current) > 8) {
          clearTimer();
        }
        return;
      }

      // Active drag mode: prevent page scroll while dragging card
      e.preventDefault();
      const dy = y - lastSwapYRef.current;
      setDragOffsetY(dy);

      const SWAP_STEP = 68;
      if (Math.abs(dy) >= SWAP_STEP) {
        const currentList = itemsRef.current;
        const idx = currentList.findIndex((it) => it.id === activeIdRef.current);
        if (idx === -1) return;
        const dir = dy > 0 ? 1 : -1;
        const nextIdx = idx + dir;
        if (nextIdx >= 0 && nextIdx < currentList.length) {
          const nextOrder = currentList.map((it) => it.id);
          const [moved] = nextOrder.splice(idx, 1);
          nextOrder.splice(nextIdx, 0, moved);
          onReorder(nextOrder);
          triggerKeyHaptic();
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

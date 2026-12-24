import { useEffect, useRef } from 'react';

type BackCloseFn = () => void;

const stack: { id: number; fn: BackCloseFn }[] = [];
let nextId = 1;

function syncBodyScrollLock(): void {
  if (typeof document === 'undefined') return;
  const locked = stack.length > 0;
  document.documentElement.style.overflow = locked ? 'hidden' : '';
  document.body.style.overflow = locked ? 'hidden' : '';
  document.body.style.touchAction = locked ? 'none' : '';
}

export function pushBackHandler(fn: BackCloseFn): number {
  const id = nextId++;
  stack.push({ id, fn });
  syncBodyScrollLock();
  return id;
}

export function removeBackHandler(id: number): void {
  const idx = stack.findIndex((item) => item.id === id);
  if (idx !== -1) {
    stack.splice(idx, 1);
  }
  syncBodyScrollLock();
}

/** Pops and invokes the topmost modal/drawer close handler. Returns true if a layer handled it. */
export function popTopBackHandler(): boolean {
  if (stack.length === 0) return false;
  const top = stack.pop()!;
  syncBodyScrollLock();
  top.fn();
  return true;
}

/**
 * Registers a modal/sheet/sub-view on the Android Back LIFO stack while `isOpen` is true.
 * Also locks main-page background scrolling so swiping inside a secondary view NEVER moves the main page.
 */
export function useBackClose(isOpen: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const id = pushBackHandler(() => onCloseRef.current());
    return () => {
      removeBackHandler(id);
    };
  }, [isOpen]);
}

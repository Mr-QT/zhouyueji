import { useEffect, useRef } from 'react';

type BackCloseFn = () => void;

const stack: { id: number; fn: BackCloseFn }[] = [];
let nextId = 1;

export function pushBackHandler(fn: BackCloseFn): number {
  const id = nextId++;
  stack.push({ id, fn });
  return id;
}

export function removeBackHandler(id: number): void {
  const idx = stack.findIndex((item) => item.id === id);
  if (idx !== -1) {
    stack.splice(idx, 1);
  }
}

/** Pops and invokes the topmost modal/drawer close handler. Returns true if a layer handled it. */
export function popTopBackHandler(): boolean {
  if (stack.length === 0) return false;
  const top = stack.pop()!;
  top.fn();
  return true;
}

/**
 * Registers a modal/sheet/sub-view on the Android Back LIFO stack while `isOpen` is true.
 * Pressing system Back / edge-swipe Back closes ONLY the topmost open layer.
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

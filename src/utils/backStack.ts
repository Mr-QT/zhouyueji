import { useEffect, useRef } from 'react';

type BackCloseFn = () => void;
type StackListener = (depth: number) => void;

const stack: { id: number; fn: BackCloseFn }[] = [];
const listeners = new Set<StackListener>();
let nextId = 1;

function notifyListeners(): void {
  const depth = stack.length;
  listeners.forEach((l) => l(depth));
}

export function subscribeBackStackDepth(fn: StackListener): () => void {
  listeners.add(fn);
  fn(stack.length);
  return () => {
    listeners.delete(fn);
  };
}

export function pushBackHandler(fn: BackCloseFn): number {
  const id = nextId++;
  stack.push({ id, fn });
  notifyListeners();
  return id;
}

export function removeBackHandler(id: number): void {
  const idx = stack.findIndex((item) => item.id === id);
  if (idx !== -1) {
    stack.splice(idx, 1);
  }
  notifyListeners();
}

export function popTopBackHandler(): boolean {
  if (stack.length === 0) return false;
  const top = stack.pop()!;
  notifyListeners();
  top.fn();
  return true;
}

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

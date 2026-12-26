import React, { useEffect, useRef, useState } from 'react';

interface Props {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
  scrollLocked?: boolean;
}

/**
 * SmartScroll:
 * Measures the actual bottom edge of the last rendered element inside `inner` against
 * the visible bottom edge of `outer`.
 * - If every card/text fits cleanly inside the viewport (ignoring trailing whitespace/padding),
 *   locks scrolling (`overflow-y-hidden`) so there is ZERO wobble.
 * - The instant any card or text extends even 2px past the visible bottom, unlocks smooth
 *   isolated scrolling (`overflow-y-auto touch-pan-y`).
 * - When `scrollLocked` is true (e.g. during long-press card drag), immediately freezes scrolling.
 */
export const SmartScroll: React.FC<Props> = ({
  children,
  className = '',
  innerClassName = '',
  scrollLocked = false,
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState(false);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const check = () => {
      const outerRect = outer.getBoundingClientRect();
      if (outerRect.height <= 0) return;

      // Measure actual visual bottom of the deepest visible child element
      const lastEl = inner.lastElementChild as HTMLElement | null;
      let contentBottom = inner.getBoundingClientRect().bottom;
      if (lastEl) {
        contentBottom = lastEl.getBoundingClientRect().bottom;
      }

      // Account for current scrollTop if already scrolled down
      const effectiveBottom = contentBottom + outer.scrollTop;
      const needsScroll = effectiveBottom > outerRect.bottom + 2;

      setCanScroll((prev) => {
        if (!needsScroll && outer.scrollTop > 0) {
          outer.scrollTop = 0;
        }
        return prev === needsScroll ? prev : needsScroll;
      });
    };

    const rafId = requestAnimationFrame(check);
    const ro = new ResizeObserver(check);
    ro.observe(outer);
    ro.observe(inner);

    const mo = new MutationObserver(check);
    mo.observe(inner, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  return (
    <div
      ref={outerRef}
      data-smart-scroll="true"
      className={`min-h-0 overscroll-none ${
        scrollLocked
          ? canScroll
            ? 'overflow-y-auto touch-none'
            : 'overflow-y-hidden touch-none'
          : canScroll
          ? 'overflow-y-auto touch-pan-y'
          : 'overflow-y-hidden'
      } ${className}`}
    >
      <div ref={innerRef} className={innerClassName}>
        {children}
      </div>
    </div>
  );
};

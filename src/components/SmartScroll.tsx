import React, { useEffect, useRef, useState } from 'react';

interface Props {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
}

/**
 * SmartScroll:
 * - If content fits inside the visible height, locks scrolling completely (`overflow-y-hidden`)
 *   so short/empty screens have ZERO wobble or scroll.
 * - The moment new items cause content to exceed the container height, automatically enables
 *   smooth isolated scrolling (`overflow-y-auto overscroll-none`).
 */
export const SmartScroll: React.FC<Props> = ({
  children,
  className = '',
  innerClassName = '',
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState(false);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const check = () => {
      const needsScroll = inner.scrollHeight > outer.clientHeight + 2;
      setCanScroll((prev) => (prev === needsScroll ? prev : needsScroll));
    };

    check();
    const ro = new ResizeObserver(check);
    ro.observe(outer);
    ro.observe(inner);

    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={outerRef}
      className={`min-h-0 overscroll-none ${
        canScroll ? 'overflow-y-auto touch-pan-y' : 'overflow-y-hidden'
      } ${className}`}
    >
      <div ref={innerRef} className={innerClassName}>
        {children}
      </div>
    </div>
  );
};

'use client';

import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

/**
 * Accessible hover/focus tooltip, no dependency.
 *
 * - Shows after a short delay on mouse hover, immediately on keyboard
 *   focus of the wrapped element, and hides on leave/blur/Escape.
 * - The wrapped element gets `aria-describedby` pointing at the tooltip
 *   (role="tooltip"), so screen readers announce the explanation.
 * - Colours use the gray palette, which the theme system remaps per
 *   theme, so tooltips follow bright/dark and the colour themes.
 * - Hidden on touch devices (hover: none) so taps/clicks and layout
 *   on mobile are unaffected; the wrapper itself never intercepts
 *   clicks (pointer-events-none on the bubble).
 * - position="right" renders the bubble fixed to the right of the
 *   wrapped element (measured on show), so it escapes overflow
 *   clipping — used by the collapsed sidebar icon rail.
 * - `disabled` suppresses the tooltip entirely (the sidebar sets it
 *   once expanded, when the item labels themselves are visible).
 */
export default function Tooltip({
  label,
  children,
  position = 'top',
  className = '',
  disabled = false,
}: {
  /** Explanation shown in the tooltip. */
  label: string;
  children: ReactNode;
  position?: 'top' | 'bottom' | 'right';
  className?: string;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(
    null
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const id = useId();

  function clearTimer() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }
  function measure() {
    if (position !== 'right' || !rootRef.current) return;
    const rect = rootRef.current.getBoundingClientRect();
    setCoords({ left: rect.right + 10, top: rect.top + rect.height / 2 });
  }
  function showDelayed() {
    if (disabled) return;
    clearTimer();
    timer.current = setTimeout(() => {
      measure();
      setVisible(true);
    }, 350);
  }
  function showNow() {
    if (disabled) return;
    clearTimer();
    measure();
    setVisible(true);
  }
  function hide() {
    clearTimer();
    setVisible(false);
  }

  useEffect(() => clearTimer, []);
  useEffect(() => {
    if (disabled) hide();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  const child = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        'aria-describedby': visible ? id : undefined,
      })
    : children;

  return (
    <span
      ref={rootRef}
      className={`relative inline-flex ${className}`}
      onMouseEnter={showDelayed}
      onMouseLeave={hide}
      onFocus={showNow}
      onBlur={hide}
      onKeyDown={(e) => {
        if (e.key === 'Escape') hide();
      }}
    >
      {child}
      {visible && !disabled && (
        <span
          role="tooltip"
          id={id}
          style={
            position === 'right' && coords
              ? { left: coords.left, top: coords.top }
              : undefined
          }
          className={`pointer-events-none z-[80] w-max max-w-[220px] whitespace-normal rounded-lg bg-gray-900 px-2.5 py-1.5 text-center text-xs font-normal leading-snug text-white shadow-lg dark:bg-gray-100 dark:text-gray-900 [@media(hover:none)]:hidden ${
            position === 'right'
              ? 'fixed -translate-y-1/2'
              : `absolute left-1/2 -translate-x-1/2 ${
                  position === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'
                }`
          }`}
        >
          {label}
        </span>
      )}
    </span>
  );
}

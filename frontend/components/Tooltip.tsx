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
 */
export default function Tooltip({
  label,
  children,
  position = 'top',
  className = '',
}: {
  /** Explanation shown in the tooltip. */
  label: string;
  children: ReactNode;
  position?: 'top' | 'bottom';
  className?: string;
}) {
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useId();

  function clearTimer() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }
  function showDelayed() {
    clearTimer();
    timer.current = setTimeout(() => setVisible(true), 350);
  }
  function showNow() {
    clearTimer();
    setVisible(true);
  }
  function hide() {
    clearTimer();
    setVisible(false);
  }

  useEffect(() => clearTimer, []);

  const child = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        'aria-describedby': visible ? id : undefined,
      })
    : children;

  return (
    <span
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
      {visible && (
        <span
          role="tooltip"
          id={id}
          className={`pointer-events-none absolute left-1/2 z-[60] w-max max-w-[220px] -translate-x-1/2 whitespace-normal rounded-lg bg-gray-900 px-2.5 py-1.5 text-center text-xs font-normal leading-snug text-white shadow-lg dark:bg-gray-100 dark:text-gray-900 [@media(hover:none)]:hidden ${
            position === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          {label}
        </span>
      )}
    </span>
  );
}

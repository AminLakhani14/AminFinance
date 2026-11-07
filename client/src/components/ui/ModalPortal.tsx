/**
 * Mounts a modal at `<body>` instead of where it is rendered.
 *
 * Rendered in place, a dialog lives inside AppShell's content column, which is
 * `relative z-10`, so its own `z-50` only ranks it *within* that column. The
 * mobile bottom nav sits outside the column at `z-30` and therefore painted on
 * top of every bottom sheet, hiding its Cancel / Save / Delete buttons. Any
 * ancestor with `backdrop-blur` (every `Card`) has a second effect: it becomes
 * the containing block for `position: fixed`, so the overlay sizes to the card
 * rather than the viewport. A portal escapes both.
 *
 * Also locks page scroll while open, so a swipe on the sheet doesn't scroll the
 * list behind it. Counted, so a confirm opened over another dialog doesn't
 * unlock the page when it closes.
 */
import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

let openCount = 0;
let previousOverflow = '';

export function ModalPortal({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (openCount === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openCount += 1;
    return () => {
      openCount -= 1;
      if (openCount === 0) document.body.style.overflow = previousOverflow;
    };
  }, []);

  return createPortal(children, document.body);
}

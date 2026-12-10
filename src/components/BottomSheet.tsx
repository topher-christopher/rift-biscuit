import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Pinned at the bottom (thumb zone), e.g. an input row */
  footer?: ReactNode;
  tall?: boolean;
}

/** Thumb-friendly bottom sheet: drag the handle (or tap the backdrop) to dismiss. */
export function BottomSheet({ open, onClose, title, children, footer, tall = false }: Props) {
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => setDrag(0), [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="fade-enter absolute inset-0 bg-ink-950/70" onClick={onClose} />
      <div
        className={`sheet-enter relative flex w-full max-w-lg flex-col rounded-t-4xl border-t border-ink-700 bg-ink-850 shadow-2xl ${
          tall ? 'h-[92dvh]' : 'max-h-[92dvh]'
        }`}
        style={{ transform: drag ? `translateY(${drag}px)` : undefined }}
      >
        <div
          className="flex shrink-0 cursor-grab touch-none justify-center pb-2 pt-3"
          onPointerDown={(e) => {
            start.current = e.clientY;
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => start.current != null && setDrag(Math.max(0, e.clientY - start.current))}
          onPointerUp={() => {
            if (drag > 90) onClose();
            else setDrag(0);
            start.current = null;
          }}
        >
          <span className="h-1.5 w-11 rounded-full bg-ink-600" />
        </div>
        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 ${
            footer ? 'pb-6' : 'pb-[calc(env(safe-area-inset-bottom)+1.5rem)]'
          }`}
        >
          {children}
        </div>
        {footer && <div className="pb-[max(env(safe-area-inset-bottom),12px)] shrink-0 border-t border-ink-700 bg-ink-850 px-4 pt-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

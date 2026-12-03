import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

/** A button whose explanation shows on hover, focus, or tap. */
export function HoverCard({
  card,
  children,
  className,
  label,
  pressed,
  disabled,
  onSelect,
}: {
  card: ReactNode;
  children: ReactNode;
  className: string;
  label: string;
  pressed?: boolean;
  /** Stays focusable so the card can still be read. */
  disabled?: boolean;
  onSelect?: () => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });

  function keepOpen() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen(true);
  }
  function closeSoon() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 160);
  }
  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );
  useLayoutEffect(() => {
    if (!open || !trigger.current || !tooltip.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const box = tooltip.current.getBoundingClientRect();
    const preferredTop =
      anchor.bottom + 8 + box.height <= window.innerHeight - 12
        ? anchor.bottom + 8
        : anchor.top - box.height - 8;
    setPosition({
      left: Math.max(
        12,
        Math.min(anchor.left, window.innerWidth - box.width - 12),
      ),
      top: Math.max(
        12,
        Math.min(preferredTop, window.innerHeight - box.height - 12),
      ),
    });
  }, [open, card]);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent | Event) {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (
        event.target instanceof Node &&
        tooltip.current?.contains(event.target)
      )
        return;
      setOpen(false);
    }
    function outside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !trigger.current?.contains(event.target) &&
        !tooltip.current?.contains(event.target)
      )
        setOpen(false);
    }
    document.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('keydown', dismiss);
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={className}
        aria-label={label}
        aria-describedby={open ? id : undefined}
        aria-pressed={pressed}
        aria-disabled={disabled}
        onMouseEnter={keepOpen}
        onMouseLeave={closeSoon}
        onFocus={keepOpen}
        onBlur={closeSoon}
        onClick={() => {
          keepOpen();
          if (!disabled) onSelect?.();
        }}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div
            ref={tooltip}
            role="tooltip"
            id={id}
            className="hover-card"
            style={position}
            onMouseEnter={keepOpen}
            onMouseLeave={closeSoon}
          >
            {card}
          </div>,
          document.body,
        )}
    </>
  );
}

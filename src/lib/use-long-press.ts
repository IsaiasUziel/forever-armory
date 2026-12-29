import { useEffect, useRef, type PointerEvent } from 'react';

const HOLD_MS = 500;
const DRIFT = 10;

export function useLongPress(onHold: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const fired = useRef(false);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);
  return {
    held: () => {
      const was = fired.current;
      fired.current = false;
      return was;
    },
    pressProps: {
      onPointerDown: ({ pointerType, clientX: x, clientY: y }: PointerEvent) => {
        cancel();
        fired.current = false;
        if (pointerType !== 'touch') return;
        start.current = { x, y };
        timer.current = setTimeout(() => {
          fired.current = true;
          onHold();
        }, HOLD_MS);
      },
      onPointerMove: ({ clientX, clientY }: PointerEvent) => {
        const { x, y } = start.current;
        if (Math.hypot(clientX - x, clientY - y) > DRIFT) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
    },
  };
}

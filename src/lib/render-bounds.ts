import { useEffect, useState } from 'react';

/** Where the character sits in its render, as fractions of the image height. */
export interface RenderBounds {
  top: number;
  bottom: number;
}

const SAMPLE_WIDTH = 160;
const SAMPLE_HEIGHT = 120;
const ALPHA_THRESHOLD = 40;
const known = new Map<string, Promise<RenderBounds | null>>();

// Blizzard renders every race with the same camera, so a tall race fills more
// of the canvas. Reading the opaque rows lets the page scale each one to fit.
function measure(src: string): Promise<RenderBounds | null> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.decoding = 'async';
  image.src = src;
  return image
    .decode()
    .then(() => {
      const canvas = document.createElement('canvas');
      canvas.width = SAMPLE_WIDTH;
      canvas.height = SAMPLE_HEIGHT;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return null;
      context.drawImage(image, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
      const { data } = context.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
      let top = -1;
      let bottom = -1;
      for (let y = 0; y < SAMPLE_HEIGHT; y++) {
        for (let x = 0; x < SAMPLE_WIDTH; x++) {
          if (data[(y * SAMPLE_WIDTH + x) * 4 + 3] > ALPHA_THRESHOLD) {
            if (top < 0) top = y;
            bottom = y;
            break;
          }
        }
      }
      if (top < 0 || bottom <= top) return null;
      return { top: top / SAMPLE_HEIGHT, bottom: (bottom + 1) / SAMPLE_HEIGHT };
    })
    .catch(() => null);
}

/** Measured bounds of a render, or null until known or when unreadable. */
export function useRenderBounds(src: string | undefined): RenderBounds | null {
  const [bounds, setBounds] = useState<{ src: string; value: RenderBounds | null } | null>(
    null,
  );
  useEffect(() => {
    if (!src) return;
    let current = true;
    let pending = known.get(src);
    if (!pending) {
      pending = measure(src);
      known.set(src, pending);
    }
    void pending.then((value) => {
      if (current) setBounds({ src, value });
    });
    return () => {
      current = false;
    };
  }, [src]);
  return bounds && bounds.src === src ? bounds.value : null;
}

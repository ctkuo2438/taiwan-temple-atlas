import { useLayoutEffect, useState, type RefObject } from 'react';

export interface ElementSize {
  width: number;
  height: number;
}

/** Rendered size of an element, kept current with ResizeObserver (measured before first paint). */
export function useElementSize<T extends Element>(ref: RefObject<T | null>): ElementSize {
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const { width, height } = el.getBoundingClientRect();
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}

/**
 * Screen pixels per viewBox unit for an SVG using the default preserveAspectRatio ("meet").
 * Falls back to 1 before the element has been measured.
 */
export function svgPixelsPerUnit(size: ElementSize, viewWidth: number, viewHeight: number): number {
  if (!size.width || !size.height) return 1;
  return Math.min(size.width / viewWidth, size.height / viewHeight);
}

export interface LabelCandidate {
  key: string;
  x: number;
  y: number;
  text: string;
  fontSize: number;
  priority: number;
}

/**
 * Greedy label placement: highest priority first, skipping any label whose box would overlap
 * one already placed. Text width assumes full-width (CJK) glyphs of 1em each.
 */
export function placeLabels<T extends LabelCandidate>(candidates: T[], gap: number): T[] {
  const boxes: [number, number, number, number][] = [];
  const placed: T[] = [];
  for (const c of [...candidates].sort((a, b) => b.priority - a.priority)) {
    const halfW = (c.text.length * c.fontSize) / 2 + gap;
    const halfH = c.fontSize / 2 + gap;
    const box: [number, number, number, number] = [c.x - halfW, c.y - halfH, c.x + halfW, c.y + halfH];
    const overlaps = boxes.some(
      ([x0, y0, x1, y1]) => box[0] < x1 && box[2] > x0 && box[1] < y1 && box[3] > y0,
    );
    if (!overlaps) {
      boxes.push(box);
      placed.push(c);
    }
  }
  return placed;
}

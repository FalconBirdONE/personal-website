import type { PointerEvent } from "react";

const fine = matchMedia("(pointer: fine)");
const reducedMq = matchMedia("(prefers-reduced-motion: reduce)");
const frames = new WeakMap<HTMLElement, number>();

// cursor spotlight (+ a 2.5deg tilt on fine pointers): CSS variables written once per frame
export function spotlight(e: PointerEvent<HTMLElement>) {
  if (reducedMq.matches) return;
  const el = e.currentTarget;
  const { clientX, clientY } = e;
  cancelAnimationFrame(frames.get(el) ?? 0);
  frames.set(
    el,
    requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      const px = (clientX - r.left) / r.width;
      const py = (clientY - r.top) / r.height;
      el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
      el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
      if (fine.matches) {
        el.style.setProperty("--rx", `${((0.5 - py) * 5).toFixed(2)}deg`);
        el.style.setProperty("--ry", `${((px - 0.5) * 5).toFixed(2)}deg`);
      }
    })
  );
}
export function spotlightOut(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  cancelAnimationFrame(frames.get(el) ?? 0);
  el.style.setProperty("--rx", "0deg");
  el.style.setProperty("--ry", "0deg");
}
export const spot = { onPointerMove: spotlight, onPointerLeave: spotlightOut };

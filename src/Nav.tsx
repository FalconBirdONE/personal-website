import { forwardRef, useRef, type PointerEvent } from "react";
import { pages } from "./content";

// site nav: plain links (each page is its own route, a full load). The current page is marked by colour only.
// Dock variant: a glass lens slides under the hovered link (Apple-style), the link under it magnified.
const Nav = forwardRef<HTMLElement, { current?: string; className?: string }>(({ current, className = "" }, ref) => {
  const lens = useRef<HTMLSpanElement>(null);
  const move = (e: PointerEvent<HTMLAnchorElement>) => {
    const a = e.currentTarget, l = lens.current;
    if (!l) return;
    l.style.setProperty("--lx", `${a.offsetLeft}px`);
    l.style.setProperty("--lw", `${a.offsetWidth}px`);
    l.classList.add("on");
  };
  return (
    <nav ref={ref} className={"nav " + className} aria-label="Site" onPointerLeave={() => lens.current?.classList.remove("on")}>
      <span ref={lens} className="nav-lens" aria-hidden="true" />
      <ul>
        {pages.map((p) => (
          <li key={p.slug}>
            <a className="mono" href={`/${p.slug}`} aria-current={p.slug === current ? "page" : undefined} onPointerEnter={move} onFocus={(e) => move(e as unknown as PointerEvent<HTMLAnchorElement>)}>
              {p.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
});
export default Nav;

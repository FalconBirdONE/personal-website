import { useEffect, useRef, useState } from "react";
import { profile } from "./content";
import Nav from "./Nav";
import { resetView, ui } from "./ui";
import "./hud.css";

export default function Hud() {
  // scroll hint: shown on the landing, gone once the visitor has started scrolling
  const [scrolled, setScrolled] = useState(() => scrollY > 40);
  useEffect(() => {
    const on = () => {
      setScrolled(scrollY > 40);
      // past the burst's midpoint: About is coming (about.css hands it the pointer, shows the title scrim)
      document.documentElement.toggleAttribute("data-past", scrollY > innerHeight * 1.4);
    };
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  const search = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const nav = useRef<HTMLElement>(null);
  const dock = useRef<HTMLElement>(null);
  const dockSearch = useRef<HTMLButtonElement>(null);
  // collapsed search icon (or ⌘K while collapsed): scroll home, which re-expands the bar, then focus it
  const openSearch = () => {
    if (ui.rise > 0.01) {
      scrollTo({ top: 0, behavior: "smooth" });
      const wait = () => (ui.rise > 0.01 ? requestAnimationFrame(wait) : search.current?.focus());
      requestAnimationFrame(wait);
    } else search.current?.focus();
  };
  // ⌘K / Ctrl+K focuses search
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      }
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, []);
  // the bar collapses into the corner icon in step with the name rising into the title bar: one progress, ui.rise
  // the nav, on the same progress: it gathers into a dot (s), the dot drops to the bottom (t), and opens into the
  // glass dock as About scrolls in (q, its own smoothed scroll progress)
  useEffect(() => {
    let raf = 0, last = "", q = 0;
    const c01 = (x: number) => Math.min(1, Math.max(0, x));
    const ease = (x: number) => x * x * (3 - 2 * x);
    const measure = () => {
      const ul = dock.current?.querySelector("ul");
      if (!ul) return;
      // the dock and the search circle (52px + 10px gap) are centred together as one group
      const root = document.documentElement.style;
      root.setProperty("--dw", `${Math.min(ul.scrollWidth + 12, innerWidth - 32 - 62)}px`);
      root.setProperty("--dx", "-31px");
    };
    measure();
    document.fonts?.ready.then(measure);
    addEventListener("resize", measure);
    const tick = () => {
      const p = Math.round(ui.rise * 1000) / 1000;
      // ponytail: 1.15..1.6 screens = About's top coming up the screen (PointBust's 250vh wrapper)
      q += (ease(c01((scrollY / innerHeight - 1.15) / 0.45)) - q) * 0.12;
      if (Math.abs(q - Math.round(q)) < 0.001) q = Math.round(q);
      const s = c01(p * 1.8), t = ease(c01((p - 0.4) / 0.6));
      const key = `${p}|${q.toFixed(3)}`;
      if (key !== last && form.current && dock.current) {
        last = key;
        form.current.style.setProperty("--s", String(s));
        const collapsed = s > 0.7;
        form.current.classList.toggle("collapsed", collapsed);
        if (collapsed && document.activeElement === search.current) search.current?.blur();
        nav.current?.style.setProperty("--s", String(s));
        nav.current?.classList.toggle("gone", s > 0.7);
        const d = dock.current.style;
        d.setProperty("--t", String(t));
        d.setProperty("--q", q.toFixed(3));
        d.setProperty("--o", String(c01((s - 0.5) / 0.3))); // the dot fades in as the nav finishes gathering
        dock.current.classList.toggle("open", q > 0.9);
        const b = dockSearch.current!;
        for (const k of ["--t", "--q", "--o"]) b.style.setProperty(k, d.getPropertyValue(k));
        b.classList.toggle("open", q > 0.9);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", measure);
      document.documentElement.style.removeProperty("--dw");
      document.documentElement.style.removeProperty("--dx");
    };
  }, []);
  return (
    <div className="hud">
      <div className={"scroll-hint" + (scrolled ? " gone" : "")} aria-hidden="true">
        <span className="edge l" />
        <span className="edge r" />
      </div>
      {/* the name ring (canvas) shows the name; this is the page heading for screen readers */}
      <h1 className="sr-only">
        {profile.first} {profile.last}
      </h1>
      {/* ponytail: design only; wire onSubmit to real search once the site has content */}
      <form ref={form} className="search" role="search" onSubmit={(e) => e.preventDefault()}>
        {/* focus line: drawn as an SVG stroke (dash offset), so it travels the outline at an even speed */}
        <svg className="search-ring" aria-hidden="true">
          <rect width="100%" height="100%" rx="21" pathLength="1" />
        </svg>
        <span className="search-dot" aria-hidden="true" />
        <input ref={search} type="search" className="mono" placeholder="Search" aria-label="Search the site" />
        <kbd className="mono" aria-hidden="true">⌘K</kbd>
      </form>
      {/* landing nav under the search bar; on scroll it gathers into the dock dot, which opens at the bottom */}
      <Nav ref={nav} className="nav-landing" />
      <Nav ref={dock} className="dock" />
      <button ref={dockSearch} type="button" className="dock-search" aria-label="Search" onClick={openSearch}>
        <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M10.4 10.4 14 14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      </button>
      <button className="reset mono" onClick={resetView}>
        Reset view
      </button>
    </div>
  );
}

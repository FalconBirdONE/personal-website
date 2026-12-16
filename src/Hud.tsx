import { useEffect, useRef, useState } from "react";
import { profile } from "./content";
import { resetView, ui } from "./ui";
import "./hud.css";

export default function Hud() {
  // scroll hint: shown on the landing, gone once the visitor has started scrolling
  const [scrolled, setScrolled] = useState(() => scrollY > 40);
  useEffect(() => {
    const on = () => setScrolled(scrollY > 40);
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  const search = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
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
  useEffect(() => {
    let raf = 0, last = -1;
    const tick = () => {
      const p = Math.round(ui.rise * 1000) / 1000;
      if (p !== last && form.current) {
        last = p;
        form.current.style.setProperty("--p", String(p));
        const collapsed = p > 0.5;
        form.current.classList.toggle("collapsed", collapsed);
        if (collapsed && document.activeElement === search.current) search.current?.blur();
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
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
        <button type="button" className="search-icon" aria-label="Search" onClick={openSearch}>
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
            <path d="M10.4 10.4 14 14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </button>
      </form>
      <button className="reset mono" onClick={resetView}>
        Reset view
      </button>
    </div>
  );
}

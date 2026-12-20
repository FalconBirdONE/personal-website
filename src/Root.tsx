import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { pages } from "./content";
import Page from "./Page";

// one route per sub-page; anything else is the landing. The landing (three.js) loads only when first needed.
// Internal links are taken over client-side so every switch plays the same transition, in the dock's language: a
// dot at the clicked link swells into liquid glass over the whole screen, the page dissolves into the frost and
// swaps underneath, then the glass draws back into a dot at the bottom and the new page comes clear.
const App = lazy(() => import("./App"));
const pageFor = (path: string) => pages.find((p) => p.slug === path.replace(/^\/+|\/+$/g, ""));
const reducedMq = matchMedia("(prefers-reduced-motion: reduce)");

export default function Root() {
  const [path, setPath] = useState(location.pathname);
  const wipe = useRef<HTMLDivElement>(null);
  const reveal = useRef(false);
  const view = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let busy = false;
    const go = (to: string, x: number, y: number, push: boolean) => {
      if (busy) return;
      const swap = () => {
        if (push) history.pushState(null, "", to);
        scrollTo(0, 0);
        reveal.current = true;
        setPath(to);
      };
      if (reducedMq.matches) return swap();
      busy = true;
      // a dot at the link swells into a full-screen sheet of glass (pill first, like the dock opening), frosting the
      // page, while the old page fades out beneath it. The swap happens only once it is fully gone: nothing pops.
      gsap.set(wipe.current, { autoAlpha: 1, left: x - 4, top: y - 4, width: 8, height: 8, borderRadius: 999, "--q": 0, "--b": 0 });
      gsap
        .timeline({ onComplete: () => { busy = false; swap(); } })
        .to(wipe.current, {
          left: 0, top: 0, width: innerWidth, height: innerHeight, borderRadius: 0, "--q": 1, "--b": 40,
          duration: 0.45, ease: "power3.inOut",
        }, 0)
        .to(view.current, { opacity: 0, duration: 0.3, ease: "power2.in" }, 0.15);
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest("a");
      if (!a || a.target || a.origin !== location.origin || a.hasAttribute("download") || a.hash) return;
      e.preventDefault();
      if (a.pathname === location.pathname) return;
      const r = a.getBoundingClientRect();
      go(a.pathname, r.left + r.width / 2, r.top + r.height / 2, true);
    };
    const onPop = () => go(location.pathname, innerWidth / 2, innerHeight / 2, false);
    document.addEventListener("click", onClick);
    addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick);
      removeEventListener("popstate", onPop);
    };
  }, []);

  const page = pageFor(path);
  // layout effect: the new page is hidden before its first paint, then fades in, element by element, while the glass
  // simply clears where it is (frost thins, then it fades)
  useLayoutEffect(() => {
    if (!page) document.title = "Shardul Shinde";
    if (!reveal.current) return;
    reveal.current = false;
    const v = view.current!;
    const parts = v.querySelectorAll(".page-bar, .page > h1, .page-blurb, .entry, .entries-empty, .page-more, .page-foot, .dock");
    gsap.set(parts.length ? parts : v, { opacity: 0 });
    gsap
      .timeline({ delay: 0.05 })
      .to(wipe.current, { "--b": 0, duration: 0.45, ease: "power2.inOut" }, 0)
      .to(wipe.current, { autoAlpha: 0, duration: 0.3, ease: "power1.out" }, 0.2)
      .to(parts.length ? parts : v, { opacity: 1, duration: 0.4, ease: "power2.out", stagger: 0.03, clearProps: "opacity" }, 0.1);
  }, [path, page]);

  return (
    <>
      <div ref={view} key={path}>
        {page ? <Page page={page} /> : <Suspense><App /></Suspense>}
      </div>
      <div ref={wipe} className="wipe" aria-hidden="true" />
    </>
  );
}

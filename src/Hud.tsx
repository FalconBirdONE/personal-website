import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent } from "react";
import gsap from "gsap";
import { about, contact, profile, sections, skills, work, type SectionId } from "./content";
import { resetView, ui } from "./ui";
import Work from "./Work";
import { spot } from "./spotlight";
import "./hud.css";

// one easing family: large moves are symmetric ease-in-out (cubic-bezier(0.65, 0, 0.35, 1) ≈ power3.inOut)
const EASE = "power3.inOut";
const DIRS: Record<SectionId, [number, number]> = { work: [0, 1], about: [1, 0], skills: [0, -1], contact: [-1, 0] };
// the left label opens a left card (the bust re-forms on the right, looking at it)
const LEFT: SectionId[] = ["contact"];
// opening: the name ring rises over the face first; the dissolve and the card start as it passes the eyes
const RING_LEAD = 0.6; // s (= EYES * RING_DUR: Ring.tsx)
const RING_DUR = 1.5; // s, base ring -> straight line at the top (Ring.tsx maps the phases)
const fromHash = () => sections.find((s) => "#" + s.id === location.hash)?.id ?? null;
const reducedMq = matchMedia("(prefers-reduced-motion: reduce)");
// dev-only timeline scrubber (?debug=timeline); import.meta.env.DEV is false in production builds, so it's dropped
const DEBUG = import.meta.env.DEV && new URLSearchParams(location.search).get("debug") === "timeline";
// placeholder links are "#": don't let them navigate (that would also close the panel via the hash)
const guard = (href: string) => (e: MouseEvent) => {
  if (href === "#") e.preventDefault();
};

function Section({ id }: { id: SectionId }) {
  const [copied, setCopied] = useState(false);
  if (id === "work") return <Work />;
  if (id === "about")
    return (
      <>
        {about.paragraphs.map((p, i) => (
          <p key={i} className="prose reveal">
            {p}
          </p>
        ))}
        <dl className="facts reveal">
          {about.facts.map((f) => (
            <div key={f.label} className="card fact">
              <dt className="meta">{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  if (id === "skills")
    return (
      <div className="tiles">
        {skills.map((g) => (
          <div key={g.group} className="card tile reveal">
            <h3 className="meta">{g.group}</h3>
            <span className="tags">
              {g.items.map((t, j) => (
                <span key={j} className="tag">
                  {t}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
    );
  return (
    <div className="rows">
      <div className="card row reveal">
        <span className="meta">Email</span>
        <a className="email" href={"mailto:" + contact.email}>
          {contact.email}
        </a>
        <button
          className="chip mono"
          onClick={() =>
            navigator.clipboard.writeText(contact.email).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            })
          }
        >
          {copied ? "Copied" : "Copy email"}
        </button>
        <span className="sr-only" role="status">
          {copied ? "Email copied to clipboard" : ""}
        </span>
      </div>
      {contact.links.map((l) => (
        <a key={l.label} className="card row link-row reveal" href={l.href} onClick={guard(l.href)} target="_blank" rel="noreferrer" {...spot}>
          <span className="meta">{l.label}</span>
          <span className="row-arrow" aria-hidden="true">
            ↗
          </span>
        </a>
      ))}
    </div>
  );
}

function TimelineDebug({ get }: { get: () => gsap.core.Timeline | null }) {
  const [v, setV] = useState(0);
  const t = get();
  return (
    <div className="debug mono">
      <input
        type="range"
        min={0}
        max={1}
        step={0.001}
        value={v}
        aria-label="Scrub timeline"
        onChange={(e) => {
          const p = +e.target.value;
          setV(p);
          get()?.pause().progress(p);
        }}
      />
      <span>{t ? `${Math.round(t.progress() * t.duration() * 1000)} / ${Math.round(t.duration() * 1000)} ms` : "no timeline"}</span>
      <button className="chip mono" onClick={() => get()?.play()}>
        Play
      </button>
    </div>
  );
}

export default function Hud() {
  const [active, setActive] = useState<SectionId | null>(fromHash);
  const [closing, setClosing] = useState<SectionId | null>(null); // panel stays mounted while it animates out
  const [leaving, setLeaving] = useState<SectionId | null>(null); // previous tab, cross-fading out
  const [prev, setPrev] = useState(active);
  const [from, setFrom] = useState(active); // label the panel was opened from: picks its side and where it expands from
  if (prev !== active) {
    setPrev(active);
    setClosing(active ? null : prev);
    setLeaving(active && prev ? prev : null);
    if (active && !prev) setFrom(active);
  }
  const shown = active ?? closing;
  const isOpen = active !== null;
  const panel = useRef<HTMLElement>(null);
  const nav = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const nodes = useRef<Partial<Record<SectionId, HTMLButtonElement | null>>>({});
  const tabs = useRef<Partial<Record<SectionId, HTMLButtonElement | null>>>({});
  const tl = useRef<gsap.core.Timeline | null>(null);
  const go = useRef<(next: SectionId | null, push: boolean) => void>(() => {});

  // every route change goes through here
  useEffect(() => {
    go.current = (next, push) => {
      if (next === active) return;
      if (push) history.pushState(null, "", next ? "#" + next : location.pathname + location.search);
      setActive(next);
    };
  });
  const open = (id: SectionId) => go.current(id, true);
  const close = () => go.current(null, true);

  // hash is the source of truth: back/forward and direct links work
  useEffect(() => {
    const sync = () => go.current(fromHash(), false);
    addEventListener("popstate", sync);
    addEventListener("hashchange", sync);
    if (DEBUG) Object.assign(window, { __ui: ui, __tl: () => tl.current });
    return () => {
      removeEventListener("popstate", sync);
      removeEventListener("hashchange", sync);
    };
  }, []);

  useEffect(() => {
    ui.open = isOpen;
    document.documentElement.style.overflow = isOpen ? "hidden" : "";
    if (isOpen) scrollTo(0, 0); // labels live on the first screen; also cancels the scroll burst
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") go.current(null, true);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [isOpen]);

  // ── master timeline: the bust leads, everything else is placed relative to it ──────────────────────
  // Rebuilt from live values on every open/close, so an interruption continues from the current state.
  // Durations are compressed by the remaining bust travel, keeping every element in proportion.
  useLayoutEffect(() => {
    const panelEl = panel.current;
    const navEl = nav.current!;
    if (!isOpen && !panelEl) return; // first render on the landing: nothing to animate
    tl.current?.kill();
    panelEl?.classList.remove("growing");
    ui.side = from && LEFT.includes(from) ? -1 : 1; // a left label opens a left card; the bust re-forms on the other side
    // the card grows out of its label: a clip rect around the label (clamped into the card) <-> the full card
    const fromClip = () => {
      const n = (shown && nodes.current[shown]?.getBoundingClientRect()) || null;
      const p = panelEl!.getBoundingClientRect();
      if (!n) return "inset(50% 50% 50% 50% round 12px)";
      const c = (v: number, m: number) => Math.min(m, Math.max(0, v));
      return `inset(${c(n.top - p.top, p.height)}px ${c(p.right - n.right, p.width)}px ${c(p.bottom - n.bottom, p.height)}px ${c(n.left - p.left, p.width)}px round 12px)`;
    };
    const FULL = "inset(0px 0px 0px 0px round 22px)";
    // The card's glass box is a separate element that is animated between the label's rect and the card's rect,
    // so the card can start where the label is, even outside its own bounds (a clip could not). Box only: no content stretches.
    const boxEl = box.current!;
    const rectOf = (r: DOMRect) => ({ left: r.left, top: r.top, width: r.width, height: r.height });
    const radius = (el: HTMLElement) => {
      const c = getComputedStyle(el);
      return [c.borderTopLeftRadius, c.borderTopRightRadius, c.borderBottomRightRadius, c.borderBottomLeftRadius].join(" ");
    };
    gsap.set(boxEl, { opacity: 0 });
    // The card title IS the label word, enlarged: one element, one font, so every state between is a pure
    // uniform scale + move. This returns the transform that puts the (untransformed) title exactly over the label's word.
    const fly = (node: HTMLElement, title: HTMLElement) => {
      const w = node.querySelector(".word")!.getBoundingClientRect();
      const tw = title.querySelector(".word")!.getBoundingClientRect();
      const tr = title.getBoundingClientRect();
      const sc = parseFloat(getComputedStyle(node.querySelector(".word")!).fontSize) / parseFloat(getComputedStyle(title).fontSize);
      const cx = tw.left + tw.width / 2, cy = tw.top + tw.height / 2;
      return { x: w.left + w.width / 2 - tr.left - (cx - tr.left) * sc, y: w.top + w.height / 2 - tr.top - (cy - tr.top) * sc, scale: sc, transformOrigin: "0 0" };
    };
    const t = gsap.timeline({ defaults: { overwrite: "auto" } });
    const nodeEls = navEl.querySelectorAll<HTMLElement>(".node");
    // open/close with the label: the title never fades, it flies between its card spot and the label's word
    const fresh = !!panelEl && (!isOpen || gsap.getProperty(panelEl, "opacity") === 0);
    const pk = !reducedMq.matches && fresh && shown ? nodes.current[shown] : null;
    const title = pk && panelEl ? panelEl.querySelector<HTMLElement>(".tabpane.in .title") : null;
    const reveals = panelEl ? Array.from(panelEl.querySelectorAll(".tabpane.in .reveal")).filter((e) => !(isOpen && title && e === title)) : [];
    if (!isOpen) {
      // interrupted open: labels go back exactly where CSS has them
      nodeEls.forEach((n) => n.classList.remove("picked"));
      navEl.classList.remove("lift");
      gsap.set(nodeEls, { clearProps: "opacity,backgroundColor" });
      gsap.set(navEl.querySelectorAll(".word,.teaser"), { clearProps: "opacity" });
    }
    const outer = t; // the open branch below nests its own `t` inside this one
    if (reducedMq.matches) {
      // no movement: bust offset set while invisible (shader cross-fades it), UI fades over 200ms
      t.to(ui, { morph: isOpen ? 1 : 0, duration: 0.2, ease: "none" }, 0);
      t.to(navEl, { autoAlpha: isOpen ? 0 : 1, duration: 0.2, ease: "none" }, 0);
      t.set(ui, { ring: isOpen ? 1 : 0 }, 0.1); // no travel: the ring is simply there or not
      if (panelEl) {
        t.set(panelEl, { clipPath: "none" }, 0).to(panelEl, { opacity: isOpen ? 1 : 0, duration: 0.2, ease: "none" }, 0);
        t.set(reveals, { y: 0, opacity: 1 }, 0);
      }
    } else if (isOpen) {
      // the ring goes first (on the outer timeline); everything else runs on an inner timeline that starts as the
      // ring passes the eyes, so the dissolve and the card keep their own relative timing, just shifted by the lead
      outer.to(ui, { ring: 1, duration: RING_DUR * (1 - ui.ring), ease: "none" }, 0);
      const t = gsap.timeline({ defaults: { overwrite: "auto" } });
      outer.add(t, ui.morph > 0 ? 0 : RING_LEAD); // an interrupted close resumes without the lead
      t.to(ui, { morph: 1, duration: 1.8, ease: "none" }, 0); // linear: PointBust eases each particle layer itself
      if (pk && title) {
        gsap.set(title, { opacity: 1, y: 0 });
        const f = fly(pk, title);
        pk.classList.add("picked");
        navEl.classList.add("lift");
        // the label word hands over to the title at t=0 (identical glyphs, same place); the rest of the label fades
        gsap.set(pk.querySelector(".word"), { opacity: 0 });
        const nr = pk.getBoundingClientRect(), pr = panelEl!.getBoundingClientRect(), pRadius = radius(panelEl!);
        panelEl!.classList.add("growing"); // card's own glass hidden: the box element stands in until it arrives
        gsap.set(panelEl!, { opacity: 1, clipPath: "none" });
        gsap.set(boxEl, { ...rectOf(nr), opacity: 1, borderRadius: "10px 10px 10px 10px" });
        t.to(boxEl, { ...rectOf(pr), borderRadius: pRadius, duration: 0.9, ease: EASE }, 0.2);
        t.call(() => {
          panelEl!.classList.remove("growing");
          gsap.set(boxEl, { opacity: 0 });
        }, undefined, 1.1);
        t.to(nodeEls, { opacity: 0, duration: 0.4, ease: "power2.inOut" }, 0).set(pk, { opacity: 1 }, 0);
        t.to(pk, { backgroundColor: "rgba(5,5,5,0)", duration: 0.3, ease: "power2.inOut" }, 0);
        t.to(pk.querySelectorAll(".teaser"), { opacity: 0, duration: 0.3, ease: "power2.inOut" }, 0);
        // box and title share start, duration and curve, so the title stays inside the growing box throughout
        t.fromTo(title, f, { x: 0, y: 0, scale: 1, duration: 0.9, ease: EASE, immediateRender: true }, 0.2);
        t.fromTo(title.querySelector(".count"), { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power2.out" }, 0.95);
        t.fromTo(panelEl!.querySelector(".panel-head"), { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "power2.out" }, 0.6);
        t.set(navEl, { autoAlpha: 0 }, 1.12);
      } else {
        t.to(navEl, { autoAlpha: 0, duration: 0.45, ease: "power2.inOut" }, 0);
        if (gsap.getProperty(panelEl!, "opacity") === 0) t.set(panelEl, { clipPath: fromClip() }, 0);
        t.to(panelEl, { opacity: 1, duration: 0.25, ease: "power2.out" }, 0.2);
      }
      if (!(pk && title)) t.to(panelEl, { clipPath: FULL, duration: 0.9, ease: EASE }, 0.2);
      t.to(reveals, { y: 0, opacity: 1, duration: 0.6, ease: "power3.out", stagger: 0.07 }, 0.75);
      t.timeScale(1 / Math.max(0.4, 1 - ui.morph));
    } else {
      t.to(ui, { morph: 0, duration: 1.8, ease: "none" }, 0);
      // the line curls back into the ring and comes down over the re-forming face, settling as the bust lands
      t.to(ui, { ring: 0, duration: RING_DUR * ui.ring, ease: "none" }, 1.8 - RING_DUR + RING_LEAD);
      if (panelEl) {
        const closeTitle = pk && panelEl.querySelector<HTMLElement>(".tabpane.in .title");
        const fading = Array.from(panelEl.querySelectorAll(".reveal")).filter((e) => e !== closeTitle);
        if (closeTitle) {
          // box shrinks onto the label while the title shrinks onto its word (never fading); the word is already underneath
          panelEl.classList.add("growing");
          gsap.set(panelEl, { clipPath: "none" });
          gsap.set(boxEl, { ...rectOf(panelEl.getBoundingClientRect()), opacity: 1, borderRadius: radius(panelEl) });
          gsap.set(closeTitle, { clearProps: "transform", opacity: 1 });
          t.to([...fading, panelEl.querySelector(".panel-head")], { opacity: 0, duration: 0.2, ease: "power2.inOut" }, 0);
          t.to(boxEl, { ...rectOf(pk.getBoundingClientRect()), borderRadius: "10px 10px 10px 10px", duration: 0.6, ease: EASE }, 0.1);
          t.to(closeTitle, { ...fly(pk, closeTitle), duration: 0.6, ease: EASE }, 0.1);
          t.to(panelEl, { opacity: 0, duration: 0.1, ease: "none" }, 0.7);
          t.to(boxEl, { opacity: 0, duration: 0.1, ease: "none" }, 0.7);
        } else {
          t.to(fading, { opacity: 0, duration: 0.3, ease: "power2.inOut" }, 0.15);
          t.to(panelEl, { clipPath: fromClip(), duration: 0.6, ease: EASE }, 0.1); // folds back into its label
          t.to(panelEl, { opacity: 0, duration: 0.2, ease: "power2.in" }, 0.5); // gone by 0.7s
        }
      }
      t.set(navEl, { visibility: "visible" }, 0); // focusable again right away (still transparent)
      t.to(navEl, { opacity: 1, duration: pk ? 0.25 : 0.45, ease: "power2.inOut" }, pk ? 0.4 : 0.77); // ~70% of the bust move
      // the other labels wait until the name line has come down off the top (WORK sits right under it)
      t.fromTo(Array.from(nodeEls).filter((n) => n !== pk), { opacity: 0 }, { opacity: 1, duration: 0.45, ease: "power2.inOut" }, 1.6);
      t.timeScale(1 / Math.max(0.4, ui.morph));
    }
    if (!isOpen) t.eventCallback("onComplete", () => setClosing(null));
    tl.current = t;
    // focus: into the panel on open, back to the label on close
    if (isOpen) panelEl?.focus({ preventScroll: true });
    else if (closing) nodes.current[closing]?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs only when the open state flips
  }, [isOpen]);

  // tab switch: cross-fade only the content inside the panel; the shell doesn't move
  useLayoutEffect(() => {
    const panelEl = panel.current;
    if (!leaving || !panelEl) return;
    const out = panelEl.querySelector(".tabpane.out");
    const inn = panelEl.querySelectorAll(".tabpane.in .reveal");
    const rm = reducedMq.matches;
    if (out) gsap.to(out, { opacity: 0, duration: rm ? 0.2 : 0.35, ease: "power2.inOut", overwrite: "auto", onComplete: () => setLeaving(null) });
    gsap.set(inn, { y: 0 });
    gsap.to(inn, { opacity: 1, duration: rm ? 0.2 : 0.45, delay: rm ? 0 : 0.1, ease: "power2.inOut", overwrite: "auto" });
  }, [leaving, shown]);

  const lean = (id: SectionId | null) => {
    const [x, y] = id && !isOpen ? DIRS[id] : [0, 0];
    ui.focus.set(x, y);
  };
  // tablist keyboard pattern: arrows move between tabs
  const onTabKey = (e: ReactKeyboardEvent) => {
    const i = sections.findIndex((s) => s.id === active);
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d || i < 0) return;
    const next = sections[(i + d + sections.length) % sections.length].id;
    open(next);
    tabs.current[next]?.focus();
  };
  const current = sections.find((s) => s.id === shown);
  const activeIndex = sections.findIndex((s) => s.id === shown);
  const heading = (id: SectionId, withId: boolean) => (
    <div className="titlebar">
      <h2 className="title reveal" id={withId ? "panel-title" : undefined}>
        <span className="word">{sections.find((s) => s.id === id)!.label}</span>
        {id === "work" && <span className="count mono">({String(work.length).padStart(2, "0")})</span>}
      </h2>
      <span className="rule reveal" aria-hidden="true" />
    </div>
  );

  return (
    <div className={"hud" + (shown ? " open" : "")}>
      {/* the name ring (canvas) shows the name; this is the page heading for screen readers */}
      <h1 className="sr-only">
        {profile.first} {profile.last}
      </h1>

      <div ref={box} className="morph-box" aria-hidden="true" />

      <button className="reset mono" onClick={resetView}>
        Reset view
      </button>

      <nav ref={nav} className="nav" aria-label="Sections" aria-hidden={isOpen || undefined}>
        {sections.map((s) => (
          <button
            key={s.id}
            ref={(b) => {
              nodes.current[s.id] = b;
            }}
            className={"node node-" + s.id}
            tabIndex={isOpen ? -1 : 0}
            onClick={() => open(s.id)}
            onPointerEnter={() => lean(s.id)}
            onPointerLeave={() => lean(null)}
            onFocus={() => lean(s.id)}
            onBlur={() => lean(null)}
          >
            <span className="label mono">
              <span className="word">{s.label}</span>
            </span>
            <span className="teaser">{s.teaser}</span>
          </button>
        ))}
      </nav>

      {current && (
        <section className={"panel" + (from && LEFT.includes(from) ? " left" : "")} ref={panel} tabIndex={-1} aria-labelledby="panel-title">
          <div className="panel-head">
            <div className="pills" role="tablist" aria-label="Sections" onKeyDown={onTabKey}>
              <span className="pill-ind" style={{ transform: `translateX(${activeIndex * 100}%)` }} aria-hidden="true" />
              {sections.map((s) => (
                <button
                  key={s.id}
                  ref={(b) => {
                    tabs.current[s.id] = b;
                  }}
                  id={"tab-" + s.id}
                  role="tab"
                  className="pill mono"
                  aria-selected={s.id === shown}
                  aria-controls="tabpanel"
                  tabIndex={s.id === shown ? 0 : -1}
                  onClick={() => open(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <button className="close" aria-label="Close panel" onClick={close}>
              <span aria-hidden="true">×</span>
            </button>
          </div>
          <div className="panel-body">
            {leaving && leaving !== current.id && (
              <div className="tabpane out" key={"out-" + leaving} aria-hidden="true" inert>
                {heading(leaving, false)}
                <Section id={leaving} />
              </div>
            )}
            <div className="tabpane in" key={current.id} id="tabpanel" role="tabpanel" aria-labelledby={"tab-" + current.id}>
              {heading(current.id, true)}
              <Section id={current.id} />
            </div>
          </div>
        </section>
      )}

      {DEBUG && <TimelineDebug get={() => tl.current} />}
    </div>
  );
}

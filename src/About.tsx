import { useEffect, useState, type PointerEvent } from "react";
import { about, profile } from "./content";
import "./about.css";

const SLIDE_MS = 5000;
const HUES = ["#7cb8ff", "#a78bfa"]; // placeholder glow per slide
const reducedMq = matchMedia("(prefers-reduced-motion: reduce)");

// left: an auto-advancing slideshow in a glass frame. Crossfade + a slow push-in per slide, story-style progress
// bars on top; pauses on hover. A photo that is missing falls back to a dotted glass placeholder with its caption.
function Slideshow() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [missing, setMissing] = useState<Record<number, boolean>>({});
  const n = about.slides.length;
  useEffect(() => {
    if (paused || reducedMq.matches) return;
    const t = setTimeout(() => setI((x) => (x + 1) % n), SLIDE_MS);
    return () => clearTimeout(t);
  }, [i, paused, n]);
  return (
    <figure
      className={"slides" + (paused ? " paused" : "")}
      style={{ ["--slide-ms" as string]: `${SLIDE_MS}ms` }}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="Photos of me and my work"
    >
      {about.slides.map((s, k) => (
        <div key={s.src} className={"slide" + (k === i ? " on" : "")} aria-hidden={k !== i} style={{ ["--h" as string]: HUES[k % HUES.length] }}>
          {missing[k] ? (
            <div className="slide-empty" />
          ) : (
            <img src={s.src} alt={s.caption} loading={k ? "lazy" : "eager"} onError={() => setMissing((m) => ({ ...m, [k]: true }))} />
          )}
        </div>
      ))}
      <div className="slides-bars" aria-hidden="true">
        {about.slides.map((s, k) => (
          // key on i restarts the active bar's fill each slide
          <span key={s.src + (k === i ? i : "")} className={k < i ? "done" : k === i ? "now" : ""} />
        ))}
      </div>
      <figcaption className="slides-cap mono" aria-live="polite">
        {about.slides[i].caption}
      </figcaption>
    </figure>
  );
}

// a soft light follows the cursor across the tiles (one handler for the grid)
const spot = (e: PointerEvent<HTMLDivElement>) => {
  const t = (e.target as Element).closest<HTMLElement>(".tile");
  if (!t) return;
  const r = t.getBoundingClientRect();
  t.style.setProperty("--mx", `${e.clientX - r.left}px`);
  t.style.setProperty("--my", `${e.clientY - r.top}px`);
};

export default function About() {
  return (
    <section id="about" className="about" aria-labelledby="about-title">
      <div className="about-inner">
        <Slideshow />

        <div className="bento" onPointerMove={spot}>
          <div className="tile tile-intro">
            <p className="tile-label mono">
              <span className="pulse" aria-hidden="true" />
              {about.role}
            </p>
            <h2 id="about-title">
              {about.lede.split(about.ledeHi)[0]}
              <span className="grad">{about.ledeHi}</span>
              {about.lede.split(about.ledeHi)[1]}
            </h2>
            <p className="dim">{about.bio}</p>
          </div>

          {about.focus.map((f) => (
            <div key={f.title} className="tile tile-focus">
              <h3>{f.title}</h3>
              <p className="dim">{f.text}</p>
            </div>
          ))}

          <div className="tile tile-now">
            <p className="tile-label mono">Now</p>
            <p>{about.now}</p>
          </div>

          <dl className="tile tile-facts">
            {about.facts.map(([k, v]) => (
              <div key={k}>
                <dt className="meta">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>

          <div className="tile tile-stack">
            <p className="tile-label mono">Stack</p>
            {/* two rows drifting in opposite directions; each row is doubled for a seamless loop */}
            {[0, 1].map((row) => (
              <div key={row} className={"marquee" + (row ? " rev" : "")} aria-hidden={row === 1}>
                <ul>
                  {[...about.stack, ...about.stack].map((t, k) => (
                    <li key={k} aria-hidden={k >= about.stack.length}>{t}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <ul className="tile tile-links">
            {about.links.map((l) => (
              <li key={l.label}>
                <a className="mono" href={l.href}>
                  {l.label} <span aria-hidden="true">↗</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <footer className="about-foot meta">
        © {new Date().getFullYear()} {profile.first} {profile.last}
      </footer>
    </section>
  );
}

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import gsap from "gsap";
import { work, type Project } from "./content";
import { spot } from "./spotlight";

const reducedMq = matchMedia("(prefers-reduced-motion: reduce)");

// cover image if supplied, else a mesh gradient from the accent on #0A0F14 with faint initials
function Media({ p, i, big }: { p: Project; i: number; big?: boolean }) {
  const mesh = { "--ax": `${18 + ((i * 37) % 50)}%`, "--ay": `${22 + ((i * 23) % 40)}%`, "--bx": `${78 - ((i * 29) % 40)}%`, "--by": `${74 - ((i * 17) % 30)}%` } as CSSProperties;
  return (
    <span className={"media" + (big ? " big" : "")} style={mesh} aria-hidden="true">
      {p.cover ? <img src={p.cover} alt="" loading="lazy" /> : <span className="initials">{p.initials}</span>}
      <span className="corner-arrow">↗</span>
    </span>
  );
}

function Chips({ tags }: { tags: string[] }) {
  return (
    <span className="tags">
      {tags.map((t, j) => (
        <span key={j} className="tag">
          {t}
        </span>
      ))}
    </span>
  );
}

export default function Work() {
  const [detail, setDetail] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const back = useRef<HTMLButtonElement>(null);
  const last = useRef<number | null>(null);

  // list <-> case study: content cross-fade inside the panel (the shell doesn't move), focus follows
  useLayoutEffect(() => {
    const view = root.current?.firstElementChild;
    if (last.current === detail || !view) {
      last.current = detail;
      return;
    }
    // the list's .reveal wrappers remount with the entrance start state; the entrance already happened, so show them
    gsap.set(view.querySelectorAll(".reveal"), { opacity: 1, y: 0 });
    gsap.fromTo(view, { opacity: 0 }, { opacity: 1, duration: reducedMq.matches ? 0.2 : 0.45, ease: "power2.inOut" });
    if (detail !== null) back.current?.focus({ preventScroll: true });
    else if (last.current !== null) cards.current[last.current]?.focus({ preventScroll: true });
    last.current = detail;
  }, [detail]);

  if (detail !== null) {
    const p = work[detail];
    const blocks = [
      ["Problem", p.problem],
      ["What I built", p.built],
      ["Result", p.result],
    ];
    return (
      <div ref={root}>
        <div className="detail">
          <button ref={back} className="chip mono back" onClick={() => setDetail(null)}>
            <span aria-hidden="true">←</span> All work
          </button>
          <Media p={p} i={detail} big />
          <span className="meta-row">
            <span className="chip mono status">{p.status}</span>
            <span className="meta">{p.year}</span>
          </span>
          <h3 className="ptitle big">{p.title}</h3>
          <p className="dim">{p.outcome}</p>
          <Chips tags={p.tags} />
          <div className="blocks">
            {blocks.map(([k, v]) => (
              <div key={k} className="card block">
                <span className="meta">{k}</span>
                <p>{v}</p>
              </div>
            ))}
          </div>
          {p.href !== "#" && (
            <a className="chip mono view-link" href={p.href} target="_blank" rel="noreferrer">
              Visit <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={root}>
      <div className="work">
        {work.map((p, i) => (
          <div key={i} className={"reveal" + (i === 0 ? " featured-wrap" : "")}>
            <button
              ref={(b) => {
                cards.current[i] = b;
              }}
              className={"card proj" + (i === 0 ? " featured" : "")}
              onClick={() => setDetail(i)}
              aria-label={`${p.title}: open case study`}
              {...spot}
            >
              <Media p={p} i={i} big={i === 0} />
              <span className="proj-body">
                {i === 0 && <span className="chip mono status">{p.status}</span>}
                <span className="ptitle">{p.title}</span>
                <span className="dim outcome">{p.outcome}</span>
                <Chips tags={i === 0 ? p.tags : p.tags.slice(0, 3)} />
                {i === 0 && (
                  <span className="view mono">
                    View <span className="ar" aria-hidden="true">→</span>
                  </span>
                )}
              </span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

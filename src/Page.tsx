import { useEffect } from "react";
import { profile, type Page as PageData } from "./content";
import Nav from "./Nav";
import "./hud.css";
import "./page.css";

const NAME = `${profile.first} ${profile.last}  •  `.toUpperCase();

// a sub-page: the landing's title bar (the name ticker, as DOM: no 3D here), the nav, then a list of entries
export default function Page({ page }: { page: PageData }) {
  useEffect(() => {
    document.title = `${page.title} · ${profile.first} ${profile.last}`;
  }, [page]);
  return (
    <>
      <header className="page-bar">
        <a href="/" className="ticker mono" aria-label={`${profile.first} ${profile.last}, home`}>
          {/* two copies, scrolled by half: a seamless loop like the landing's name strip */}
          <span aria-hidden="true">{NAME.repeat(8)}</span>
          <span aria-hidden="true">{NAME.repeat(8)}</span>
        </a>
        <div className="page-sub">
          <a href="/" className="page-home mono">
            <span aria-hidden="true">←</span> Home
          </a>
        </div>
      </header>
      <Nav current={page.slug} className="dock static" />

      <main className="page">
        <h1>{page.title}</h1>
        <p className="page-blurb">{page.blurb}</p>
        {page.items.length === 0 && page.empty && <p className="entries-empty mono">{page.empty}</p>}
        <ol className="entries">
          {page.items.map((e) => {
            const body = (
              <>
                <span className="entry-when mono">{e.when}</span>
                <div>
                  <h2>
                    {e.title}
                    {e.org && <span className="dim"> · {e.org}</span>}
                    {e.href && <span className="entry-arrow" aria-hidden="true"> ↗</span>}
                  </h2>
                  <p>{e.text}</p>
                  {e.points && (
                    <ul className="entry-points">
                      {e.points.map((t) => <li key={t}>{t}</li>)}
                    </ul>
                  )}
                  {e.tags && (
                    <ul className="entry-tags">
                      {e.tags.map((t) => <li key={t}>{t}</li>)}
                    </ul>
                  )}
                </div>
              </>
            );
            return (
              <li key={e.title + e.when} className="entry">
                {e.href ? <a href={e.href} target="_blank" rel="noreferrer">{body}</a> : <div>{body}</div>}
              </li>
            );
          })}
        </ol>
        {page.more && (
          <a className="page-more mono" href={page.more.href} target="_blank" rel="noreferrer">
            {page.more.label} <span aria-hidden="true">↗</span>
          </a>
        )}
      </main>
      <footer className="page-foot meta">
        © {new Date().getFullYear()} {profile.first} {profile.last}
      </footer>
    </>
  );
}

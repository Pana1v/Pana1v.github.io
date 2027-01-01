import { useState, useEffect, useRef, useMemo, type ReactNode } from 'react';
import { DATA } from './data';
import { INDEX, KINDS, type Entry } from './entries';
import { Activity } from './Activity';
import { LoopVideo } from './LoopVideo';
import { CommandPalette, type PaletteItem } from './components/CommandPalette';
import { Dashboard } from './components/Dashboard';

// photos sharing a row split its width by aspect ratio (ar), so every photo in a row is the same height
const PHOTOS: { src: string; cap: string; ar: number; row: number }[] = [
  { src: '/gallery/inter-iit-gold.jpg', cap: 'Inter IIT Tech Gold Medal', ar: 1, row: 0 },
  { src: '/gallery/robocon-2024.jpg', cap: 'ABU Robocon 2024, IIT Patna', ar: 2.24, row: 0 },
  { src: '/gallery/origin.jpg', cap: '10xConstruction, Origin', ar: 0.68, row: 1 },
  { src: '/gallery/isro-rover.jpg', cap: 'ISRO Robotics Challenge', ar: 1.14, row: 1 },
  { src: '/gallery/addverb.jpg', cap: 'AMR work at Addverb', ar: 2.24, row: 1 },
];

const NAV: [string, string][] = [['projects', 'Projects'], ['writing', 'Writing'], ['gallery', 'Gallery'], ['experience', 'Experience'], ['contact', 'Contact']];

// What the grid shows, in order. A project missing here lands in the last group.
const GROUPS: [string, string[]][] = [
  ['Navigation and mapping', ['fft-localization', 'polka', 'go-slam', 'barn-challenge']],
  ['Robot learning', ['intrinsic-ai', 'openpi-dora', 'leap']],
  ['Vision and data', ['video-to-data', 'egocentric-pipeline', 'lunar-minerals', 'flipkart-grid']],
  ['Robots and competitions', ['abu-robocon', 'autonomous-nav-slam', 'rigbetel-inter-iit']],
];
const PROJECTS = INDEX.filter((e) => !e.kinds.includes('essay'));
const grouped = GROUPS.map(([title, ids], g) => ({
  title,
  items: [
    ...ids.map((id) => PROJECTS.find((e) => e.id === id)).filter((e): e is Entry => !!e),
    ...(g === GROUPS.length - 1 ? PROJECTS.filter((e) => !GROUPS.some(([, l]) => l.includes(e.id))) : []),
  ],
}));
const ESSAYS = INDEX.filter((e) => e.kinds.includes('essay'));

const https = (u: string) => (u.startsWith('http') ? u : `https://${u}`);
const goTo = (id: string) => document.getElementById(id)?.scrollIntoView();

function Out({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener">{children}</a>;
}

function Detail({ e, onClose }: { e: Entry; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const media = [e.motion, e.image, ...(e.more ?? [])].filter((m): m is string => !!m);
  return (
    <dialog ref={ref} className="detail" onClose={onClose} aria-label={e.title}>
      <button className="close" onClick={() => ref.current?.close()}>Close</button>
      <div className="detail-loop"><LoopVideo name={e.shape} /></div>
      <div className="detail-text">
        <h2>{e.title}</h2>
        <p className="lead">{e.summary}</p>
        <ul className="facts">{e.facts.map((f) => <li key={f}>{f}</li>)}</ul>
        <p>{e.body}</p>
        {e.lesson && <p><strong>What I would do differently.</strong> {e.lesson}</p>}
        <p className="dim">{[e.year, ...e.tags].join(', ')}</p>
        <p className="links">{e.repo && <Out href={e.repo}>Source code</Out>}{e.href && <Out href={e.href}>{e.hrefLabel}</Out>}</p>
      </div>
      {media.length > 0 && <div className="detail-media">{media.map((m, i) => <img key={m} src={m} alt={`${e.title}, picture ${i + 1}`} loading="lazy" />)}</div>}
    </dialog>
  );
}

interface Job { role: string; org: string; period: string; current?: boolean; summary?: string; note: string }

// data periods are "start (em dash) end"; a current role always ends in "now"
function Jobs({ items }: { items: Job[] }) {
  return (
    <>
      {items.map((x) => {
        const [start, end] = x.period.split(/\s*\u2014\s*/);
        return <article className="row" key={x.org}><div className="dim">{start} - {x.current ? 'now' : end}</div><div><h3>{x.role}, {x.org}</h3>{x.summary ? <><p>{x.summary}</p><details><summary>More</summary><p>{x.note}</p></details></> : <p>{x.note}</p>}</div></article>;
      })}
    </>
  );
}

export default function App() {
  const [pal, setPal] = useState(false);
  const [dash, setDash] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = PROJECTS.find((e) => e.id === openId);
  const C = DATA.contact;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setDash((o) => !o);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpenId(null); // the project dialog sits above everything, so it must close first
        setPal((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const items: PaletteItem[] = useMemo(() => [
    ...INDEX.map((e) => ({
      group: 'Index', label: e.title, hint: e.kinds.map((k) => KINDS[k]).join(', '),
      action: e.kinds.includes('essay') ? () => goTo('writing') : () => setOpenId(e.id),
    })),
    ...NAV.map(([id, l]) => ({ group: 'Sections', label: l, hint: 'jump', action: () => goTo(id) })),
    { group: 'Links', label: 'Email', hint: C.email, action: () => { window.location.href = `mailto:${C.email}`; } },
    { group: 'Links', label: 'GitHub', hint: 'Pana1v', action: () => window.open(https(C.github), '_blank') },
  ], []);

  return (
    <>
      <nav className="nav" aria-label="Sections">
        <a href="#top">Panav</a>
        <a className="hot" href={DATA.contact.handbook} target="_blank" rel="noopener">Handbook</a>
        <a className="hot" href="https://pana1v.substack.com" target="_blank" rel="noopener">Blog</a>
        {NAV.filter(([id]) => id !== 'writing').map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}
        <button onClick={() => setPal(true)}>Search</button>
      </nav>

      <header className="hero" id="top">
        <LoopVideo name="world" eager />
        <div><h1>{DATA.name}</h1><p>{DATA.shortBio}</p></div>
      </header>

      <main>
        <section id="projects" aria-label="Projects">
          {grouped.map((g) => (
            <div className="group" key={g.title}>
              <div className="group-head">
                <h2>{g.title}</h2>
                <ul>{g.items.map((e) => <li key={e.id}><button onClick={() => setOpenId(e.id)}>{e.title}</button></li>)}</ul>
              </div>
              {g.items.map((e) => (
                <button key={e.id} className={`tile ${e.shape === 'fft' ? 'strip' : ''}`} onClick={() => setOpenId(e.id)}>
                  <LoopVideo name={e.shape} />
                  <span className="tile-text"><strong>{e.title}</strong><span>{e.summary}</span></span>
                </button>
              ))}
            </div>
          ))}
        </section>

        <section id="writing" className="posts">
          <h2>Writing</h2>
          {ESSAYS.map((e) => (
            <a key={e.id} className={e.image ? 'post' : 'post bare'} href={e.href} target="_blank" rel="noopener">
              {e.image && <img src={e.image} alt="" loading="lazy" />}
              <h3>{e.title}</h3>
              <p>{e.summary}</p>
              <span className="dim">{e.hrefLabel}, {e.year}</span>
            </a>
          ))}
        </section>

        <section id="gallery" className="photos" aria-label="Gallery">
          {[0, 1].map((r) => (
            <div key={r}>{PHOTOS.filter((p) => p.row === r).map((p) => (
              <figure key={p.src} style={{ flexGrow: p.ar }}><img src={p.src} alt={p.cap} loading="lazy" style={{ aspectRatio: p.ar }} /><figcaption>{p.cap}</figcaption></figure>
            ))}</div>
          ))}
        </section>

        <section id="experience" className="text">
          <h2>Experience</h2>
          <Jobs items={DATA.experience.map((x) => ({ role: x.role, org: x.company, period: x.period, current: x.current, summary: x.summary, note: x.description }))} />
          <h2>Education</h2>
          <Jobs items={DATA.education.map((x) => ({ role: x.degree, org: x.institution, period: x.period, note: x.description }))} />
          <h2>Open source</h2>
          <Activity />
          {DATA.contributions.map((u) => <article className="row" key={u.title}><h3><Out href={u.link}>{u.title}</Out></h3><p>{u.description}</p></article>)}
          {/* Toolkit is hidden for now (Panav, Jan 2027). The list lives in DATA.skills.
          <h2>Toolkit</h2>
          {Object.entries(DATA.skills).map(([c, l]) => <article className="row" key={c}><h3>{c}</h3><p>{l.join(', ')}</p></article>)}
          */}
        </section>
      </main>

      <footer id="contact" className="text">
        <h2>Contact</h2>
        <p className="big"><Out href={`mailto:${C.email}`}>{C.email}</Out></p>
        <p className="links"><Out href={`mailto:${C.altEmail}`}>{C.altEmail}</Out><Out href={https(C.github)}>GitHub</Out><Out href={https(C.linkedin)}>LinkedIn</Out><Out href={C.handbook}>Robotics Handbook</Out><Out href={C.substack}>Substack</Out></p>
      </footer>

      {open && <Detail key={open.id} e={open} onClose={() => setOpenId(null)} />}
      <CommandPalette open={pal} setOpen={setPal} items={items} />
      {dash && <Dashboard data={DATA} onUpdate={() => {}} onClose={() => setDash(false)} />}
    </>
  );
}

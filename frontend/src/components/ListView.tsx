import Link from 'next/link';
import type { Notebook } from '../lib/api.ts';
import { groupByTask } from '../lib/group.ts';
import Rail from './Rail.tsx';
import TitleTip from './TitleTip.tsx';

type Item = Pick<Notebook, 'slug' | 'title' | 'platform' | 'method' | 'task' | 'preview'>;

function Card({ c, level }: { c: Item; level: 2 | 3 }) {
  const Title = level === 3 ? 'h3' : 'h2';
  return (
    <Link className="card" href={`/${c.slug}`}>
      <div className="thumb">
        {c.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/${c.slug}/assets/${c.preview}`} className={c.preview === 'cover.jpg' ? 'cover' : undefined} alt="" loading="lazy" />
        ) : (
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="5" y="3" width="14" height="18" rx="2" />
            <path d="M9 8h6M9 12h6M9 16h3" />
          </svg>
        )}
      </div>
      <div className="body">
        <Title>{c.title}</Title>
        {(c.platform || c.method) && <p>{[c.platform, c.method].filter(Boolean).join(' · ')}</p>}
      </div>
    </Link>
  );
}

// 公開の一覧。課題の種類（task）ごとに、見出しと横一列（3 枚ずつ。4 枚以上は無限に回る）。
// task がどれにも無いときは、見出しなしのグリッド。
export default function ListView({ items }: { items: Item[] }) {
  if (items.length === 0) return <p className="muted empty">公開されているノートブックは、まだありません。</p>;

  return (
    <>
      <h1 className="visually-hidden">ノートブック</h1>
      <TitleTip />
      {groupByTask(items).map((g) => (
        <section className="group" key={g.name || 'all'}>
          {g.name ? (
            <>
              <h2 className="gh">
                {g.name}
                <span>{g.items.length}</span>
              </h2>
              <Rail name={g.name} items={g.items.map((c) => <Card key={c.slug} c={c} level={3} />)} />
            </>
          ) : (
            <div className="cards">
              {g.items.map((c) => (
                <Card key={c.slug} c={c} level={2} />
              ))}
            </div>
          )}
        </section>
      ))}
    </>
  );
}

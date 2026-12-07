import Link from 'next/link';
import type { Notebook } from '../lib/api.ts';

type Item = Pick<Notebook, 'slug' | 'title' | 'platform' | 'method' | 'preview'>;

// 公開の一覧。カードだけ（表への切り替えは 2026-12-07 に外した）。
export default function ListView({ items }: { items: Item[] }) {
  if (items.length === 0) return <p className="muted empty">公開されているノートブックは、まだありません。</p>;

  return (
    <>
      <h1 className="visually-hidden">ノートブック</h1>
      <div className="cards">
        {items.map((c) => (
          <Link className="card" href={`/${c.slug}`} key={c.slug}>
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
              <h2>{c.title}</h2>
              {(c.platform || c.method) && <p>{[c.platform, c.method].filter(Boolean).join(' · ')}</p>}
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Notebook } from '../lib/api.ts';

type Item = Pick<Notebook, 'slug' | 'title' | 'platform' | 'method' | 'preview'>;

// 公開の一覧。カードか表かを切り替える（選んだ表示は localStorage に覚える。描画前のスクリプトが html の data-view に反映する）。
export default function ListView({ items }: { items: Item[] }) {
  const [view, setView] = useState<'cards' | 'table'>('cards');
  useEffect(() => {
    setView(document.documentElement.dataset.view === 'table' ? 'table' : 'cards');
  }, []);

  function choose(v: 'cards' | 'table') {
    setView(v);
    document.documentElement.dataset.view = v === 'table' ? 'table' : '';
    try {
      localStorage.setItem('gallery-view', v);
    } catch {
      // 保存できなくても、表示は切り替わる
    }
  }

  if (items.length === 0) return <p className="muted empty">公開されているノートブックは、まだありません。</p>;

  return (
    <>
      <div className="head">
        <h1 className="visually-hidden">コンペのノートブック</h1>
        <div className="views" role="group" aria-label="表示の切り替え">
          <button type="button" aria-label="カード" title="カード" aria-pressed={view === 'cards'} onClick={() => choose('cards')}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
          </button>
          <button type="button" aria-label="表" title="表" aria-pressed={view === 'table'} onClick={() => choose('table')}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>
      </div>
      <div className="cards">
        {items.map((c) => (
          <Link className="card" href={`/n/${c.slug}`} key={c.slug}>
            <div className="thumb">
              {c.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/n/${c.slug}/assets/${c.preview}`} alt="" loading="lazy" />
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
      <div className="list">
        <table>
          <thead>
            <tr>
              <th>題材</th>
              <th>プラットフォーム</th>
              <th>手法</th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.slug}>
                <td>
                  <Link href={`/n/${c.slug}`}>{c.title}</Link>
                </td>
                <td>{c.platform}</td>
                <td>{c.method}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

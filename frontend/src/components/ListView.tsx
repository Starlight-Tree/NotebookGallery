'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Notebook } from '../lib/api.ts';

type Item = Pick<Notebook, 'slug' | 'title' | 'platform' | 'method' | 'preview'>;
type SortKey = 'title' | 'platform' | 'method';

const collator = new Intl.Collator('ja');
const heads: [SortKey, string][] = [
  ['title', '題材'],
  ['platform', 'プラットフォーム'],
  ['method', '手法'],
];

// 公開の一覧。カードか表かを切り替える（選んだ表示は localStorage に覚える。描画前のスクリプトが html の data-view に反映する）。
export default function ListView({ items }: { items: Item[] }) {
  const [view, setView] = useState<'cards' | 'table'>('cards');
  // 表の列名で並べ替える（1 回目: 昇順、2 回目: 降順、3 回目: もとの順）。カードは、もとの順のまま。
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>(null);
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

  function toggleSort(key: SortKey) {
    setSort((s) => (!s || s.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : null));
  }
  const rows = sort
    ? [...items].sort((a, b) => collator.compare(a[sort.key] || '', b[sort.key] || '') * (sort.dir === 'asc' ? 1 : -1))
    : items;

  if (items.length === 0) return <p className="muted empty">公開されているノートブックは、まだありません。</p>;

  return (
    <>
      <div className="head">
        <h1 className="visually-hidden">ノートブック</h1>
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
      <div className="list">
        <table>
          <thead>
            <tr>
              {heads.map(([key, label]) => (
                <th key={key} aria-sort={sort?.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" onClick={() => toggleSort(key)}>
                    {label}
                    <span className="sort" aria-hidden="true">
                      {sort?.key === key ? (sort.dir === 'asc' ? '▲' : '▼') : ''}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.slug}>
                <td>
                  <Link href={`/${c.slug}`}>{c.title}</Link>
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

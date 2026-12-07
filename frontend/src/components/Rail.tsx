'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { wrapScroll } from '../lib/rail.ts';

// 種類ごとの見出しと横一列。3 枚ずつ見せ、4 枚以上は矢印か横スワイプで無限に回る（前後に同じカードの写しを置く）。
// 4 枚以上の見出しは押せて、押すとその種類の全カードを 3 列で折り返して全展開する（もう一度押すと一列に戻る）。
// 幅 900px 未満は、CSS が折り返しのグリッドにして、写しと矢印を隠す。静的サイトの gallery/static/list.js と同じ作り。
export default function Rail({ name, items }: { name: string; items: ReactNode[] }) {
  const loop = items.length > 3;
  const [open, setOpen] = useState(false);
  const railId = useId();
  const track = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = track.current;
    if (!loop || !el || open) return; // 全展開のあいだは回さない（閉じたとき、この effect が中央へ戻す）
    const wide = window.matchMedia('(min-width: 900px)');
    const step = () => {
      const card = el.querySelector<HTMLElement>('.card');
      return card ? card.getBoundingClientRect().width + (parseFloat(getComputedStyle(el).columnGap) || 0) : 0;
    };
    const jump = (x: number) => {
      el.style.scrollSnapType = 'none';
      el.scrollLeft = x;
      requestAnimationFrame(() => {
        el.style.scrollSnapType = '';
      });
    };
    if (wide.matches) jump(step() * items.length);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!wide.matches) return;
        const x = wrapScroll(el.scrollLeft, step() * items.length);
        if (x !== el.scrollLeft) jump(x);
      }, 140);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      el.removeEventListener('scroll', onScroll);
    };
  }, [loop, items.length, open]);

  function go(dir: 1 | -1) {
    const el = track.current;
    const card = el?.querySelector<HTMLElement>('.card');
    if (!el || !card) return;
    const left = dir * (card.getBoundingClientRect().width + (parseFloat(getComputedStyle(el).columnGap) || 0));
    el.scrollBy({ left, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  return (
    <>
      <h2 className="gh">
        {loop ? (
          <button type="button" className="gt" aria-expanded={open} aria-controls={railId} onClick={() => setOpen((o) => !o)}>
            {name}
            <span>{items.length}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        ) : (
          <>
            {name}
            <span>{items.length}</span>
          </>
        )}
      </h2>
      <div id={railId} className={`rail${loop ? ' loop' : ''}${open ? ' open' : ''}`}>
        {loop && (
          <button type="button" className="nav prev" aria-label="前へ" onClick={() => go(-1)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        )}
        <div className="cards track" role="group" aria-label={name} ref={track}>
          {loop && (
            <div className="clones" inert aria-hidden="true">
              {items}
            </div>
          )}
          {items}
          {loop && (
            <div className="clones" inert aria-hidden="true">
              {items}
            </div>
          )}
        </div>
        {loop && (
          <button type="button" className="nav next" aria-label="次へ" onClick={() => go(1)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        )}
      </div>
    </>
  );
}

'use client';

import { useEffect, useRef } from 'react';
import { placeTip } from '../lib/tip.ts';

// 切れている題（1 行で「…」になったもの）に触れる・フォーカスすると、全文を出す。見た目だけ（読み上げには、題の本文がそのまま残る）。
// 触れた瞬間に出す（標準の title は遅い）。静的サイトの gallery/static/list.js と同じ作り。
export default function TitleTip() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tip = ref.current;
    if (!tip) return;
    const hide = () => tip.classList.remove('on');
    const show = (card: Element) => {
      const title = card.querySelector<HTMLElement>('h2, h3');
      if (!title || title.scrollWidth <= title.clientWidth) return hide();
      tip.textContent = title.textContent;
      const at = placeTip(title.getBoundingClientRect(), { width: tip.offsetWidth, height: tip.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
      tip.style.left = `${at.left}px`;
      tip.style.top = `${at.top}px`;
      tip.classList.add('on');
    };
    const onEnter = (e: Event) => {
      const card = (e.target as Element | null)?.closest?.('.card');
      if (card) show(card);
      else hide();
    };
    document.addEventListener('mouseover', onEnter);
    document.addEventListener('focusin', onEnter);
    document.addEventListener('focusout', hide);
    window.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('mouseover', onEnter);
      document.removeEventListener('focusin', onEnter);
      document.removeEventListener('focusout', hide);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  return <div ref={ref} className="tip" aria-hidden="true" />;
}

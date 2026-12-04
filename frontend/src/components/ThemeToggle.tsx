'use client';

// ダーク / ライトの切り替え。選んだ値は localStorage（gallery-theme）に覚える。描画前のスクリプト（app/layout.tsx）が同じキーを読む。
export default function ThemeToggle() {
  function toggle() {
    const d = document.documentElement;
    const next = d.dataset.theme === 'dark' ? 'light' : 'dark';
    d.dataset.theme = next;
    try {
      localStorage.setItem('gallery-theme', next);
    } catch {
      // 保存できなくても、表示は切り替わる
    }
  }
  return (
    <button type="button" className="theme" aria-label="ダークとライトを切り替える" title="ダーク / ライト" onClick={toggle}>
      <svg className="moon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
      <svg className="sun" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    </button>
  );
}

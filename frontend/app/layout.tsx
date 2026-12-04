import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'NotebookGallery', template: '%s｜NotebookGallery' },
  description: 'コンペのノートブックを、出力つきで見せる・管理するアプリ。',
  other: { 'color-scheme': 'light dark' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

// 描画前に、js クラス・テーマ・一覧の表示（カード / 表）を決める（ちらつきを防ぐ）。保存先は localStorage（gallery-theme・gallery-view）。
const INIT = `(function(){var d=document.documentElement;d.classList.add("js");try{var t=localStorage.getItem("gallery-theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.dataset.theme=t;if(localStorage.getItem("gallery-view")==="table")d.dataset.view="table";}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // data-theme・data-view・class は、描画前のスクリプトが付ける（サーバーの出力とは違うので、警告を止める）
    <html lang="ja" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@100..900&family=Noto+Sans+JP:wght@100..900&family=Roboto+Mono:wght@400;500&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: INIT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

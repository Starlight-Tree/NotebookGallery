import type { ReactNode } from 'react';
import Header from '../../src/components/Header.tsx';

// 公開側。上の帯は、触れるまで隠れる（globals.css の .pub .top）。
export default function PubLayout({ children }: { children: ReactNode }) {
  return (
    <div className="pub">
      <Header />
      {children}
    </div>
  );
}

import type { ReactNode } from 'react';
import Header from '../../src/components/Header.tsx';

// ログイン・管理の画面。上の帯は、いつも見える。
export default function AdmLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Header />
      {children}
    </>
  );
}

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import LoginForm from '../../../src/components/LoginForm.tsx';
import { currentUser } from '../../../src/lib/session.ts';

export const metadata: Metadata = { title: 'ログイン' };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await currentUser()) redirect('/manage');
  return (
    <main className="auth-main">
      <div className="auth-box">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="auth-logo" src="/icon.svg" alt="" width={72} height={72} />
        <h1>NotebookGallery</h1>
        <p className="auth-lead">ログインすると、ノートブックを管理できます</p>
        <LoginForm />
      </div>
    </main>
  );
}

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import LoginForm from '../../../src/components/LoginForm.tsx';
import { currentUser } from '../../../src/lib/session.ts';

export const metadata: Metadata = { title: 'ログイン' };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await currentUser()) redirect('/manage');
  return (
    <main className="form">
      <h1 className="pagehead">ログイン</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        ログインすると、自分のノートブックをアップロードして、管理できます。公開したものは、ログインなしで見られます。
      </p>
      <LoginForm />
    </main>
  );
}

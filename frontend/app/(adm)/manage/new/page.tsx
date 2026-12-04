import type { Metadata } from 'next';
import Link from 'next/link';
import UploadForm from '../../../../src/components/UploadForm.tsx';
import { requireUser } from '../../../../src/lib/session.ts';

export const metadata: Metadata = { title: 'アップロード' };
export const dynamic = 'force-dynamic';

export default async function NewPage() {
  await requireUser();
  return (
    <main className="form">
      <div className="pagehead">
        <h1>ノートブックをアップロード</h1>
        <Link className="btn small" href="/manage">
          戻る
        </Link>
      </div>
      <UploadForm />
    </main>
  );
}

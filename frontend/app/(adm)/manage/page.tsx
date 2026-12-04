import type { Metadata } from 'next';
import Link from 'next/link';
import { listMine } from '../../../src/lib/api.ts';
import { requireUser } from '../../../src/lib/session.ts';

export const metadata: Metadata = { title: '管理' };
export const dynamic = 'force-dynamic';

const STATUS: Record<string, string> = { uploaded: '処理中', checked: '検査で見つかったものがあります', rendered: '検査済み' };

export default async function ManagePage() {
  await requireUser();
  const r = await listMine();
  return (
    <main className="manage">
      <div className="pagehead">
        <h1>自分のノートブック</h1>
        <Link className="btn primary" href="/manage/new">
          アップロード
        </Link>
      </div>
      {!r.ok ? (
        <p className="err" role="alert">
          {r.detail}
        </p>
      ) : r.data.length === 0 ? (
        <p className="muted empty">まだありません。出力つきの .ipynb をアップロードしてください。</p>
      ) : (
        <div className="list show">
          <table>
            <thead>
              <tr>
                <th>題材</th>
                <th>状態</th>
                <th>公開</th>
                <th>更新</th>
              </tr>
            </thead>
            <tbody>
              {r.data.map((n) => (
                <tr key={n.slug}>
                  <td>
                    <Link href={`/manage/${n.slug}`}>{n.title}</Link>
                  </td>
                  <td>
                    <span className={`badge${(n.open_findings ?? 0) > 0 ? ' warn' : ''}`}>
                      {STATUS[n.status] ?? n.status}
                      {(n.open_findings ?? 0) > 0 ? `（${n.open_findings} 件）` : ''}
                    </span>
                  </td>
                  <td>
                    <span className={`badge${n.visibility === 'public' ? ' public' : ''}`}>{n.visibility === 'public' ? '公開' : '非公開'}</span>
                  </td>
                  <td>{n.updated_at.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

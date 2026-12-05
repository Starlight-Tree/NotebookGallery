import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getNotebook } from '../../../../src/lib/api.ts';
import { requireUser } from '../../../../src/lib/session.ts';

export const metadata: Metadata = { title: '管理' };
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

// 検査で見つかったものの種類（値は、画面にも API にも出さない。種類とセルの番号だけ）
const KINDS: Record<string, string> = {
  email: 'メールアドレス',
  'drive-path': 'Google Drive のパス',
  'local-path': '自分のパソコンのパス',
  'aws-key': 'AWS のキー',
  'google-api-key': 'Google の API キー',
  'github-token': 'GitHub のトークン',
  'api-key': 'API キー',
  'slack-token': 'Slack のトークン',
  'private-key': '秘密鍵',
  'kaggle-key': 'Kaggle のキー',
  'colab-user': 'Colab の実行者情報',
};

export default async function ManageNotebook({ params }: Props) {
  await requireUser();
  const { slug } = await params;
  const nb = await getNotebook(slug);
  if (!nb || !nb.mine) notFound();
  const findings = nb.findings ?? [];
  const isPublic = nb.visibility === 'public';

  return (
    <main className="manage">
      <div className="pagehead">
        <h1>{nb.title}</h1>
        <div className="row">
          <Link className="btn small" href="/manage">
            一覧へ
          </Link>
          <Link className="btn small" href={`/n/${nb.slug}`}>
            ページを見る
          </Link>
        </div>
      </div>

      <section className="panel">
        <h2>公開前の検査</h2>
        {findings.length === 0 ? (
          <p>見つかったものはありません。公開できます。</p>
        ) : (
          <>
            <p className="muted" style={{ marginBottom: 12 }}>
              公開してはいけない文字列が、次の場所にありました（値は表示しません）。「許可済み」は、確かめて誤検出と分かったものです。
              「未許可」が残っているものは、公開されません。
            </p>
            <ul className="findings">
              {findings.map((f) => (
                <li key={`${f.kind}-${f.cell_index}`}>
                  <span>
                    {KINDS[f.kind] ?? f.kind}（{f.cell_index < 0 ? 'ノートブック全体の情報' : `${f.cell_index + 1} 番目のセル`}）
                  </span>
                  <span className={`badge${f.allowed ? '' : ' warn'}`}>{f.allowed ? '許可済み' : '未許可'}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="panel">
        <h2>公開の状態</h2>
        <p>
          いまは <span className={`badge${isPublic ? ' public' : ''}`}>{isPublic ? '公開' : '非公開'}</span>
          {isPublic ? '：ログインなしで、誰でも見られます。' : '：あなただけが見られます。'}
        </p>
      </section>
    </main>
  );
}

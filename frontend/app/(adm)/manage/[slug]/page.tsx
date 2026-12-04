import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findingAction, visibilityAction } from '../../../../src/actions/notebooks.ts';
import DeleteButton from '../../../../src/components/DeleteButton.tsx';
import EditForm from '../../../../src/components/EditForm.tsx';
import { getNotebook } from '../../../../src/lib/api.ts';
import { requireUser } from '../../../../src/lib/session.ts';

export const metadata: Metadata = { title: '管理' };
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ e?: string }> };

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

const MESSAGES: Record<string, string> = {
  conflict: '公開できません。公開前の検査で見つかったものが残っています。',
  failed: '処理できませんでした。しばらくしてから、もう一度お試しください。',
};

export default async function ManageNotebook({ params, searchParams }: Props) {
  await requireUser();
  const { slug } = await params;
  const { e } = await searchParams;
  const nb = await getNotebook(slug);
  if (!nb || !nb.mine) notFound();
  const findings = nb.findings ?? [];
  const open = nb.open_findings ?? 0;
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
      {e && MESSAGES[e] && (
        <p className="err" role="alert">
          {MESSAGES[e]}
        </p>
      )}

      <section className="panel">
        <h2>公開前の検査</h2>
        {findings.length === 0 ? (
          <p>見つかったものはありません。公開できます。</p>
        ) : (
          <>
            <p className="muted" style={{ marginBottom: 12 }}>
              公開してはいけない文字列が、次の場所にありました（値は表示しません）。本物なら、ノートブックを直して上げ直してください。
              誤検出だと確かめたものだけ、「許可」してください。許可していないものが残っていると、公開できません。
            </p>
            <ul className="findings">
              {findings.map((f) => (
                <li key={`${f.kind}-${f.cell_index}`}>
                  <span>
                    {KINDS[f.kind] ?? f.kind}（{f.cell_index < 0 ? 'ノートブック全体の情報' : `${f.cell_index + 1} 番目のセル`}）
                  </span>
                  <span className="row">
                    <span className={`badge${f.allowed ? '' : ' warn'}`}>{f.allowed ? '許可済み' : '未許可'}</span>
                    <form action={findingAction.bind(null, nb.slug, f.kind, f.cell_index, !f.allowed)}>
                      <button type="submit" className="btn small">
                        {f.allowed ? '許可を外す' : '誤検出として許可'}
                      </button>
                    </form>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="panel">
        <h2>公開の設定</h2>
        <p style={{ marginBottom: 12 }}>
          いまは <span className={`badge${isPublic ? ' public' : ''}`}>{isPublic ? '公開' : '非公開'}</span>
          {isPublic ? '：ログインなしで、誰でも見られます。' : '：あなただけが見られます。'}
        </p>
        <form action={visibilityAction.bind(null, nb.slug, isPublic ? 'private' : 'public')}>
          <button type="submit" className={`btn${isPublic ? '' : ' primary'}`} disabled={!isPublic && open > 0}>
            {isPublic ? '非公開にする' : '公開する'}
          </button>
        </form>
      </section>

      <section className="panel">
        <h2>題材などの編集</h2>
        <EditForm nb={nb} />
      </section>

      <section className="panel">
        <h2>削除</h2>
        <p className="muted" style={{ marginBottom: 12 }}>
          ノートブックと、描画した結果・図を、すべて削除します。
        </p>
        <DeleteButton slug={nb.slug} />
      </section>
    </main>
  );
}

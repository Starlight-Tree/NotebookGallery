import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ColabIcon from '../../../../src/components/ColabIcon.tsx';
import { colabUrl, getArticle, getNotebook } from '../../../../src/lib/api.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const nb = await getNotebook(slug);
  return { title: nb?.title ?? 'NotebookGallery' };
}

// ノートブックのページ。本文（article）は renderer が作った HTML で、nh3 で無害化済み。スクリプトを含む出力は、sandbox の iframe に隔離されている。
export default async function NotebookPage({ params }: Props) {
  const { slug } = await params;
  const nb = await getNotebook(slug);
  if (!nb) notFound();
  const article = await getArticle(slug);
  if (article === null) notFound();
  const colab = nb.colab_path ? colabUrl(nb.colab_path) : null;
  const meta = [nb.platform, nb.method].filter(Boolean).join(' · ');
  const safeLink = /^https?:\/\//.test(nb.competition_url) ? nb.competition_url : '';

  return (
    <main className="narrow nb-main">
      <div className="topline">
        <Link className="rbtn back" href="/" aria-label="一覧へ戻る" data-tip="一覧へ戻る">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5m0 0l4.5-4.5M5 12l4.5 4.5" />
          </svg>
        </Link>
        <div className="acts">
          <a className="rbtn dl" href={`/n/${slug}/download`} download aria-label="ノートブックをダウンロード" data-tip="ノートブックをダウンロード">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" />
            </svg>
          </a>
          {colab && (
            <a className="rbtn colab" href={colab} aria-label="Colab で開く" data-tip="Colab で開く">
              <ColabIcon />
            </a>
          )}
        </div>
      </div>
      {nb.mine && nb.visibility === 'private' && (
        <p className="note">
          非公開です（あなただけが見られます）。<Link href={`/manage/${slug}`}>管理へ</Link>
        </p>
      )}
      <h1 className="page">{nb.title}</h1>
      {(meta || safeLink) && (
        <p className="meta">
          {meta}
          {safeLink && (
            <>
              {meta && '　'}
              <a href={safeLink} rel="noopener noreferrer">
                コンペのページ
              </a>
            </>
          )}
        </p>
      )}
      <div dangerouslySetInnerHTML={{ __html: article }} />
    </main>
  );
}

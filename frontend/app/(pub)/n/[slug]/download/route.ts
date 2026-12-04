// 元の .ipynb のダウンロード（公開前の検査を通したもの）。API から取って、そのまま返す。
import { apiFetch } from '../../../../../src/lib/api.ts';

export const dynamic = 'force-dynamic';

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  if (!SLUG.test(slug)) return new Response('Not Found', { status: 404 });
  const res = await apiFetch(`/notebooks/${slug}/download`, { auth: true });
  if (!res || !res.ok) return new Response('Not Found', { status: 404 });
  return new Response(res.body, {
    headers: {
      'Content-Type': 'application/x-ipynb+json',
      'Content-Disposition': `attachment; filename="${slug}.ipynb"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

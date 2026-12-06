// ノートブックの図（画像）。API から取って、そのまま返す。ブラウザーは API を直接呼ばないので、ここが窓口。
// 図は <img> でだけ使われる想定。直接開かれても動かないよう、sandbox の CSP と nosniff を付ける。
import { apiFetch } from '../../../../../src/lib/api.ts';

export const dynamic = 'force-dynamic';

const NAME = /^([0-9]{2,3}|cover)\.(png|jpg|svg)$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; name: string }> }) {
  const { slug, name } = await ctx.params;
  if (!SLUG.test(slug) || !NAME.test(name)) return new Response('Not Found', { status: 404 });
  const res = await apiFetch(`/notebooks/${slug}/assets/${name}`, { auth: true });
  if (!res || !res.ok) return new Response('Not Found', { status: 404 });
  return new Response(res.body, {
    headers: {
      'Content-Type': res.headers.get('Content-Type') ?? 'application/octet-stream',
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}

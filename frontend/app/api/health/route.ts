// 死活確認（docker-compose.yml の frontend の healthcheck が呼ぶ）。キャッシュしない。
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ status: 'ok' });
}

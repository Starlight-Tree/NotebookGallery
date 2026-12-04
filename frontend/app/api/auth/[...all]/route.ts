// Better Auth の入口（ログイン・ログアウト・Cookie・JWKS /api/auth/jwks）。Next.js の公式の組み込み方。
// 設定が足りないときは 503（本文は固定の文）。
import { toNextJsHandler } from 'better-auth/next-js';
import { getAuth } from '../../../../src/lib/auth.ts';

export const dynamic = 'force-dynamic';

function unavailable() {
  return Response.json({ detail: 'ログインは、まだ設定されていません' }, { status: 503 });
}

export async function GET(req: Request) {
  const auth = getAuth();
  return auth ? toNextJsHandler(auth).GET(req) : unavailable();
}

export async function POST(req: Request) {
  const auth = getAuth();
  return auth ? toNextJsHandler(auth).POST(req) : unavailable();
}

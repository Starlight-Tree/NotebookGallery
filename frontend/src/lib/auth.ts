// ログイン（Better Auth。メールとパスワード）。画面のサーバー（Next.js）の中で動く。JobNavi・DocuNavi と同じ Better Auth 1.7.18。
//   - ブラウザーからの /api/auth/* は、app/api/auth/[...all]/route.ts が受ける（ログイン・Cookie・JWKS）。
//   - ログイン中の人の確認は、サーバー側で auth.api を直接呼ぶ（session.ts）。API（Go）へは、JWT（15 分・ES256）を Bearer で渡し、API は JWKS で検証するだけ。
//   - 利用者の表は auth_ 付きの名前（backend/migrations/0002_better_auth.sql）。notebooks.owner_id は auth_user.id。
//   - 登録の入口は閉じてある（disableSignUp）。アカウントは、テストアカウント（scripts/seed-account.ts）と、運営が作るものだけ。
// 設定が足りないときは getAuth() が null を返し、画面は「まだ設定されていません」と出す。
// 注意: このファイルは Node で直接も読まれる（scripts/seed-account.ts）ので、import に拡張子（.ts）を付ける。
import { betterAuth } from 'better-auth';
import { nextCookies } from 'better-auth/next-js';
import { jwt } from 'better-auth/plugins';
import pg from 'pg';
import { AUTH_COOKIE_PREFIX, DEFAULT_AUDIENCE, authConfigProblem, poolMax, type AuthEnv } from './auth-config.ts';

const SESSION_SECONDS = 60 * 60 * 24 * 14; // 14 日

const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);

export function createAuth(env: AuthEnv, pool: pg.Pool) {
  const baseURL = (env.BETTER_AUTH_URL ?? '').trim().replace(/\/+$/, '');
  return betterAuth({
    database: pool,
    baseURL,
    secret: (env.BETTER_AUTH_SECRET ?? '').trim(),
    user: { modelName: 'auth_user' },
    // ログインは、最初のログインから 14 日で切れる（延長しない。Server Component からは Cookie を書き換えられないため）
    session: { modelName: 'auth_session', expiresIn: SESSION_SECONDS, disableSessionRefresh: true },
    advanced: { cookiePrefix: AUTH_COOKIE_PREFIX },
    account: { modelName: 'auth_account' },
    verification: { modelName: 'auth_verification' },
    // メールとパスワード。登録の入口（/sign-up/email）は閉じる。ログインの回数制限は、Better Auth の既定（本番で有効）
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8, maxPasswordLength: 128 },
    // 名前・画像の書き換えの入口は閉じる（使わない）
    disabledPaths: ['/update-user'],
    plugins: [
      jwt({
        jwks: { keyPairConfig: { alg: 'ES256' } },
        jwt: {
          issuer: baseURL,
          audience: (env.JWT_AUDIENCE ?? '').trim() || DEFAULT_AUDIENCE,
          expirationTime: '15m',
          // API が使う分だけに絞る（sub は、利用者の ID）
          definePayload: ({ user }) => {
            const u = user as Record<string, unknown>;
            return { email: text(u.email), name: text(u.name) };
          },
        },
        schema: { jwks: { modelName: 'auth_jwks' } },
      }),
      // サーバー側の関数（signInEmail・signOut）が出す Set-Cookie を、Next.js の cookies() に反映する。最後に置く（公式の指示）
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

type Holder = { auth?: Auth | null; pool?: pg.Pool };
// 開発サーバーの再読み込みで、接続プールが増えないよう、globalThis に 1 つだけ持つ
const holder = ((globalThis as { __ngAuth?: Holder }).__ngAuth ??= {});

/** Better Auth。設定が足りなければ null（作り直しもしない。環境変数を直したら、サーバーを再起動する）。 */
export function getAuth(env: AuthEnv = process.env): Auth | null {
  if (holder.auth !== undefined) return holder.auth;
  const problem = authConfigProblem(env);
  if (problem !== null) {
    console.warn(`auth: not configured (${problem})`);
    return (holder.auth = null);
  }
  const { Pool } = pg;
  holder.pool = new Pool({ connectionString: (env.DATABASE_URL ?? '').trim(), max: poolMax(env), connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000 });
  // 接続が切れてもプロセスを落とさない。次のクエリで張り直す。本文は出さない
  holder.pool.on('error', (err) => console.error(`auth: database pool error: ${err.name}`));
  return (holder.auth = createAuth(env, holder.pool));
}

/** スクリプト用: 後始末のために接続プールを閉じる。 */
export async function closeAuthPool(): Promise<void> {
  await holder.pool?.end();
}

// ログイン（Better Auth）の設定の確認。値は環境変数だけで受ける（NEXT_PUBLIC_ を付けない）。
export type AuthEnv = Record<string, string | undefined>;

/** Cookie 名の接頭辞。既定（better-auth）のままだと、同じ localhost で動く他のアプリと Cookie を取り合う。 */
export const AUTH_COOKIE_PREFIX = 'notebookgallery';

/** JWT の対象（aud）の既定。API の AUTH_AUDIENCE と同じ値にする。 */
export const DEFAULT_AUDIENCE = 'notebookgallery';

/** DB 接続の上限（DB_POOL_MAX。1〜100 の整数。無い・不正なら 4）。Prisma Postgres の無料プランは直接接続が 5 本なので、本番では絞る。 */
export function poolMax(env: AuthEnv): number {
  const n = Number((env.DB_POOL_MAX ?? '').trim());
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : 4;
}

/** 設定が足りない理由（無ければ null）。値は、文に入れない。 */
export function authConfigProblem(env: AuthEnv): string | null {
  const url = (env.BETTER_AUTH_URL ?? '').trim();
  if (!/^https?:\/\/[^/\s]+/.test(url)) return 'BETTER_AUTH_URL が未設定か、URL の形ではありません';
  if ((env.BETTER_AUTH_SECRET ?? '').trim().length < 32) return 'BETTER_AUTH_SECRET が未設定か、32 文字未満です';
  if ((env.DATABASE_URL ?? '').trim() === '') return 'DATABASE_URL が未設定です';
  return null;
}

// テストアカウントを作る（開発・本番の準備用。何度流しても同じ）。登録の入口は閉じてあるので、Better Auth の内部のアダプターで作る。
// 使い方: 画面のコンテナで `npm run seed:account`。メールとパスワードは、DEMO_EMAIL・DEMO_PASSWORD で変えられる（既定は README と同じ公開の値）。
import { closeAuthPool, getAuth } from '../src/lib/auth.ts';

const email = (process.env.DEMO_EMAIL ?? 'demo@example.com').trim().toLowerCase();
const password = process.env.DEMO_PASSWORD ?? 'StarlightDemo2026';

const auth = getAuth();
if (!auth) {
  console.error('ログインの設定が足りません（BETTER_AUTH_URL・BETTER_AUTH_SECRET・DATABASE_URL）');
  process.exit(1);
}

const ctx = await auth.$context;
const found = await ctx.internalAdapter.findUserByEmail(email);
if (found) {
  console.log('テストアカウントは、すでにあります');
} else {
  const hash = await ctx.password.hash(password);
  const user = await ctx.internalAdapter.createUser({ email, name: 'テストユーザー', emailVerified: true }, { method: 'admin' });
  await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: 'credential', accountId: user.id, password: hash });
  console.log('テストアカウントを作りました');
}
await closeAuthPool();

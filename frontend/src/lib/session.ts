// ログイン中の人の確認（サーバー側だけ）。Cookie は Better Auth の HttpOnly の Cookie で、ブラウザーの JavaScript には渡さない。
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAuth } from './auth.ts';

export type CurrentUser = { id: string; name: string; email: string };

export async function currentUser(): Promise<CurrentUser | null> {
  const auth = getAuth();
  if (!auth) return null;
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return null;
    return { id: session.user.id, name: session.user.name, email: session.user.email };
  } catch (err) {
    console.error(`session: ${err instanceof Error ? err.name : 'error'}`);
    return null;
  }
}

/** API へ渡す、短命（15 分）の JWT。ログインしていなければ null。 */
export async function userToken(): Promise<string | null> {
  const auth = getAuth();
  if (!auth) return null;
  try {
    const r = await auth.api.getToken({ headers: await headers() });
    return r?.token ?? null;
  } catch {
    return null;
  }
}

/** ログイン必須のページで使う。未ログインなら /login へ。 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}

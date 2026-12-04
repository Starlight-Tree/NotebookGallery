'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAuth } from '../lib/auth.ts';

export type FormState = { error?: string; saved?: boolean } | undefined;

// ログイン（メールとパスワード）。失敗の文は固定（メールの有無が分からないように、理由を分けない）。
export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const auth = getAuth();
  if (!auth) return { error: 'ログインは、まだ設定されていません' };
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (!email || !password || email.length > 254 || password.length > 128) {
    return { error: 'メールアドレスとパスワードを入力してください' };
  }
  try {
    await auth.api.signInEmail({ body: { email, password }, headers: await headers() });
  } catch {
    return { error: 'メールアドレスかパスワードが違います' };
  }
  redirect('/manage');
}

export async function logoutAction(): Promise<void> {
  const auth = getAuth();
  if (auth) {
    try {
      await auth.api.signOut({ headers: await headers() });
    } catch {
      // すでに切れている
    }
  }
  redirect('/');
}

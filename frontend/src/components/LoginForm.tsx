'use client';

import { useActionState, useRef } from 'react';
import { loginAction } from '../actions/auth.ts';

// テストアカウント（README と同じ値。公開してよい値で、上限の小さい共用のアカウント）。
const DEMO_EMAIL = 'demo@example.com';
const DEMO_PASSWORD = 'StarlightDemo2026';

export default function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, undefined);
  const email = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);

  function fillDemo() {
    if (email.current) email.current.value = DEMO_EMAIL;
    if (password.current) password.current.value = DEMO_PASSWORD;
  }

  return (
    <form action={action}>
      <div className="demo">
        <strong>テストアカウント</strong>
        <br />
        メールアドレス: <code>{DEMO_EMAIL}</code>
        <br />
        パスワード: <code>{DEMO_PASSWORD}</code>
        <div style={{ marginTop: 8 }}>
          <button type="button" className="btn small" onClick={fillDemo}>
            入力する
          </button>
        </div>
      </div>
      {state?.error && (
        <p className="err" role="alert">
          {state.error}
        </p>
      )}
      <div className="field">
        <label htmlFor="email">メールアドレス</label>
        <input id="email" name="email" type="email" autoComplete="username" required maxLength={254} ref={email} />
      </div>
      <div className="field">
        <label htmlFor="password">パスワード</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={128} ref={password} />
      </div>
      <button type="submit" className="btn primary" disabled={pending}>
        {pending ? 'ログインしています…' : 'ログイン'}
      </button>
    </form>
  );
}

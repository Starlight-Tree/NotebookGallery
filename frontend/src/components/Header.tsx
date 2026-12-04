import Link from 'next/link';
import { logoutAction } from '../actions/auth.ts';
import { currentUser } from '../lib/session.ts';
import ThemeToggle from './ThemeToggle.tsx';

// 上の帯。ログイン中は「管理」と「ログアウト」、そうでなければ「ログイン」。公開側では、触れるまで隠れる（globals.css の .pub .top）。
export default async function Header() {
  const user = await currentUser();
  return (
    <header className="top">
      <div className="bar">
        <Link className="logo" href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" width={26} height={26} alt="" />
          Notebook Gallery
        </Link>
        <div className="tools">
          {user ? (
            <>
              <Link className="navlink" href="/manage">
                管理
              </Link>
              <form action={logoutAction}>
                <button type="submit" className="navlink">
                  ログアウト
                </button>
              </form>
            </>
          ) : (
            <Link className="navlink" href="/login">
              ログイン
            </Link>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

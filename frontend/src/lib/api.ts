// API（Go）の呼び出し。サーバー側（Server Component・サーバーアクション・route handler）だけから呼ぶ。
// ブラウザーは API を直接呼ばない。エラー本文は API の固定の文（detail）だけを使い、例外の文字列は画面に出さない。
import { userToken } from './session.ts';

const BASE = (process.env.API_BASE_URL ?? 'http://api:8000').replace(/\/+$/, '');

export type Finding = { kind: string; cell_index: number; allowed: boolean };

export type Notebook = {
  slug: string;
  title: string;
  platform: string;
  method: string;
  competition_url: string;
  colab_path: string;
  visibility: 'public' | 'private';
  status: 'uploaded' | 'checked' | 'rendered';
  preview: string;
  cells: number;
  created_at: string;
  updated_at: string;
  mine: boolean;
  open_findings?: number;
  findings?: Finding[];
};

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; detail: string };

const FALLBACK = '処理できませんでした。しばらくしてから、もう一度お試しください';

async function detailOf(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body.detail === 'string' && body.detail !== '') return body.detail;
  } catch {
    // 本文が JSON でない
  }
  return FALLBACK;
}

type Init = { method?: string; json?: unknown; form?: FormData; auth?: boolean };

/** API を呼ぶ。auth: true のときは、ログイン中の人の JWT を付ける（無ければ付けない）。 */
export async function apiFetch(path: string, init: Init = {}): Promise<Response | null> {
  const headers: Record<string, string> = {};
  if (init.auth) {
    const token = await userToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let body: BodyInit | undefined;
  if (init.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.json);
  } else if (init.form) {
    body = init.form;
  }
  try {
    return await fetch(`${BASE}${path}`, { method: init.method ?? 'GET', headers, body, cache: 'no-store', signal: AbortSignal.timeout(90_000) });
  } catch {
    return null; // 届かない（API が落ちている・時間切れ）
  }
}

export async function apiJson<T>(path: string, init: Init = {}): Promise<ApiResult<T>> {
  const res = await apiFetch(path, init);
  if (!res) return { ok: false, status: 503, detail: FALLBACK };
  if (!res.ok) return { ok: false, status: res.status, detail: await detailOf(res) };
  if (res.status === 204) return { ok: true, data: undefined as T };
  return { ok: true, data: (await res.json()) as T };
}

export async function listPublic(): Promise<Notebook[]> {
  const r = await apiJson<Notebook[]>('/notebooks');
  return r.ok ? r.data : [];
}

export async function listMine(): Promise<ApiResult<Notebook[]>> {
  return apiJson<Notebook[]>('/me/notebooks', { auth: true });
}

/** 見られるもの（公開、または持ち主のもの）。無ければ null。 */
export async function getNotebook(slug: string): Promise<Notebook | null> {
  const r = await apiJson<Notebook>(`/notebooks/${encodeURIComponent(slug)}`, { auth: true });
  return r.ok ? r.data : null;
}

export async function getArticle(slug: string): Promise<string | null> {
  const res = await apiFetch(`/notebooks/${encodeURIComponent(slug)}/article`, { auth: true });
  if (!res || !res.ok) return null;
  return res.text();
}

/** 「Colab で開く」の URL。GitHub のパス（owner/repo/blob/branch/file）があるときだけ。 */
export function colabUrl(colabPath: string): string | null {
  if (!/^[A-Za-z0-9._~/%-]{1,300}$/.test(colabPath) || colabPath.includes('..')) return null;
  return `https://colab.research.google.com/github/${colabPath}`;
}

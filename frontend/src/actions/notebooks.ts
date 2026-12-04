'use server';

// ノートブックの管理（サーバーアクション）。ログインの確認と、API へ渡す JWT は、サーバー側だけで扱う。
// 引数（slug など）はブラウザーから来る値なので、形を確かめてから API へ渡す。失敗の文は固定（API の detail か、下の文）。
import { redirect } from 'next/navigation';
import { apiJson, type Notebook } from '../lib/api.ts';
import { requireUser } from '../lib/session.ts';
import type { FormState } from './auth.ts';

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const KIND = /^[a-z0-9-]{1,40}$/;
const FIELDS = ['title', 'platform', 'method', 'competition_url', 'colab_path'] as const;

function fieldsOf(formData: FormData): Record<(typeof FIELDS)[number], string> {
  const out = { title: '', platform: '', method: '', competition_url: '', colab_path: '' };
  for (const k of FIELDS) out[k] = String(formData.get(k) ?? '').trim();
  return out;
}

export async function uploadAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'ファイルを選んでください' };
  if (!file.name.toLowerCase().endsWith('.ipynb')) return { error: '.ipynb のファイルを選んでください' };
  const form = new FormData();
  form.set('file', file, file.name);
  for (const [k, v] of Object.entries(fieldsOf(formData))) form.set(k, v);
  const r = await apiJson<Notebook>('/notebooks', { method: 'POST', form, auth: true });
  if (!r.ok) return { error: r.detail };
  redirect(`/manage/${r.data.slug}`);
}

export async function updateAction(slug: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  if (!SLUG.test(slug)) return { error: '見つかりません' };
  const f = fieldsOf(formData);
  if (f.title === '') return { error: '題を入力してください' };
  const r = await apiJson<Notebook>(`/notebooks/${slug}`, { method: 'PATCH', json: f, auth: true });
  if (!r.ok) return { error: r.detail };
  return { saved: true };
}

// 失敗したときは、管理のページへ戻して固定の文を出す（?e= の値は、下の 2 つだけ。ページ側で文に直す）
function fail(slug: string, status: number): never {
  redirect(`/manage/${slug}?e=${status === 409 ? 'conflict' : 'failed'}`);
}

export async function visibilityAction(slug: string, visibility: 'public' | 'private', _form: FormData): Promise<void> {
  await requireUser();
  if (!SLUG.test(slug) || (visibility !== 'public' && visibility !== 'private')) redirect('/manage');
  const r = await apiJson<Notebook>(`/notebooks/${slug}`, { method: 'PATCH', json: { visibility }, auth: true });
  if (!r.ok) fail(slug, r.status);
  redirect(`/manage/${slug}`);
}

export async function findingAction(slug: string, kind: string, cell: number, allowed: boolean, _form: FormData): Promise<void> {
  await requireUser();
  if (!SLUG.test(slug) || !KIND.test(kind) || !Number.isInteger(cell) || cell < -1) redirect('/manage');
  const r = await apiJson<Notebook>(`/notebooks/${slug}/findings`, {
    method: 'PUT',
    json: { kind, cell_index: cell, allowed },
    auth: true,
  });
  if (!r.ok) fail(slug, r.status);
  redirect(`/manage/${slug}`);
}

export async function deleteAction(slug: string, _form: FormData): Promise<void> {
  await requireUser();
  if (!SLUG.test(slug)) redirect('/manage');
  const r = await apiJson<void>(`/notebooks/${slug}`, { method: 'DELETE', auth: true });
  if (!r.ok) fail(slug, r.status);
  redirect('/manage');
}

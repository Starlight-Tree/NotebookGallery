'use client';

import { useActionState } from 'react';
import { uploadAction } from '../actions/notebooks.ts';
import NotebookFields from './NotebookFields.tsx';

export default function UploadForm() {
  const [state, action, pending] = useActionState(uploadAction, undefined);
  return (
    <form action={action}>
      {state?.error && (
        <p className="err" role="alert">
          {state.error}
        </p>
      )}
      <div className="field">
        <label htmlFor="file">ノートブック（.ipynb。出力つき）</label>
        <input id="file" name="file" type="file" accept=".ipynb,application/json" required />
        <span className="hint">5 MB まで。アップロードすると、公開してよいかを自動で検査します（値は表示しません）。</span>
      </div>
      <NotebookFields />
      <button type="submit" className="btn primary" disabled={pending}>
        {pending ? '処理しています…（数十秒かかることがあります）' : 'アップロード'}
      </button>
    </form>
  );
}

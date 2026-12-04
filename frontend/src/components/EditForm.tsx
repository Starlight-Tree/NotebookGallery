'use client';

import { useActionState } from 'react';
import { updateAction } from '../actions/notebooks.ts';
import type { Notebook } from '../lib/api.ts';
import NotebookFields from './NotebookFields.tsx';

export default function EditForm({ nb }: { nb: Notebook }) {
  const [state, action, pending] = useActionState(updateAction.bind(null, nb.slug), undefined);
  return (
    <form action={action}>
      {state?.error && (
        <p className="err" role="alert">
          {state.error}
        </p>
      )}
      {state?.saved && <p className="okmsg">保存しました。</p>}
      <NotebookFields values={nb} titleRequired />
      <button type="submit" className="btn primary" disabled={pending}>
        {pending ? '保存しています…' : '保存'}
      </button>
    </form>
  );
}

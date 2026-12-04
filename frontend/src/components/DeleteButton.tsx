'use client';

import { deleteAction } from '../actions/notebooks.ts';

// 削除は、元に戻せない。押したあとに、もう一度確かめる。
export default function DeleteButton({ slug }: { slug: string }) {
  return (
    <form
      action={deleteAction.bind(null, slug)}
      onSubmit={(e) => {
        if (!window.confirm('このノートブックを削除します。元に戻せません。')) e.preventDefault();
      }}
    >
      <button type="submit" className="btn danger">
        削除する
      </button>
    </form>
  );
}

// アップロードと編集で共通の入力欄（題・プラットフォーム・手法・コンペのリンク・Colab のパス）。
type Values = { title?: string; platform?: string; method?: string; competition_url?: string; colab_path?: string };

export default function NotebookFields({ values = {}, titleRequired = false }: { values?: Values; titleRequired?: boolean }) {
  return (
    <>
      <div className="field">
        <label htmlFor="title">題材{titleRequired ? '' : '（空なら、ノートブックの先頭の見出し）'}</label>
        <input id="title" name="title" type="text" maxLength={200} required={titleRequired} defaultValue={values.title ?? ''} />
      </div>
      <div className="field">
        <label htmlFor="platform">プラットフォーム</label>
        <input id="platform" name="platform" type="text" maxLength={60} placeholder="Kaggle・Nishika など" defaultValue={values.platform ?? ''} />
      </div>
      <div className="field">
        <label htmlFor="method">手法</label>
        <input id="method" name="method" type="text" maxLength={200} placeholder="LightGBM, LIME など" defaultValue={values.method ?? ''} />
      </div>
      <div className="field">
        <label htmlFor="competition_url">コンペのページ（URL）</label>
        <input id="competition_url" name="competition_url" type="url" maxLength={500} placeholder="https://" defaultValue={values.competition_url ?? ''} />
      </div>
      <div className="field">
        <label htmlFor="colab_path">Colab で開く（GitHub のパス）</label>
        <input id="colab_path" name="colab_path" type="text" maxLength={300} placeholder="owner/repo/blob/main/notebooks/x.ipynb" defaultValue={values.colab_path ?? ''} />
        <span className="hint">入れたときだけ、ノートブックのページに「Colab で開く」のボタンを出します。</span>
      </div>
    </>
  );
}

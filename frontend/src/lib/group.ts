// 一覧を、課題の種類（task）ごとの組にする。静的サイト（gallery/build.py の group_cards）と同じ規則。
// 並びは、TASK_ORDER にある種類が先、そのほかは出てきた順、task が無いものは最後の「Other」。
// どれにも task が無いときは、見出しなしの 1 組にする。
export const TASK_ORDER: readonly string[] = ['Classification', 'Regression', 'Time Series', 'Clustering'];
export const OTHER = 'Other';

export type Group<T> = { name: string; items: T[] };

export function groupByTask<T extends { task: string }>(items: T[], order: readonly string[] = TASK_ORDER): Group<T>[] {
  if (items.length === 0) return [];
  if (!items.some((i) => i.task)) return [{ name: '', items }];
  const present = new Set(items.filter((i) => i.task).map((i) => i.task)); // 出てきた順
  const names = [...new Set(order)].filter((t) => present.has(t));
  for (const t of present) if (!names.includes(t)) names.push(t);
  const groups = names.map((name) => ({ name, items: items.filter((i) => i.task === name) }));
  const rest = items.filter((i) => !i.task);
  if (rest.length > 0) groups.push({ name: OTHER, items: rest });
  return groups;
}

import { describe, expect, it } from 'vitest';
import { groupByTask } from './group.ts';

const item = (slug: string, task: string) => ({ slug, task });

describe('groupByTask', () => {
  it('決めた並び → 新しい種類（出てきた順）→ その他', () => {
    const items = [item('a', '回帰'), item('b', ''), item('c', '分類'), item('d', '自然言語処理'), item('e', '分類'), item('f', '音声')];
    const groups = groupByTask(items, ['分類', '回帰', '時系列']);
    expect(groups.map((g) => g.name)).toEqual(['分類', '回帰', '自然言語処理', '音声', 'その他']);
    expect(groups[0]?.items.map((i) => i.slug)).toEqual(['c', 'e']); // 種類の中は、元の並び
    expect(groups[4]?.items.map((i) => i.slug)).toEqual(['b']);
  });
  it('どれにも task が無ければ、見出しなしの 1 組', () => {
    const items = [item('a', ''), item('b', '')];
    expect(groupByTask(items)).toEqual([{ name: '', items }]);
    expect(groupByTask([])).toEqual([]);
  });
  it('既定の並びは 分類・回帰・時系列・クラスタリング', () => {
    const items = [item('k', 'クラスタリング'), item('t', '時系列'), item('r', '回帰'), item('c', '分類')];
    expect(groupByTask(items).map((g) => g.name)).toEqual(['分類', '回帰', '時系列', 'クラスタリング']);
  });
});

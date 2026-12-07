import { describe, expect, it } from 'vitest';
import { groupByTask } from './group.ts';

const item = (slug: string, task: string) => ({ slug, task });

describe('groupByTask', () => {
  it('決めた並び → 新しい種類（出てきた順）→ Other', () => {
    const items = [item('a', 'Regression'), item('b', ''), item('c', 'Classification'), item('d', 'Natural Language Processing'), item('e', 'Classification'), item('f', 'Speech')];
    const groups = groupByTask(items, ['Classification', 'Regression', 'Time Series']);
    expect(groups.map((g) => g.name)).toEqual(['Classification', 'Regression', 'Natural Language Processing', 'Speech', 'Other']);
    expect(groups[0]?.items.map((i) => i.slug)).toEqual(['c', 'e']); // 種類の中は、元の並び
    expect(groups[4]?.items.map((i) => i.slug)).toEqual(['b']);
  });
  it('どれにも task が無ければ、見出しなしの 1 組', () => {
    const items = [item('a', ''), item('b', '')];
    expect(groupByTask(items)).toEqual([{ name: '', items }]);
    expect(groupByTask([])).toEqual([]);
  });
  it('既定の並びは Classification・Regression・Time Series・Clustering', () => {
    const items = [item('k', 'Clustering'), item('t', 'Time Series'), item('r', 'Regression'), item('c', 'Classification')];
    expect(groupByTask(items).map((g) => g.name)).toEqual(['Classification', 'Regression', 'Time Series', 'Clustering']);
  });
});

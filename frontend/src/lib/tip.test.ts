import { describe, expect, it } from 'vitest';
import { placeTip } from './tip.ts';

const view = { width: 1000, height: 800 };
const tip = { width: 300, height: 30 };

describe('placeTip', () => {
  it('題の下に、題の左端にそろえて置く', () => {
    expect(placeTip({ left: 100, top: 200, bottom: 224 }, tip, view)).toEqual({ left: 100, top: 230 });
  });
  it('右に出るときは、画面の内側へ寄せる', () => {
    expect(placeTip({ left: 900, top: 200, bottom: 224 }, tip, view).left).toBe(700 - 8);
  });
  it('左に出るときは、8px の余白まで', () => {
    expect(placeTip({ left: -20, top: 200, bottom: 224 }, tip, view).left).toBe(8);
  });
  it('下に入らないときは、題の上に置く', () => {
    expect(placeTip({ left: 100, top: 760, bottom: 784 }, tip, view)).toEqual({ left: 100, top: 724 });
  });
});

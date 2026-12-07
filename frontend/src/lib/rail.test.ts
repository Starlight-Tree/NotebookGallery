import { describe, expect, it } from 'vitest';
import { wrapScroll } from './rail.ts';

describe('wrapScroll', () => {
  it('本物の範囲（1 組目の始まり〜2 組目の手前）では動かさない', () => {
    expect(wrapScroll(400, 400)).toBe(400);
    expect(wrapScroll(798, 400)).toBe(798);
  });
  it('前の写しに入ったら 1 組ぶん右へ', () => {
    expect(wrapScroll(0, 400)).toBe(400);
    expect(wrapScroll(120, 400)).toBe(520);
  });
  it('後ろの写しに入ったら 1 組ぶん左へ', () => {
    expect(wrapScroll(800, 400)).toBe(400);
    expect(wrapScroll(1000, 400)).toBe(600);
  });
  it('幅が 0（狭い画面で写しを隠しているとき）は何もしない', () => {
    expect(wrapScroll(50, 0)).toBe(50);
  });
});

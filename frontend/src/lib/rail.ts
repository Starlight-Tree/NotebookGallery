// 無限に回る段（Rail）の位置合わせ。同じカードの写しを前後に 1 組ずつ置き（[写し][本物][写し]）、
// 左端が最初の写しに入ったら 1 組ぶん右へ、2 組目の始まりを越えたら 1 組ぶん左へ、見た目が同じ位置へ戻す。
// setWidth は、1 組（カード n 枚）の幅。静的サイトの gallery/static/rail.js と同じ規則。
export function wrapScroll(x: number, setWidth: number): number {
  if (setWidth <= 0) return x;
  if (x < setWidth - 1) return x + setWidth;
  if (x >= 2 * setWidth - 1) return x - setWidth;
  return x;
}

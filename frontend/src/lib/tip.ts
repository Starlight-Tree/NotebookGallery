// 切れている題の全文（Tip）を置く位置。題の下に出し、下に入らなければ上に出す。横は画面の内側に収める。
// 静的サイトの gallery/static/list.js と同じ置き方。
export type Box = { left: number; top: number; bottom: number };

export function placeTip(anchor: Box, tip: { width: number; height: number }, view: { width: number; height: number }, gap = 6) {
  const left = Math.max(8, Math.min(anchor.left, view.width - tip.width - 8));
  const below = anchor.bottom + gap;
  const top = below + tip.height + 8 <= view.height ? below : Math.max(8, anchor.top - gap - tip.height);
  return { left, top };
}

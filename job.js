/* 사진 1장 분석 — 작업 스레드(worker.js)와 화면 스레드(예비)가 함께 사용 */
function analyze(img, area, say) {
  say('두 그림 맞추는 중…');
  const y = Core.toYCC(img), al = Core.align(y, area);
  if (!al) return null;
  say('다른 곳 찾는 중…');
  const wp = Core.warp(y, al), score = Core.diffMap(wp, Core.DEF), found = Core.pick(score, wp, Core.DEF, 14);
  const rgba = p => {
    const n = wp.W * wp.H, o = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      const Y = p.Y[i], cb = p.Cb[i], cr = p.Cr[i];
      o[4*i] = Y + 1.402 * cr; o[4*i+1] = Y - 0.344 * cb - 0.714 * cr; o[4*i+2] = Y + 1.772 * cb; o[4*i+3] = 255;
    }
    return o;
  };
  return { W: wp.W, H: wp.H, A: rgba(wp.A), B: rgba(wp.B), found };
}

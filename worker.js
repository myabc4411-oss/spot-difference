/* 분석을 화면과 분리해서 실행 */
importScripts('core.js', 'job.js');
onmessage = e => {
  try {
    const r = analyze(e.data.img, e.data.area, t => postMessage({ t }));
    postMessage({ r }, r ? [r.A.buffer, r.B.buffer] : []);
  } catch (x) { postMessage({ e: String(x) }); }
};

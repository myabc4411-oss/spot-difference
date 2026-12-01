// 틀린그림 자동 탐지 엔진 (브라우저/Node 공용, 외부 라이브러리 없음)
const Core = (() => {
  const F = n => new Float32Array(n);

  function toYCC(img) {
    const { width: w, height: h, data: d } = img, n = w * h;
    const Y = F(n), Cb = F(n), Cr = F(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const r = d[p], g = d[p + 1], b = d[p + 2];
      Y[i] = 0.299 * r + 0.587 * g + 0.114 * b;
      Cb[i] = -0.169 * r - 0.331 * g + 0.5 * b;
      Cr[i] = 0.5 * r - 0.419 * g - 0.081 * b;
    }
    return { w, h, Y, Cb, Cr };
  }

  // 적분영상 방식의 상자 평균
  function box(src, w, h, r, out) {
    out = out || F(w * h);
    const tmp = F(w * h);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let s = 0, c = 0;
      for (let x = 0; x <= r && x < w; x++) { s += src[o + x]; c++; }
      for (let x = 0; x < w; x++) {
        tmp[o + x] = s / c;
        if (x + r + 1 < w) { s += src[o + x + r + 1]; c++; }
        if (x - r >= 0) { s -= src[o + x - r]; c--; }
      }
    }
    const col = new Float64Array(w);
    let c = 0;
    for (let y = 0; y <= r && y < h; y++) { for (let x = 0; x < w; x++) col[x] += tmp[y * w + x]; c++; }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) out[y * w + x] = col[x] / c;
      if (y + r + 1 < h) { const o = (y + r + 1) * w; for (let x = 0; x < w; x++) col[x] += tmp[o + x]; c++; }
      if (y - r >= 0) { const o = (y - r) * w; for (let x = 0; x < w; x++) col[x] -= tmp[o + x]; c--; }
    }
    return out;
  }

  // 특징점(모서리) 검출: 칸마다 골고루
  function corners(g, w, h, roi) {
    const n = w * h, xx = F(n), yy = F(n), xy = F(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, gx = g[i + 1] - g[i - 1], gy = g[i + w] - g[i - w];
      xx[i] = gx * gx; yy[i] = gy * gy; xy[i] = gx * gy;
    }
    const a = box(xx, w, h, 3), b = box(yy, w, h, 3), c = box(xy, w, h, 3), R = F(n);
    for (let i = 0; i < n; i++) {
      const t = a[i] + b[i], d = Math.sqrt((a[i] - b[i]) ** 2 + 4 * c[i] * c[i]);
      R[i] = (t - d) / 2;
    }
    const cell = Math.max(14, Math.round(w / 60)), pts = [];
    const x0 = Math.max(14, roi.x0), x1 = Math.min(w - 15, roi.x1), y0 = Math.max(14, roi.y0), y1 = Math.min(h - 15, roi.y1);
    for (let cy = y0; cy < y1; cy += cell) for (let cx = x0; cx < x1; cx += cell) {
      const found = [];
      for (let k = 0; k < 2; k++) {
        let best = 12, bx = -1, by = -1;
        for (let y = cy; y < Math.min(y1, cy + cell); y++) for (let x = cx; x < Math.min(x1, cx + cell); x++) {
          const v = R[y * w + x];
          if (v > best && found.every(p => Math.abs(p.x - x) + Math.abs(p.y - y) > 7)) { best = v; bx = x; by = y; }
        }
        if (bx >= 0) found.push({ x: bx, y: by, s: best });
      }
      pts.push(...found);
    }
    pts.sort((p, q) => q.s - p.s);
    return pts.slice(0, 2600);
  }

  const DN = 169;
  function describe(g, w, pts) {
    const D = F(pts.length * DN);
    pts.forEach((p, k) => {
      let m = 0, j = k * DN;
      for (let dy = -12; dy <= 12; dy += 2) for (let dx = -12; dx <= 12; dx += 2) { const v = g[(p.y + dy) * w + p.x + dx]; D[j++] = v; m += v; }
      m /= DN; let s = 0;
      for (j = k * DN; j < (k + 1) * DN; j++) { D[j] -= m; s += D[j] * D[j]; }
      s = Math.sqrt(s) || 1;
      for (j = k * DN; j < (k + 1) * DN; j++) D[j] /= s;
    });
    return D;
  }

  // 한 사진 안에서 "일정 거리 이상 떨어진" 닮은 점끼리 짝짓기
  function match(pts, D, ok) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const A = pts[i];
      let b1 = -2, b2 = -2, j1 = -1;
      const cand = [];
      const oi = i * DN;
      for (let j = 0; j < pts.length; j++) {
        const B = pts[j];
        if (!ok(A, B)) continue;
        let s = 0; const oj = j * DN;
        for (let k = 0; k < DN; k++) s += D[oi + k] * D[oj + k];
        if (s > b2) {
          cand.push([s, j]);
          if (s > b1) { b1 = s; j1 = j; }
          b2 = Math.max(b2, Math.min(s, b1 - 0.0));
          if (cand.length > 40) { cand.sort((p, q) => q[0] - p[0]); cand.length = 12; b2 = cand[11][0]; }
        }
      }
      if (j1 < 0 || b1 < 0.72) continue;
      let second = -1;
      for (const [s, j] of cand) if (j !== j1 && Math.hypot(pts[j].x - pts[j1].x, pts[j].y - pts[j1].y) > 8 && s > second) second = s;
      if (second > -1 && (1 - b1) > 0.86 * (1 - second)) continue;
      out.push({ a: A, b: pts[j1], s: b1 });
    }
    out.sort((p, q) => q.s - p.s);
    return out;
  }

  function solve(M, v) {
    const n = v.length;
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-10) return null;
      [M[c], M[p]] = [M[p], M[c]]; [v[c], v[p]] = [v[p], v[c]];
      for (let r = c + 1; r < n; r++) {
        const f = M[r][c] / M[c][c];
        for (let k = c; k < n; k++) M[r][k] -= f * M[c][k];
        v[r] -= f * v[c];
      }
    }
    const x = new Array(n);
    for (let r = n - 1; r >= 0; r--) { let s = v[r]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
    return x;
  }

  // 최소제곱 투영변환 (좌표를 1/1000로 줄여 계산)
  function fitH(ms) {
    const M = Array.from({ length: 8 }, () => new Array(8).fill(0)), v = new Array(8).fill(0), k = 0.001;
    for (const m of ms) {
      const x = m.a.x * k, y = m.a.y * k, u = m.b.x * k, t = m.b.y * k;
      for (const [row, val] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -t * x, -t * y], t]]) {
        for (let i = 0; i < 8; i++) { if (!row[i]) continue; for (let j = 0; j < 8; j++) M[i][j] += row[i] * row[j]; v[i] += row[i] * val; }
      }
    }
    const h = solve(M, v);
    return h && [h[0], h[1], h[2] / k, h[3], h[4], h[5] / k, h[6] * k, h[7] * k, 1];
  }
  const map = (H, x, y) => { const z = H[6] * x + H[7] * y + 1; return [(H[0] * x + H[1] * y + H[2]) / z, (H[3] * x + H[4] * y + H[5]) / z]; };

  function ransac(ms, w) {
    let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
    const tol = Math.max(2.5, w / 450), tol2 = tol * tol;
    const inl = H => ms.filter(m => { const p = map(H, m.a.x, m.a.y); return (p[0] - m.b.x) ** 2 + (p[1] - m.b.y) ** 2 < tol2; });
    let best = [], bestH = null;
    if (ms.length < 8) return null;
    for (let it = 0; it < 5000; it++) {
      const s = [];
      // 가까운 점 위주 표본: 정답 짝을 함께 뽑을 확률 상승
      s.push(ms[rnd(ms.length)]);
      let guard = 0;
      while (s.length < 4 && guard++ < 200) {
        const m = ms[rnd(ms.length)];
        const dx = (m.b.x - m.a.x) - (s[0].b.x - s[0].a.x), dy = (m.b.y - m.a.y) - (s[0].b.y - s[0].a.y);
        if (Math.abs(dx) < w * 0.06 && Math.abs(dy) < w * 0.06 && s.every(q => Math.hypot(q.a.x - m.a.x, q.a.y - m.a.y) > w * 0.03)) s.push(m);
      }
      if (s.length < 4) continue;
      const H = fitH(s);
      if (!H || Math.abs(H[0] - 1) > 0.3 || Math.abs(H[4] - 1) > 0.3 || Math.abs(H[1]) > 0.25 || Math.abs(H[3]) > 0.25) continue;
      const q = inl(H);
      if (q.length > best.length) { best = q; bestH = H; }
    }
    for (let k = 0; k < 4 && best.length >= 8; k++) {
      const H = fitH(best); if (!H) break;
      const q = inl(H); if (q.length < best.length * 0.9) break;
      best = q; bestH = H;
    }
    return best.length >= 12 ? { H: bestH, inliers: best } : null;
  }

  function sample(src, w, h, x, y) {
    x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x; y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
    const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * w + xi;
    return (src[i] * (1 - fx) + src[i + 1] * fx) * (1 - fy) + (src[i + w] * (1 - fx) + src[i + w + 1] * fx) * fy;
  }

  const pct = (arr, q) => { const a = Array.from(arr).sort((p, r) => p - r); return a[Math.max(0, Math.min(a.length - 1, Math.round(q * (a.length - 1))))]; };

  // 1단계: 두 그림의 위치 관계 찾기. area 는 왼쪽(또는 위) 그림을 손으로 지정한 영역(선택)
  function align(ycc, area) {
    const { w, h } = ycc, g = box(ycc.Y, w, h, 1);
    const pts = corners(g, w, h, { x0: 0, y0: 0, x1: w, y1: h }), D = describe(g, w, pts);
    const inA = p => !area || (p.x >= area.x0 && p.x <= area.x1 && p.y >= area.y0 && p.y <= area.y1);
    let best = null;
    for (const dir of ['side', 'stack']) {
      const ok = dir === 'side'
        ? (A, B) => inA(A) && B.x - A.x > w * 0.18 && B.x - A.x < w * 0.75 && Math.abs(B.y - A.y) < h * 0.12
        : (A, B) => inA(A) && B.y - A.y > h * 0.18 && B.y - A.y < h * 0.75 && Math.abs(B.x - A.x) < w * 0.12;
      const ms = match(pts, D, ok), r = ransac(ms, w);
      if (r && (!best || r.inliers.length > best.inliers.length)) best = { ...r, dir, matches: ms.length };
      if (best && best.inliers.length > 80) break;
    }
    if (!best) return null;
    let roi;
    if (area) roi = area;
    else {
      const xs = best.inliers.map(m => m.a.x), ys = best.inliers.map(m => m.a.y);
      const pad = Math.round(w * 0.012);
      roi = { x0: pct(xs, 0.002) - pad, x1: pct(xs, 0.998) + pad, y0: pct(ys, 0.002) - pad, y1: pct(ys, 0.998) + pad };
      const bx = pct(best.inliers.map(m => m.b.x), 0.002) - pad;
      if (best.dir === 'side') roi.x1 = Math.min(roi.x1, bx);
      else roi.y1 = Math.min(roi.y1, pct(best.inliers.map(m => m.b.y), 0.002) - pad);
    }
    roi = { x0: Math.max(0, Math.round(roi.x0)), y0: Math.max(0, Math.round(roi.y0)), x1: Math.min(w, Math.round(roi.x1)), y1: Math.min(h, Math.round(roi.y1)) };
    best.roi = roi;
    if (!area) { trim(ycc, best); best.edges = edges(best.inliers, w); }
    return best;
  }

  // 테두리(빨강/노랑)와 하단 시간 막대 잘라내기
  function trim(ycc, al) {
    const { w, h } = ycc, r = al.roi;
    const bad = (x0, y0, dx, dy, len) => {
      let c = 0, t = 0;
      for (let k = 0; k < len; k += 3) {
        const x = x0 + dx * k, y = y0 + dy * k, i = y * w + x, p = map(al.H, x, y);
        const cb = ycc.Cb[i], cr = ycc.Cr[i];
        const d = Math.abs(cb - sample(ycc.Cb, w, h, p[0], p[1])) + Math.abs(cr - sample(ycc.Cr, w, h, p[0], p[1]));
        const frame = (cr > 55 && cb > -60 && cb < 20 && d > 35) || d > 70;
        const bar = cb > 45 && cr < -35;
        if (frame || bar) c++; t++;
      }
      return c / t > 0.35;
    };
    const lim = Math.round(w * 0.05);
    const scan = (side) => {
      let last = -1;
      for (let k = 0; k < lim; k++) {
        const W = r.x1 - r.x0, H = r.y1 - r.y0;
        const b = side === 0 ? bad(r.x0 + k, r.y0, 0, 1, H) : side === 1 ? bad(r.x1 - 1 - k, r.y0, 0, 1, H)
          : side === 2 ? bad(r.x0, r.y0 + k, 1, 0, W) : bad(r.x0, r.y1 - 1 - k, 1, 0, W);
        if (b) last = k;
      }
      if (last >= 0) { const d = last + 4; if (side === 0) r.x0 += d; else if (side === 1) r.x1 -= d; else if (side === 2) r.y0 += d; else r.y1 -= d; }
    };
    for (const s of [3, 2, 0, 1]) scan(s);
  }

  // 기울어진 사진에서도 그림 네 변을 직선으로 추정 (특징점의 바깥 경계)
  function edges(inl, w) {
    const side = (u, v, sign) => {
      const us = inl.map(u), lo = pct(us, 0.01), hi = pct(us, 0.99), N = 9, pts = [];
      for (let k = 0; k < N; k++) {
        const a = lo + (hi - lo) * k / N, b = lo + (hi - lo) * (k + 1) / N;
        const vs = inl.filter(m => u(m) >= a && u(m) <= b).map(m => sign * v(m));
        if (vs.length >= 4) pts.push([(a + b) / 2, pct(vs, 0.99)]);
      }
      if (pts.length < 3) return null;
      const sl = [];
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) sl.push((pts[j][1] - pts[i][1]) / (pts[j][0] - pts[i][0]));
      const k = Math.max(-0.12, Math.min(0.12, pct(sl, 0.5))), c = pct(pts.map(p => p[1] - k * p[0]), 0.8) + w * 0.006;
      return { k, c, sign };
    };
    const X = m => m.a.x, Y = m => m.a.y;
    return { top: side(X, Y, -1), bottom: side(X, Y, 1), left: side(Y, X, -1), right: side(Y, X, 1) };
  }
  // 점(x,y)이 네 변 안쪽으로 g 이상 들어와 있는지
  function inside(E, x, y, g) {
    if (!E) return true;
    for (const [l, u, v] of [[E.top, x, y], [E.bottom, x, y], [E.left, y, x], [E.right, y, x]])
      if (l && l.sign * v > l.k * u + l.c - g) return false;
    return true;
  }

  // 2단계: 오른쪽 그림을 왼쪽 위치로 옮기고 미세 보정
  function warp(ycc, al) {
    const { w, h } = ycc, { x0, y0, x1, y1 } = al.roi, W = x1 - x0, H_ = y1 - y0, n = W * H_;
    const A = { Y: F(n), Cb: F(n), Cr: F(n) }, B = { Y: F(n), Cb: F(n), Cr: F(n) };
    const mx = F(n), my = F(n);
    for (let y = 0; y < H_; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, j = (y + y0) * w + x + x0, p = map(al.H, x + x0, y + y0);
      A.Y[i] = ycc.Y[j]; A.Cb[i] = ycc.Cb[j]; A.Cr[i] = ycc.Cr[j];
      mx[i] = p[0]; my[i] = p[1]; B.Y[i] = sample(ycc.Y, w, h, p[0], p[1]);
    }
    // 국소 어긋남(화면 휘어짐) 측정: 격자 블록 정합 후 중앙값으로 매끈하게
    const step = 24, S = 24, R = 7, gw = Math.floor(W / step) + 1, gh = Math.floor(H_ / step) + 1;
    const fx = F(gw * gh), fy = F(gw * gh), good = new Uint8Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const cx = Math.min(W - S - 1, Math.max(0, gx * step - S / 2)) | 0, cy = Math.min(H_ - S - 1, Math.max(0, gy * step - S / 2)) | 0;
      let ma = 0, ma2 = 0, c = 0;
      for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) { const v = A.Y[(cy + y) * W + cx + x]; ma += v; ma2 += v * v; c++; }
      ma /= c; const sa = Math.sqrt(Math.max(0, ma2 / c - ma * ma));
      if (sa < 9) continue;
      let best = -1, bx = 0, by = 0;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if (cx + dx < 0 || cy + dy < 0 || cx + dx + S >= W || cy + dy + S >= H_) continue;
        let mb = 0, mb2 = 0, ab = 0;
        for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) {
          const a = A.Y[(cy + y) * W + cx + x], b = B.Y[(cy + dy + y) * W + cx + dx + x]; mb += b; mb2 += b * b; ab += a * b;
        }
        mb /= c; const sb = Math.sqrt(Math.max(1, mb2 / c - mb * mb)), ncc = (ab / c - ma * mb) / (sa * sb);
        if (ncc > best) { best = ncc; bx = dx; by = dy; }
      }
      if (best > 0.7) { const k = gy * gw + gx; fx[k] = bx; fy[k] = by; good[k] = 1; }
    }
    const sx = F(gw * gh), sy = F(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      let r = 2, lx = [], ly = [];
      while (lx.length < 6 && r < Math.max(gw, gh)) {
        lx = []; ly = [];
        for (let v = Math.max(0, gy - r); v <= Math.min(gh - 1, gy + r); v++) for (let u = Math.max(0, gx - r); u <= Math.min(gw - 1, gx + r); u++)
          if (good[v * gw + u]) { lx.push(fx[v * gw + u]); ly.push(fy[v * gw + u]); }
        r++;
      }
      if (lx.length) { sx[gy * gw + gx] = pct(lx, 0.5); sy[gy * gw + gx] = pct(ly, 0.5); }
    }
    const ssx = box(sx, gw, gh, 1), ssy = box(sy, gw, gh, 1);
    const B0 = F(n); B0.set(B.Y);
    for (let y = 0; y < H_; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, dx = sample(ssx, gw, gh, x / step, y / step), dy = sample(ssy, gw, gh, x / step, y / step);
      const qx = Math.min(W - 1, Math.max(0, x + dx)), qy = Math.min(H_ - 1, Math.max(0, y + dy));
      const px = sample(mx, W, H_, qx, qy) + (x + dx - qx), py = sample(my, W, H_, qx, qy) + (y + dy - qy);
      B.Y[i] = sample(ycc.Y, w, h, px, py); B.Cb[i] = sample(ycc.Cb, w, h, px, py); B.Cr[i] = sample(ycc.Cr, w, h, px, py);
      B0[i] = px; A.py = A.py || F(n); A.py[i] = py;
    }
    return { W, H: H_, A, B, mapX: B0, mapY: A.py, edges: al.edges, x0, y0 };
  }

  // 3단계: 차이 점수
  function diffMap(wp, P) {
    const { W, H, A, B } = wp, n = W * H, u = Math.max(1, W / 700);
    const r = v => Math.max(1, Math.round(v * u));
    const blur = (s, k) => box(box(s, W, H, k), W, H, k);
    const a = blur(A.Y, 1), b = blur(B.Y, 1);
    const prep = Y => {
      const m = box(Y, W, H, r(7)), hp = F(n), sq = F(n);
      for (let i = 0; i < n; i++) { hp[i] = Y[i] - m[i]; sq[i] = hp[i] * hp[i]; }
      const s = box(sq, W, H, r(7));
      for (let i = 0; i < n; i++) s[i] = Math.sqrt(s[i]);
      return { hp, s, m };
    };
    const pa = prep(a), pb = prep(b);
    // 조명/반사처럼 넓게 변하는 차이는 제거
    const low = (p, q) => { const d = F(n); for (let i = 0; i < n; i++) d[i] = p[i] - q[i]; return box(box(d, W, H, r(36)), W, H, r(36)); };
    const ab = blur(A.Cb, 2), ar = blur(A.Cr, 2), bb = blur(B.Cb, 2), br = blur(B.Cr, 2), ay = blur(A.Y, 3), by = blur(B.Y, 3);
    const lcb = low(ab, bb), lcr = low(ar, br), ly = low(ay, by);
    const best = F(n).fill(1e9), tmp = F(n), out = F(n);
    const R = P.search;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      for (let y = 0; y < H; y++) {
        const yy = Math.min(H - 1, Math.max(0, y + dy));
        for (let x = 0; x < W; x++) {
          const xx = Math.min(W - 1, Math.max(0, x + dx)), i = y * W + x, j = yy * W + xx;
          const st = Math.abs(pa.hp[i] - pb.hp[j]) / (Math.max(pa.s[i], pb.s[j]) + P.k);
          const col = Math.abs(ab[i] - bb[j] - lcb[i]) + Math.abs(ar[i] - br[j] - lcr[i]);
          const lum = Math.abs(ay[i] - by[j] - ly[i]);
          tmp[i] = P.ws * Math.min(st, 2.5) + P.wc * Math.min(col, 60) + P.wl * Math.min(lum, 80);
        }
      }
      box(tmp, W, H, r(P.win), out);
      for (let i = 0; i < n; i++) if (out[i] < best[i]) best[i] = out[i];
    }
    return best;
  }

  // 4단계: 점수가 높은 덩어리를 순서대로 고르기
  function pick(score0, wp, P, max) {
    const W = wp.W, H = wp.H, score = Float32Array.from(score0);
    // 한쪽 그림에만 있는 작고 아주 밝은 점은 유리 반사로 보고 낮춤
    const g = F(W * H), mb = box(wp.B.Y, W, H, 10), ma = box(wp.A.Y, W, H, 10);
    for (let i = 0; i < W * H; i++) {
      const spotB = wp.B.Y[i] > P.gy && wp.B.Y[i] - mb[i] > P.gd && wp.A.Y[i] < wp.B.Y[i] - 45;
      const spotA = wp.A.Y[i] > P.gy && wp.A.Y[i] - ma[i] > P.gd && wp.B.Y[i] < wp.A.Y[i] - 45;
      if (spotA || spotB) g[i] = 1;
    }
    const gm = box(g, W, H, 9);
    for (let i = 0; i < W * H; i++) if (gm[i] > 0.015) score[i] *= P.gf;
    const n = W * H, margin = Math.round(W * P.margin), t = pct(sub(score, W, H, margin), P.q);
    const ok = new Uint8Array(n), eg = W * P.edge;
    for (let y = margin; y < H - margin; y++) for (let x = margin; x < W - margin; x++) if (inside(wp.edges, x + wp.x0, y + wp.y0, eg)) ok[y * W + x] = 1;
    const ex = F(n);
    for (let y = margin; y < H - margin; y++) for (let x = margin; x < W - margin; x++) { const i = y * W + x; if (ok[i]) ex[i] = Math.max(0, score[i] - t); }
    const rad = Math.round(W * P.rad), mass = box(ex, W, H, rad);
    for (let i = 0; i < n; i++) mass[i] = mass[i] * (1 - P.peak) + ex[i] * P.peak;
    const found = [], used = new Uint8Array(n);
    const gap = Math.round(W * 0.075);
    while (found.length < max) {
      let bv = 0, bi = -1;
      for (let y = margin; y < H - margin; y++) for (let x = margin; x < W - margin; x++) { const i = y * W + x; if (ok[i] && !used[i] && mass[i] > bv) { bv = mass[i]; bi = i; } }
      if (bi < 0) break;
      const cx = bi % W, cy = (bi / W) | 0;
      found.push({ x: cx, y: cy, r: Math.round(W * 0.042), v: bv });
      for (let y = Math.max(0, cy - gap); y < Math.min(H, cy + gap); y++) for (let x = Math.max(0, cx - gap); x < Math.min(W, cx + gap); x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 < gap * gap) used[y * W + x] = 1;
    }
    return found;
  }
  function sub(s, W, H, m) { const a = []; for (let y = m; y < H - m; y += 3) for (let x = m; x < W - m; x += 3) a.push(s[y * W + x]); return a; }

  const DEF = { search: 2, k: 10, ws: 8, wc: 0.006, wl: 0.025, win: 7, margin: 0.045, q: 0.95, rad: 0.012, peak: 0.5, edge: 0.008, gy: 225, gd: 40, gf: 0.75 };

  return { toYCC, align, warp, diffMap, pick, inside, map, DEF };
})();
if (typeof module !== 'undefined') module.exports = Core;

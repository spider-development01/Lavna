/* Lavna add-on 2: load AFTER lavna-fix.js */
function lavnaFix2() {
  const CONTACT = 0.05; // edge grounding shade, 0 = off

  // 1) Clean mask edges and fill the thin strip left along the photo borders
  const snap = snapSurfaceMaskWork;
  snapSurfaceMaskWork = (rgba, w, h, raw, type) => {
    const m = snap(rgba, w, h, raw, type);
    const avg = boxBlur2D(Float32Array.from(m), w, h, 2, 1);
    for (let i = 0; i < m.length; i++) {
      if (avg[i] >= 0.75) m[i] = 1; else if (avg[i] <= 0.35) m[i] = 0;
    }
    for (let y = 0; y < h; y++) for (let k = 0; k < 3; k++) {
      m[y * w + k] = m[y * w + 3];
      m[y * w + w - 1 - k] = m[y * w + w - 4];
    }
    for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) m[(h - 1 - k) * w + x] = m[(h - 4) * w + x];
    return m;
  };

  // 2) Soft contact shade where the floor meets walls, pipes and pedestals
  const build = buildSurfaceMapAndRefl;
  buildSurfaceMapAndRefl = s => {
    build(s);
    if (!CONTACT || s.type !== 'floor' || !s.mapCanvas) return;
    const w = STATE.workW, h = STATE.workH;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(s.maskCanvas, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    const off = Float32Array.from({ length: w * h }, (_, i) => d[i * 4 + 3] > 127 ? 0 : 1);
    const near = boxBlur2D(off, w, h, Math.max(2, Math.round(Math.min(w, h) * 0.007)), 2);
    const W = s.mapCanvas.width, H = s.mapCanvas.height, mx = s.mapCanvas.getContext('2d');
    const im = mx.getImageData(0, 0, W, H);
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const j = Math.floor(py * h / H) * w + Math.floor(px * w / W);
      im.data[(py * W + px) * 4] *= 1 - CONTACT * Math.min(1, near[j] * 2);
    }
    mx.putImageData(im, 0, 0);
    uploadSurfaceTextures(s);
  };

  // 4) Full-resolution colour edges (replaces the low-resolution soft filter)
  fastGuidedAlpha = (full, bin, cw, ch) => {
    const W = full.width, H = full.height, n = W * H;
    const px = full.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const up = new Float32Array(n);
    for (let y = 0; y < H; y++) {
      const fy = clamp((y + 0.5) * ch / H - 0.5, 0, ch - 1), y0 = fy | 0, y1 = Math.min(ch - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < W; x++) {
        const fx = clamp((x + 0.5) * cw / W - 0.5, 0, cw - 1), x0 = fx | 0, x1 = Math.min(cw - 1, x0 + 1), tx = fx - x0;
        const v = (bin[y0*cw+x0] * (1-tx) + bin[y0*cw+x1] * tx) * (1-ty) + (bin[y1*cw+x0] * (1-tx) + bin[y1*cw+x1] * tx) * ty;
        up[y * W + x] = v >= 0.5 ? 1 : 0;
      }
    }
    const R = Math.max(4, Math.round(Math.max(W, H) * 0.009));
    const avg = boxBlur2D(up, W, H, R, 1);
    const inside = avg.map(v => v > 0.995 ? 1 : 0), outside = avg.map(v => v < 0.005 ? 1 : 0);
    const wi = boxBlur2D(inside, W, H, R * 3, 1), wo = boxBlur2D(outside, W, H, R * 3, 1);
    // Local floor colour and local object colour near each edge
    const F = [], B = [], tmp = new Float32Array(n);
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < n; i++) tmp[i] = px[i*4+c] * inside[i];
      F.push(boxBlur2D(tmp, W, H, R * 3, 1));
      for (let i = 0; i < n; i++) tmp[i] = px[i*4+c] * outside[i];
      B.push(boxBlur2D(tmp, W, H, R * 3, 1));
    }
    const a = Float32Array.from(up);
    for (let i = 0; i < n; i++) {
      if (avg[i] <= 0.005 || avg[i] >= 0.995 || wi[i] < 0.01 || wo[i] < 0.01) continue;
      let dot = 0, len = 0;
      for (let c = 0; c < 3; c++) {
        const b = B[c][i] / wo[i], d = F[c][i] / wi[i] - b;
        dot += (px[i*4+c] - b) * d; len += d * d;
      }
      if (len > 900) a[i] = dot / len > 0.5 ? 1 : 0; // only where the two colours clearly differ
    }
    // Remove speckles, keep a thin anti-aliased edge
    const soft = boxBlur2D(a, W, H, 1, 2);
    return Uint8ClampedArray.from(soft, v => clamp((v - 0.5) * 2 + 0.5, 0, 1) * 255);
  };

  // 3) Match Walls: two real-world parallel floor lines give the true horizon
  let pts = [];
  const hint = t => document.getElementById('hintText').textContent = t;
  const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
  const unit = v => { const l = Math.hypot(...v); return v.map(q => q / l); };

  function solve(s) {
    const W = STATE.imgW, H = STATE.imgH, cx = W / 2, cy = H / 2;
    const p = pts.map(q => [q[0] * W, q[1] * H, 1]);
    const v = cross(cross(p[0], p[1]), cross(p[2], p[3]));
    const vx = v[0] / v[2], vy = v[1] / v[2];
    if (!isFinite(vx + vy) || vy >= Math.min(...p.map(q => q[1]))) return false;
    const fov = s.persp_meta?.fov_deg || 60;
    const f = cx / Math.tan(fov * Math.PI / 360);
    const n = unit([0, f, cy - vy]);        // floor normal (down)
    const D = unit([vx - cx, vy - cy, f]);  // along the two lines
    let S = unit(cross(n, D));
    if (S[0] < 0) S = S.map(q => -q);
    const cam = s.cam_height_ft || DEFAULT_CAM_H_FT;
    const ray = [0, H * 0.82 - cy, f];
    const den = n[1] * ray[1] + n[2] * ray[2];
    if (den <= 0) return false;
    const P = ray.map(q => q * cam / den), half = cam * 0.4;
    const quad = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => {
      const Q = P.map((q, i) => q + half * (a * S[i] + b * D[i]));
      return [(f * Q[0] / Q[2] + cx) / W, (f * Q[1] / Q[2] + cy) / H];
    });
    s.quad = quad;
    s.span_w_ft = s.span_h_ft = +(half * 2).toFixed(2);
    s.rotation = 0;
    s.persp_meta = { mode: 'Matched', fov_deg: fov, roll_deg: 0,
      pitch_deg: +(Math.atan((cy - vy) / f) * 180 / Math.PI).toFixed(1),
      yaw_deg: +(Math.atan((vx - cx) / f) * 180 / Math.PI).toFixed(1),
      horizon_y: vy / H };
    return true;
  }

  const addBtn = host => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn-sm'; b.dataset.mode = 'vp'; b.textContent = 'Match Walls';
    b.onclick = () => {
      pts = []; setMode('vp');
      hint('Tap 2 points on the left wall-floor line, then 2 on the right.');
    };
    host.appendChild(b);
  };
  addBtn(document.querySelector('.tb-row-tools .tool-group'));
  addBtn(document.querySelectorAll('#mobileToolsMenu .mt-grid')[1]);

  const svg = document.getElementById('overlaySvg');
  svg.addEventListener('pointerdown', e => {
    const s = activeSurface();
    if (STATE.mode !== 'vp' || !e.isPrimary || !s || s.type !== 'floor') return;
    const q = getNormCoords(e);
    pts.push(q);
    svg.appendChild(svgEl('circle', { cx: q[0] * 1000, cy: q[1] * 1000, r: 8, fill: '#06b6d4', stroke: '#fff', 'stroke-width': 2 }));
    if (pts.length < 4) return;
    const ok = solve(s);
    pts = [];
    syncControlsFromSurface(); setMode('view'); scheduleWebGL();
    showToast(ok ? 'Perspective matched' : 'Those lines did not work. Tap points farther apart.', 4000);
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lavnaFix2);
else lavnaFix2();

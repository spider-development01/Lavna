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

  // 3) Match Walls: two real-world parallel floor lines give the true horizon
  let pts = [];
  const hint = t => document.getElementById('hintText').textContent = t;
  const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
  const unit = v => { const l = Math.hypot(...v); return v.map(q => q / l); };

  // Two upright edges give the camera tilt; one wall-floor line gives tile direction
  function solve(s, taps) {
    const W = STATE.imgW, H = STATE.imgH, cx = W / 2, cy = H / 2;
    const f = 0.75 * Math.max(W, H); // typical phone main camera
    const p = taps.map(q => [q[0] * W - cx, q[1] * H - cy, 1]);
    const v = cross(cross(p[0], p[1]), cross(p[2], p[3]));
    let n = unit([v[0], v[1], f * v[2]]);
    if (n[1] < 0) n = n.map(q => -q);
    const ray3 = q => [q[0], q[1], f];
    let D = unit(cross(n, cross(ray3(p[4]), ray3(p[5]))));
    if (D[2] < 0) D = D.map(q => -q);
    let S = unit(cross(n, D));
    if (S[0] < 0) S = S.map(q => -q);
    const cam = s.cam_height_ft || DEFAULT_CAM_H_FT;
    const ray = [0, H * 0.82 - cy, f];
    const den = n[1] * ray[1] + n[2] * ray[2];
    if (!(den > 0) || n[1] < 0.5) return false;
    const P = ray.map(q => q * cam / den), half = cam * 0.4;
    const quad = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => {
      const Q = P.map((q, i) => q + half * (a * S[i] + b * D[i]));
      return [(f * Q[0] / Q[2] + cx) / W, (f * Q[1] / Q[2] + cy) / H];
    });
    if (!quad.flat().every(isFinite)) return false;
    s.quad = quad; s.match = taps;
    s.span_w_ft = s.span_h_ft = +(half * 2).toFixed(2);
    s.rotation = 0;
    const deg = r => +(r * 180 / Math.PI).toFixed(1);
    s.persp_meta = { mode: 'Matched', fov_deg: deg(2 * Math.atan(cx / f)),
      pitch_deg: deg(Math.asin(n[2])), roll_deg: deg(Math.atan2(n[0], n[1])),
      yaw_deg: deg(Math.atan2(D[0], D[2])), horizon_y: (cy - f * n[2] / n[1]) / H };
    return true;
  }

  // Changing camera height must keep the matched perspective
  const resolve = resolvePerspective3D;
  resolvePerspective3D = () => {
    const s = activeSurface();
    if (s?.persp_meta?.mode === 'Matched' && solve(s, s.match)) {
      syncControlsFromSurface(); drawOverlay(); scheduleWebGL();
    } else resolve();
  };

  const addBtn = host => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn-sm'; b.dataset.mode = 'vp'; b.textContent = 'Fix Perspective';
    b.onclick = () => {
      pts = []; setMode('vp');
      hint('Tap top and bottom of an upright edge, then of another, then 2 points on a wall-floor line.');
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
    if (pts.length < 6) return;
    const ok = solve(s, pts);
    pts = [];
    syncControlsFromSurface(); setMode('view'); scheduleWebGL();
    showToast(ok ? 'Perspective matched' : 'That did not work. Tap points farther apart.', 4000);
  });

  // Auto 3D: blur the old floor so stains don't vote on the perspective
  const auto = solvePerspective3DJS;
  solvePerspective3DJS = (m, w, h, cam) => {
    const real = STATE.origCanvas, W = real.width, H = real.height;
    const mk = (a, b) => { const c = document.createElement('canvas'); c.width = a; c.height = b; return c; };
    let core = m; for (let k = 0; k < 6; k++) core = erodeBin(core, w, h);
    const mask = mk(w, h), md = mask.getContext('2d').createImageData(w, h);
    core.forEach((v, k) => md.data[k * 4 + 3] = v * 255);
    mask.getContext('2d').putImageData(md, 0, 0);
    const tiny = mk(48, Math.round(48 * H / W)); tiny.getContext('2d').drawImage(real, 0, 0, tiny.width, tiny.height);
    const soft = mk(W, H), sx = soft.getContext('2d'); sx.drawImage(tiny, 0, 0, W, H);
    sx.globalCompositeOperation = 'destination-in'; sx.drawImage(mask, 0, 0, W, H);
    const clean = mk(W, H), cx = clean.getContext('2d'); cx.drawImage(real, 0, 0); cx.drawImage(soft, 0, 0);
    STATE.origCanvas = clean;
    try { return auto(m, w, h, cam); } finally { STATE.origCanvas = real; }
  };

  // No floating "Floor" / "Wall" labels on the picture
  document.getElementById('ctrlShowBadges').checked = false;
  renderFloatingBadges();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lavnaFix2);
else lavnaFix2();

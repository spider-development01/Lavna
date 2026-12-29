/* Lavna add-on: include with a script tag in index.html */
function lavnaShade(g, bin, w, h, userClean) {
  const min = Math.min(w, h), n = w * h;
  const core = Float32Array.from(erodeBin(erodeBin(bin, w, h), w, h));
  // Masked closing: removes old grout lines, veins and speckle, keeps real shadow shapes
  const r = Math.max(2, Math.round(min * 0.006));
  const pass = (src, pick, skip) => {
    let cur = src;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const out = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let v = skip;
        for (let k = -r; k <= r; k++) {
          const i = clamp(y + k * dy, 0, h - 1) * w + clamp(x + k * dx, 0, w - 1);
          if (bin[i]) v = pick(v, cur[i]);
        }
        out[y * w + x] = v;
      }
      cur = out;
    }
    return cur;
  };
  const soft = maskedBoxBlur(pass(pass(g, Math.max, 0), Math.min, 255), core, w, h, r);
  const fine = maskedBoxBlur(g, core, w, h, 1);
  const R = Math.round(min * 0.14), v = new Float32Array(n), wt = new Float32Array(n);
  let F = maskedBoxBlur(soft, core, w, h, R);
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < n; i++) { wt[i] = core[i] * (soft[i] < F[i] * 0.88 ? 0.04 : 1); v[i] = Math.min(soft[i], F[i] * 1.15); }
    F = maskedBoxBlur(v, wt, w, h, R);
  }
  const near = boxBlur2D(Float32Array.from(bin, b => 1 - b), w, h, Math.max(4, Math.round(min * 0.025)), 2);
  // How patchy is the open floor? Clean floors keep their real shadows and reflections
  let open = 0, patchy = 0;
  for (let i = 0; i < n; i++) if (core[i] && near[i] < 0.03) { open++; if (Math.abs(soft[i] / F[i] - 1) > 0.12) patchy++; }
  const rough = open ? patchy / open : 0.5;
  const autoClean = clamp((rough - 0.18) / 0.16, 0, 1), keep = 1 - (userClean ?? autoClean);
  const pct = (arr, q, m) => { const a = []; for (let i = 0; i < n; i += 5) if (!m || m[i]) a.push(arr[i]); a.sort((x, y) => x - y); return a[Math.floor(a.length * q)] || 180; };
  const yd = clamp(pct(soft, 0.8, core), 65, 250), yc = clamp(pct(F, 0.75, core), 65, 250);
  const expo = clamp(pct(g, 0.95) / 220, 0.75, 1.04);
  // Grounding shadow just below objects
  const ao = new Float32Array(n).fill(1);
  for (let x = 0; x < w; x++) {
    let run = 0, d = 1e9;
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      if (!bin[i]) { if (++run >= 5) d = 0; }
      else { run = 0; ao[i] = 1 - 0.3 * Math.exp(-(d++) / (min * 0.022)); }
    }
  }
  const mid = maskedBoxBlur(g, core, w, h, Math.max(4, Math.round(min * 0.03)));
  const ym = pct(mid, 0.8, core);
  const aoS = boxBlur2D(ao, w, h, 4, 2), shade = new Float32Array(n), spec = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const flat = clamp(Math.pow(mid[i] / ym, 0.32), 0.66, 1.04);
    const real = clamp(soft[i] / yd, 0.3, 1.05);
    shade[i] = (flat + (real - flat) * keep) * (1 - (1 - aoS[i]) * (1 - 0.7 * keep)) * expo;
    spec[i] = keep * clamp((fine[i] - Math.max(F[i] * 1.05, 170)) / 90, 0, 0.45)
      + (1 - keep) * clamp((fine[i] - Math.max(F[i] * 1.15, 205)) / 110, 0, 0.3);
  }
  // Anchor the floor's white level to the photo, so light tiles don't turn grey
  const lift = clamp(expo / pct(shade, 0.8, core), 0.9, 1.35);
  for (let i = 0; i < n; i++) shade[i] *= lift;
  return { shade, spec, autoClean, rough };
}
// Real cast shadows marked by the user: shape and darkness come from the photo
function lavnaCast(g, bin, w, h, shade, list) {
  const sm = boxBlur2D(g, w, h, 3, 2), floor = Float32Array.from(bin);
  for (const [cx, cy, rx, ry] of list) {
    const dist = new Float32Array(w * h), inner = [], ring = [];
    for (let i = 0; i < w * h; i++) {
      const d = dist[i] = Math.hypot((i % w - cx * w) / (rx * w), (((i / w) | 0) - cy * h) / (ry * h));
      if (bin[i] && d < 0.6) inner.push(sm[i]); else if (bin[i] && d > 1.15 && d < 1.5) ring.push(sm[i]);
    }
    if (!inner.length || !ring.length) continue;
    const med = a => a.sort((x, y) => x - y)[a.length >> 1], mi = med(inner), mo = med(ring);
    const k = clamp(mi / mo, 0.35, 0.85), thr = (mi + mo) / 2;
    const hit = Float32Array.from(dist, (d, i) => bin[i] && d < 1.1 && sm[i] < thr ? 1 : 0);
    const a = maskedBoxBlur(hit, floor, w, h, Math.max(3, Math.round(Math.min(rx * w, ry * h) * 0.08)));
    for (let i = 0; i < w * h; i++) if (dist[i] < 1.4) shade[i] *= 1 - clamp(a[i] * 1.25, 0, 1) * (1 - k) * 0.45;
  }
}
function relight(s) {
  const w = STATE.workW, h = STATE.workH, n = w * h, px = STATE.workRGBA;
  const mk = (W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const ctxOf = c => c.getContext('2d', { willReadFrequently: true });
  const mc = mk(w, h); ctxOf(mc).drawImage(s.maskCanvas, 0, 0, w, h);
  const md = ctxOf(mc).getImageData(0, 0, w, h).data;
  const g = new Float32Array(n), bin = new Uint8Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    g[i] = 0.299 * px[i*4] + 0.587 * px[i*4+1] + 0.114 * px[i*4+2];
    count += bin[i] = md[i*4+3] > 110 ? 1 : 0;
  }
  if (count < 200) return;
  const L = lavnaShade(g, bin, w, h, s.clean);
  s.autoClean = L.autoClean;
  const sum = [0, 0, 0]; let c = 0;
  for (let i = 0; i < n; i++) if (!bin[i] && g[i] > 150 && g[i] < 245) { c++; for (let j = 0; j < 3; j++) sum[j] += px[i*4+j]; }
  const lum = 0.299 * sum[0] + 0.587 * sum[1] + 0.114 * sum[2];
  s.tint = c > 100 ? sum.map(v => clamp(1 + (v / lum - 1) * 0.6, 0.92, 1.08)) : [1, 1, 1];
  if (s.shadows) lavnaCast(g, bin, w, h, L.shade, s.shadows);
  const lc = mk(w, h), img = ctxOf(lc).createImageData(w, h);
  for (let i = 0; i < n; i++) { img.data[i*4] = L.shade[i] / 1.25 * 255; img.data[i*4+1] = L.spec[i] * 255; img.data[i*4+3] = 255; }
  ctxOf(lc).putImageData(img, 0, 0);
  const W = STATE.imgW, H = STATE.imgH, up = mk(W, H);
  ctxOf(up).drawImage(lc, 0, 0, W, H);
  const a = ctxOf(up).getImageData(0, 0, W, H).data;
  const mx = ctxOf(s.mapCanvas), out = mx.getImageData(0, 0, W, H);
  for (let i = 0; i < out.data.length; i += 4) { out.data[i] = a[i]; out.data[i+1] = a[i+1]; }
  mx.putImageData(out, 0, 0);
}

function lavnaMarble(W, H, seed, base, vein, accent) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H);
  const a = fbm(W, H, seed + 3, 5), b = fbm(W, H, seed + 9, 6), c = fbm(W, H, seed + 21, 3);
  for (let k = 0; k < W * H; k++) {
    const x = k % W, y = (k / W) | 0, f = x / W * 0.9 + y / W * 0.45 + (a[k] - 0.5) * 1.8 + (b[k] - 0.5) * 0.25;
    const d = Math.abs(f - Math.floor(f) - 0.5), q = f * 2.3 + (b[k] - 0.5) * 3, e = Math.abs(q - Math.floor(q) - 0.5);
    const main = clamp((c[k] - 0.3) * 3, 0, 1) * (0.8 * Math.exp(-((d / (0.004 + b[k] * b[k] * 0.025)) ** 2)) + 0.25 * Math.exp(-((d / 0.08) ** 2)));
    const thin = clamp((b[k] - 0.45) * 3, 0, 1) * 0.22 * Math.exp(-((e / 0.012) ** 2));
    for (let j = 0; j < 3; j++) {
      const v = base[j] + (a[k] - 0.5) * 12, m = v + (vein[j] - v) * main;
      img.data[k*4+j] = m + (accent[j] - m) * thin;
    }
    img.data[k*4+3] = 255;
  }
  ctx.putImageData(img, 0, 0); return cv;
}
function lavnaFix() {
// ---------- 1. Lighting without stains ----------
// ---------- 2. Remove vertical streaks from reflections ----------
function smoothRefl(c) {
  const x = c.getContext('2d', { willReadFrequently: true }), w = c.width, h = c.height;
  const im = x.getImageData(0, 0, w, h), d = im.data, src = d.slice();
  for (let y = 0; y < h; y++) for (let p = 0; p < w; p++) {
    const vals = [];
    for (let k = -5; k <= 5; k++) { const j = (y * w + clamp(p + k, 0, w - 1)) * 4; vals.push(src[j] * 256 + src[j+1]); }
    vals.sort((a, b) => a - b);
    const i = (y * w + p) * 4; d[i] = vals[5] >> 8; d[i+1] = vals[5] & 255;
  }
  x.putImageData(im, 0, 0);
}
const build0 = buildSurfaceMapAndRefl;
buildSurfaceMapAndRefl = s => {
  build0(s); relight(s);
  if (s.reflCanvas) smoothRefl(s.reflCanvas);
  uploadSurfaceTextures(s);
};

// ---------- 3. Shader: variation, grout, gloss ----------
function patchShader() {
  const src = FS_SURF_SRC
    .replace(/else if\(u_vary==1\)\{.*/, `else if(u_vary==1){
    vec2 q=fract(sin(vec2(dot(vec2(col,row),vec2(127.1,311.7)),dot(vec2(col,row),vec2(269.5,183.3))))*43758.5453);
    if(q.x>0.5)tuv.x=1.0-tuv.x; if(q.y>0.5)tuv.y=1.0-tuv.y;
    if(u_isSquare==1&&fract(q.x*7.31)>0.5)tuv=tuv.yx;
    shade=1.0+(fract(q.y*9.17)-0.5)*0.035;}`)
    .replace(/float hG=[\s\S]*?(?=\n\s*float bevel)/, `float hG=u_groutMM*0.5,dhx=hG,dhy=hG;
  float cx=clamp((min(dx+fw.x*0.5,hG)-max(dx-fw.x*0.5,-hG))/fw.x,0.0,1.0);
  float cy=clamp((min(dy+fw.y*0.5,hG)-max(dy-fw.y*0.5,-hG))/fw.y,0.0,1.0);
  float groutA=pow(max(cx,cy),0.85);`)
    .replace('*(u_gloss*0.52)*mg);', `*(u_gloss*u_refl)*mg);
      litLin+=pow(max(rc,vec3(0.0)),vec3(2.2))*smoothstep(0.93,0.995,dot(rc,vec3(0.299,0.587,0.114)))*rm.b*u_gloss*0.35*mg;`)
    .replace('litLin+=vec3(sMap.g*(u_gloss*0.45)*mg);', 'litLin+=(vec3(1.0)-min(litLin,vec3(1.0)))*sMap.g*u_gloss*1.3*mg;')
    .replace('vec3(bevel*(u_gloss*0.024))', 'vec3(bevel*(u_gloss*0.024))*tileCol');
  const src2 = src.replace('uniform float u_bright;', 'uniform float u_bright,u_refl;uniform vec3 u_tint;')
    .replace('outColor=vec4(clamp(softShoulder(', 'litLin*=u_tint*u_tint;outColor=vec4(clamp(softShoulder(');
  const gl = GL.gl, p = linkProgram(gl, VS_SRC, src2.replace(/vec3 softShoulder[^\n]*/,
    'vec3 softShoulder(vec3 x){vec3 e=max(x-0.92,0.0);return min(x,vec3(0.92))+0.08*e/(e+0.08);}'));
  if (!p) return console.warn('Lavna fix: shader did not compile');
  GL.progSurf = p;
  for (const k of ['u_refl', 'u_tint']) GL.uSurf[k] = null;
  for (const k in GL.uSurf) GL.uSurf[k] = gl.getUniformLocation(p, k);
}
const init0 = initWebGL;
initWebGL = () => { const ok = init0(); if (ok) patchShader(); return ok; };
if (STATE.glReady) patchShader();

// ---------- 4. Mask: stop creeping up pedestals and legs ----------
const snap0 = snapSurfaceMaskWork;
snapSurfaceMaskWork = (rgba, w, h, raw, type) => {
  const out = snap0(rgba, w, h, raw, type);
  let lim = raw; for (let k = 0; k < 3; k++) lim = dilateBin(lim, w, h, true);
  for (let i = 0; i < out.length; i++) if (!lim[i]) out[i] = 0;
  return type === 'floor' ? keepLargestOrTap(out, w, h, null, 0.12) : out;
};

// ---------- 5. Perspective: no silent generic fallback ----------
const solve0 = solvePerspective3DJS;
solvePerspective3DJS = (m, w, h, cam) => {
  let first;
  for (const k of [1, 1.5, 2.2]) {
    const r = solve0(m, w, h, (cam || DEFAULT_CAM_H_FT) * k);
    first = first || r;
    if (r.quad[0][0] !== 0.18 || r.quad[0][1] !== 0.54) {
      r.span_w_ft = r.span_h_ft = +(r.span_w_ft / k).toFixed(2);
      return r;
    }
  }
  return first;
};
// After dragging corners onto a real floor rectangle, recover its true proportions
window.addEventListener('pointerup', () => {
  const s = activeSurface();
  if (!s || STATE.dragging?.type !== 'quad') return;
  const [tl, tr, br, bl] = s.quad.map(p => [(p[0] - 0.5) * STATE.imgW, (p[1] - 0.5) * STATE.imgH, 1]);
  const cr = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const k2 = dot(cr(tl, br), bl) / dot(cr(tr, br), bl), k3 = dot(cr(tl, br), tr) / dot(cr(bl, br), tr);
  const u = tr.map((q, i) => k2 * q - tl[i]), v = bl.map((q, i) => k3 * q - tl[i]);
  const S = Math.max(STATE.imgW, STATE.imgH);
  let f2 = -(u[0]*v[0] + u[1]*v[1]) / (u[2]*v[2]);
  if (!(f2 > 0.25 * S * S && f2 < 4 * S * S)) f2 = (0.85 * S) ** 2;
  const len = a => (a[0]*a[0] + a[1]*a[1]) / f2 + a[2]*a[2];
  const ratio = Math.sqrt(len(u) / len(v));
  if (!(ratio > 0.05 && ratio < 20)) return;
  s.span_h_ft = +clamp(s.span_w_ft / ratio, 1.5, 60).toFixed(2);
  syncControlsFromSurface(); scheduleWebGL();
}, true);

// ---------- 6. Grout colour and controls ----------
autoGroutHexFromCanvas = cv => {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cv, 0, 0, 32, 32);
  const d = x.getImageData(0, 0, 32, 32).data, a = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) a[k] += d[i+k] / 1024;
  const light = 0.299*a[0] + 0.587*a[1] + 0.114*a[2] > 105;
  return '#' + a.map(q => Math.round(clamp(light ? q * 0.84 : q * 1.1 + 10, 0, 255)).toString(16).padStart(2, '0')).join('');
};
STATE.tiles.forEach(t => t.autoGrout = autoGroutHexFromCanvas(t.canvas));
const grout = document.getElementById('ctrlGrout');
grout.min = 1;
grout.closest('.ctrl-section').querySelector('.ctrl-heading span').textContent = 'Grout';

document.getElementById('ctrlShadow').closest('.field').insertAdjacentHTML('afterend',
  '<div class="field"><div class="field-label"><span>Stain Cleanup</span><span class="val" id="valClean">100%</span></div><input type="range" id="ctrlClean" min="0" max="100" value="100"></div>');
const clean = document.getElementById('ctrlClean'), label = document.getElementById('valClean');
let timer;
clean.oninput = () => {
  const s = activeSurface(); label.textContent = clean.value + '%'; syncSliderTrack(clean);
  if (!s || !s.maskCanvas) return;
  s.clean = clean.value / 100;
  clearTimeout(timer); timer = setTimeout(() => { buildSurfaceMapAndRefl(s); scheduleWebGL(); }, 150);
};
const sync0 = syncControlsFromSurface;
syncControlsFromSurface = () => {
  clean.value = Math.round((activeSurface()?.clean ?? activeSurface()?.autoClean ?? 1) * 100); label.textContent = clean.value + '%';
  sync0();
};
syncSliderTrack(clean);

// ---------- 7. Export footer fit + version mark ----------
const export0 = exportComparison;
exportComparison = () => {
  const P = CanvasRenderingContext2D.prototype, fill = P.fillText;
  P.fillText = function (t, x, y) {
    return this.textAlign === 'right' ? fill.call(this, t + '   ·   v6', x, y, x - 190) : fill.call(this, t, x, y);
  };
  try { export0(); } finally { P.fillText = fill; }
};
// ---------- 8. Keep Shadow tool: drag over a real shadow ----------
const addBtn = (host) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn btn-sm'; b.dataset.mode = 'shadow'; b.textContent = 'Keep Shadow';
  b.addEventListener('click', () => {
    setMode('shadow');
    document.getElementById('hintText').textContent = 'Drag a box around a real shadow. Tap inside it to remove.';
  });
  host.appendChild(b);
};
addBtn(document.querySelector('.tb-row-tools .tool-group'));
addBtn(document.querySelectorAll('#mobileToolsMenu .mt-grid')[1]);
let from = null, ring = null;
const svg = document.getElementById('overlaySvg');
const box = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(a[0] - b[0]) / 2, Math.abs(a[1] - b[1]) / 2];
svg.addEventListener('pointerdown', e => {
  if (STATE.mode !== 'shadow' || !activeSurface()?.maskCanvas) return;
  e.stopPropagation(); from = getNormCoords(e);
  ring = svgEl('ellipse', { fill: 'rgba(6,182,212,0.2)', stroke: '#06b6d4', 'stroke-width': 3 });
  svg.appendChild(ring);
});
window.addEventListener('pointermove', e => {
  if (!from) return;
  const [cx, cy, rx, ry] = box(from, getNormCoords(e)).map(v => v * 1000);
  for (const [k, v] of Object.entries({ cx, cy, rx, ry })) ring.setAttribute(k, v);
});
window.addEventListener('pointerup', e => {
  if (!from) return;
  const s = activeSurface(), to = getNormCoords(e), b = box(from, to);
  from = null; ring.remove();
  if (b[2] > 0.015 && b[3] > 0.01) (s.shadows = s.shadows || []).push(b);
  else s.shadows = (s.shadows || []).filter(([cx, cy, rx, ry]) => Math.hypot((to[0] - cx) / rx, (to[1] - cy) / ry) > 1);
  buildSurfaceMapAndRefl(s); scheduleWebGL();
});
const draw0 = drawBatch;
drawBatch = (surfs, useRefl) => {
  for (const s of surfs) {
    GL.gl.useProgram(GL.progSurf);
    GL.gl.uniform1f(GL.uSurf.u_refl, s.autoClean < 0.5 ? 0.55 : 0.3);
    GL.gl.uniform3fv(GL.uSurf.u_tint, s.tint || [1, 1, 1]);
    draw0([s], useRefl);
  }
};
// ---------- 9. More natural demo marbles ----------
const looks = { calacatta: [[242,240,235],[152,148,142],[188,154,108]], statuario: [[243,243,244],[128,131,138],[150,152,158]],
  ivory: [[236,228,214],[190,173,150],[208,192,166]], nero: [[28,29,32],[200,202,206],[135,136,142]] };
for (const t of STATE.tiles) {
  if (!looks[t.style]) continue;
  t.canvas = lavnaMarble(t.canvas.width, t.canvas.height, t.seed, ...looks[t.style]);
  t.thumb = t.canvas.toDataURL('image/jpeg', 0.86);
  document.querySelectorAll(`[data-id="${t.id}"] img`).forEach(im => im.src = t.thumb);
}
STATE.tiles.forEach(t => t.autoGrout = autoGroutHexFromCanvas(t.canvas));
showToast('Lavna fix v6 loaded', 5000);
}
if (typeof buildSurfaceMapAndRefl === 'function') lavnaFix();
else document.addEventListener('DOMContentLoaded', lavnaFix);

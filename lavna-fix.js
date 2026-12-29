/* Lavna add-on: include with a script tag in index.html */
function lavnaFix() {
// ---------- 1. Lighting without stains ----------
function relight(s) {
  const w = STATE.workW, h = STATE.workH, n = w * h, min = Math.min(w, h), px = STATE.workRGBA;
  const mk = (W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const ctxOf = c => c.getContext('2d', { willReadFrequently: true });
  const mc = mk(w, h); ctxOf(mc).drawImage(s.maskCanvas, 0, 0, w, h);
  const md = ctxOf(mc).getImageData(0, 0, w, h).data;
  const g = new Float32Array(n), bin = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    g[i] = 0.299 * px[i*4] + 0.587 * px[i*4+1] + 0.114 * px[i*4+2];
    bin[i] = md[i*4+3] > 110 ? 1 : 0;
  }
  const core = Float32Array.from(erodeBin(erodeBin(bin, w, h), w, h));
  if (core.reduce((a, b) => a + b, 0) < 50) return;
  // Smooth light field that ignores dark stains, cracks and patches
  const R = Math.round(min * 0.14), v = new Float32Array(n), wt = new Float32Array(n);
  let F = maskedBoxBlur(g, core, w, h, R);
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < n; i++) {
      wt[i] = core[i] * (g[i] < F[i] * 0.88 ? 0.04 : 1);
      v[i] = Math.min(g[i], F[i] * 1.15);
    }
    F = maskedBoxBlur(v, wt, w, h, R);
  }
  const fine = maskedBoxBlur(g, core, w, h, 3);
  const near = boxBlur2D(Float32Array.from(bin, b => 1 - b), w, h, Math.max(4, Math.round(min * 0.025)), 2);
  const samples = []; for (let i = 0; i < n; i += 5) if (core[i]) samples.push(F[i]);
  samples.sort((a, b) => a - b);
  const yRef = clamp(samples[Math.floor(samples.length * 0.75)] || 180, 65, 250);
  const all = []; for (let i = 0; i < n; i += 7) all.push(g[i]);
  all.sort((a, b) => a - b);
  const expo = clamp(all[Math.floor(all.length * 0.95)] / 240, 0.68, 1);
  const lc = mk(w, h), img = ctxOf(lc).createImageData(w, h);
  for (let i = 0; i < n; i++) {
    // Fine dark detail is kept only next to objects (real contact shadows)
    const contact = clamp(near[i] * 2.5, 0, 1), c = clamp(fine[i] / Math.max(1, F[i]), 0.55, 1);
    const shade = clamp(Math.sqrt(F[i] / yRef), 0.7, 1.06) * (1 - contact * (1 - c)) * expo;
    const spec = clamp((fine[i] - Math.max(F[i] * 1.1, 195)) / 110, 0, 0.4);
    img.data[i*4] = shade / 1.25 * 255; img.data[i*4+1] = spec * 255; img.data[i*4+3] = 255;
  }
  ctxOf(lc).putImageData(img, 0, 0);
  const W = STATE.imgW, H = STATE.imgH, up = mk(W, H);
  ctxOf(up).drawImage(lc, 0, 0, W, H);
  const a = ctxOf(up).getImageData(0, 0, W, H).data;
  const mx = ctxOf(s.mapCanvas), out = mx.getImageData(0, 0, W, H), t = s.clean ?? 1;
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] += (a[i] - out.data[i]) * t;
    out.data[i+1] = Math.max(a[i+1], out.data[i+1] * (1 - t));
  }
  mx.putImageData(out, 0, 0);
}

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
    .replace('*(u_gloss*0.52)*mg);', `*(u_gloss*0.3)*mg);
      litLin+=pow(max(rc,vec3(0.0)),vec3(2.2))*smoothstep(0.72,0.97,dot(rc,vec3(0.299,0.587,0.114)))*rm.b*u_gloss*0.35*mg;`)
    .replace('litLin+=vec3(sMap.g*(u_gloss*0.45)*mg);', 'litLin+=(vec3(1.0)-min(litLin,vec3(1.0)))*sMap.g*u_gloss*1.3*mg;')
    .replace('vec3(bevel*(u_gloss*0.024))', 'vec3(bevel*(u_gloss*0.024))*tileCol');
  const gl = GL.gl, p = linkProgram(gl, VS_SRC, src);
  if (!p) return console.warn('Lavna fix: shader did not compile');
  GL.progSurf = p;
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
  clean.value = Math.round((activeSurface()?.clean ?? 1) * 100); label.textContent = clean.value + '%';
  sync0();
};
syncSliderTrack(clean);

// ---------- 7. Export footer fit + version mark ----------
const export0 = exportComparison;
exportComparison = () => {
  const P = CanvasRenderingContext2D.prototype, fill = P.fillText;
  P.fillText = function (t, x, y) {
    return this.textAlign === 'right' ? fill.call(this, t + '   ·   v3', x, y, x - 190) : fill.call(this, t, x, y);
  };
  try { export0(); } finally { P.fillText = fill; }
};
showToast('Lavna fix v3 loaded', 5000);
}
if (typeof buildSurfaceMapAndRefl === 'function') lavnaFix();
else document.addEventListener('DOMContentLoaded', lavnaFix);

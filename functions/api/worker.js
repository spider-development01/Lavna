// =============================================================================
// BHOOMI — Secure Cloudflare Worker API (Supabase Postgres + Private Storage)
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_USER, ADMIN_PASS, WAVESPEED_API_KEY
// Optional: ALLOWED_ORIGINS ("https://yourapp.pages.dev" or "*")
// Note: No manual SESSION_SECRET needed — auto-derived securely from server secrets.
// =============================================================================

const BUCKET = "bhoomi-media";

const CLEAN_FLOOR_PROMPT = [
  "Replace ONLY the visible floor surface with a completely smooth, uniform, matte off-white (#F0F0F0) poured microcement floor.",
  "Remove ALL old grout lines, tiles, cracks, peeling paint, damp patches, dirt, debris, and stains completely.",
  "Keep EVERY non-floor object in EXACT pixel-for-pixel alignment: walls, baseboards/skirting, doors, door frames, cabinets, sofas, chairs, legs, casters, wheels, planters, pipes, cables, rugs, and wall decor.",
  "Do NOT crop, zoom, shift, straighten, or regenerate the camera angle or background.",
  "Preserve the room's natural directional window lighting, gentle ambient illumination, and ONLY true soft cast shadows falling onto the floor from real physical objects and walls.",
  "Eliminate harsh stains and damp circular marks while keeping crisp, subtle contact darkening right underneath furniture legs, casters, pedestals, and baseboards."
].join(" ");

const REFINE_PROMPT = [
  "Enhance the photographic realism of the newly installed floor tiles in this interior room photo so it looks shot on a full-frame architectural camera.",
  "CRITICAL — STRICT TILE PATTERN LOCK:",
  "Keep the EXACT installed tile design, veins, color, dimensions, layout, perspective, and grout line positions completely unchanged.",
  "Do NOT regenerate, invent, remove, thicken, mirror, or reshape any marble vein or pattern. Treat the tile floor as fixed real stone artwork.",
  "LIGHTING & SHADOW REFINEMENT:",
  "- Soft, diffused natural architectural illumination with clean neutral white balance (no harsh orange, pink, or green color casts).",
  "- Add realistic, subtle contact shadows right underneath every furniture leg, wheel/caster, sofa edge, pedestal, cabinet, door bottom, planter pot, and baseboard.",
  "- Blend gentle directional gradients matching the room's real windows and indoor fixtures; avoid harsh blotchy patches or dark rings.",
  "- Gently clean up any jagged edges or faint halos where the floor meets walls, skirting, furniture legs, or door frames.",
  "SURFACE FINISH:",
  "- Match the natural porcelain polish with restrained, soft-edged reflections of nearby walls, doors, bright objects, and windows that fade realistically with distance and angle.",
  "BACKGROUND LOCK:",
  "- Keep ALL non-floor areas (walls, furniture, doors, fixtures, decor, switches, fabrics, lighting, camera angle) 100% faithful to the original photograph with zero alteration.",
  "PRIORITY: 1) Exact tile artwork & veins, 2) Exact background preservation, 3) Exact grout/perspective/scale, 4) Realistic soft contact shadows & lighting, 5) Subtle natural reflections."
].join("\n");

const DEFAULT_SETTINGS = {
  photo_limit: 50, refine_limit: 25, brightness: -10, clean: 80,
  feather: 4.0, grout_mm: 6.0, shadow: 95, gloss: 54, ai_mode: "with_ai",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = buildCors(request.headers.get("Origin") || "", env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    try {
      if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
        return json({ error: "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Worker Secrets." }, 500, cors);
      }

      // Proxy private Supabase Storage files cleanly with CORS headers (prevents tainted WebGL canvas!)
      if (url.pathname.startsWith("/media/")) return handleMedia(url.pathname.slice(7), env);
      if (url.pathname === "/api/health") return json({ ok: true, backend: "supabase", ts: Date.now() }, 200, cors);

      // User Auth & Bootstrap
      if (url.pathname === "/api/auth/login" && request.method === "POST") return handleUserLogin(request, env, cors);
      if (url.pathname === "/api/bootstrap" && request.method === "GET") return handleUserBootstrap(request, env, cors);

      // User AI Endpoints (Auth + Rate Limit + Atomic Quota + Global WebP Cache)
      if (url.pathname === "/api/sam3" && request.method === "POST") return handleSam3Submit(request, env, cors);
      if (url.pathname === "/api/prep-floor" && request.method === "POST") return handlePrepFloorSubmit(request, env, cors);
      if (url.pathname === "/api/refine" && request.method === "POST") return handleRefineSubmit(request, env, cors);
      if (url.pathname === "/api/sam3-result" && request.method === "GET") return handleTaskPoll(request, env, cors);

      // Admin Auth
      if (url.pathname === "/api/admin/login" && request.method === "POST") return handleAdminLogin(request, env, cors);

      // Protected Admin Routes
      if (url.pathname.startsWith("/api/admin/")) {
        if (!(await requireAdmin(request, env))) return json({ error: "Admin authentication required." }, 401, cors);
        const p = url.pathname.slice("/api/admin/".length);
        if (p === "overview" && request.method === "GET") return handleAdminOverview(env, cors);
        if (p === "settings" && request.method === "GET") return json({ settings: await getGlobalSettings(env) }, 200, cors);
        if (p === "settings" && request.method === "PUT") return handleAdminSaveSettings(request, env, cors);

        if (p === "users" && request.method === "GET") return handleAdminListUsers(env, cors);
        if (p === "users" && request.method === "POST") return handleAdminCreateUser(request, env, cors);
        if (p.startsWith("users/")) {
          const id = p.slice(6);
          if (request.method === "POST" && id.endsWith("/reset")) return handleAdminResetUserQuota(id.slice(0, -6), env, cors);
          if (request.method === "PUT") return handleAdminUpdateUser(id, request, env, cors);
          if (request.method === "DELETE") return handleAdminDeleteUser(id, env, cors);
        }

        if (p === "tiles" && request.method === "GET") return handleAdminListTiles(env, cors);
        if (p === "tiles" && request.method === "POST") return handleAdminCreateTile(request, env, url, cors);
        if (p.startsWith("tiles/")) {
          const id = p.slice(6);
          if (request.method === "PUT") return handleAdminUpdateTile(id, request, env, cors);
          if (request.method === "DELETE") return handleAdminDeleteTile(id, env, cors);
        }

        if (p === "demos" && request.method === "GET") return handleAdminListDemos(env, cors);
        if (p === "demos" && request.method === "POST") return handleAdminCreateDemo(request, env, url, cors);
        if (p.startsWith("demos/")) {
          const id = p.slice(6);
          if (request.method === "PUT") return handleAdminUpdateDemo(id, request, env, cors);
          if (request.method === "DELETE") return handleAdminDeleteDemo(id, env, cors);
        }

        if (p === "cache" && request.method === "GET") return handleAdminListCache(env, cors);
        if (p === "cache" && request.method === "DELETE") return handleAdminPurgeCache(env, cors);
        if (p.startsWith("cache/") && request.method === "DELETE") return handleAdminDeleteCacheItem(decodeURIComponent(p.slice(6)), env, cors);

        if (p === "logs" && request.method === "GET") return handleAdminListLogs(env, cors);
        if (p === "export" && request.method === "GET") return handleAdminExport(env, cors);
      }

      return json({ error: "Not found" }, 404, cors);
    } catch (err) {
      return json({ error: err?.message || "Server error" }, 500, cors);
    }
  }
};

// =============================================================================
// SUPABASE REST & STORAGE HELPERS
// =============================================================================
function sbBase(env) { return env.SUPABASE_URL.replace(/\/+$/, ""); }
function sbHeaders(env, extra = {}) {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
    ...extra,
  };
}
async function sbRest(env, path, opts = {}) {
  const res = await fetch(`${sbBase(env)}/rest/v1/${path}`, {
    ...opts,
    headers: sbHeaders(env, opts.headers || {}),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  if (!res.ok) {
    const code = data?.code || "";
    const err = new Error(code === "23505" ? "A record with that phone number already exists." : (data?.message || data?.hint || `Database error (${res.status})`));
    err.status = code === "23505" ? 409 : 500;
    throw err;
  }
  return data;
}
async function sbRpc(env, fn, params) {
  return sbRest(env, `rpc/${fn}`, { method: "POST", body: JSON.stringify(params) });
}
async function stPut(env, key, bytes, mime) {
  const res = await fetch(`${sbBase(env)}/storage/v1/object/${BUCKET}/${key}`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": mime, "x-upsert": "true" },
    body: bytes,
  });
  if (!res.ok) { const t = await res.text(); throw new Error(`Storage upload failed (${res.status}): ${t.slice(0, 120)}`); }
}
async function stGet(env, key) {
  const res = await fetch(`${sbBase(env)}/storage/v1/object/${BUCKET}/${key}`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  return res.ok ? res : null;
}
async function stDel(env, keys) {
  const clean = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (!clean.length) return;
  await fetch(`${sbBase(env)}/storage/v1/object/${BUCKET}`, {
    method: "DELETE",
    headers: sbHeaders(env),
    body: JSON.stringify({ prefixes: clean }),
  }).catch(() => {});
}
async function handleMedia(key, env) {
  if (!key || key.includes("..") || key.startsWith("/")) return new Response("Bad key", { status: 400 });
  const r = await stGet(env, key);
  if (!r) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  headers.set("Content-Type", r.headers.get("Content-Type") || "image/webp");
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(r.body, { headers });
}

// =============================================================================
// SECURITY HELPERS (Auto-Derived Signing Secret + AES-GCM Vault + CORS)
// =============================================================================
function buildCors(origin, env) {
  const allow = (env.ALLOWED_ORIGINS || "*").trim();
  let acao = "*";
  if (allow !== "*" && origin && allow.split(",").map(s => s.trim()).includes(origin)) acao = origin;
  return {
    "Access-Control-Allow-Origin": acao,
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
  };
}
function json(data, status = 200, headers = {}) { return new Response(JSON.stringify(data), { status, headers }); }
function clientIp(req) { return req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "unknown"; }
function normalizePhone(v) { return String(v || "").replace(/[^\d+]/g, "").replace(/^(\+91|91)(?=\d{10}$)/, "").trim(); }
function genId(p = "id") { const a = new Uint8Array(8); crypto.getRandomValues(a); return `${p}_${Array.from(a, b => b.toString(16).padStart(2, "0")).join("")}`; }
async function sha256Bytes(s) { return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)))); }
async function safeEqual(a, b) { const ha = await sha256Bytes(a), hb = await sha256Bytes(b); let d = 0; for (let i = 0; i < ha.length; i++) d |= ha[i] ^ hb[i]; return d === 0; }
function b64uEnc(bytes) { let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function b64uDec(str) { const p = str.replace(/-/g, "+").replace(/_/g, "/"); const bin = atob(p + "=".repeat((4 - (p.length % 4)) % 4)); const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; }

// Automatically derived from server-only secrets — no extra SESSION_SECRET env var required!
async function getDerivedKeyBytes(env) {
  const seed = env.SESSION_SECRET || `bhoomi::${env.SUPABASE_SERVICE_ROLE_KEY}::${env.ADMIN_PASS || ""}`;
  return sha256Bytes(seed);
}
async function signToken(payload, env, ttlSec) {
  const key = await crypto.subtle.importKey("raw", await getDerivedKeyBytes(env), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const enc = b64uEnc(new TextEncoder().encode(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(enc)));
  return `${enc}.${b64uEnc(sig)}`;
}
async function verifyToken(token, env) {
  if (!token || !token.includes(".")) return null;
  try {
    const [enc, sig] = token.split(".", 2);
    const key = await crypto.subtle.importKey("raw", await getDerivedKeyBytes(env), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!(await crypto.subtle.verify("HMAC", key, b64uDec(sig), new TextEncoder().encode(enc)))) return null;
    const data = JSON.parse(new TextDecoder().decode(b64uDec(enc)));
    return data.exp && data.exp >= Math.floor(Date.now() / 1000) ? data : null;
  } catch (_) { return null; }
}
function bearer(req) { const h = req.headers.get("Authorization") || ""; return h.startsWith("Bearer ") ? h.slice(7).trim() : ""; }
async function requireAdmin(req, env) { const p = await verifyToken(bearer(req), env); return p?.role === "admin" ? p : null; }
async function requireUser(req, env) {
  const p = await verifyToken(bearer(req), env);
  if (p?.role !== "user" || !p.uid) return null;
  const rows = await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(p.uid)}&limit=1`);
  return rows?.[0]?.active ? rows[0] : null;
}
async function encryptVault(plain, env) {
  const key = await crypto.subtle.importKey("raw", await getDerivedKeyBytes(env), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain)));
  return `${b64uEnc(iv)}.${b64uEnc(ct)}`;
}
async function decryptVault(enc, env) {
  if (!enc?.includes(".")) return "";
  try {
    const [ivS, ctS] = enc.split(".", 2);
    const key = await crypto.subtle.importKey("raw", await getDerivedKeyBytes(env), "AES-GCM", false, ["decrypt"]);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64uDec(ivS) }, key, b64uDec(ctS)));
  } catch (_) { return ""; }
}
async function resolveWsKey(user, env) {
  if (user?.ws_key_enc) { const k = await decryptVault(user.ws_key_enc, env); if (k) return k.trim(); }
  return (env.WAVESPEED_API_KEY || "").trim();
}
async function rateLimit(env, bucket, max, winSec) {
  try { return !!(await sbRpc(env, "bhoomi_rate_limit", { p_bucket: bucket, p_max: max, p_window_sec: winSec })); }
  catch (_) { return true; }
}
async function logEvent(env, user, action, detail, ip = "") {
  try {
    await sbRest(env, "bhoomi_usage_logs", {
      method: "POST",
      body: JSON.stringify({ user_id: user?.id || null, user_name: user?.name || "system", action, detail: String(detail || "").slice(0, 260), ip, created_at: Date.now() }),
    });
  } catch (_) {}
}

// =============================================================================
// DATA & MEDIA HELPERS (One-time WebP Cache!)
// =============================================================================
function dataUriToBytes(dataUri) {
  if (!dataUri?.startsWith("data:image/")) throw new Error("Invalid image payload.");
  const [meta, b64] = dataUri.split(",", 2);
  const mime = (/data:([^;]+);/.exec(meta)?.[1] || "image/webp").toLowerCase();
  if (!["image/webp", "image/jpeg", "image/jpg", "image/png"].includes(mime)) throw new Error("Unsupported image type.");
  const bin = atob(b64); if (bin.length > 10 * 1024 * 1024) throw new Error("Image exceeds 10 MB limit.");
  const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ext = mime.includes("webp") ? "webp" : (mime.includes("png") ? "png" : "jpg");
  return { bytes, mime: mime === "image/jpg" ? "image/jpeg" : mime, ext };
}
function abToB64(buf) { const bytes = new Uint8Array(buf); let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); }
async function getGlobalSettings(env) {
  const rows = await sbRest(env, "bhoomi_settings?select=key,value");
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows || []) out[r.key] = r.value;
  return out;
}
function mergeDefaults(g, u) {
  const ov = u?.defaults_json || {};
  const pick = k => (ov[k] !== undefined && ov[k] !== null && ov[k] !== "") ? ov[k] : g[k];
  return {
    photo_limit: u?.photo_limit != null ? Number(u.photo_limit) : Number(g.photo_limit),
    refine_limit: u?.refine_limit != null ? Number(u.refine_limit) : Number(g.refine_limit),
    brightness: Number(pick("brightness")), clean: Number(pick("clean")), feather: Number(pick("feather")),
    grout_mm: Number(pick("grout_mm")), shadow: Number(pick("shadow")), gloss: Number(pick("gloss")),
    ai_mode: pick("ai_mode") === "without_ai" ? "without_ai" : "with_ai",
  };
}
async function getCachedWebp(env, cacheKey) {
  const r = await stGet(env, cacheKey);
  if (!r) return null;
  const ab = await r.arrayBuffer();
  const ct = r.headers.get("Content-Type") || "image/webp";
  sbRpc(env, "bhoomi_bump_cache_hit", { p_key: cacheKey }).catch(() => {});
  return `data:${ct};base64,${abToB64(ab)}`;
}
async function putCachedWebp(env, cacheKey, sha, kind, bytes, mime) {
  await stPut(env, cacheKey, bytes, mime);
  await sbRest(env, "bhoomi_room_cache?on_conflict=cache_key", {
    method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ cache_key: cacheKey, sha, kind, size_bytes: bytes.byteLength, hits: 0, created_at: Date.now(), last_hit_at: Date.now() }),
  });
}
async function getUserTiles(user, env, baseUrl) {
  const [tiles, assigns] = await Promise.all([
    sbRest(env, "bhoomi_tiles?active=eq.true&order=created_at.desc"),
    sbRest(env, `bhoomi_user_tiles?user_id=eq.${encodeURIComponent(user.id)}&select=tile_id`),
  ]);
  const allowed = new Set((assigns || []).map(a => a.tile_id));
  const filtered = (tiles || []).filter(t => user.all_tiles ? (t.is_global || allowed.has(t.id)) : allowed.has(t.id));
  return filtered.map(t => ({
    id: t.id, name: t.name, cat: t.cat, finish: t.finish, w_mm: t.w_mm, h_mm: t.h_mm,
    gloss: t.gloss, autoGrout: t.grout_color, url: `${baseUrl}/media/${t.media_key}`, thumb: `${baseUrl}/media/${t.media_key}`,
  }));
}
async function getActiveDemos(env, baseUrl) {
  const rows = await sbRest(env, "bhoomi_demos?active=eq.true&order=created_at.desc");
  return (rows || []).map(d => ({ id: d.id, name: d.name, type: d.type_label, url: `${baseUrl}/media/${d.media_key}`, span_w_ft: d.span_w_ft, span_h_ft: d.span_h_ft }));
}
function safeUserDto(u, eff) {
  return { id: u.id, name: u.name, phone: u.phone || "", photos_used: u.photos_used, refines_used: u.refines_used, photo_limit: eff.photo_limit, refine_limit: eff.refine_limit };
}

// =============================================================================
// USER AUTH & BOOTSTRAP
// =============================================================================
async function handleUserLogin(req, env, cors) {
  const ip = clientIp(req);
  if (!(await rateLimit(env, `ul:${ip}`, 12, 600))) return json({ error: "Too many attempts. Wait a few minutes." }, 429, cors);
  const body = await req.json().catch(() => ({}));
  const raw = String(body.identifier || "").trim();
  if (raw.length < 2) return json({ error: "Enter your registered phone number or name." }, 400, cors);

  const ph = normalizePhone(raw);
  let user = null;
  if (ph.length >= 7) {
    const r = await sbRest(env, `bhoomi_users?phone=eq.${encodeURIComponent(ph)}&limit=1`);
    user = r?.[0] || null;
  }
  if (!user) {
    const escLike = raw.replace(/[%_*\\]/g, "\\$&");
    const r = await sbRest(env, `bhoomi_users?name=ilike.${encodeURIComponent(escLike)}&limit=3`);
    user = (r || []).find(x => x.name.toLowerCase() === raw.toLowerCase()) || null;
  }
  if (!user) { await logEvent(env, null, "login_fail", raw, ip); return json({ error: "Account not found. Ask admin to create it." }, 401, cors); }
  if (!user.active) return json({ error: "Your account is paused." }, 403, cors);

  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(user.id)}`, { method: "PATCH", body: JSON.stringify({ last_seen_at: Date.now() }) });
  const token = await signToken({ role: "user", uid: user.id }, env, 60 * 60 * 24 * 30);
  const eff = mergeDefaults(await getGlobalSettings(env), user);
  const u = new URL(req.url), baseUrl = `${u.protocol}//${u.host}`;
  await logEvent(env, user, "login", "Signed in", ip);
  return json({ token, user: safeUserDto(user, eff), defaults: eff, tiles: await getUserTiles(user, env, baseUrl), demos: await getActiveDemos(env, baseUrl) }, 200, cors);
}

async function handleUserBootstrap(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Session expired." }, 401, cors);
  const eff = mergeDefaults(await getGlobalSettings(env), user);
  const u = new URL(req.url), baseUrl = `${u.protocol}//${u.host}`;
  return json({ user: safeUserDto(user, eff), defaults: eff, tiles: await getUserTiles(user, env, baseUrl), demos: await getActiveDemos(env, baseUrl) }, 200, cors);
}

// =============================================================================
// WAVESPEED AI PROXY (One-time Global WebP Cache + Atomic Quotas)
// =============================================================================
async function uploadWs(bytes, mime, ext, apiKey) {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mime }), `bhoomi.${ext}`);
  const r = await fetch("https://api.wavespeed.ai/api/v3/media/upload/binary", { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form });
  const d = await r.json();
  if (!r.ok || !d?.data?.download_url) throw new Error(d?.message || "Media upload failed.");
  return d.data.download_url;
}
async function fetchAndCache(item, env, cacheKey, sha, kind, fallbackMime) {
  if (typeof item === "string" && (item.startsWith("http://") || item.startsWith("https://"))) {
    const r = await fetch(item);
    const ab = await r.arrayBuffer();
    const ct = (r.headers.get("Content-Type") || fallbackMime).split(";")[0].trim();
    if (cacheKey && sha) await putCachedWebp(env, cacheKey, sha, kind, new Uint8Array(ab), ct);
    return `data:${ct};base64,${abToB64(ab)}`;
  }
  const uri = item.startsWith("data:") ? item : `data:${fallbackMime};base64,${item}`;
  if (cacheKey && sha) { const { bytes, mime } = dataUriToBytes(uri); await putCachedWebp(env, cacheKey, sha, kind, bytes, mime); }
  return uri;
}
async function handleSam3Submit(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req);
  if (!(await rateLimit(env, `ai:${user.id}`, 18, 60))) return json({ error: "Too many requests — slow down a moment." }, 429, cors);
  const body = await req.json().catch(() => ({}));
  const sha = /^[a-f0-9]{64}$/.test(body.sha || "") ? body.sha : "";
  const cacheKey = sha ? `cache/${sha}_floor.webp` : "";
  if (cacheKey) {
    const hit = await getCachedWebp(env, cacheKey);
    if (hit) { await logEvent(env, user, "floor_cache_hit", sha.slice(0, 12), ip); return json({ status: "completed", cached: true, mask: hit }, 200, cors); }
  }
  const eff = mergeDefaults(await getGlobalSettings(env), user);
  if (!(await sbRpc(env, "bhoomi_consume_quota", { p_user_id: user.id, p_field: "photos_used", p_limit: eff.photo_limit }))) {
    return json({ error: `Photo limit reached (${eff.photo_limit}).` }, 403, cors);
  }
  const apiKey = await resolveWsKey(user, env);
  if (!apiKey) return json({ error: "AI key not configured." }, 401, cors);
  dataUriToBytes(body.image);
  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/wavespeed-ai/sam3-image", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ image: body.image, prompt: "floor", apply_mask: false, output_format: "webp", enable_sync_mode: false, enable_base64_output: true }),
  });
  const wsData = await wsRes.json();
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) return json({ error: wsData?.message || "Floor detection failed." }, 502, cors);
  await logEvent(env, user, "floor_detect", sha.slice(0, 12) || "photo", ip);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return json({ status: "completed", cached: false, mask: await fetchAndCache(d.outputs[0], env, cacheKey, sha, "mask", "image/webp") }, 200, cors);
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}
async function handlePrepFloorSubmit(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req);
  if (!(await rateLimit(env, `prep:${user.id}`, 12, 60))) return json({ error: "Rate limit reached." }, 429, cors);
  const body = await req.json().catch(() => ({}));
  const sha = /^[a-f0-9]{64}$/.test(body.sha || "") ? body.sha : "";
  const cacheKey = sha ? `cache/${sha}_cleanplate.webp` : "";
  if (cacheKey) {
    const hit = await getCachedWebp(env, cacheKey);
    if (hit) return json({ status: "completed", cached: true, image: hit }, 200, cors);
  }
  const apiKey = await resolveWsKey(user, env);
  if (!apiKey) return json({ error: "AI key not configured." }, 401, cors);
  const { bytes, mime, ext } = dataUriToBytes(body.image);
  const pubUrl = await uploadWs(bytes, mime, ext, apiKey);
  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [pubUrl], mode: "fast", output_format: "webp", prompt: CLEAN_FLOOR_PROMPT, resolution: "1k" }),
  });
  const wsData = await wsRes.json();
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) return json({ error: wsData?.message || "Floor scan failed." }, 502, cors);
  await logEvent(env, user, "clean_plate", sha.slice(0, 12) || "photo", ip);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return json({ status: "completed", cached: false, image: await fetchAndCache(d.outputs[0], env, cacheKey, sha, "cleanplate", "image/webp") }, 200, cors);
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}
async function handleRefineSubmit(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req);
  if (!(await rateLimit(env, `ref:${user.id}`, 8, 60))) return json({ error: "Rate limit reached." }, 429, cors);
  const eff = mergeDefaults(await getGlobalSettings(env), user);
  if (!(await sbRpc(env, "bhoomi_consume_quota", { p_user_id: user.id, p_field: "refines_used", p_limit: eff.refine_limit }))) {
    return json({ error: `AI Refine limit reached (${eff.refine_limit}).` }, 403, cors);
  }
  const apiKey = await resolveWsKey(user, env);
  if (!apiKey) return json({ error: "AI key not configured." }, 401, cors);
  const body = await req.json().catch(() => ({}));
  const { bytes, mime, ext } = dataUriToBytes(body.image);
  const pubUrl = await uploadWs(bytes, mime, ext, apiKey);
  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [pubUrl], mode: "fast", output_format: "webp", prompt: REFINE_PROMPT, resolution: "1k" }),
  });
  const wsData = await wsRes.json();
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) return json({ error: wsData?.message || "AI refinement failed." }, 502, cors);
  await logEvent(env, user, "ai_refine", "Refined tile floor", ip);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return json({ status: "completed", image: await fetchAndCache(d.outputs[0], env, "", "", "refine", "image/webp") }, 200, cors);
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}
async function handleTaskPoll(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Sign in required." }, 401, cors);
  const u = new URL(req.url), id = (u.searchParams.get("id") || "").trim();
  const rk = u.searchParams.get("kind"), kind = rk === "refine" ? "refine" : (rk === "cleanplate" ? "cleanplate" : "mask");
  const sha = /^[a-f0-9]{64}$/.test(u.searchParams.get("sha") || "") ? u.searchParams.get("sha") : "";
  if (!id || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) return json({ error: "Invalid ID." }, 400, cors);
  const apiKey = await resolveWsKey(user, env);
  const wsRes = await fetch(`https://api.wavespeed.ai/api/v3/predictions/${encodeURIComponent(id)}/result`, { headers: { Authorization: `Bearer ${apiKey}` } });
  const wsData = await wsRes.json();
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) return json({ error: wsData?.message || "Poll failed." }, 502, cors);
  const d = wsData.data, status = String(d.status || "").toLowerCase();
  if (status === "completed" && d.outputs?.length) {
    const cacheKey = sha && kind !== "refine" ? `cache/${sha}_${kind === "cleanplate" ? "cleanplate.webp" : "floor.webp"}` : "";
    return json({ status: "completed", mask: await fetchAndCache(d.outputs[0], env, cacheKey, sha, kind, "image/webp") }, 200, cors);
  }
  return json({ status, error: d.error || null }, 200, cors);
}

// =============================================================================
// ADMIN ENDPOINTS
// =============================================================================
async function handleAdminLogin(req, env, cors) {
  const ip = clientIp(req);
  if (!(await rateLimit(env, `al:${ip}`, 8, 600))) return json({ error: "Too many failed attempts. Locked for 10 min." }, 429, cors);
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_USER || !env.ADMIN_PASS) return json({ error: "Set ADMIN_USER and ADMIN_PASS Secrets in Worker Settings." }, 500, cors);
  const okU = await safeEqual(String(b.username || "").trim(), env.ADMIN_USER);
  const okP = await safeEqual(String(b.password || ""), env.ADMIN_PASS);
  if (!okU || !okP) { await logEvent(env, null, "admin_login_fail", String(b.username || ""), ip); return json({ error: "Invalid username or password." }, 401, cors); }
  const token = await signToken({ role: "admin", user: env.ADMIN_USER }, env, 60 * 60 * 12);
  await logEvent(env, { name: env.ADMIN_USER }, "admin_login", "Signed in", ip);
  return json({ token, username: env.ADMIN_USER }, 200, cors);
}
async function handleAdminOverview(env, cors) {
  const [users, tiles, demos, cache, logs] = await Promise.all([
    sbRest(env, "bhoomi_users?select=photos_used,refines_used"),
    sbRest(env, "bhoomi_tiles?select=id"),
    sbRest(env, "bhoomi_demos?select=id"),
    sbRest(env, "bhoomi_room_cache?select=size_bytes,hits"),
    sbRest(env, "bhoomi_usage_logs?select=id&limit=1000"),
  ]);
  return json({
    users: users.length,
    photos_used: users.reduce((a, u) => a + (u.photos_used || 0), 0),
    refines_used: users.reduce((a, u) => a + (u.refines_used || 0), 0),
    tiles: tiles.length, demos: demos.length,
    cache_items: cache.length,
    cache_bytes: cache.reduce((a, c) => a + (c.size_bytes || 0), 0),
    cache_hits: cache.reduce((a, c) => a + (c.hits || 0), 0),
    logs: logs.length,
    has_global_ws_key: !!(env.WAVESPEED_API_KEY || "").trim(),
  }, 200, cors);
}
async function handleAdminSaveSettings(req, env, cors) {
  const b = await req.json().catch(() => ({})), rows = [];
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (b[k] !== undefined) rows.push({ key: k, value: b[k], updated_at: Date.now() });
  if (rows.length) await sbRest(env, "bhoomi_settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(rows) });
  await logEvent(env, null, "settings_updated", "Global defaults saved");
  return json({ settings: await getGlobalSettings(env) }, 200, cors);
}
async function handleAdminListUsers(env, cors) {
  const [users, maps] = await Promise.all([sbRest(env, "bhoomi_users?order=created_at.desc"), sbRest(env, "bhoomi_user_tiles?select=user_id,tile_id")]);
  const tm = {}; for (const m of maps) (tm[m.user_id] = tm[m.user_id] || []).push(m.tile_id);
  return json({ users: users.map(u => ({ id: u.id, name: u.name, phone: u.phone || "", active: !!u.active, photo_limit: u.photo_limit, refine_limit: u.refine_limit, photos_used: u.photos_used, refines_used: u.refines_used, has_custom_key: !!u.ws_key_enc, key_last4: u.ws_key_last4 || "", defaults: u.defaults_json || {}, all_tiles: !!u.all_tiles, tile_ids: tm[u.id] || [], notes: u.notes || "", created_at: u.created_at, last_seen_at: u.last_seen_at })) }, 200, cors);
}
async function handleAdminCreateUser(req, env, cors) {
  const b = await req.json().catch(() => ({})), name = String(b.name || "").trim();
  if (!name) return json({ error: "Name is required." }, 400, cors);
  const id = genId("usr"); let enc = null, last4 = null;
  if (b.wavespeed_api_key?.trim()) { const k = b.wavespeed_api_key.trim(); enc = await encryptVault(k, env); last4 = k.slice(-4); }
  await sbRest(env, "bhoomi_users", { method: "POST", body: JSON.stringify({
    id, name, phone: normalizePhone(b.phone) || null, active: b.active !== false,
    photo_limit: b.photo_limit === "" || b.photo_limit == null ? null : Math.max(0, Number(b.photo_limit) || 0),
    refine_limit: b.refine_limit === "" || b.refine_limit == null ? null : Math.max(0, Number(b.refine_limit) || 0),
    ws_key_enc: enc, ws_key_last4: last4, defaults_json: b.defaults || {}, all_tiles: b.all_tiles !== false, notes: String(b.notes || "").slice(0, 300), created_at: Date.now(),
  }) });
  if (Array.isArray(b.tile_ids) && b.tile_ids.length) {
    await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.tile_ids.map(tid => ({ user_id: id, tile_id: tid }))) });
  }
  await logEvent(env, { id, name }, "user_created", name);
  return json({ id }, 201, cors);
}
async function handleAdminUpdateUser(id, req, env, cors) {
  const cur = (await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0];
  if (!cur) return json({ error: "User not found." }, 404, cors);
  const b = await req.json().catch(() => ({}));
  let enc = cur.ws_key_enc, last4 = cur.ws_key_last4;
  if (b.clear_api_key) { enc = null; last4 = null; }
  else if (b.wavespeed_api_key?.trim()) { const k = b.wavespeed_api_key.trim(); enc = await encryptVault(k, env); last4 = k.slice(-4); }
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({
    name: b.name !== undefined ? String(b.name).trim() : cur.name,
    phone: b.phone !== undefined ? (normalizePhone(b.phone) || null) : cur.phone,
    active: b.active !== undefined ? !!b.active : cur.active,
    photo_limit: b.photo_limit === undefined ? cur.photo_limit : (b.photo_limit === "" || b.photo_limit == null ? null : Math.max(0, Number(b.photo_limit) || 0)),
    refine_limit: b.refine_limit === undefined ? cur.refine_limit : (b.refine_limit === "" || b.refine_limit == null ? null : Math.max(0, Number(b.refine_limit) || 0)),
    ws_key_enc: enc, ws_key_last4: last4,
    defaults_json: b.defaults !== undefined ? (b.defaults || {}) : cur.defaults_json,
    all_tiles: b.all_tiles !== undefined ? !!b.all_tiles : cur.all_tiles,
  }) });
  if (Array.isArray(b.tile_ids)) {
    await sbRest(env, `bhoomi_user_tiles?user_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    if (b.tile_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.tile_ids.map(tid => ({ user_id: id, tile_id: tid }))) });
  }
  await logEvent(env, { id, name: b.name || cur.name }, "user_updated", cur.name);
  return json({ ok: true }, 200, cors);
}
async function handleAdminResetUserQuota(id, env, cors) {
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ photos_used: 0, refines_used: 0 }) });
  return json({ ok: true }, 200, cors);
}
async function handleAdminDeleteUser(id, env, cors) {
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  return json({ ok: true }, 200, cors);
}
async function handleAdminListTiles(env, cors) {
  const [tiles, maps] = await Promise.all([sbRest(env, "bhoomi_tiles?order=created_at.desc"), sbRest(env, "bhoomi_user_tiles?select=user_id,tile_id")]);
  const um = {}; for (const m of maps) (um[m.tile_id] = um[m.tile_id] || []).push(m.user_id);
  return json({ tiles: tiles.map(t => ({ ...t, user_ids: um[t.id] || [] })) }, 200, cors);
}
async function handleAdminCreateTile(req, env, url, cors) {
  const b = await req.json().catch(() => ({})), name = String(b.name || "").trim();
  if (!name || !b.image) return json({ error: "Tile name and image required." }, 400, cors);
  const { bytes, mime, ext } = dataUriToBytes(b.image), id = genId("tile"), key = `tiles/${id}.${ext}`;
  await stPut(env, key, bytes, mime);
  await sbRest(env, "bhoomi_tiles", { method: "POST", body: JSON.stringify({
    id, name, cat: b.cat || "Marble", finish: b.finish || "Polished", w_mm: Math.max(50, Number(b.w_mm) || 600), h_mm: Math.max(50, Number(b.h_mm) || 1200),
    gloss: Math.min(1, Math.max(0, Number(b.gloss ?? 0.54))), grout_color: b.grout_color || "#c9c6be", media_key: key, is_global: b.is_global !== false, active: b.active !== false, created_at: Date.now(),
  }) });
  if (Array.isArray(b.user_ids) && b.user_ids.length) {
    await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.user_ids.map(uid => ({ user_id: uid, tile_id: id }))) });
  }
  await logEvent(env, null, "tile_added", name);
  return json({ id, url: `${url.protocol}//${url.host}/media/${key}` }, 201, cors);
}
async function handleAdminUpdateTile(id, req, env, cors) {
  const cur = (await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0];
  if (!cur) return json({ error: "Tile not found." }, 404, cors);
  const b = await req.json().catch(() => ({})); let key = cur.media_key;
  if (b.image?.startsWith("data:image/")) { const { bytes, mime, ext } = dataUriToBytes(b.image); key = `tiles/${id}_${Date.now()}.${ext}`; await stPut(env, key, bytes, mime); await stDel(env, cur.media_key); }
  await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({
    name: b.name ?? cur.name, cat: b.cat ?? cur.cat, finish: b.finish ?? cur.finish, w_mm: Number(b.w_mm ?? cur.w_mm), h_mm: Number(b.h_mm ?? cur.h_mm),
    gloss: Number(b.gloss ?? cur.gloss), grout_color: b.grout_color ?? cur.grout_color, media_key: key,
    is_global: b.is_global !== undefined ? !!b.is_global : cur.is_global, active: b.active !== undefined ? !!b.active : cur.active,
  }) });
  if (Array.isArray(b.user_ids)) {
    await sbRest(env, `bhoomi_user_tiles?tile_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    if (b.user_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.user_ids.map(uid => ({ user_id: uid, tile_id: id }))) });
  }
  return json({ ok: true }, 200, cors);
}
async function handleAdminDeleteTile(id, env, cors) {
  const cur = (await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}&select=media_key&limit=1`))?.[0];
  if (cur?.media_key) await stDel(env, cur.media_key);
  await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  return json({ ok: true }, 200, cors);
}
async function handleAdminListDemos(env, cors) { return json({ demos: await sbRest(env, "bhoomi_demos?order=created_at.desc") }, 200, cors); }
async function handleAdminCreateDemo(req, env, url, cors) {
  const b = await req.json().catch(() => ({})), name = String(b.name || "").trim();
  if (!name || !b.image) return json({ error: "Demo name & image required." }, 400, cors);
  const { bytes, mime, ext } = dataUriToBytes(b.image), id = genId("demo"), key = `demos/${id}.${ext}`;
  await stPut(env, key, bytes, mime);
  await sbRest(env, "bhoomi_demos", { method: "POST", body: JSON.stringify({ id, name, type_label: b.type_label || "Floor Demo", media_key: key, span_w_ft: Number(b.span_w_ft) || 8, span_h_ft: Number(b.span_h_ft) || 8, active: b.active !== false, created_at: Date.now() }) });
  return json({ id, url: `${url.protocol}//${url.host}/media/${key}` }, 201, cors);
}
async function handleAdminUpdateDemo(id, req, env, cors) {
  const cur = (await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0];
  if (!cur) return json({ error: "Demo not found." }, 404, cors);
  const b = await req.json().catch(() => ({})); let key = cur.media_key;
  if (b.image?.startsWith("data:image/")) { const { bytes, mime, ext } = dataUriToBytes(b.image); key = `demos/${id}_${Date.now()}.${ext}`; await stPut(env, key, bytes, mime); await stDel(env, cur.media_key); }
  await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name: b.name ?? cur.name, type_label: b.type_label ?? cur.type_label, media_key: key, span_w_ft: Number(b.span_w_ft ?? cur.span_w_ft), span_h_ft: Number(b.span_h_ft ?? cur.span_h_ft), active: b.active !== undefined ? !!b.active : cur.active }) });
  return json({ ok: true }, 200, cors);
}
async function handleAdminDeleteDemo(id, env, cors) {
  const cur = (await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}&select=media_key&limit=1`))?.[0];
  if (cur?.media_key) await stDel(env, cur.media_key);
  await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  return json({ ok: true }, 200, cors);
}
async function handleAdminListCache(env, cors) { return json({ items: await sbRest(env, "bhoomi_room_cache?order=last_hit_at.desc&limit=200") }, 200, cors); }
async function handleAdminDeleteCacheItem(key, env, cors) { await stDel(env, key); await sbRest(env, `bhoomi_room_cache?cache_key=eq.${encodeURIComponent(key)}`, { method: "DELETE" }); return json({ ok: true }, 200, cors); }
async function handleAdminPurgeCache(env, cors) {
  const rows = await sbRest(env, "bhoomi_room_cache?select=cache_key");
  await stDel(env, rows.map(r => r.cache_key));
  await sbRest(env, "bhoomi_room_cache?cache_key=neq.__none__", { method: "DELETE" });
  await logEvent(env, null, "cache_purged", `Purged ${rows.length} WebP items`);
  return json({ deleted: rows.length }, 200, cors);
}
async function handleAdminListLogs(env, cors) { return json({ logs: await sbRest(env, "bhoomi_usage_logs?order=id.desc&limit=150") }, 200, cors); }
async function handleAdminExport(env, cors) {
  const [users, tiles, demos, cache, logs, settings] = await Promise.all([
    sbRest(env, "bhoomi_users?select=id,name,phone,active,photo_limit,refine_limit,photos_used,refines_used,ws_key_last4,all_tiles,notes,created_at,last_seen_at&order=created_at.desc"),
    sbRest(env, "bhoomi_tiles?select=id,name,cat,finish,w_mm,h_mm,gloss,grout_color,is_global,active,created_at&order=created_at.desc"),
    sbRest(env, "bhoomi_demos?select=id,name,type_label,span_w_ft,span_h_ft,active,created_at&order=created_at.desc"),
    sbRest(env, "bhoomi_room_cache?order=last_hit_at.desc"),
    sbRest(env, "bhoomi_usage_logs?order=id.desc&limit=500"),
    getGlobalSettings(env),
  ]);
  return json({ exported_at: new Date().toISOString(), settings, users, tiles, demos, cache, logs }, 200, cors);
}

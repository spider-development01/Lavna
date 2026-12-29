// =============================================================================
// BHOOMI — Cloudflare Pages Functions Unified API
// Supabase REST + Private Storage (bhoomi-media) + WaveSpeed + Realtime Sync
// + Admin Flux Tile Slab Extractor + Bulk Actions + Private Photo Vault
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

const TILE_EXTRACT_PROMPT = [
  "Extract the actual tile/stone slab shown in this image and output ONLY a clean, flat, top-down, orthorectified studio catalogue texture image of a single full tile filling the entire frame edge to edge.",
  "CRITICAL REQUIREMENTS:",
  "- Remove ALL perspective distortion, camera tilt, walls, furniture, floors around it, hands, rulers, text labels, logos, price tags, watermarks, room frames, and borders.",
  "- If the input is a 3D room render or angled real-life photograph, flatten and isolate the genuine stone/ceramic/wood tile face so it looks like an official manufacturer studio scan.",
  "- Keep the EXACT real-world base color, mineral veins, speckles, grain direction, and subtle stone character faithful to the source tile. Do NOT invent a completely different marble design.",
  "- Produce completely even, soft diffused studio lighting with ZERO glare hotspots, window reflections, dark vignettes, cast shadows, or dust.",
  "- Output sharp, clean natural surface detail with straight, borderless edges ready to be used directly as a realistic tile simulation texture."
].join("\n");

const DEFAULT_SETTINGS = {
  photo_limit: 50, refine_limit: 25, brightness: -10, clean: 80,
  feather: 4.0, grout_mm: 6.0, shadow: 95, gloss: 54, ai_mode: "with_ai",
};

function classifyFinish(finishStr, glossVal) {
  const s = String(finishStr || "").toLowerCase();
  if (/matte|matt|rustic|unpolished|sugar|chalk/.test(s)) return "matte";
  if (/textur|carv|anti.?skid|rough|structured|grip|slate|punch/.test(s)) return "textured";
  if (/high\s*gloss|mirror|super\s*gloss|ultra\s*gloss/.test(s)) return "high_gloss";
  if (/satin|semi|soft|silk|honed|lappato/.test(s)) return "satin";
  if (/gloss|polish/.test(s)) return "glossy";
  const g = Number(glossVal ?? 0.54);
  if (g <= 0.03) return "matte";
  if (g >= 0.72) return "high_gloss";
  if (g >= 0.35) return "glossy";
  return "satin";
}

function normalizeGlossForFinish(finishType, rawGloss) {
  const g = clampNum(rawGloss, 0, 1, 0.54);
  if (finishType === "matte" || finishType === "textured") return 0.0;
  if (finishType === "satin") return Math.min(0.40, Math.max(0.08, g));
  if (finishType === "high_gloss") return Math.max(0.65, g);
  if (finishType === "glossy") return Math.max(0.32, g);
  return g;
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const allowOrigin = origin && origin === url.origin ? origin : url.origin;
  const cors = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      return json({ error: "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Pages Secrets." }, 500, cors);
    }

    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (path === "/api/health") return json({ ok: true, backend: "pages+supabase", ts: Date.now() }, 200, cors);

    // User Auth, Bootstrap & Realtime Sync
    if (path === "/api/auth/login" && request.method === "POST") return handleUserLogin(request, env, cors);
    if (path === "/api/bootstrap" && request.method === "GET") return handleUserBootstrap(request, env, cors);
    if (path === "/api/sync" && request.method === "GET") return handleUserSync(request, env, cors);

    // User Room Photo Upload & Privacy Self-Delete
    if (path === "/api/photos" && request.method === "POST") return handleUserPhotoUpload(request, env, cors);
    if (path === "/api/my-photos" && request.method === "DELETE") return handleUserDeleteOwnPhotos(request, env, cors);

    // User AI Endpoints
    if (path === "/api/sam3" && request.method === "POST") return handleSam3Submit(request, env, cors);
    if (path === "/api/prep-floor" && request.method === "POST") return handlePrepFloorSubmit(request, env, cors);
    if (path === "/api/refine" && request.method === "POST") return handleRefineSubmit(request, env, cors);
    if (path === "/api/sam3-result" && request.method === "GET") return handleTaskPoll(request, env, cors);

    // Private Admin Photo File Stream (validates Bearer OR signed ?t= query token)
    if (path === "/api/admin/photos/file" && request.method === "GET") return handleAdminPhotoFile(request, url, env);

    // Admin Auth
    if (path === "/api/admin/login" && request.method === "POST") return handleAdminLogin(request, env, cors);

    // Protected Admin Routes
    if (path.startsWith("/api/admin/")) {
      if (!(await requireAdmin(request, env))) return json({ error: "Admin authentication required." }, 401, cors);
      const p = path.slice("/api/admin/".length);

      if (p === "sync" && request.method === "GET") return handleAdminSync(url, env, cors);
      if (p === "overview" && request.method === "GET") return handleAdminOverview(env, cors);
      if (p === "settings" && request.method === "GET") return json({ settings: await getGlobalSettings(env) }, 200, cors);
      if (p === "settings" && request.method === "PUT") return handleAdminSaveSettings(request, env, cors);

      if (p === "photos" && request.method === "GET") return handleAdminListPhotos(env, cors);
      if (p === "photos" && request.method === "DELETE") return handleAdminDeletePhotos(request, url, env, cors);
      if (p === "photos/purge" && request.method === "POST") return handleAdminPurgeOldPhotos(request, env, cors);

      if (p === "users" && request.method === "GET") return handleAdminListUsers(env, cors);
      if (p === "users" && request.method === "POST") return handleAdminCreateUser(request, env, cors);
      if (p === "users" && request.method === "DELETE") return handleAdminBulkDeleteUsers(request, env, cors);
      if (p === "users/bulk-status" && request.method === "POST") return handleAdminBulkUserStatus(request, env, cors);
      if (p.startsWith("users/")) {
        const id = decodeURIComponent(p.slice(6));
        if (request.method === "POST" && id.endsWith("/reset")) return handleAdminResetUserQuota(id.slice(0, -6), env, cors);
        if (request.method === "PUT") return handleAdminUpdateUser(id, request, env, cors);
        if (request.method === "DELETE") return handleAdminDeleteUser(id, env, cors);
      }

      // Admin AI Tile Slab Extractor (Flux 3.1 Image Edit) — must come BEFORE tiles/*
      if (p === "tiles/extract-ai" && request.method === "POST") return handleAdminTileExtractAI(request, env, cors);
      if (p === "tiles/extract-result" && request.method === "GET") return handleAdminTileExtractPoll(url, env, cors);

      if (p === "tiles" && request.method === "GET") return handleAdminListTiles(env, cors);
      if (p === "tiles" && request.method === "POST") return handleAdminCreateTile(request, env, cors);
      if (p === "tiles" && request.method === "DELETE") return handleAdminBulkDeleteTiles(request, env, cors);
      if (p.startsWith("tiles/")) {
        const id = decodeURIComponent(p.slice(6));
        if (request.method === "PUT") return handleAdminUpdateTile(id, request, env, cors);
        if (request.method === "DELETE") return handleAdminDeleteTile(id, env, cors);
      }

      if (p === "demos" && request.method === "GET") return handleAdminListDemos(env, cors);
      if (p === "demos" && request.method === "POST") return handleAdminCreateDemo(request, env, cors);
      if (p === "demos" && request.method === "DELETE") return handleAdminBulkDeleteDemos(request, env, cors);
      if (p.startsWith("demos/")) {
        const id = decodeURIComponent(p.slice(6));
        if (request.method === "PUT") return handleAdminUpdateDemo(id, request, env, cors);
        if (request.method === "DELETE") return handleAdminDeleteDemo(id, env, cors);
      }

      if (p === "cache" && request.method === "GET") return handleAdminListCache(env, cors);
      if (p === "cache" && request.method === "DELETE") {
        const qKey = url.searchParams.get("key");
        if (qKey) return handleAdminDeleteCacheItem(qKey, env, cors);
        const body = await request.clone().json().catch(() => null);
        if (Array.isArray(body?.keys) && body.keys.length) return handleAdminBulkDeleteCache(body.keys, env, cors);
        return handleAdminPurgeCache(env, cors);
      }
      if (p.startsWith("cache/") && request.method === "DELETE") return handleAdminDeleteCacheItem(decodeURIComponent(p.slice(6)), env, cors);

      if (p === "logs" && request.method === "GET") return handleAdminListLogs(env, cors);
      if (p === "logs" && request.method === "DELETE") return handleAdminClearLogs(env, cors);
      if (p === "export" && request.method === "GET") return handleAdminExport(env, cors);
    }

    return json({ error: "Not found" }, 404, cors);
  } catch (err) {
    return json({ error: err?.message || "Server error" }, err?.status || 500, cors);
  }
}

// =============================================================================
// SUPABASE REST, STORAGE & SYNC META
// =============================================================================
function sbBase(env) { return env.SUPABASE_URL.replace(/\/+$/, ""); }
function sbHeaders(env, extra = {}) {
  return { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json", ...extra };
}
async function sbRest(env, path, opts = {}) {
  const res = await fetch(`${sbBase(env)}/rest/v1/${path}`, { ...opts, headers: sbHeaders(env, opts.headers || {}) });
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  if (!res.ok) {
    const code = data?.code || "";
    const err = new Error(code === "23505" ? "A user with that phone number already exists." : (data?.message || data?.hint || `Database error (${res.status})`));
    err.status = code === "23505" ? 409 : 500;
    throw err;
  }
  return data;
}
async function sbRpc(env, fn, params) { return sbRest(env, `rpc/${fn}`, { method: "POST", body: JSON.stringify(params) }); }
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
async function stList(env, prefix, limit = 250) {
  const res = await fetch(`${sbBase(env)}/storage/v1/object/list/${BUCKET}`, {
    method: "POST",
    headers: sbHeaders(env),
    body: JSON.stringify({ prefix, limit, offset: 0, sortBy: { column: "name", order: "desc" } }),
  });
  if (!res.ok) return [];
  const data = await res.json().catch(() => []);
  return Array.isArray(data) ? data : [];
}
async function stDel(env, keys) {
  const clean = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (!clean.length) return;
  await fetch(`${sbBase(env)}/storage/v1/object/${BUCKET}`, {
    method: "DELETE", headers: sbHeaders(env), body: JSON.stringify({ prefixes: clean }),
  }).catch(() => {});
}
async function bumpSyncVersion(env, alsoBumpCacheEpoch = false) {
  const now = Date.now();
  const rows = [{ key: "sync_version", value: now, updated_at: now }];
  if (alsoBumpCacheEpoch) rows.push({ key: "cache_epoch", value: now, updated_at: now });
  await sbRest(env, "bhoomi_settings?on_conflict=key", {
    method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(rows),
  }).catch(() => {});
  return now;
}
async function getSyncMeta(env) {
  const rows = await sbRest(env, "bhoomi_settings?key=in.(sync_version,cache_epoch)&select=key,value");
  const out = { version: 0, cache_epoch: 0 };
  for (const r of rows || []) {
    if (r.key === "sync_version") out.version = Number(r.value) || 0;
    if (r.key === "cache_epoch") out.cache_epoch = Number(r.value) || 0;
  }
  return out;
}

// =============================================================================
// SECURITY HELPERS
// =============================================================================
function json(data, status = 200, headers = {}) { return new Response(JSON.stringify(data), { status, headers }); }
function clientIp(req) { return req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "unknown"; }
function normalizePhone(v) { return String(v || "").replace(/[^\d+]/g, "").replace(/^(\+91|91)(?=\d{10}$)/, "").trim(); }
function genId(p = "id") { const a = new Uint8Array(6); crypto.getRandomValues(a); return `${p}_${Array.from(a, b => b.toString(16).padStart(2, "0")).join("")}`; }
async function sha256Bytes(s) { return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)))); }
async function safeEqual(a, b) { const ha = await sha256Bytes(a), hb = await sha256Bytes(b); let d = 0; for (let i = 0; i < ha.length; i++) d |= ha[i] ^ hb[i]; return d === 0; }
function b64uEnc(bytes) { let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function b64uDec(str) { const p = str.replace(/-/g, "+").replace(/_/g, "/"); const bin = atob(p + "=".repeat((4 - (p.length % 4)) % 4)); const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; }
async function getDerivedKeyBytes(env) { return sha256Bytes(env.SESSION_SECRET || `bhoomi::${env.SUPABASE_SERVICE_ROLE_KEY}::${env.ADMIN_PASS || ""}`); }
async function signToken(payload, env, ttlSec) {
  const key = await crypto.subtle.importKey("raw", await getDerivedKeyBytes(env), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const enc = b64uEnc(new TextEncoder().encode(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(enc)));
  return `${enc}.${b64uEnc(sig)}`;
}
async function verifyToken(token, env) {
  if (!token?.includes(".")) return null;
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
async function requireUserRow(req, env) {
  const p = await verifyToken(bearer(req), env);
  if (p?.role !== "user" || !p.uid) return { status: 401, user: null, msg: "Session expired." };
  const rows = await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(p.uid)}&limit=1`);
  const u = rows?.[0] || null;
  if (!u) return { status: 401, user: null, msg: "Account removed by admin." };
  if (!u.active) return { status: 403, user: null, msg: "Account paused by admin." };
  return { status: 200, user: u, msg: "" };
}
async function requireUser(req, env) { return (await requireUserRow(req, env)).user; }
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
async function refundQuota(env, userId, field) {
  try {
    const rows = await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(userId)}&select=${field}&limit=1`);
    const cur = Number(rows?.[0]?.[field] || 0);
    if (cur > 0) await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(userId)}`, { method: "PATCH", body: JSON.stringify({ [field]: cur - 1 }) });
  } catch (_) {}
}
async function logEvent(env, user, action, detail, ip = "") {
  try {
    await sbRest(env, "bhoomi_usage_logs", {
      method: "POST",
      body: JSON.stringify({ user_id: user?.id || null, user_name: user?.name || "system", action, detail: String(detail || "").slice(0, 260), ip, created_at: Date.now() }),
    });
  } catch (_) {}
}
function encIn(ids) {
  return `(${ids.map(x => `"${String(x).replace(/"/g, "")}"`).join(",")})`;
}

// =============================================================================
// MEDIA & SETTINGS HELPERS
// =============================================================================
function dataUriToBytes(dataUri) {
  if (!dataUri?.startsWith("data:image/")) throw new Error("Invalid image payload.");
  const [meta, b64] = dataUri.split(",", 2);
  const mime = (/data:([^;]+);/.exec(meta)?.[1] || "image/jpeg").toLowerCase();
  if (!["image/webp", "image/jpeg", "image/jpg", "image/png"].includes(mime)) throw new Error("Unsupported image type.");
  const bin = atob(b64); if (bin.length > 10 * 1024 * 1024) throw new Error("Image exceeds 10 MB limit.");
  const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ext = mime.includes("webp") ? "webp" : (mime.includes("png") ? "png" : "jpg");
  return { bytes, mime: mime === "image/jpg" ? "image/jpeg" : mime, ext };
}
function abToB64(buf) { const bytes = new Uint8Array(buf); let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); }
function clampNum(v, lo, hi, fb) { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb; }
async function getGlobalSettings(env) {
  const rows = await sbRest(env, "bhoomi_settings?select=key,value");
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows || []) if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, r.key)) out[r.key] = r.value;
  return out;
}
function mergeDefaults(g, u) {
  const ov = u?.defaults_json || {}, pick = k => (ov[k] !== undefined && ov[k] !== null && ov[k] !== "") ? ov[k] : g[k];
  return {
    photo_limit: u?.photo_limit != null ? Number(u.photo_limit) : Number(g.photo_limit),
    refine_limit: u?.refine_limit != null ? Number(u.refine_limit) : Number(g.refine_limit),
    brightness: clampNum(pick("brightness"), -30, 30, -10),
    clean: clampNum(pick("clean"), 0, 100, 80),
    feather: clampNum(pick("feather"), 0, 6, 4.0),
    grout_mm: clampNum(pick("grout_mm"), 1, 16, 6.0),
    shadow: clampNum(pick("shadow"), 0, 100, 95),
    gloss: clampNum(pick("gloss"), 0, 100, 54),
    ai_mode: pick("ai_mode") === "without_ai" ? "without_ai" : "with_ai",
  };
}
async function getCachedAny(env, keys) {
  for (const k of keys) {
    if (!k) continue;
    const r = await stGet(env, k); if (!r) continue;
    const ab = await r.arrayBuffer();
    const ct = (r.headers.get("Content-Type") || (k.endsWith(".png") ? "image/png" : k.endsWith(".webp") ? "image/webp" : "image/jpeg")).split(";")[0].trim();
    sbRpc(env, "bhoomi_bump_cache_hit", { p_key: k }).catch(() => {});
    return `data:${ct};base64,${abToB64(ab)}`;
  }
  return null;
}
async function putCachedAsset(env, cacheKey, sha, kind, bytes, mime) {
  await stPut(env, cacheKey, bytes, mime);
  await sbRest(env, "bhoomi_room_cache?on_conflict=cache_key", {
    method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ cache_key: cacheKey, sha, kind, size_bytes: bytes.byteLength, hits: 0, created_at: Date.now(), last_hit_at: Date.now() }),
  });
  await bumpSyncVersion(env, false);
}
async function getUserTiles(user, env) {
  const [tiles, assigns] = await Promise.all([
    sbRest(env, "bhoomi_tiles?active=eq.true&order=created_at.desc"),
    sbRest(env, `bhoomi_user_tiles?user_id=eq.${encodeURIComponent(user.id)}&select=tile_id`),
  ]);
  const allowed = new Set((assigns || []).map(a => a.tile_id));
  return (tiles || [])
    .filter(t => user.all_tiles ? (t.is_global || allowed.has(t.id)) : allowed.has(t.id))
    .map(t => {
      const fType = classifyFinish(t.finish, t.gloss);
      return {
        id: t.id, name: t.name, cat: t.cat, finish: t.finish, finish_type: fType,
        w_mm: t.w_mm, h_mm: t.h_mm, gloss: normalizeGlossForFinish(fType, t.gloss),
        autoGrout: t.grout_color, url: `/media/${t.media_key}`, thumb: `/media/${t.media_key}`,
      };
    });
}
async function getActiveDemos(env) {
  const rows = await sbRest(env, "bhoomi_demos?active=eq.true&order=created_at.desc");
  return (rows || []).map(d => ({ id: d.id, name: d.name, type: d.type_label, url: `/media/${d.media_key}`, span_w_ft: d.span_w_ft, span_h_ft: d.span_h_ft }));
}
function safeUserDto(u, eff) {
  return { id: u.id, name: u.name, phone: u.phone || "", photos_used: u.photos_used, refines_used: u.refines_used, photo_limit: eff.photo_limit, refine_limit: eff.refine_limit };
}
async function buildUserPayload(user, env) {
  const [g, tiles, demos, meta] = await Promise.all([getGlobalSettings(env), getUserTiles(user, env), getActiveDemos(env), getSyncMeta(env)]);
  const eff = mergeDefaults(g, user);
  return { version: meta.version, cache_epoch: meta.cache_epoch, user: safeUserDto(user, eff), defaults: eff, tiles, demos };
}

// =============================================================================
// PRIVATE CUSTOMER ROOM PHOTO VAULT
// =============================================================================
async function handleUserPhotoUpload(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req);
  if (!(await rateLimit(env, `ph:${user.id}`, 30, 60))) return json({ error: "Upload rate limit reached." }, 429, cors);

  const b = await req.json().catch(() => ({}));
  const { bytes, mime, ext } = dataUriToBytes(b.image);
  const ts = Date.now();
  const id = genId("ph");
  const baseName = `${String(ts).padStart(14, "0")}_${id}`;
  const imageKey = `uploads/${baseName}.${ext}`;
  const metaKey = `uploads/${baseName}.json`;

  const source = ["camera", "native_camera", "upload"].includes(b.source) ? b.source : "upload";
  const meta = {
    id, image_key: imageKey, meta_key: metaKey,
    user_id: user.id, user_name: user.name, user_phone: user.phone || "",
    source,
    filename: String(b.filename || `${source}_${id}.${ext}`).slice(0, 140),
    orig_mime: String(b.orig_mime || mime).slice(0, 60),
    orig_size_bytes: Number(b.orig_size_bytes || bytes.byteLength),
    saved_size_bytes: bytes.byteLength, saved_mime: mime,
    orig_w: Number(b.orig_w || 0), orig_h: Number(b.orig_h || 0),
    saved_w: Number(b.saved_w || 0), saved_h: Number(b.saved_h || 0),
    sha: /^[a-f0-9]{64}$/.test(b.sha || "") ? b.sha : "",
    captured_at: b.captured_at || new Date(ts).toISOString(),
    uploaded_at: ts, ip, country: req.headers.get("CF-IPCountry") || "",
    device: b.device && typeof b.device === "object" ? b.device : {},
    exif: b.exif && typeof b.exif === "object" ? b.exif : {},
  };

  await stPut(env, imageKey, bytes, mime);
  await stPut(env, metaKey, new TextEncoder().encode(JSON.stringify(meta)), "application/json");
  await logEvent(env, user, source === "upload" ? "photo_uploaded" : "photo_captured", meta.filename, ip);
  const version = await bumpSyncVersion(env, false);
  return json({ ok: true, id, version }, 201, cors);
}

async function handleUserDeleteOwnPhotos(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const files = await stList(env, "uploads", 250);
  const jsonFiles = files.filter(f => f?.name?.endsWith(".json"));
  const delKeys = [];
  let count = 0;

  await Promise.all(jsonFiles.map(async f => {
    try {
      const r = await stGet(env, `uploads/${f.name}`); if (!r) return;
      const m = await r.json();
      if (m?.user_id === user.id) {
        if (m.image_key) delKeys.push(m.image_key);
        if (m.meta_key) delKeys.push(m.meta_key);
        count++;
      }
    } catch (_) {}
  }));

  if (delKeys.length) {
    await stDel(env, delKeys);
    await logEvent(env, user, "user_photos_self_deleted", `${count} photo(s)`, clientIp(req));
  }
  const version = await bumpSyncVersion(env, false);
  return json({ ok: true, deleted: count, version }, 200, cors);
}

async function handleAdminListPhotos(env, cors) {
  const files = await stList(env, "uploads", 250);
  const jsonFiles = files.filter(f => f?.name && f.name.endsWith(".json"));
  const mediaToken = await signToken({ role: "admin_media" }, env, 60 * 60 * 12);

  const metas = await Promise.all(jsonFiles.map(async (f) => {
    try {
      const r = await stGet(env, `uploads/${f.name}`);
      if (!r) return null;
      const m = await r.json();
      return {
        ...m,
        url: `/api/admin/photos/file?key=${encodeURIComponent(m.image_key)}&t=${encodeURIComponent(mediaToken)}`,
      };
    } catch (_) { return null; }
  }));

  const photos = metas.filter(Boolean).sort((a, b) => (b.uploaded_at || 0) - (a.uploaded_at || 0));
  return json({ photos, total_bytes: photos.reduce((a, p) => a + (p.saved_size_bytes || 0), 0) }, 200, cors);
}

async function handleAdminPhotoFile(req, url, env) {
  const key = decodeURIComponent(url.searchParams.get("key") || "");
  if (!key || !key.startsWith("uploads/") || key.includes("..") || key.endsWith(".json")) {
    return new Response("Bad key", { status: 400 });
  }
  const qTok = url.searchParams.get("t") || "";
  const bTok = bearer(req);
  const p = await verifyToken(bTok || qTok, env);
  if (!p || (p.role !== "admin" && p.role !== "admin_media")) {
    return new Response("Unauthorized", { status: 401 });
  }
  const r = await stGet(env, key);
  if (!r) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  headers.set("Content-Type", r.headers.get("Content-Type") || "image/webp");
  headers.set("Cache-Control", "private, max-age=86400");
  headers.set("X-Content-Type-Options", "nosniff");
  if (url.searchParams.get("dl") === "1") {
    const fn = (url.searchParams.get("name") || key.split("/").pop() || "photo.webp").replace(/[^A-Za-z0-9._-]/g, "_");
    headers.set("Content-Disposition", `attachment; filename="${fn}"`);
  }
  return new Response(r.body, { headers });
}

async function handleAdminDeletePhotos(req, url, env, cors) {
  let keys = [];
  const qKey = url.searchParams.get("key");
  if (qKey) keys = [qKey];
  else {
    const b = await req.json().catch(() => ({}));
    if (Array.isArray(b.keys)) keys = b.keys;
  }
  const delSet = new Set();
  for (const k of keys) {
    if (typeof k !== "string" || !k.startsWith("uploads/") || k.includes("..")) continue;
    delSet.add(k);
    if (/\.(webp|jpg|jpeg|png)$/i.test(k)) delSet.add(k.replace(/\.(webp|jpg|jpeg|png)$/i, ".json"));
  }
  if (delSet.size) {
    await stDel(env, Array.from(delSet));
    await logEvent(env, null, "photo_deleted", `${Math.ceil(delSet.size / 2)} item(s)`);
  }
  const version = await bumpSyncVersion(env, false);
  return json({ ok: true, deleted: Math.ceil(delSet.size / 2), version }, 200, cors);
}

async function handleAdminPurgeOldPhotos(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const days = Math.max(0, Number(b.older_than_days ?? 30));
  const cutoff = days === 0 ? Infinity : (Date.now() - days * 86400 * 1000);
  const files = await stList(env, "uploads", 250);
  const jsonFiles = files.filter(f => f?.name?.endsWith(".json"));
  const delKeys = [];
  let count = 0;

  await Promise.all(jsonFiles.map(async f => {
    try {
      const r = await stGet(env, `uploads/${f.name}`); if (!r) return;
      const m = await r.json();
      if ((m?.uploaded_at || 0) <= cutoff) {
        if (m.image_key) delKeys.push(m.image_key);
        if (m.meta_key) delKeys.push(m.meta_key);
        count++;
      }
    } catch (_) {}
  }));

  if (delKeys.length) {
    await stDel(env, delKeys);
    await logEvent(env, null, "photos_purged", days === 0 ? `All (${count})` : `>${days}d (${count})`);
  }
  const version = await bumpSyncVersion(env, false);
  return json({ ok: true, deleted: count, version }, 200, cors);
}

// =============================================================================
// USER AUTH, BOOTSTRAP & REALTIME SYNC
// =============================================================================
async function handleUserLogin(req, env, cors) {
  const ip = clientIp(req);
  if (!(await rateLimit(env, `ul:${ip}`, 12, 600))) return json({ error: "Too many attempts. Wait a few minutes." }, 429, cors);
  const body = await req.json().catch(() => ({})), raw = String(body.identifier || "").trim();
  if (raw.length < 2) return json({ error: "Enter your registered phone number or name." }, 400, cors);

  const ph = normalizePhone(raw); let user = null;
  if (ph.length >= 7) user = (await sbRest(env, `bhoomi_users?phone=eq.${encodeURIComponent(ph)}&limit=1`))?.[0] || null;
  if (!user) {
    const escLike = raw.replace(/[%_*\\]/g, "\\$&");
    const r = await sbRest(env, `bhoomi_users?name=ilike.${encodeURIComponent(escLike)}&limit=3`);
    user = (r || []).find(x => x.name.toLowerCase() === raw.toLowerCase()) || null;
  }
  if (!user) { await logEvent(env, null, "login_fail", raw, ip); return json({ error: "Account not found. Ask admin to create it." }, 401, cors); }
  if (!user.active) return json({ error: "Your account is paused." }, 403, cors);

  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(user.id)}`, { method: "PATCH", body: JSON.stringify({ last_seen_at: Date.now() }) });
  const token = await signToken({ role: "user", uid: user.id }, env, 60 * 60 * 24 * 30);
  await logEvent(env, user, "login", "Signed in", ip);
  return json({ token, ...(await buildUserPayload(user, env)) }, 200, cors);
}
async function handleUserBootstrap(req, env, cors) {
  const { status, user, msg } = await requireUserRow(req, env);
  if (!user) return json({ error: msg }, status, cors);
  return json(await buildUserPayload(user, env), 200, cors);
}
async function handleUserSync(req, env, cors) {
  const { status, user, msg } = await requireUserRow(req, env);
  if (!user) return json({ revoked: true, error: msg }, status, cors);
  const u = new URL(req.url), clientV = Number(u.searchParams.get("v") || 0), clientCE = Number(u.searchParams.get("ce") || 0);
  const meta = await getSyncMeta(env);
  if (clientV === meta.version && clientCE === meta.cache_epoch && clientV > 0) {
    return json({ changed: false, version: meta.version, cache_epoch: meta.cache_epoch }, 200, cors);
  }
  return json({ changed: true, ...(await buildUserPayload(user, env)) }, 200, cors);
}
async function handleAdminSync(url, env, cors) {
  const clientV = Number(url.searchParams.get("v") || 0), meta = await getSyncMeta(env);
  return json({ changed: clientV !== meta.version, version: meta.version, cache_epoch: meta.cache_epoch }, 200, cors);
}

// =============================================================================
// WAVESPEED AI PROXY (User + Admin Tile Extractor)
// =============================================================================
async function uploadWs(bytes, mime, ext, apiKey) {
  const form = new FormData(); form.append("file", new Blob([bytes], { type: mime }), `bhoomi.${ext}`);
  const r = await fetch("https://api.wavespeed.ai/api/v3/media/upload/binary", { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form });
  const d = await r.json().catch(() => ({})); if (!r.ok || !d?.data?.download_url) throw new Error(d?.message || "Media upload failed.");
  return d.data.download_url;
}
async function fetchAndCache(item, env, cacheKey, sha, kind, fallbackMime) {
  if (typeof item === "string" && (item.startsWith("http://") || item.startsWith("https://"))) {
    const r = await fetch(item), ab = await r.arrayBuffer(), ct = (r.headers.get("Content-Type") || fallbackMime).split(";")[0].trim();
    if (cacheKey && sha) await putCachedAsset(env, cacheKey, sha, kind, new Uint8Array(ab), ct);
    return `data:${ct};base64,${abToB64(ab)}`;
  }
  const uri = item.startsWith("data:") ? item : `data:${fallbackMime};base64,${item}`;
  if (cacheKey && sha) { const { bytes, mime } = dataUriToBytes(uri); await putCachedAsset(env, cacheKey, sha, kind, bytes, mime); }
  return uri;
}
async function handleAdminTileExtractAI(req, env, cors) {
  const ip = clientIp(req);
  if (!(await rateLimit(env, "adm_tile_ai", 20, 60))) return json({ error: "Too many AI requests — wait a moment." }, 429, cors);
  const apiKey = (env.WAVESPEED_API_KEY || "").trim();
  if (!apiKey) return json({ error: "Set WAVESPEED_API_KEY in Pages Secrets to use AI tile extraction." }, 401, cors);
  const body = await req.json().catch(() => ({}));
  const { bytes, mime, ext } = dataUriToBytes(body.image);
  const note = String(body.hint || "").trim().slice(0, 120);
  const prompt = note ? `${TILE_EXTRACT_PROMPT}\nAdditional hint: ${note}` : TILE_EXTRACT_PROMPT;

  const pubUrl = await uploadWs(bytes, mime, ext, apiKey);
  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [pubUrl], mode: "fast", output_format: "jpeg", prompt, resolution: "1k" }),
  });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
    await logEvent(env, { name: env.ADMIN_USER || "admin" }, "tile_extract_error", wsData?.message || `HTTP ${wsRes.status}`, ip);
    return json({ error: wsData?.message || "Tile AI extraction failed." }, 502, cors);
  }
  await logEvent(env, { name: env.ADMIN_USER || "admin" }, "tile_ai_extract", note || "Slab extracted via Flux", ip);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) {
    return json({ status: "completed", image: await fetchAndCache(d.outputs[0], env, "", "", "tile_extract", "image/jpeg") }, 200, cors);
  }
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}
async function handleAdminTileExtractPoll(url, env, cors) {
  const id = (url.searchParams.get("id") || "").trim();
  if (!id || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) return json({ error: "Invalid task ID." }, 400, cors);
  const apiKey = (env.WAVESPEED_API_KEY || "").trim();
  if (!apiKey) return json({ error: "Missing WAVESPEED_API_KEY." }, 401, cors);
  const wsRes = await fetch(`https://api.wavespeed.ai/api/v3/predictions/${encodeURIComponent(id)}/result`, { headers: { Authorization: `Bearer ${apiKey}` } });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) return json({ error: wsData?.message || "Poll failed." }, 502, cors);
  const d = wsData.data, status = String(d.status || "").toLowerCase();
  if (status === "completed" && d.outputs?.length) {
    return json({ status: "completed", image: await fetchAndCache(d.outputs[0], env, "", "", "tile_extract", "image/jpeg") }, 200, cors);
  }
  return json({ status, error: d.error || null }, 200, cors);
}

async function handleSam3Submit(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req); if (!(await rateLimit(env, `ai:${user.id}`, 18, 60))) return json({ error: "Too many requests — slow down a moment." }, 429, cors);
  const body = await req.json().catch(() => ({})), sha = /^[a-f0-9]{64}$/.test(body.sha || "") ? body.sha : "";
  dataUriToBytes(body.image);
  if (sha) {
    const hit = await getCachedAny(env, [`cache/${sha}_floor.png`, `cache/${sha}_floor.webp`]);
    if (hit) { await logEvent(env, user, "floor_cache_hit", sha.slice(0, 12), ip); await bumpSyncVersion(env, false); return json({ status: "completed", cached: true, mask: hit }, 200, cors); }
  }
  const eff = mergeDefaults(await getGlobalSettings(env), user), apiKey = await resolveWsKey(user, env);
  if (!apiKey) return json({ error: "AI key not configured." }, 401, cors);
  if (!(await sbRpc(env, "bhoomi_consume_quota", { p_user_id: user.id, p_field: "photos_used", p_limit: eff.photo_limit }))) return json({ error: `Photo limit reached (${eff.photo_limit}).` }, 403, cors);
  const cacheKey = sha ? `cache/${sha}_floor.png` : "";
  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/wavespeed-ai/sam3-image", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ image: body.image, prompt: "floor", apply_mask: false, output_format: "png", enable_sync_mode: false, enable_base64_output: true }),
  });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) { await refundQuota(env, user.id, "photos_used"); await logEvent(env, user, "sam3_error", wsData?.message || `HTTP ${wsRes.status}`, ip); return json({ error: wsData?.message || "Floor detection failed." }, 502, cors); }
  await logEvent(env, user, "floor_detect", sha.slice(0, 12) || "photo", ip); await bumpSyncVersion(env, false);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return json({ status: "completed", cached: false, mask: await fetchAndCache(d.outputs[0], env, cacheKey, sha, "mask", "image/png") }, 200, cors);
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}
async function handlePrepFloorSubmit(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req); if (!(await rateLimit(env, `prep:${user.id}`, 12, 60))) return json({ error: "Rate limit reached." }, 429, cors);
  const body = await req.json().catch(() => ({})), sha = /^[a-f0-9]{64}$/.test(body.sha || "") ? body.sha : "";
  const { bytes, mime, ext } = dataUriToBytes(body.image);
  if (sha) {
    const hit = await getCachedAny(env, [`cache/${sha}_cleanplate.jpg`, `cache/${sha}_cleanplate.webp`]);
    if (hit) return json({ status: "completed", cached: true, image: hit }, 200, cors);
  }
  const apiKey = await resolveWsKey(user, env); if (!apiKey) return json({ error: "AI key not configured." }, 401, cors);
  const pubUrl = await uploadWs(bytes, mime, ext, apiKey), cacheKey = sha ? `cache/${sha}_cleanplate.jpg` : "";
  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [pubUrl], mode: "fast", output_format: "jpeg", prompt: CLEAN_FLOOR_PROMPT, resolution: "1k" }),
  });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) { await logEvent(env, user, "prep_error", wsData?.message || `HTTP ${wsRes.status}`, ip); return json({ error: wsData?.message || "Floor lighting scan failed." }, 502, cors); }
  await logEvent(env, user, "clean_plate", sha.slice(0, 12) || "photo", ip); await bumpSyncVersion(env, false);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return json({ status: "completed", cached: false, image: await fetchAndCache(d.outputs[0], env, cacheKey, sha, "cleanplate", "image/jpeg") }, 200, cors);
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}
async function handleRefineSubmit(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req); if (!(await rateLimit(env, `ref:${user.id}`, 8, 60))) return json({ error: "Rate limit reached." }, 429, cors);
  const body = await req.json().catch(() => ({})), { bytes, mime, ext } = dataUriToBytes(body.image);
  const eff = mergeDefaults(await getGlobalSettings(env), user), apiKey = await resolveWsKey(user, env);
  if (!apiKey) return json({ error: "AI key not configured." }, 401, cors);
  if (!(await sbRpc(env, "bhoomi_consume_quota", { p_user_id: user.id, p_field: "refines_used", p_limit: eff.refine_limit }))) return json({ error: `Refine limit reached (${eff.refine_limit}).` }, 403, cors);
  let wsRes, wsData;
  try {
    const pubUrl = await uploadWs(bytes, mime, ext, apiKey);
    wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
      method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ images: [pubUrl], mode: "fast", output_format: "jpeg", prompt: REFINE_PROMPT, resolution: "1k" }),
    });
    wsData = await wsRes.json().catch(() => ({}));
  } catch (err) { await refundQuota(env, user.id, "refines_used"); await logEvent(env, user, "refine_error", err.message, ip); throw err; }
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) { await refundQuota(env, user.id, "refines_used"); await logEvent(env, user, "refine_error", wsData?.message || `HTTP ${wsRes.status}`, ip); return json({ error: wsData?.message || "Refine failed." }, 502, cors); }
  await logEvent(env, user, "ai_refine", "Refined tile floor", ip); await bumpSyncVersion(env, false);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return json({ status: "completed", image: await fetchAndCache(d.outputs[0], env, "", "", "refine", "image/jpeg") }, 200, cors);
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}
async function handleTaskPoll(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Sign in required." }, 401, cors);
  const u = new URL(req.url), id = (u.searchParams.get("id") || "").trim(), rk = u.searchParams.get("kind");
  const kind = rk === "refine" ? "refine" : (rk === "cleanplate" ? "cleanplate" : "mask");
  const sha = /^[a-f0-9]{64}$/.test(u.searchParams.get("sha") || "") ? u.searchParams.get("sha") : "";
  if (!id || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) return json({ error: "Invalid task ID." }, 400, cors);
  const apiKey = await resolveWsKey(user, env);
  const wsRes = await fetch(`https://api.wavespeed.ai/api/v3/predictions/${encodeURIComponent(id)}/result`, { headers: { Authorization: `Bearer ${apiKey}` } });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) return json({ error: wsData?.message || "Poll failed." }, 502, cors);
  const d = wsData.data, status = String(d.status || "").toLowerCase();
  if (status === "completed" && d.outputs?.length) {
    const ext = kind === "mask" ? "png" : "jpg", fallbackMime = kind === "mask" ? "image/png" : "image/jpeg";
    const cacheKey = sha && kind !== "refine" ? `cache/${sha}_${kind === "cleanplate" ? "cleanplate" : "floor"}.${ext}` : "";
    return json({ status: "completed", mask: await fetchAndCache(d.outputs[0], env, cacheKey, sha, kind, fallbackMime) }, 200, cors);
  }
  return json({ status, error: d.error || null }, 200, cors);
}

// =============================================================================
// ADMIN ENDPOINTS
// =============================================================================
async function handleAdminLogin(req, env, cors) {
  const ip = clientIp(req); if (!(await rateLimit(env, `al:${ip}`, 8, 600))) return json({ error: "Too many failed attempts. Locked 10 min." }, 429, cors);
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_USER || !env.ADMIN_PASS) return json({ error: "Set ADMIN_USER and ADMIN_PASS in Pages Secrets." }, 500, cors);
  const okU = await safeEqual(String(b.username || "").trim(), env.ADMIN_USER), okP = await safeEqual(String(b.password || ""), env.ADMIN_PASS);
  if (!okU || !okP) { await logEvent(env, null, "admin_login_fail", String(b.username || ""), ip); return json({ error: "Invalid username or password." }, 401, cors); }
  const token = await signToken({ role: "admin", user: env.ADMIN_USER }, env, 60 * 60 * 12);
  await logEvent(env, { name: env.ADMIN_USER }, "admin_login", "Signed in", ip);
  return json({ token, username: env.ADMIN_USER }, 200, cors);
}
async function handleAdminOverview(env, cors) {
  const [users, tiles, demos, cache, logs, meta, photoFiles] = await Promise.all([
    sbRest(env, "bhoomi_users?select=photos_used,refines_used,active"),
    sbRest(env, "bhoomi_tiles?select=id,active"), sbRest(env, "bhoomi_demos?select=id,active"),
    sbRest(env, "bhoomi_room_cache?select=size_bytes,hits"), sbRest(env, "bhoomi_usage_logs?select=id&limit=1000"),
    getSyncMeta(env), stList(env, "uploads", 250),
  ]);
  const photosCount = photoFiles.filter(f => f?.name?.endsWith(".json")).length;
  return json({
    version: meta.version, users: users.length, active_users: users.filter(u => u.active).length,
    photos_used: users.reduce((a, u) => a + (u.photos_used || 0), 0),
    refines_used: users.reduce((a, u) => a + (u.refines_used || 0), 0),
    tiles: tiles.length, active_tiles: tiles.filter(t => t.active).length,
    demos: demos.length, active_demos: demos.filter(d => d.active).length,
    uploaded_photos: photosCount, cache_items: cache.length,
    cache_bytes: cache.reduce((a, c) => a + (c.size_bytes || 0), 0),
    cache_hits: cache.reduce((a, c) => a + (c.hits || 0), 0),
    logs: logs.length, has_global_ws_key: !!(env.WAVESPEED_API_KEY || "").trim(),
  }, 200, cors);
}
async function handleAdminSaveSettings(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const bounds = { photo_limit:[0,100000,50], refine_limit:[0,100000,25], brightness:[-30,30,-10], clean:[0,100,80], feather:[0,6,4.0], grout_mm:[1,16,6.0], shadow:[0,100,95], gloss:[0,100,54] };
  const rows = [];
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    if (b[k] === undefined) continue;
    rows.push({ key: k, value: k === "ai_mode" ? (b[k] === "without_ai" ? "without_ai" : "with_ai") : clampNum(b[k], ...bounds[k]), updated_at: Date.now() });
  }
  if (rows.length) await sbRest(env, "bhoomi_settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(rows) });
  await logEvent(env, null, "settings_updated", "Global defaults saved");
  const version = await bumpSyncVersion(env, false);
  return json({ settings: await getGlobalSettings(env), version }, 200, cors);
}

// Users CRUD + Bulk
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
  await sbRest(env, "bhoomi_users", { method: "POST", body: JSON.stringify({ id, name, phone: normalizePhone(b.phone) || null, active: b.active !== false, photo_limit: b.photo_limit === "" || b.photo_limit == null ? null : Math.max(0, Number(b.photo_limit) || 0), refine_limit: b.refine_limit === "" || b.refine_limit == null ? null : Math.max(0, Number(b.refine_limit) || 0), ws_key_enc: enc, ws_key_last4: last4, defaults_json: b.defaults || {}, all_tiles: b.all_tiles !== false, notes: String(b.notes || "").slice(0, 300), created_at: Date.now() }) });
  if (Array.isArray(b.tile_ids) && b.tile_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.tile_ids.map(tid => ({ user_id: id, tile_id: tid }))) });
  await logEvent(env, { id, name }, "user_created", name);
  return json({ id, version: await bumpSyncVersion(env, false) }, 201, cors);
}
async function handleAdminUpdateUser(id, req, env, cors) {
  const cur = (await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0]; if (!cur) return json({ error: "User not found." }, 404, cors);
  const b = await req.json().catch(() => ({})); let enc = cur.ws_key_enc, last4 = cur.ws_key_last4;
  if (b.clear_api_key) { enc = null; last4 = null; } else if (b.wavespeed_api_key?.trim()) { const k = b.wavespeed_api_key.trim(); enc = await encryptVault(k, env); last4 = k.slice(-4); }
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name: b.name !== undefined ? String(b.name).trim() : cur.name, phone: b.phone !== undefined ? (normalizePhone(b.phone) || null) : cur.phone, active: b.active !== undefined ? !!b.active : cur.active, photo_limit: b.photo_limit === undefined ? cur.photo_limit : (b.photo_limit === "" || b.photo_limit == null ? null : Math.max(0, Number(b.photo_limit) || 0)), refine_limit: b.refine_limit === undefined ? cur.refine_limit : (b.refine_limit === "" || b.refine_limit == null ? null : Math.max(0, Number(b.refine_limit) || 0)), ws_key_enc: enc, ws_key_last4: last4, defaults_json: b.defaults !== undefined ? (b.defaults || {}) : cur.defaults_json, all_tiles: b.all_tiles !== undefined ? !!b.all_tiles : cur.all_tiles, notes: b.notes !== undefined ? String(b.notes || "").slice(0, 300) : cur.notes }) });
  if (Array.isArray(b.tile_ids)) {
    await sbRest(env, `bhoomi_user_tiles?user_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    if (b.tile_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.tile_ids.map(tid => ({ user_id: id, tile_id: tid }))) });
  }
  await logEvent(env, { id, name: b.name || cur.name }, "user_updated", b.name || cur.name);
  return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminResetUserQuota(id, env, cors) { await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ photos_used: 0, refines_used: 0 }) }); await logEvent(env, null, "quota_reset", id); return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminDeleteUser(id, env, cors) { await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" }); await logEvent(env, null, "user_deleted", id); return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminBulkDeleteUsers(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter(x => typeof x === "string" && x.trim());
  if (!ids.length) return json({ error: "No users selected." }, 400, cors);
  await sbRest(env, `bhoomi_users?id=in.${encodeURIComponent(encIn(ids))}`, { method: "DELETE" });
  await logEvent(env, null, "users_bulk_deleted", `${ids.length} account(s)`);
  return json({ ok: true, deleted: ids.length, version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminBulkUserStatus(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter(x => typeof x === "string" && x.trim());
  if (!ids.length) return json({ error: "No users selected." }, 400, cors);
  const patch = b.reset_quota ? { photos_used: 0, refines_used: 0 } : { active: !!b.active };
  await sbRest(env, `bhoomi_users?id=in.${encodeURIComponent(encIn(ids))}`, { method: "PATCH", body: JSON.stringify(patch) });
  await logEvent(env, null, b.reset_quota ? "quotas_bulk_reset" : "users_bulk_status", `${ids.length} account(s)`);
  return json({ ok: true, updated: ids.length, version: await bumpSyncVersion(env, false) }, 200, cors);
}

// Tiles CRUD + Bulk
async function handleAdminListTiles(env, cors) {
  const [tiles, maps] = await Promise.all([sbRest(env, "bhoomi_tiles?order=created_at.desc"), sbRest(env, "bhoomi_user_tiles?select=user_id,tile_id")]);
  const um = {}; for (const m of maps) (um[m.tile_id] = um[m.tile_id] || []).push(m.user_id);
  return json({ tiles: tiles.map(t => { const ft = classifyFinish(t.finish, t.gloss); return { ...t, finish_type: ft, gloss: normalizeGlossForFinish(ft, t.gloss), user_ids: um[t.id] || [] }; }) }, 200, cors);
}
async function handleAdminCreateTile(req, env, cors) {
  const b = await req.json().catch(() => ({})), name = String(b.name || "").trim();
  if (!name || !b.image) return json({ error: "Tile name and image required." }, 400, cors);
  const { bytes, mime, ext } = dataUriToBytes(b.image), id = genId("tile"), key = `tiles/${id}.${ext}`;
  const finishType = b.finish_type || classifyFinish(b.finish, b.gloss);
  const finishLabelMap = { matte: "Matte", textured: "Textured", satin: "Satin", glossy: "Glossy", high_gloss: "High Gloss" };
  const finishLabel = String(b.finish || finishLabelMap[finishType] || "Glossy").trim();
  const safeGloss = normalizeGlossForFinish(finishType, b.gloss);
  await stPut(env, key, bytes, mime);
  await sbRest(env, "bhoomi_tiles", { method: "POST", body: JSON.stringify({ id, name, cat: b.cat || "Marble", finish: finishLabel, w_mm: Math.max(50, Number(b.w_mm) || 600), h_mm: Math.max(50, Number(b.h_mm) || 1200), gloss: safeGloss, grout_color: b.grout_color || "#c9c6be", media_key: key, is_global: b.is_global !== false, active: b.active !== false, created_at: Date.now() }) });
  if (Array.isArray(b.user_ids) && b.user_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.user_ids.map(uid => ({ user_id: uid, tile_id: id }))) });
  await logEvent(env, null, "tile_added", `${name} (${finishLabel})`);
  return json({ id, url: `/media/${key}`, version: await bumpSyncVersion(env, false) }, 201, cors);
}
async function handleAdminUpdateTile(id, req, env, cors) {
  const cur = (await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0]; if (!cur) return json({ error: "Tile not found." }, 404, cors);
  const b = await req.json().catch(() => ({})); let key = cur.media_key;
  if (b.image?.startsWith("data:image/")) { const { bytes, mime, ext } = dataUriToBytes(b.image); key = `tiles/${id}_${Date.now()}.${ext}`; await stPut(env, key, bytes, mime); await stDel(env, cur.media_key); }
  const finishType = b.finish_type || classifyFinish(b.finish ?? cur.finish, b.gloss ?? cur.gloss);
  const finishLabelMap = { matte: "Matte", textured: "Textured", satin: "Satin", glossy: "Glossy", high_gloss: "High Gloss" };
  const finishLabel = String(b.finish !== undefined ? b.finish : (finishLabelMap[finishType] || cur.finish)).trim();
  const safeGloss = normalizeGlossForFinish(finishType, b.gloss ?? cur.gloss);
  await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name: b.name ?? cur.name, cat: b.cat ?? cur.cat, finish: finishLabel, w_mm: Number(b.w_mm ?? cur.w_mm), h_mm: Number(b.h_mm ?? cur.h_mm), gloss: safeGloss, grout_color: b.grout_color ?? cur.grout_color, media_key: key, is_global: b.is_global !== undefined ? !!b.is_global : cur.is_global, active: b.active !== undefined ? !!b.active : cur.active }) });
  if (Array.isArray(b.user_ids)) {
    await sbRest(env, `bhoomi_user_tiles?tile_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    if (b.user_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.user_ids.map(uid => ({ user_id: uid, tile_id: id }))) });
  }
  await logEvent(env, null, "tile_updated", `${b.name || cur.name} (${finishLabel})`);
  return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminDeleteTile(id, env, cors) {
  const cur = (await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}&select=media_key,name&limit=1`))?.[0];
  if (cur?.media_key) await stDel(env, cur.media_key);
  await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  await logEvent(env, null, "tile_deleted", cur?.name || id);
  return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminBulkDeleteTiles(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter(x => typeof x === "string" && x.trim());
  if (!ids.length) return json({ error: "No tiles selected." }, 400, cors);
  const rows = await sbRest(env, `bhoomi_tiles?id=in.${encodeURIComponent(encIn(ids))}&select=media_key`);
  await stDel(env, (rows || []).map(r => r.media_key).filter(Boolean));
  await sbRest(env, `bhoomi_tiles?id=in.${encodeURIComponent(encIn(ids))}`, { method: "DELETE" });
  await logEvent(env, null, "tiles_bulk_deleted", `${ids.length} tile(s)`);
  return json({ ok: true, deleted: ids.length, version: await bumpSyncVersion(env, false) }, 200, cors);
}

// Demos CRUD + Bulk
async function handleAdminListDemos(env, cors) { return json({ demos: await sbRest(env, "bhoomi_demos?order=created_at.desc") }, 200, cors); }
async function handleAdminCreateDemo(req, env, cors) {
  const b = await req.json().catch(() => ({})), name = String(b.name || "").trim();
  if (!name || !b.image) return json({ error: "Demo name & image required." }, 400, cors);
  const { bytes, mime, ext } = dataUriToBytes(b.image), id = genId("demo"), key = `demos/${id}.${ext}`;
  await stPut(env, key, bytes, mime);
  await sbRest(env, "bhoomi_demos", { method: "POST", body: JSON.stringify({ id, name, type_label: b.type_label || "Floor Demo", media_key: key, span_w_ft: Number(b.span_w_ft) || 8, span_h_ft: Number(b.span_h_ft) || 8, active: b.active !== false, created_at: Date.now() }) });
  await logEvent(env, null, "demo_added", name);
  return json({ id, url: `/media/${key}`, version: await bumpSyncVersion(env, false) }, 201, cors);
}
async function handleAdminUpdateDemo(id, req, env, cors) {
  const cur = (await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0]; if (!cur) return json({ error: "Demo not found." }, 404, cors);
  const b = await req.json().catch(() => ({})); let key = cur.media_key;
  if (b.image?.startsWith("data:image/")) { const { bytes, mime, ext } = dataUriToBytes(b.image); key = `demos/${id}_${Date.now()}.${ext}`; await stPut(env, key, bytes, mime); await stDel(env, cur.media_key); }
  await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name: b.name ?? cur.name, type_label: b.type_label ?? cur.type_label, media_key: key, span_w_ft: Number(b.span_w_ft ?? cur.span_w_ft), span_h_ft: Number(b.span_h_ft ?? cur.span_h_ft), active: b.active !== undefined ? !!b.active : cur.active }) });
  return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminDeleteDemo(id, env, cors) {
  const cur = (await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}&select=media_key,name&limit=1`))?.[0];
  if (cur?.media_key) await stDel(env, cur.media_key);
  await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  await logEvent(env, null, "demo_deleted", cur?.name || id);
  return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminBulkDeleteDemos(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter(x => typeof x === "string" && x.trim());
  if (!ids.length) return json({ error: "No demos selected." }, 400, cors);
  const rows = await sbRest(env, `bhoomi_demos?id=in.${encodeURIComponent(encIn(ids))}&select=media_key`);
  await stDel(env, (rows || []).map(r => r.media_key).filter(Boolean));
  await sbRest(env, `bhoomi_demos?id=in.${encodeURIComponent(encIn(ids))}`, { method: "DELETE" });
  await logEvent(env, null, "demos_bulk_deleted", `${ids.length} demo(s)`);
  return json({ ok: true, deleted: ids.length, version: await bumpSyncVersion(env, false) }, 200, cors);
}

// Cache & Logs CRUD + Bulk
async function handleAdminListCache(env, cors) { return json({ items: await sbRest(env, "bhoomi_room_cache?order=last_hit_at.desc&limit=200") }, 200, cors); }
async function handleAdminDeleteCacheItem(key, env, cors) { await stDel(env, key); await sbRest(env, `bhoomi_room_cache?cache_key=eq.${encodeURIComponent(key)}`, { method: "DELETE" }); return json({ ok: true, version: await bumpSyncVersion(env, true) }, 200, cors); }
async function handleAdminBulkDeleteCache(keys, env, cors) {
  const clean = keys.filter(k => typeof k === "string" && k.startsWith("cache/") && !k.includes(".."));
  if (!clean.length) return json({ error: "No valid cache keys." }, 400, cors);
  await stDel(env, clean);
  await sbRest(env, `bhoomi_room_cache?cache_key=in.${encodeURIComponent(encIn(clean))}`, { method: "DELETE" });
  await logEvent(env, null, "cache_bulk_deleted", `${clean.length} item(s)`);
  return json({ deleted: clean.length, version: await bumpSyncVersion(env, true) }, 200, cors);
}
async function handleAdminPurgeCache(env, cors) {
  const rows = await sbRest(env, "bhoomi_room_cache?select=cache_key");
  await stDel(env, rows.map(r => r.cache_key));
  await sbRest(env, "bhoomi_room_cache?cache_key=neq.__none__", { method: "DELETE" });
  await logEvent(env, null, "cache_purged", `${rows.length} items`);
  return json({ deleted: rows.length, version: await bumpSyncVersion(env, true) }, 200, cors);
}
async function handleAdminListLogs(env, cors) { return json({ logs: await sbRest(env, "bhoomi_usage_logs?order=id.desc&limit=200") }, 200, cors); }
async function handleAdminClearLogs(env, cors) {
  await sbRest(env, "bhoomi_usage_logs?id=gt.0", { method: "DELETE" });
  await logEvent(env, null, "logs_cleared", "Audit logs cleared");
  return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors);
}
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

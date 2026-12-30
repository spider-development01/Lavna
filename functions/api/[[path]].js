// =============================================================================
// EZ Tiles — Cloudflare Pages Functions Unified Production API
// Zero SQL migrations required · Strict Ownership · User Tiles Edit/Delete
// User Private Wall Paints · Dynamic Categories · Cloud Projects · Chunked I/O
// =============================================================================

const BUCKET = "bhoomi-media";

const CLEAN_FLOOR_PROMPT = [
  "Replace ONLY the visible floor surface with a completely smooth, uniform, neutral matte off-white (#F0F0F0) poured microcement floor.",
  "Remove ALL old grout lines, tiles, marble veins, cracks, peeling paint, damp patches, dirt, debris, reflections, and stains completely.",
  "Keep EVERY non-floor element in EXACT pixel-for-pixel alignment: walls, baseboards/skirting, doors, door frames, cabinets, sofas, beds, bedsheets, chairs, legs, casters, wheels, planters, pipes, cables, rugs, and decor.",
  "Do NOT crop, zoom, shift, straighten, or regenerate the camera angle, lens distortion, or room geometry.",
  "Enforce clean neutral white balance on the floor with ZERO orange, pink, yellow, or green color-cast bleeding.",
  "Preserve the room's natural directional window lighting and ONLY true soft contact shadows falling onto the floor from real furniture, beds, walls, and skirting."
].join(" ");

const CLEAN_WALL_PROMPT = [
  "Replace ONLY the visible interior wall surfaces with a completely smooth, clean, uniform, neutral matte off-white (#ECECEC) freshly plastered wall.",
  "Remove ALL old stains, peeling paint, damp patches, wallpaper seams, cracks, dirt, scuffs, and harsh wall-tile grout lines completely.",
  "Keep EVERY non-wall element in EXACT pixel-for-pixel alignment: ceiling, cornice, floor, baseboards/skirting, doors, door frames, windows, curtains, light switches, power sockets, regulators, AC units, TVs, artwork, shelves, beds, headboards, furniture, cabinets, lamps, and plants.",
  "Do NOT crop, zoom, shift, straighten, or alter the camera angle or natural lighting direction.",
  "Enforce clean neutral white balance with ZERO color-cast bleeding while preserving soft ambient illumination and natural contact shading behind curtains, furniture, frames, switches, and wall corners."
].join(" ");

const REFINE_PROMPT = [
  "Enhance the photographic realism of the newly renovated room surfaces (installed floor tiles, wall tiles, and/or freshly painted walls) so the photo looks captured on a full-frame architectural camera.",
  "CRITICAL — STRICT DESIGN, PATTERN & GROUT LOCK:",
  "Keep the EXACT installed tile design, veins, base colors, slab dimensions, layout, perspective grid, grout line width/color, and wall paint shades completely unchanged.",
  "Do NOT regenerate, invent, remove, thicken, smear, mirror, or reshape any marble vein, wood grain, or tile pattern. Treat installed tiles as locked physical stone artwork.",
  "LIGHTING, WHITE BALANCE & INDIAN INTERIOR EDGE ALIGNMENT:",
  "- Clean, diffused natural architectural illumination with neutral white balance (no harsh orange, pink, yellow, or green color casts).",
  "- Crisp, natural contact darkening strictly underneath beds, sofas, furniture legs, cabinet plinths, door bottoms, baseboards/skirting, curtains, switchboards, and wall frames.",
  "- Gently refine any jagged mask edges or faint halos where floor, wall, skirting, doors, curtains, switchboards, or furniture meet.",
  "SURFACE FINISH:",
  "- Render glossy/high-gloss porcelain tiles with restrained, soft-edged, grazing-angle reflections; keep matte tiles, textured tiles, and matte painted walls completely non-reflective.",
  "OBJECT & PERSPECTIVE LOCK:",
  "- Keep ALL non-renovated objects (beds, bedding, curtains, doors, windows, switchboards, decor, furniture, camera angle, framing) 100% faithful to the original photograph.",
  "PRIORITY: 1) Exact tile artwork & paint shade, 2) Exact object/edge preservation, 3) Exact grout/perspective/scale, 4) Soft contact shadows & neutral realism."
].join("\n");

const TILE_EXTRACT_PROMPT = [
  "Extract the actual tile/stone slab shown in this image and output ONLY a completely flat, top-down, orthorectified, FULL-BLEED, SEAMLESS tileable studio texture covering 100% of the canvas edge to edge.",
  "STRICT NO-BORDER RULE:",
  "- Absolutely ZERO borders, ZERO frames, ZERO white/grey/black margins, ZERO drop shadows, ZERO rounded corners, ZERO outer grout lines, ZERO room walls, ZERO furniture, ZERO hands, ZERO text, ZERO labels, ZERO logos, and ZERO watermarks.",
  "- Zoom cleanly past any sample-card frame or photo edge so every pixel from top to bottom and left to right is pure continuous tile material.",
  "- Normalize brightness, white balance, and vein density evenly across opposite edges (left-to-right and top-to-bottom) for seamless tiling with ZERO darker corners or visible repeat seams.",
  "- Preserve the EXACT real-world stone base hue, mineral veins, speckles, carving texture, and wood grain direction of the source tile.",
  "- Apply flat, even, neutral diffused studio lighting with ZERO glare hotspots, window reflections, vignettes, or cast shadows."
].join("\n");

const DEFAULT_SETTINGS = {
  photo_limit: 50,
  refine_limit: 25,
  tile_limit: 20,
  brightness: -10,
  clean: 80,
  feather: 3.5,
  grout_mm: 2.5,
  shadow: 95,
  gloss: 54,
  ai_mode: "with_ai",
};

const DEFAULT_CATEGORIES = ["Marble", "Wall Tile", "Wood", "Terrazzo", "Stone", "Vitrified"];

const DEFAULT_WALL_PAINTS = [
  { id: "ap_morning_glory", name: "Morning Glory", code: "0765", brand: "Asian Paints Royale", hex: "#F2ECE1", sheen: "silk", luxury: true, active: true },
  { id: "ap_warm_linen", name: "Warm Linen", code: "8296", brand: "Asian Paints Royale", hex: "#E6DEC8", sheen: "eggshell", luxury: true, active: true },
  { id: "ap_champagne_mist", name: "Champagne Mist", code: "L109", brand: "Asian Paints Royale", hex: "#DDD0BA", sheen: "silk", luxury: true, active: true },
  { id: "ap_silken_cloud", name: "Silken Cloud", code: "8272", brand: "Asian Paints Royale", hex: "#E2E0DC", sheen: "matte", luxury: true, active: true },
  { id: "ap_pebble_shore", name: "Pebble Shore", code: "8283", brand: "Asian Paints Royale", hex: "#C4BEB5", sheen: "eggshell", luxury: true, active: true },
  { id: "ap_misty_dawn", name: "Misty Dawn", code: "9438", brand: "Asian Paints Royale", hex: "#B9C2C6", sheen: "silk", luxury: true, active: true },
  { id: "ap_sage_retreat", name: "Sage Retreat", code: "9352", brand: "Asian Paints Royale", hex: "#A9B4A3", sheen: "matte", luxury: true, active: true },
  { id: "ap_eucalyptus_mist", name: "Eucalyptus Mist", code: "7610", brand: "Asian Paints Royale", hex: "#8C9A8B", sheen: "eggshell", luxury: true, active: true },
  { id: "ap_royal_taupe", name: "Royal Taupe", code: "8434", brand: "Asian Paints Royale", hex: "#9C8D7E", sheen: "velvet", luxury: true, active: true },
  { id: "ap_terracotta_clay", name: "Terracotta Clay", code: "8004", brand: "Asian Paints Royale", hex: "#B97358", sheen: "matte", luxury: true, active: true },
  { id: "ap_saffron_velvet", name: "Saffron Velvet", code: "7916", brand: "Asian Paints Royale", hex: "#C68E4E", sheen: "velvet", luxury: true, active: true },
  { id: "ap_blush_cameo", name: "Blush Cameo", code: "8071", brand: "Asian Paints Royale", hex: "#D8B8B0", sheen: "silk", luxury: true, active: true },
  { id: "ap_peacock_plumage", name: "Peacock Plumage", code: "9378", brand: "Asian Paints Royale", hex: "#1F5E63", sheen: "velvet", luxury: true, active: true },
  { id: "ap_midnight_navy", name: "Midnight Navy", code: "9604", brand: "Asian Paints Royale", hex: "#1F2F46", sheen: "silk", luxury: true, active: true },
  { id: "ap_emerald_luxe", name: "Emerald Luxe", code: "7512", brand: "Asian Paints Royale", hex: "#214A3E", sheen: "velvet", luxury: true, active: true },
  { id: "ap_espresso_roast", name: "Espresso Roast", code: "8592", brand: "Asian Paints Royale", hex: "#4A372E", sheen: "matte", luxury: true, active: true },
  { id: "ap_charcoal_smoke", name: "Charcoal Smoke", code: "8316", brand: "Asian Paints Royale", hex: "#3D424A", sheen: "eggshell", luxury: true, active: true },
  { id: "ap_burnt_umber", name: "Burnt Umber", code: "8022", brand: "Asian Paints Royale", hex: "#7A4634", sheen: "matte", luxury: true, active: true },
];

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

function cleanCatName(v) {
  return String(v || "").replace(/[<>"]/g, "").trim().slice(0, 28);
}

async function mapChunked(items, limit, fn) {
  const out = new Array(items.length);
  for (let i = 0; i < items.length; i += limit) {
    const slice = items.slice(i, i + limit);
    const res = await Promise.all(slice.map((item, j) => fn(item, i + j)));
    for (let j = 0; j < res.length; j++) out[i + j] = res[j];
  }
  return out;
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
      return json({ error: "Server configuration incomplete." }, 500, cors);
    }

    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (path === "/api/health") return json({ ok: true, backend: "bhoomi-cloud", ts: Date.now() }, 200, cors);

    // User Auth, Bootstrap & Realtime Sync
    if (path === "/api/auth/login" && request.method === "POST") return handleUserLogin(request, env, cors);
    if (path === "/api/bootstrap" && request.method === "GET") return handleUserBootstrap(request, env, cors);
    if (path === "/api/sync" && request.method === "GET") return handleUserSync(request, env, cors);

    // User Private Tiles (Add, EDIT, Delete — strict ownership!)
    if (path === "/api/my-tiles" && request.method === "POST") return handleUserCreateMyTile(request, env, cors);
    if (path === "/api/my-tiles/delete-all" && request.method === "POST") return handleUserDeleteAllTiles(request, env, cors);
    if (path === "/api/my-tiles/restore-defaults" && request.method === "POST") return handleUserRestoreDefaultTiles(request, env, cors);
    if (path === "/api/wall-quota" && request.method === "POST") return handleWallQuotaConsume(request, env, cors);
    if (path.startsWith("/api/my-tiles/")) {
      const tid = decodeURIComponent(path.slice(14));
      if (request.method === "PUT") return handleUserUpdateMyTile(tid, request, env, cors);
      if (request.method === "DELETE") return handleUserDeleteMyTile(tid, request, env, cors);
    }
    if (path === "/api/tiles/extract-ai" && request.method === "POST") return handleUserTileExtractAI(request, env, cors);
    if (path === "/api/tiles/extract-result" && request.method === "GET") return handleUserTileExtractPoll(request, url, env, cors);

    // User Private Categories
    if (path === "/api/my-categories" && request.method === "POST") return handleUserAddCategory(request, env, cors);
    if (path.startsWith("/api/my-categories/") && request.method === "DELETE") return handleUserDeleteCategory(decodeURIComponent(path.slice(19)), request, env, cors);

    // User Private Wall Paints (stored inside defaults_json.custom_paints — zero SQL migrations!)
    if (path === "/api/my-paints" && request.method === "POST") return handleUserAddPaint(request, env, cors);
    if (path.startsWith("/api/my-paints/") && request.method === "DELETE") return handleUserDeletePaint(decodeURIComponent(path.slice(15)), request, env, cors);

    // User Saved Cloud Projects
    if (path === "/api/projects" && request.method === "GET") return handleUserListProjects(request, env, cors);
    if (path === "/api/projects" && request.method === "POST") return handleUserSaveProject(request, env, cors);
    if (path.startsWith("/api/projects/")) {
      const pid = decodeURIComponent(path.slice(14));
      if (request.method === "GET") return handleUserGetProject(pid, request, env, cors);
      if (request.method === "DELETE") return handleUserDeleteProject(pid, request, env, cors);
    }

    // User Room Photo Upload & Privacy Self-Delete
    if (path === "/api/photos" && request.method === "POST") return handleUserPhotoUpload(request, env, cors);
    if (path === "/api/my-photos" && request.method === "DELETE") return handleUserDeleteOwnPhotos(request, env, cors);

    // User EZ Tiles AI Surface Endpoints (floor & wall)
    if (path === "/api/sam3" && request.method === "POST") return handleSurfaceDetectSubmit(request, env, cors);
    if (path === "/api/prep-floor" && request.method === "POST") return handlePrepSurfaceSubmit(request, env, cors);
    if (path === "/api/refine" && request.method === "POST") return handleRefineSubmit(request, env, cors);
    if (path === "/api/sam3-result" && request.method === "GET") return handleTaskPoll(request, env, cors);

    // Private Admin Photo File Stream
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

      if (p === "categories" && request.method === "GET") return json({ categories: await getGlobalCategories(env) }, 200, cors);
      if (p === "categories" && request.method === "PUT") return handleAdminSaveCategories(request, env, cors);

      if (p === "paints" && request.method === "GET") return json({ paints: await getWallPaints(env) }, 200, cors);
      if (p === "paints" && request.method === "PUT") return handleAdminSavePaints(request, env, cors);

      if (p === "photos" && request.method === "GET") return handleAdminListPhotos(url, env, cors);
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
async function stList(env, prefix, limit = 500) {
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
// SECURITY & UTILS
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
function encIn(ids) { return `(${ids.map(x => `"${String(x).replace(/"/g, "")}"`).join(",")})`; }

// =============================================================================
// SETTINGS, CATEGORIES, WALL PAINTS & MEDIA HELPERS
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
async function getGlobalCategories(env) {
  const rows = await sbRest(env, "bhoomi_settings?key=eq.categories&select=value&limit=1");
  const val = rows?.[0]?.value;
  if (Array.isArray(val) && val.length) {
    const clean = [];
    for (const c of val) { const n = cleanCatName(c); if (n && !clean.some(x => x.toLowerCase() === n.toLowerCase())) clean.push(n); }
    if (clean.length) return clean;
  }
  return DEFAULT_CATEGORIES.slice();
}
async function handleAdminSaveCategories(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  if (!Array.isArray(b.categories)) return json({ error: "Invalid categories array." }, 400, cors);
  const clean = [];
  for (const raw of b.categories.slice(0, 60)) {
    const n = cleanCatName(raw);
    if (n && !clean.some(x => x.toLowerCase() === n.toLowerCase())) clean.push(n);
  }
  if (!clean.length) return json({ error: "Keep at least one category." }, 400, cors);
  await sbRest(env, "bhoomi_settings?on_conflict=key", {
    method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([{ key: "categories", value: clean, updated_at: Date.now() }]),
  });
  await logEvent(env, null, "categories_updated", `${clean.length} categories`);
  return json({ categories: clean, version: await bumpSyncVersion(env, false) }, 200, cors);
}

async function handleUserAddCategory(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const b = await req.json().catch(() => ({}));
  const name = cleanCatName(b.name);
  if (name.length < 2) return json({ error: "Category name must be at least 2 characters." }, 400, cors);
  const globalCats = await getGlobalCategories(env);
  if (globalCats.some(x => x.toLowerCase() === name.toLowerCase())) return json({ error: `"${name}" already exists.` }, 409, cors);
  const defs = { ...(user.defaults_json || {}) };
  const mine = Array.isArray(defs.custom_categories) ? defs.custom_categories.map(cleanCatName).filter(Boolean) : [];
  if (mine.length >= 30) return json({ error: "Maximum 30 custom categories allowed." }, 403, cors);
  if (!mine.some(x => x.toLowerCase() === name.toLowerCase())) mine.push(name);
  defs.custom_categories = mine;
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(user.id)}`, { method: "PATCH", body: JSON.stringify({ defaults_json: defs }) });
  await logEvent(env, user, "user_category_added", name, clientIp(req));
  return json({ ok: true, custom_categories: mine, global_categories: globalCats, version: await bumpSyncVersion(env, false) }, 201, cors);
}

async function handleUserDeleteCategory(rawName, req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const target = cleanCatName(rawName).toLowerCase();
  const defs = { ...(user.defaults_json || {}) };
  const mine = Array.isArray(defs.custom_categories) ? defs.custom_categories.map(cleanCatName).filter(Boolean) : [];
  const next = mine.filter(x => x.toLowerCase() !== target);
  if (next.length === mine.length) return json({ error: "You can only delete categories you created." }, 403, cors);
  defs.custom_categories = next;
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(user.id)}`, { method: "PATCH", body: JSON.stringify({ defaults_json: defs }) });
  await logEvent(env, user, "user_category_deleted", rawName, clientIp(req));
  return json({ ok: true, custom_categories: next, version: await bumpSyncVersion(env, false) }, 200, cors);
}

// User Private Custom Wall Paints (stored inside defaults_json.custom_paints!)
async function handleUserAddPaint(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || "").replace(/[<>"]/g, "").trim().slice(0, 48);
  const hex = String(b.hex || "").trim().toUpperCase();
  if (name.length < 2) return json({ error: "Paint name must be at least 2 characters." }, 400, cors);
  if (!/^#[0-9A-F]{6}$/.test(hex)) return json({ error: "Enter a valid 6-digit hex color." }, 400, cors);
  const defs = { ...(user.defaults_json || {}) };
  const mine = Array.isArray(defs.custom_paints) ? defs.custom_paints.slice() : [];
  if (mine.length >= 40) return json({ error: "Maximum 40 custom paints allowed. Delete one first." }, 403, cors);
  const paint = {
    id: genId("up"),
    name,
    code: String(b.code || "").trim().slice(0, 16),
    brand: String(b.brand || "My Custom Paint").trim().slice(0, 36),
    hex,
    sheen: ["matte", "eggshell", "silk", "velvet"].includes(b.sheen) ? b.sheen : "eggshell",
    luxury: true, active: true, is_mine: true,
  };
  mine.unshift(paint);
  defs.custom_paints = mine;
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(user.id)}`, { method: "PATCH", body: JSON.stringify({ defaults_json: defs }) });
  await logEvent(env, user, "user_paint_added", `${name} (${hex})`, clientIp(req));
  return json({ ok: true, paint, custom_paints: mine, version: await bumpSyncVersion(env, false) }, 201, cors);
}

async function handleUserDeletePaint(pid, req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const defs = { ...(user.defaults_json || {}) };
  const mine = Array.isArray(defs.custom_paints) ? defs.custom_paints.slice() : [];
  const next = mine.filter(p => String(p.id) !== String(pid));
  if (next.length === mine.length) return json({ error: "You can only delete paints you created." }, 403, cors);
  defs.custom_paints = next;
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(user.id)}`, { method: "PATCH", body: JSON.stringify({ defaults_json: defs }) });
  await logEvent(env, user, "user_paint_deleted", pid, clientIp(req));
  return json({ ok: true, custom_paints: next, version: await bumpSyncVersion(env, false) }, 200, cors);
}

async function getWallPaints(env) {
  const rows = await sbRest(env, "bhoomi_settings?key=eq.wall_paints&select=value&limit=1");
  const val = rows?.[0]?.value;
  return Array.isArray(val) && val.length ? val : DEFAULT_WALL_PAINTS;
}
async function handleAdminSavePaints(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  if (!Array.isArray(b.paints)) return json({ error: "Invalid paints array." }, 400, cors);
  const clean = b.paints.slice(0, 200).map(p => ({
    id: String(p.id || genId("wp")).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40),
    name: String(p.name || "Custom Shade").trim().slice(0, 60),
    code: String(p.code || "").trim().slice(0, 20),
    brand: String(p.brand || "Custom").trim().slice(0, 40),
    hex: /^#[0-9a-f]{6}$/i.test(p.hex || "") ? p.hex.toUpperCase() : "#E6DEC8",
    sheen: ["matte", "eggshell", "silk", "velvet"].includes(p.sheen) ? p.sheen : "eggshell",
    luxury: p.luxury !== false,
    active: p.active !== false,
  }));
  await sbRest(env, "bhoomi_settings?on_conflict=key", {
    method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([{ key: "wall_paints", value: clean, updated_at: Date.now() }]),
  });
  await logEvent(env, null, "paints_updated", `${clean.length} paint shade(s)`);
  return json({ paints: clean, version: await bumpSyncVersion(env, false) }, 200, cors);
}

function mergeDefaults(g, u) {
  const ov = u?.defaults_json || {}, pick = k => (ov[k] !== undefined && ov[k] !== null && ov[k] !== "") ? ov[k] : g[k];
  return {
    photo_limit: u?.photo_limit != null ? Number(u.photo_limit) : Number(g.photo_limit),
    refine_limit: u?.refine_limit != null ? Number(u.refine_limit) : Number(g.refine_limit),
    tile_limit: ov.tile_limit !== undefined && ov.tile_limit !== null && ov.tile_limit !== "" ? Math.max(0, Number(ov.tile_limit) || 0) : Number(g.tile_limit ?? 20),
    brightness: clampNum(pick("brightness"), -30, 30, -10),
    clean: clampNum(pick("clean"), 0, 100, 80),
    feather: clampNum(pick("feather"), 0, 6, 3.5),
    grout_mm: clampNum(pick("grout_mm"), 0.5, 16, 2.5),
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
  const hiddenSet = new Set((Array.isArray(user.defaults_json?.hidden_tile_ids) ? user.defaults_json.hidden_tile_ids : []).map(String));
  const ownPrefix = `tiles/u_${user.id}_`;
  return (tiles || [])
    .filter(t => {
      if (hiddenSet.has(String(t.id))) return false;
      const isMine = String(t.media_key || "").startsWith(ownPrefix);
      if (isMine) return true;
      return user.all_tiles ? (t.is_global || allowed.has(t.id)) : allowed.has(t.id);
    })
    .map(t => {
      const fType = classifyFinish(t.finish, t.gloss);
      const isMine = String(t.media_key || "").startsWith(ownPrefix);
      return {
        id: t.id, name: t.name, cat: t.cat, finish: t.finish, finish_type: fType,
        w_mm: t.w_mm, h_mm: t.h_mm, gloss: normalizeGlossForFinish(fType, t.gloss),
        autoGrout: t.grout_color, url: `/media/${t.media_key}`, thumb: `/media/${t.media_key}`,
        is_mine: isMine,
      };
    });
}
async function countUserOwnTiles(userId, env) {
  const prefix = `tiles/u_${userId}_`;
  const rows = await sbRest(env, `bhoomi_tiles?media_key=like.${encodeURIComponent(prefix + "*")}&select=id`);
  return Array.isArray(rows) ? rows.length : 0;
}
async function getActiveDemos(env) {
  const rows = await sbRest(env, "bhoomi_demos?active=eq.true&order=created_at.desc");
  return (rows || []).map(d => ({ id: d.id, name: d.name, type: d.type_label, url: `/media/${d.media_key}`, span_w_ft: d.span_w_ft, span_h_ft: d.span_h_ft }));
}
function safeUserDto(u, eff, customTilesUsed = 0, hiddenTilesCount = 0) {
  return {
    id: u.id, name: u.name, phone: u.phone || "",
    photos_used: u.photos_used, refines_used: u.refines_used,
    photo_limit: eff.photo_limit, refine_limit: eff.refine_limit,
    tile_limit: eff.tile_limit, custom_tiles_used: customTilesUsed,
    hidden_tiles_count: hiddenTilesCount,
  };
}
async function buildUserPayload(user, env) {
  const [g, globalCats, tiles, demos, paints, meta] = await Promise.all([
    getGlobalSettings(env), getGlobalCategories(env), getUserTiles(user, env), getActiveDemos(env), getWallPaints(env), getSyncMeta(env),
  ]);
  const eff = mergeDefaults(g, user);
  const customTilesUsed = tiles.filter(t => t.is_mine).length;
  const hiddenTilesCount = Array.isArray(user.defaults_json?.hidden_tile_ids) ? user.defaults_json.hidden_tile_ids.length : 0;
  const customCats = Array.isArray(user.defaults_json?.custom_categories) ? user.defaults_json.custom_categories.map(cleanCatName).filter(Boolean) : [];
  const customPaints = Array.isArray(user.defaults_json?.custom_paints) ? user.defaults_json.custom_paints.map(p => ({ ...p, is_mine: true })) : [];
  return {
    version: meta.version, cache_epoch: meta.cache_epoch,
    user: safeUserDto(user, eff, customTilesUsed, hiddenTilesCount), defaults: eff,
    global_categories: globalCats, custom_categories: customCats,
    tiles, tiles_cleared: tiles.length === 0 && hiddenTilesCount > 0, demos,
    wall_paints: (paints || []).filter(p => p.active !== false).map(p => ({ ...p, is_mine: false })),
    custom_paints: customPaints,
  };
}

// =============================================================================
// USER PRIVATE TILES (CREATE, EDIT, DELETE — STRICT OWNERSHIP!)
// =============================================================================
async function handleUserCreateMyTile(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req);
  if (!(await rateLimit(env, `mt:${user.id}`, 15, 60))) return json({ error: "Too many tile uploads — wait a moment." }, 429, cors);

  const eff = mergeDefaults(await getGlobalSettings(env), user);
  const curCount = await countUserOwnTiles(user.id, env);
  if (eff.tile_limit > 0 && curCount >= eff.tile_limit) {
    return json({ error: `Your tile storage limit (${eff.tile_limit}) is full. Delete a custom tile first or contact admin.` }, 403, cors);
  }

  const b = await req.json().catch(() => ({}));
  const name = String(b.name || "").trim().slice(0, 48);
  if (!name || !b.image) return json({ error: "Tile name and image are required." }, 400, cors);

  const { bytes, mime, ext } = dataUriToBytes(b.image);
  const id = genId("ut");
  const key = `tiles/u_${user.id}_${id}.${ext}`;
  const finishType = b.finish_type || classifyFinish(b.finish, b.gloss);
  const fMap = { matte: "Matte", textured: "Textured", satin: "Satin", glossy: "Glossy", high_gloss: "High Gloss" };
  const finishLabel = String(b.finish || fMap[finishType] || "Glossy").trim().slice(0, 24);
  const safeGloss = normalizeGlossForFinish(finishType, b.gloss);
  const cat = cleanCatName(b.cat || "Marble") || "Marble";

  await stPut(env, key, bytes, mime);
  await sbRest(env, "bhoomi_tiles", {
    method: "POST",
    body: JSON.stringify({
      id, name, cat, finish: finishLabel,
      w_mm: clampNum(b.w_mm, 50, 3000, 600),
      h_mm: clampNum(b.h_mm, 50, 3000, 1200),
      gloss: safeGloss,
      grout_color: /^#[0-9a-f]{6}$/i.test(b.grout_color || "") ? b.grout_color : "#c9c6be",
      media_key: key, is_global: false, active: true, created_at: Date.now(),
    }),
  });
  await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", {
    method: "POST", headers: { Prefer: "resolution=ignore-duplicates" },
    body: JSON.stringify([{ user_id: user.id, tile_id: id }]),
  });
  await logEvent(env, user, "user_tile_added", `${name} (${finishLabel})`, ip);
  const version = await bumpSyncVersion(env, false);
  return json({
    ok: true, version, custom_tiles_used: curCount + 1,
    tile: {
      id, name, cat, finish: finishLabel, finish_type: finishType,
      w_mm: clampNum(b.w_mm, 50, 3000, 600), h_mm: clampNum(b.h_mm, 50, 3000, 1200),
      gloss: safeGloss, autoGrout: /^#[0-9a-f]{6}$/i.test(b.grout_color || "") ? b.grout_color : "#c9c6be",
      url: `/media/${key}`, thumb: `/media/${key}`, is_mine: true,
    },
  }, 201, cors);
}

async function handleUserUpdateMyTile(id, req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const cur = (await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0];
  if (!cur) return json({ error: "Tile not found." }, 404, cors);
  const ownPrefix = `tiles/u_${user.id}_`;
  if (!String(cur.media_key || "").startsWith(ownPrefix)) {
    return json({ error: "You can only edit tiles you added." }, 403, cors);
  }
  const b = await req.json().catch(() => ({}));
  let key = cur.media_key;
  if (b.image?.startsWith("data:image/")) {
    const { bytes, mime, ext } = dataUriToBytes(b.image);
    key = `tiles/u_${user.id}_${id}_${Date.now()}.${ext}`;
    await stPut(env, key, bytes, mime);
    await stDel(env, cur.media_key);
  }
  const name = b.name !== undefined ? String(b.name).trim().slice(0, 48) : cur.name;
  if (name.length < 2) return json({ error: "Tile name must be at least 2 characters." }, 400, cors);
  const finishType = b.finish_type || classifyFinish(b.finish ?? cur.finish, b.gloss ?? cur.gloss);
  const fMap = { matte: "Matte", textured: "Textured", satin: "Satin", glossy: "Glossy", high_gloss: "High Gloss" };
  const finishLabel = String(b.finish !== undefined ? b.finish : (fMap[finishType] || cur.finish)).trim().slice(0, 24);
  const cat = b.cat !== undefined ? (cleanCatName(b.cat) || cur.cat) : cur.cat;
  const w_mm = clampNum(b.w_mm ?? cur.w_mm, 50, 3000, cur.w_mm);
  const h_mm = clampNum(b.h_mm ?? cur.h_mm, 50, 3000, cur.h_mm);
  const gloss = normalizeGlossForFinish(finishType, b.gloss ?? cur.gloss);
  const grout_color = /^#[0-9a-f]{6}$/i.test(b.grout_color || "") ? b.grout_color : cur.grout_color;

  await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ name, cat, finish: finishLabel, w_mm, h_mm, gloss, grout_color, media_key: key }),
  });
  await logEvent(env, user, "user_tile_updated", `${name} (${finishLabel})`, clientIp(req));
  const version = await bumpSyncVersion(env, false);
  return json({
    ok: true, version,
    tile: { id, name, cat, finish: finishLabel, finish_type: finishType, w_mm, h_mm, gloss, autoGrout: grout_color, url: `/media/${key}`, thumb: `/media/${key}`, is_mine: true },
  }, 200, cors);
}

async function handleUserDeleteAllTiles(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  if (!(await rateLimit(env, `delall:${user.id}`, 8, 60))) return json({ error: "Too many requests — wait a moment." }, 429, cors);

  const [tiles, assigns] = await Promise.all([
    sbRest(env, "bhoomi_tiles?active=eq.true&select=id,media_key,is_global"),
    sbRest(env, `bhoomi_user_tiles?user_id=eq.${encodeURIComponent(user.id)}&select=tile_id`),
  ]);
  const allowed = new Set((assigns || []).map(a => a.tile_id));
  const ownPrefix = `tiles/u_${user.id}_`;
  const ownTiles = [];
  const hideIds = new Set((Array.isArray(user.defaults_json?.hidden_tile_ids) ? user.defaults_json.hidden_tile_ids : []).map(String));

  for (const t of tiles || []) {
    const isMine = String(t.media_key || "").startsWith(ownPrefix);
    if (isMine) ownTiles.push(t);
    else if (user.all_tiles ? (t.is_global || allowed.has(t.id)) : allowed.has(t.id)) hideIds.add(String(t.id));
  }

  if (ownTiles.length) {
    await stDel(env, ownTiles.map(t => t.media_key).filter(Boolean));
    await sbRest(env, `bhoomi_tiles?id=in.${encodeURIComponent(encIn(ownTiles.map(t => t.id)))}`, { method: "DELETE" });
  }

  const defs = { ...(user.defaults_json || {}), hidden_tile_ids: Array.from(hideIds) };
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(user.id)}`, { method: "PATCH", body: JSON.stringify({ defaults_json: defs }) });
  await logEvent(env, user, "user_tiles_cleared", `Deleted ${ownTiles.length} own, hid ${hideIds.size} default(s) for user only`, clientIp(req));
  return json({ ok: true, deleted_own: ownTiles.length, hidden_tiles_count: hideIds.size, version: await bumpSyncVersion(env, false) }, 200, cors);
}

async function handleUserRestoreDefaultTiles(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const defs = { ...(user.defaults_json || {}), hidden_tile_ids: [] };
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(user.id)}`, { method: "PATCH", body: JSON.stringify({ defaults_json: defs }) });
  await logEvent(env, user, "user_tiles_restored", "Restored default showroom tiles for user", clientIp(req));
  await bumpSyncVersion(env, false);
  const refreshed = { ...user, defaults_json: defs };
  return json({ ok: true, ...(await buildUserPayload(refreshed, env)) }, 200, cors);
}

async function handleWallQuotaConsume(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req);
  if (!(await rateLimit(env, `wq:${user.id}`, 24, 60))) return json({ error: "Too many wall requests — wait a moment." }, 429, cors);
  const eff = mergeDefaults(await getGlobalSettings(env), user);
  if (!(await sbRpc(env, "bhoomi_consume_quota", { p_user_id: user.id, p_field: "photos_used", p_limit: eff.photo_limit }))) {
    return json({ error: `Scan limit reached (${eff.photo_limit}).` }, 403, cors);
  }
  await logEvent(env, user, "wall_gen_counted", "Wall surface generation", ip);
  await bumpSyncVersion(env, false);
  return json({ ok: true, photos_used: Number(user.photos_used || 0) + 1, photo_limit: eff.photo_limit }, 200, cors);
}

async function handleUserDeleteMyTile(id, req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const cur = (await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0];
  if (!cur) return json({ error: "Tile not found." }, 404, cors);
  const ownPrefix = `tiles/u_${user.id}_`;
  if (!String(cur.media_key || "").startsWith(ownPrefix)) return json({ error: "You can only delete tiles you added." }, 403, cors);
  await stDel(env, cur.media_key);
  await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  await logEvent(env, user, "user_tile_deleted", cur.name || id, clientIp(req));
  return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors);
}

// =============================================================================
// USER SAVED CLOUD PROJECTS
// =============================================================================
async function handleUserListProjects(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const prefix = `projects/${user.id}`;
  const files = await stList(env, prefix, 80);
  const metaFiles = files.filter(f => f?.name?.endsWith(".meta.json")).slice(0, 40);
  const items = await mapChunked(metaFiles, 6, async f => {
    try { const r = await stGet(env, `${prefix}/${f.name}`); return r ? await r.json() : null; } catch (_) { return null; }
  });
  return json({ projects: items.filter(Boolean).sort((a, b) => (b.saved_at || 0) - (a.saved_at || 0)) }, 200, cors);
}

async function handleUserSaveProject(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  if (!(await rateLimit(env, `prj:${user.id}`, 20, 60))) return json({ error: "Too many saves — wait a moment." }, 429, cors);

  const b = await req.json().catch(() => ({}));
  if (!b.room_image || !Array.isArray(b.surfaces)) return json({ error: "Missing room project data." }, 400, cors);
  const pid = (b.id && /^[A-Za-z0-9_-]{4,40}$/.test(b.id)) ? b.id : genId("prj");
  const base = `projects/${user.id}/${pid}`;
  const savedAt = Date.now();

  const payload = {
    id: pid, name: String(b.name || "Saved Room").trim().slice(0, 64),
    room_sha: String(b.room_sha || ""), saved_at: savedAt,
    img_w: Number(b.img_w || 0), img_h: Number(b.img_h || 0),
    room_image: b.room_image, clean_plate: b.clean_plate || null, clean_wall: b.clean_wall || null,
    surfaces: b.surfaces,
  };
  const meta = {
    id: pid, name: payload.name, saved_at: savedAt,
    thumb: String(b.thumb || "").slice(0, 120000),
    summary: String(b.summary || `${b.surfaces.length} zone(s)`).slice(0, 140),
    has_wall: b.surfaces.some(s => s.type === "wall"),
    has_floor: b.surfaces.some(s => s.type === "floor"),
  };

  await stPut(env, `${base}.json`, new TextEncoder().encode(JSON.stringify(payload)), "application/json");
  await stPut(env, `${base}.meta.json`, new TextEncoder().encode(JSON.stringify(meta)), "application/json");
  await logEvent(env, user, "project_saved", payload.name, clientIp(req));
  return json({ ok: true, project: meta }, 201, cors);
}

async function handleUserGetProject(pid, req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(pid)) return json({ error: "Invalid project ID." }, 400, cors);
  const r = await stGet(env, `projects/${user.id}/${pid}.json`);
  if (!r) return json({ error: "Project not found." }, 404, cors);
  return json(await r.json(), 200, cors);
}

async function handleUserDeleteProject(pid, req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(pid)) return json({ error: "Invalid project ID." }, 400, cors);
  await stDel(env, [`projects/${user.id}/${pid}.json`, `projects/${user.id}/${pid}.meta.json`]);
  await logEvent(env, user, "project_deleted", pid, clientIp(req));
  return json({ ok: true }, 200, cors);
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
  const ts = Date.now(), id = genId("ph"), baseName = `${String(ts).padStart(14, "0")}_${id}`;
  const imageKey = `uploads/${baseName}.${ext}`, metaKey = `uploads/${baseName}.json`;
  const source = ["camera", "native_camera", "upload"].includes(b.source) ? b.source : "upload";
  const meta = {
    id, image_key: imageKey, meta_key: metaKey,
    user_id: user.id, user_name: user.name, user_phone: user.phone || "",
    source, filename: String(b.filename || `${source}_${id}.${ext}`).slice(0, 140),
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
  return json({ ok: true, id, version: await bumpSyncVersion(env, false) }, 201, cors);
}

async function handleUserDeleteOwnPhotos(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const files = await stList(env, "uploads", 400);
  const jsonFiles = files.filter(f => f?.name?.endsWith(".json"));
  const delKeys = []; let count = 0;
  await mapChunked(jsonFiles, 6, async f => {
    try { const r = await stGet(env, `uploads/${f.name}`); if (!r) return; const m = await r.json(); if (m?.user_id === user.id) { if (m.image_key) delKeys.push(m.image_key); if (m.meta_key) delKeys.push(m.meta_key); count++; } } catch (_) {}
  });
  if (delKeys.length) { await stDel(env, delKeys); await logEvent(env, user, "user_photos_self_deleted", `${count} photo(s)`, clientIp(req)); }
  return json({ ok: true, deleted: count, version: await bumpSyncVersion(env, false) }, 200, cors);
}

async function handleAdminListPhotos(url, env, cors) {
  const limit = Math.min(120, Math.max(12, Number(url.searchParams.get("limit") || 36)));
  const offset = Math.max(0, Number(url.searchParams.get("offset") || 0));
  const files = await stList(env, "uploads", 500);
  const jsonFiles = files.filter(f => f?.name?.endsWith(".json"));
  const pageFiles = jsonFiles.slice(offset, offset + limit);
  const mediaToken = await signToken({ role: "admin_media" }, env, 60 * 60 * 12);
  const metas = await mapChunked(pageFiles, 6, async f => {
    try {
      const r = await stGet(env, `uploads/${f.name}`); if (!r) return null;
      const m = await r.json();
      return { ...m, url: `/api/admin/photos/file?key=${encodeURIComponent(m.image_key)}&t=${encodeURIComponent(mediaToken)}` };
    } catch (_) { return null; }
  });
  const photos = metas.filter(Boolean).sort((a, b) => (b.uploaded_at || 0) - (a.uploaded_at || 0));
  return json({ photos, total_count: jsonFiles.length, has_more: offset + limit < jsonFiles.length, total_bytes: photos.reduce((a, p) => a + (p.saved_size_bytes || 0), 0) }, 200, cors);
}
async function handleAdminPhotoFile(req, url, env) {
  const key = decodeURIComponent(url.searchParams.get("key") || "");
  if (!key || !key.startsWith("uploads/") || key.includes("..") || key.endsWith(".json")) return new Response("Bad key", { status: 400 });
  const p = await verifyToken(bearer(req) || url.searchParams.get("t") || "", env);
  if (!p || (p.role !== "admin" && p.role !== "admin_media")) return new Response("Unauthorized", { status: 401 });
  const r = await stGet(env, key); if (!r) return new Response("Not found", { status: 404 });
  const headers = new Headers(); headers.set("Content-Type", r.headers.get("Content-Type") || "image/webp"); headers.set("Cache-Control", "private, max-age=86400"); headers.set("X-Content-Type-Options", "nosniff");
  if (url.searchParams.get("dl") === "1") headers.set("Content-Disposition", `attachment; filename="${(url.searchParams.get("name") || "photo.webp").replace(/[^A-Za-z0-9._-]/g, "_")}"`);
  return new Response(r.body, { headers });
}
async function handleAdminDeletePhotos(req, url, env, cors) {
  let keys = []; const qKey = url.searchParams.get("key");
  if (qKey) keys = [qKey]; else { const b = await req.json().catch(() => ({})); if (Array.isArray(b.keys)) keys = b.keys; }
  const delSet = new Set();
  for (const k of keys) { if (typeof k !== "string" || !k.startsWith("uploads/") || k.includes("..")) continue; delSet.add(k); if (/\.(webp|jpg|jpeg|png)$/i.test(k)) delSet.add(k.replace(/\.(webp|jpg|jpeg|png)$/i, ".json")); }
  if (delSet.size) { await stDel(env, Array.from(delSet)); await logEvent(env, null, "photo_deleted", `${Math.ceil(delSet.size / 2)} item(s)`); }
  return json({ ok: true, deleted: Math.ceil(delSet.size / 2), version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminPurgeOldPhotos(req, env, cors) {
  const b = await req.json().catch(() => ({})), days = Math.max(0, Number(b.older_than_days ?? 30)), cutoff = days === 0 ? Infinity : (Date.now() - days * 86400 * 1000);
  const files = await stList(env, "uploads", 500), jsonFiles = files.filter(f => f?.name?.endsWith(".json")), delKeys = []; let count = 0;
  await mapChunked(jsonFiles, 6, async f => { try { const r = await stGet(env, `uploads/${f.name}`); if (!r) return; const m = await r.json(); if ((m?.uploaded_at || 0) <= cutoff) { if (m.image_key) delKeys.push(m.image_key); if (m.meta_key) delKeys.push(m.meta_key); count++; } } catch (_) {} });
  if (delKeys.length) { await stDel(env, delKeys); await logEvent(env, null, "photos_purged", days === 0 ? `All (${count})` : `>${days}d (${count})`); }
  return json({ ok: true, deleted: count, version: await bumpSyncVersion(env, false) }, 200, cors);
}

// =============================================================================
// USER AUTH & SYNC
// =============================================================================
async function handleUserLogin(req, env, cors) {
  const ip = clientIp(req); if (!(await rateLimit(env, `ul:${ip}`, 12, 600))) return json({ error: "Too many attempts. Wait a few minutes." }, 429, cors);
  const body = await req.json().catch(() => ({})), raw = String(body.identifier || "").trim();
  if (raw.length < 2) return json({ error: "Enter your registered phone number or name." }, 400, cors);
  const ph = normalizePhone(raw); let user = null;
  if (ph.length >= 7) user = (await sbRest(env, `bhoomi_users?phone=eq.${encodeURIComponent(ph)}&limit=1`))?.[0] || null;
  if (!user) { const escLike = raw.replace(/[%_*\\]/g, "\\$&"); const r = await sbRest(env, `bhoomi_users?name=ilike.${encodeURIComponent(escLike)}&limit=3`); user = (r || []).find(x => x.name.toLowerCase() === raw.toLowerCase()) || null; }
  if (!user) { await logEvent(env, null, "login_fail", raw, ip); return json({ error: "Account not found. Ask admin to create it." }, 401, cors); }
  if (!user.active) return json({ error: "Your account is paused." }, 403, cors);
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(user.id)}`, { method: "PATCH", body: JSON.stringify({ last_seen_at: Date.now() }) });
  const token = await signToken({ role: "user", uid: user.id }, env, 60 * 60 * 24 * 30);
  await logEvent(env, user, "login", "Signed in", ip);
  return json({ token, ...(await buildUserPayload(user, env)) }, 200, cors);
}
async function handleUserBootstrap(req, env, cors) { const { status, user, msg } = await requireUserRow(req, env); if (!user) return json({ error: msg }, status, cors); return json(await buildUserPayload(user, env), 200, cors); }
async function handleUserSync(req, env, cors) {
  const { status, user, msg } = await requireUserRow(req, env); if (!user) return json({ revoked: true, error: msg }, status, cors);
  const u = new URL(req.url), clientV = Number(u.searchParams.get("v") || 0), clientCE = Number(u.searchParams.get("ce") || 0), meta = await getSyncMeta(env);
  if (clientV === meta.version && clientCE === meta.cache_epoch && clientV > 0) return json({ changed: false, version: meta.version, cache_epoch: meta.cache_epoch }, 200, cors);
  return json({ changed: true, ...(await buildUserPayload(user, env)) }, 200, cors);
}
async function handleAdminSync(url, env, cors) { const clientV = Number(url.searchParams.get("v") || 0), meta = await getSyncMeta(env); return json({ changed: clientV !== meta.version, version: meta.version, cache_epoch: meta.cache_epoch }, 200, cors); }

// =============================================================================
// EZ Tiles AI ENGINE PROXY
// =============================================================================
async function uploadMedia(bytes, mime, ext, apiKey) {
  const form = new FormData(); form.append("file", new Blob([bytes], { type: mime }), `ez-tiles.${ext}`);
  const r = await fetch("https://api.wavespeed.ai/api/v3/media/upload/binary", { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form });
  const d = await r.json().catch(() => ({})); if (!r.ok || !d?.data?.download_url) throw new Error("EZ Tiles AI media upload failed.");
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
async function submitTileExtract(body, apiKey, env, actor, ip) {
  const { bytes, mime, ext } = dataUriToBytes(body.image);
  const note = String(body.hint || "").trim().slice(0, 120);
  const prompt = note ? `${TILE_EXTRACT_PROMPT}\nMaterial context: ${note}` : TILE_EXTRACT_PROMPT;
  const pubUrl = await uploadMedia(bytes, mime, ext, apiKey);
  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [pubUrl], mode: "fast", output_format: "jpeg", prompt, resolution: "1k" }),
  });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
    await logEvent(env, actor, "tile_extract_error", wsData?.message || `HTTP ${wsRes.status}`, ip);
    throw Object.assign(new Error("EZ Tiles AI slab extraction failed. Please try again."), { status: 502 });
  }
  await logEvent(env, actor, "tile_ai_extract", note || "Slab extracted", ip);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return { status: "completed", image: await fetchAndCache(d.outputs[0], env, "", "", "tile_extract", "image/jpeg") };
  return { status: d.status || "processing", id: d.id };
}
async function pollTileExtract(id, apiKey, env) {
  if (!id || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) throw Object.assign(new Error("Invalid task ID."), { status: 400 });
  const wsRes = await fetch(`https://api.wavespeed.ai/api/v3/predictions/${encodeURIComponent(id)}/result`, { headers: { Authorization: `Bearer ${apiKey}` } });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) throw Object.assign(new Error("Could not check extraction status."), { status: 502 });
  const d = wsData.data, status = String(d.status || "").toLowerCase();
  if (status === "completed" && d.outputs?.length) return { status: "completed", image: await fetchAndCache(d.outputs[0], env, "", "", "tile_extract", "image/jpeg") };
  return { status, error: d.error ? "EZ Tiles AI processing stopped." : null };
}

async function handleAdminTileExtractAI(req, env, cors) {
  const ip = clientIp(req); if (!(await rateLimit(env, "adm_tile_ai", 20, 60))) return json({ error: "Too many AI requests — wait a moment." }, 429, cors);
  const apiKey = (env.WAVESPEED_API_KEY || "").trim(); if (!apiKey) return json({ error: "AI engine key not configured." }, 401, cors);
  const out = await submitTileExtract(await req.json().catch(() => ({})), apiKey, env, { name: env.ADMIN_USER || "admin" }, ip);
  return json(out, out.status === "completed" ? 200 : 202, cors);
}
async function handleAdminTileExtractPoll(url, env, cors) {
  const apiKey = (env.WAVESPEED_API_KEY || "").trim(); if (!apiKey) return json({ error: "AI engine key missing." }, 401, cors);
  return json(await pollTileExtract((url.searchParams.get("id") || "").trim(), apiKey, env), 200, cors);
}
async function handleUserTileExtractAI(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req); if (!(await rateLimit(env, `utai:${user.id}`, 10, 60))) return json({ error: "Too many extraction requests — wait a moment." }, 429, cors);
  const apiKey = await resolveWsKey(user, env); if (!apiKey) return json({ error: "EZ Tiles AI is not configured yet." }, 401, cors);
  const out = await submitTileExtract(await req.json().catch(() => ({})), apiKey, env, user, ip);
  return json(out, out.status === "completed" ? 200 : 202, cors);
}
async function handleUserTileExtractPoll(req, url, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const apiKey = await resolveWsKey(user, env); if (!apiKey) return json({ error: "EZ Tiles AI is not configured yet." }, 401, cors);
  return json(await pollTileExtract((url.searchParams.get("id") || "").trim(), apiKey, env), 200, cors);
}

async function handleSurfaceDetectSubmit(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req); if (!(await rateLimit(env, `ai:${user.id}`, 18, 60))) return json({ error: "Too many requests — slow down a moment." }, 429, cors);
  const body = await req.json().catch(() => ({})), sha = /^[a-f0-9]{64}$/.test(body.sha || "") ? body.sha : "";
  const prompt = body.prompt === "wall" ? "wall" : "floor";
  dataUriToBytes(body.image);
  if (sha) {
    const hit = await getCachedAny(env, [`cache/${sha}_${prompt}.png`, `cache/${sha}_${prompt}.webp`]);
    if (hit) {
      if (prompt === "wall") {
        const effW = mergeDefaults(await getGlobalSettings(env), user);
        if (!(await sbRpc(env, "bhoomi_consume_quota", { p_user_id: user.id, p_field: "photos_used", p_limit: effW.photo_limit }))) {
          return json({ error: `Scan limit reached (${effW.photo_limit}).` }, 403, cors);
        }
        await logEvent(env, user, "wall_cache_gen", sha.slice(0, 12), ip);
      } else {
        await logEvent(env, user, `${prompt}_cache_hit`, sha.slice(0, 12), ip);
      }
      await bumpSyncVersion(env, false);
      return json({ status: "completed", cached: true, mask: hit }, 200, cors);
    }
  }
  const eff = mergeDefaults(await getGlobalSettings(env), user), apiKey = await resolveWsKey(user, env);
  if (!apiKey) return json({ error: "EZ Tiles AI engine is not configured." }, 401, cors);
  if (!(await sbRpc(env, "bhoomi_consume_quota", { p_user_id: user.id, p_field: "photos_used", p_limit: eff.photo_limit }))) return json({ error: `Scan limit reached (${eff.photo_limit}).` }, 403, cors);
  const cacheKey = sha ? `cache/${sha}_${prompt}.png` : "";
  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/wavespeed-ai/sam3-image", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ image: body.image, prompt, apply_mask: false, output_format: "png", enable_sync_mode: false, enable_base64_output: true }),
  });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
    await refundQuota(env, user.id, "photos_used");
    await logEvent(env, user, "detect_error", wsData?.message || `HTTP ${wsRes.status}`, ip);
    return json({ error: `EZ Tiles Vision could not scan the ${prompt}. Try again.` }, 502, cors);
  }
  await logEvent(env, user, `${prompt}_detect`, sha.slice(0, 12) || "photo", ip); await bumpSyncVersion(env, false);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return json({ status: "completed", cached: false, mask: await fetchAndCache(d.outputs[0], env, cacheKey, sha, "mask", "image/png") }, 200, cors);
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}
async function handlePrepSurfaceSubmit(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req); if (!(await rateLimit(env, `prep:${user.id}`, 12, 60))) return json({ error: "Rate limit reached." }, 429, cors);
  const body = await req.json().catch(() => ({})), sha = /^[a-f0-9]{64}$/.test(body.sha || "") ? body.sha : "";
  const target = body.target === "wall" ? "wall" : "floor";
  const cacheName = target === "wall" ? "cleanwall" : "cleanplate";
  const { bytes, mime, ext } = dataUriToBytes(body.image);
  if (sha) {
    const hit = await getCachedAny(env, [`cache/${sha}_${cacheName}.jpg`, `cache/${sha}_${cacheName}.webp`]);
    if (hit) return json({ status: "completed", cached: true, image: hit }, 200, cors);
  }
  const apiKey = await resolveWsKey(user, env); if (!apiKey) return json({ error: "EZ Tiles AI engine is not configured." }, 401, cors);
  const pubUrl = await uploadMedia(bytes, mime, ext, apiKey), cacheKey = sha ? `cache/${sha}_${cacheName}.jpg` : "";
  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [pubUrl], mode: "fast", output_format: "jpeg", prompt: target === "wall" ? CLEAN_WALL_PROMPT : CLEAN_FLOOR_PROMPT, resolution: "1k" }),
  });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
    await logEvent(env, user, "prep_error", wsData?.message || `HTTP ${wsRes.status}`, ip);
    return json({ error: "EZ Tiles lighting analysis unavailable." }, 502, cors);
  }
  await logEvent(env, user, target === "wall" ? "clean_wall" : "clean_plate", sha.slice(0, 12) || "photo", ip); await bumpSyncVersion(env, false);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return json({ status: "completed", cached: false, image: await fetchAndCache(d.outputs[0], env, cacheKey, sha, "cleanplate", "image/jpeg") }, 200, cors);
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}
async function handleRefineSubmit(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req); if (!(await rateLimit(env, `ref:${user.id}`, 8, 60))) return json({ error: "Rate limit reached." }, 429, cors);
  const body = await req.json().catch(() => ({})), { bytes, mime, ext } = dataUriToBytes(body.image);
  const eff = mergeDefaults(await getGlobalSettings(env), user), apiKey = await resolveWsKey(user, env);
  if (!apiKey) return json({ error: "EZ Tiles AI engine is not configured." }, 401, cors);
  if (!(await sbRpc(env, "bhoomi_consume_quota", { p_user_id: user.id, p_field: "refines_used", p_limit: eff.refine_limit }))) return json({ error: `Refine limit reached (${eff.refine_limit}).` }, 403, cors);
  let wsRes, wsData;
  try {
    const pubUrl = await uploadMedia(bytes, mime, ext, apiKey);
    wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
      method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ images: [pubUrl], mode: "fast", output_format: "jpeg", prompt: REFINE_PROMPT, resolution: "1k" }),
    });
    wsData = await wsRes.json().catch(() => ({}));
  } catch (err) { await refundQuota(env, user.id, "refines_used"); await logEvent(env, user, "refine_error", err.message, ip); throw err; }
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
    await refundQuota(env, user.id, "refines_used");
    await logEvent(env, user, "refine_error", wsData?.message || `HTTP ${wsRes.status}`, ip);
    return json({ error: "EZ Tiles Enhance could not finish this render." }, 502, cors);
  }
  await logEvent(env, user, "ai_refine", "Refined room preview", ip); await bumpSyncVersion(env, false);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return json({ status: "completed", image: await fetchAndCache(d.outputs[0], env, "", "", "refine", "image/jpeg") }, 200, cors);
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}
async function handleTaskPoll(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Sign in required." }, 401, cors);
  const u = new URL(req.url), id = (u.searchParams.get("id") || "").trim(), rk = u.searchParams.get("kind");
  const prompt = u.searchParams.get("prompt") === "wall" ? "wall" : "floor";
  const kind = rk === "refine" ? "refine" : ((rk === "cleanplate" || rk === "cleanwall") ? "cleanplate" : "mask");
  const suffix = rk === "cleanwall" ? "cleanwall" : (rk === "cleanplate" ? "cleanplate" : prompt);
  const sha = /^[a-f0-9]{64}$/.test(u.searchParams.get("sha") || "") ? u.searchParams.get("sha") : "";
  if (!id || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) return json({ error: "Invalid task ID." }, 400, cors);
  const apiKey = await resolveWsKey(user, env);
  const wsRes = await fetch(`https://api.wavespeed.ai/api/v3/predictions/${encodeURIComponent(id)}/result`, { headers: { Authorization: `Bearer ${apiKey}` } });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) return json({ error: "Could not check task status." }, 502, cors);
  const d = wsData.data, status = String(d.status || "").toLowerCase();
  if (status === "completed" && d.outputs?.length) {
    const ext = kind === "mask" ? "png" : "jpg", fallbackMime = kind === "mask" ? "image/png" : "image/jpeg";
    const cacheKey = sha && kind !== "refine" ? `cache/${sha}_${suffix}.${ext}` : "";
    return json({ status: "completed", mask: await fetchAndCache(d.outputs[0], env, cacheKey, sha, kind, fallbackMime) }, 200, cors);
  }
  return json({ status, error: d.error ? "EZ Tiles AI processing stopped." : null }, 200, cors);
}

// =============================================================================
// ADMIN ENDPOINTS
// =============================================================================
async function handleAdminLogin(req, env, cors) {
  const ip = clientIp(req); if (!(await rateLimit(env, `al:${ip}`, 8, 600))) return json({ error: "Too many failed attempts. Locked 10 min." }, 429, cors);
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_USER || !env.ADMIN_PASS) return json({ error: "Set ADMIN_USER and ADMIN_PASS in server secrets." }, 500, cors);
  const okU = await safeEqual(String(b.username || "").trim(), env.ADMIN_USER), okP = await safeEqual(String(b.password || ""), env.ADMIN_PASS);
  if (!okU || !okP) { await logEvent(env, null, "admin_login_fail", String(b.username || ""), ip); return json({ error: "Invalid username or password." }, 401, cors); }
  const token = await signToken({ role: "admin", user: env.ADMIN_USER }, env, 60 * 60 * 12);
  await logEvent(env, { name: env.ADMIN_USER }, "admin_login", "Signed in", ip);
  return json({ token, username: env.ADMIN_USER }, 200, cors);
}
async function handleAdminOverview(env, cors) {
  const [users, tiles, demos, cache, logs, paints, categories, meta, photoFiles] = await Promise.all([
    sbRest(env, "bhoomi_users?select=photos_used,refines_used,active"),
    sbRest(env, "bhoomi_tiles?select=id,active"), sbRest(env, "bhoomi_demos?select=id,active"),
    sbRest(env, "bhoomi_room_cache?select=size_bytes,hits"), sbRest(env, "bhoomi_usage_logs?select=id&limit=1000"),
    getWallPaints(env), getGlobalCategories(env), getSyncMeta(env), stList(env, "uploads", 500),
  ]);
  return json({
    version: meta.version, users: users.length, active_users: users.filter(u => u.active).length,
    photos_used: users.reduce((a, u) => a + (u.photos_used || 0), 0),
    refines_used: users.reduce((a, u) => a + (u.refines_used || 0), 0),
    tiles: tiles.length, active_tiles: tiles.filter(t => t.active).length,
    categories: categories.length, paints: paints.length, demos: demos.length, active_demos: demos.filter(d => d.active).length,
    uploaded_photos: photoFiles.filter(f => f?.name?.endsWith(".json")).length, cache_items: cache.length,
    cache_bytes: cache.reduce((a, c) => a + (c.size_bytes || 0), 0),
    cache_hits: cache.reduce((a, c) => a + (c.hits || 0), 0),
    logs: logs.length, has_global_ws_key: !!(env.WAVESPEED_API_KEY || "").trim(),
  }, 200, cors);
}
async function handleAdminSaveSettings(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const bounds = { photo_limit:[0,100000,50], refine_limit:[0,100000,25], tile_limit:[0,10000,20], brightness:[-30,30,-10], clean:[0,100,80], feather:[0,6,3.5], grout_mm:[0.5,16,2.5], shadow:[0,100,95], gloss:[0,100,54] };
  const rows = [];
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    if (b[k] === undefined) continue;
    rows.push({ key: k, value: k === "ai_mode" ? (b[k] === "without_ai" ? "without_ai" : "with_ai") : clampNum(b[k], ...bounds[k]), updated_at: Date.now() });
  }
  if (rows.length) await sbRest(env, "bhoomi_settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(rows) });
  await logEvent(env, null, "settings_updated", "Global defaults saved");
  return json({ settings: await getGlobalSettings(env), version: await bumpSyncVersion(env, false) }, 200, cors);
}

// Users CRUD + Bulk (Preserves custom_categories & custom_paints!)
async function handleAdminListUsers(env, cors) {
  const [users, maps, tiles] = await Promise.all([
    sbRest(env, "bhoomi_users?order=created_at.desc"),
    sbRest(env, "bhoomi_user_tiles?select=user_id,tile_id"),
    sbRest(env, "bhoomi_tiles?select=id,media_key"),
  ]);
  const tm = {}; for (const m of maps) (tm[m.user_id] = tm[m.user_id] || []).push(m.tile_id);
  const ownCounts = {};
  for (const t of tiles || []) { const m = /^tiles\/u_(usr_[a-f0-9]+)_/.exec(t.media_key || ""); if (m) ownCounts[m[1]] = (ownCounts[m[1]] || 0) + 1; }
  return json({
    users: users.map(u => ({
      id: u.id, name: u.name, phone: u.phone || "", active: !!u.active,
      photo_limit: u.photo_limit, refine_limit: u.refine_limit,
      tile_limit: u.defaults_json?.tile_limit ?? null, custom_tiles_used: ownCounts[u.id] || 0,
      photos_used: u.photos_used, refines_used: u.refines_used,
      has_custom_key: !!u.ws_key_enc, key_last4: u.ws_key_last4 || "",
      defaults: u.defaults_json || {}, all_tiles: !!u.all_tiles,
      tile_ids: tm[u.id] || [], notes: u.notes || "", created_at: u.created_at, last_seen_at: u.last_seen_at,
    })),
  }, 200, cors);
}
async function handleAdminCreateUser(req, env, cors) {
  const b = await req.json().catch(() => ({})), name = String(b.name || "").trim();
  if (!name) return json({ error: "Name is required." }, 400, cors);
  const id = genId("usr"); let enc = null, last4 = null;
  if (b.wavespeed_api_key?.trim()) { const k = b.wavespeed_api_key.trim(); enc = await encryptVault(k, env); last4 = k.slice(-4); }
  const defs = { ...(b.defaults || {}) };
  if (b.tile_limit !== "" && b.tile_limit != null) defs.tile_limit = Math.max(0, Number(b.tile_limit) || 0);
  await sbRest(env, "bhoomi_users", { method: "POST", body: JSON.stringify({ id, name, phone: normalizePhone(b.phone) || null, active: b.active !== false, photo_limit: b.photo_limit === "" || b.photo_limit == null ? null : Math.max(0, Number(b.photo_limit) || 0), refine_limit: b.refine_limit === "" || b.refine_limit == null ? null : Math.max(0, Number(b.refine_limit) || 0), ws_key_enc: enc, ws_key_last4: last4, defaults_json: defs, all_tiles: b.all_tiles !== false, notes: String(b.notes || "").slice(0, 300), created_at: Date.now() }) });
  if (Array.isArray(b.tile_ids) && b.tile_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.tile_ids.map(tid => ({ user_id: id, tile_id: tid }))) });
  await logEvent(env, { id, name }, "user_created", name);
  return json({ id, version: await bumpSyncVersion(env, false) }, 201, cors);
}
async function handleAdminUpdateUser(id, req, env, cors) {
  const cur = (await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0]; if (!cur) return json({ error: "User not found." }, 404, cors);
  const b = await req.json().catch(() => ({})); let enc = cur.ws_key_enc, last4 = cur.ws_key_last4;
  if (b.clear_api_key) { enc = null; last4 = null; } else if (b.wavespeed_api_key?.trim()) { const k = b.wavespeed_api_key.trim(); enc = await encryptVault(k, env); last4 = k.slice(-4); }
  const curDefs = cur.defaults_json || {};
  const preserved = {};
  if (Array.isArray(curDefs.custom_categories)) preserved.custom_categories = curDefs.custom_categories;
  if (Array.isArray(curDefs.custom_paints)) preserved.custom_paints = curDefs.custom_paints;
  if (Array.isArray(curDefs.hidden_tile_ids)) preserved.hidden_tile_ids = curDefs.hidden_tile_ids;
  const defs = b.defaults !== undefined ? { ...preserved, ...(b.defaults || {}) } : { ...curDefs };
  if (b.tile_limit !== undefined) { if (b.tile_limit === "" || b.tile_limit == null) delete defs.tile_limit; else defs.tile_limit = Math.max(0, Number(b.tile_limit) || 0); }
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name: b.name !== undefined ? String(b.name).trim() : cur.name, phone: b.phone !== undefined ? (normalizePhone(b.phone) || null) : cur.phone, active: b.active !== undefined ? !!b.active : cur.active, photo_limit: b.photo_limit === undefined ? cur.photo_limit : (b.photo_limit === "" || b.photo_limit == null ? null : Math.max(0, Number(b.photo_limit) || 0)), refine_limit: b.refine_limit === undefined ? cur.refine_limit : (b.refine_limit === "" || b.refine_limit == null ? null : Math.max(0, Number(b.refine_limit) || 0)), ws_key_enc: enc, ws_key_last4: last4, defaults_json: defs, all_tiles: b.all_tiles !== undefined ? !!b.all_tiles : cur.all_tiles, notes: b.notes !== undefined ? String(b.notes || "").slice(0, 300) : cur.notes }) });
  if (Array.isArray(b.tile_ids)) {
    await sbRest(env, `bhoomi_user_tiles?user_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    if (b.tile_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.tile_ids.map(tid => ({ user_id: id, tile_id: tid }))) });
  }
  await logEvent(env, { id, name: b.name || cur.name }, "user_updated", b.name || cur.name);
  return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminResetUserQuota(id, env, cors) { await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ photos_used: 0, refines_used: 0 }) }); await logEvent(env, null, "quota_reset", id); return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminDeleteUser(id, env, cors) { await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" }); await logEvent(env, null, "user_deleted", id); return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminBulkDeleteUsers(req, env, cors) { const b = await req.json().catch(() => ({})), ids = (Array.isArray(b.ids) ? b.ids : []).filter(x => typeof x === "string" && x.trim()); if (!ids.length) return json({ error: "No users selected." }, 400, cors); await sbRest(env, `bhoomi_users?id=in.${encodeURIComponent(encIn(ids))}`, { method: "DELETE" }); await logEvent(env, null, "users_bulk_deleted", `${ids.length} account(s)`); return json({ ok: true, deleted: ids.length, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminBulkUserStatus(req, env, cors) { const b = await req.json().catch(() => ({})), ids = (Array.isArray(b.ids) ? b.ids : []).filter(x => typeof x === "string" && x.trim()); if (!ids.length) return json({ error: "No users selected." }, 400, cors); await sbRest(env, `bhoomi_users?id=in.${encodeURIComponent(encIn(ids))}`, { method: "PATCH", body: JSON.stringify(b.reset_quota ? { photos_used: 0, refines_used: 0 } : { active: !!b.active }) }); await logEvent(env, null, b.reset_quota ? "quotas_bulk_reset" : "users_bulk_status", `${ids.length} account(s)`); return json({ ok: true, updated: ids.length, version: await bumpSyncVersion(env, false) }, 200, cors); }

// Tiles CRUD + Bulk
async function handleAdminListTiles(env, cors) { const [tiles, maps] = await Promise.all([sbRest(env, "bhoomi_tiles?order=created_at.desc"), sbRest(env, "bhoomi_user_tiles?select=user_id,tile_id")]); const um = {}; for (const m of maps) (um[m.tile_id] = um[m.tile_id] || []).push(m.user_id); return json({ tiles: tiles.map(t => { const ft = classifyFinish(t.finish, t.gloss); const om = /^tiles\/u_(usr_[a-f0-9]+)_/.exec(t.media_key || ""); return { ...t, finish_type: ft, gloss: normalizeGlossForFinish(ft, t.gloss), owner_uid: om ? om[1] : null, user_ids: um[t.id] || [] }; }) }, 200, cors); }
async function handleAdminCreateTile(req, env, cors) { const b = await req.json().catch(() => ({})), name = String(b.name || "").trim(); if (!name || !b.image) return json({ error: "Tile name and image required." }, 400, cors); const { bytes, mime, ext } = dataUriToBytes(b.image), id = genId("tile"), key = `tiles/${id}.${ext}`, finishType = b.finish_type || classifyFinish(b.finish, b.gloss), fMap = { matte: "Matte", textured: "Textured", satin: "Satin", glossy: "Glossy", high_gloss: "High Gloss" }, finishLabel = String(b.finish || fMap[finishType] || "Glossy").trim(), cat = cleanCatName(b.cat || "Marble") || "Marble"; await stPut(env, key, bytes, mime); await sbRest(env, "bhoomi_tiles", { method: "POST", body: JSON.stringify({ id, name, cat, finish: finishLabel, w_mm: Math.max(50, Number(b.w_mm) || 600), h_mm: Math.max(50, Number(b.h_mm) || 1200), gloss: normalizeGlossForFinish(finishType, b.gloss), grout_color: b.grout_color || "#c9c6be", media_key: key, is_global: b.is_global !== false, active: b.active !== false, created_at: Date.now() }) }); if (Array.isArray(b.user_ids) && b.user_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.user_ids.map(uid => ({ user_id: uid, tile_id: id }))) }); await logEvent(env, null, "tile_added", `${name} (${finishLabel})`); return json({ id, url: `/media/${key}`, version: await bumpSyncVersion(env, false) }, 201, cors); }
async function handleAdminUpdateTile(id, req, env, cors) { const cur = (await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0]; if (!cur) return json({ error: "Tile not found." }, 404, cors); const b = await req.json().catch(() => ({})); let key = cur.media_key; if (b.image?.startsWith("data:image/")) { const { bytes, mime, ext } = dataUriToBytes(b.image); const om = /^tiles\/u_(usr_[a-f0-9]+)_/.exec(cur.media_key || ""); key = om ? `tiles/u_${om[1]}_${id}_${Date.now()}.${ext}` : `tiles/${id}_${Date.now()}.${ext}`; await stPut(env, key, bytes, mime); await stDel(env, cur.media_key); } const finishType = b.finish_type || classifyFinish(b.finish ?? cur.finish, b.gloss ?? cur.gloss), fMap = { matte: "Matte", textured: "Textured", satin: "Satin", glossy: "Glossy", high_gloss: "High Gloss" }, finishLabel = String(b.finish !== undefined ? b.finish : (fMap[finishType] || cur.finish)).trim(), cat = b.cat !== undefined ? (cleanCatName(b.cat) || cur.cat) : cur.cat; await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name: b.name ?? cur.name, cat, finish: finishLabel, w_mm: Number(b.w_mm ?? cur.w_mm), h_mm: Number(b.h_mm ?? cur.h_mm), gloss: normalizeGlossForFinish(finishType, b.gloss ?? cur.gloss), grout_color: b.grout_color ?? cur.grout_color, media_key: key, is_global: b.is_global !== undefined ? !!b.is_global : cur.is_global, active: b.active !== undefined ? !!b.active : cur.active }) }); if (Array.isArray(b.user_ids)) { await sbRest(env, `bhoomi_user_tiles?tile_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" }); if (b.user_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.user_ids.map(uid => ({ user_id: uid, tile_id: id }))) }); } await logEvent(env, null, "tile_updated", `${b.name || cur.name} (${finishLabel})`); return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminDeleteTile(id, env, cors) { const cur = (await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}&select=media_key,name&limit=1`))?.[0]; if (cur?.media_key) await stDel(env, cur.media_key); await sbRest(env, `bhoomi_tiles?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" }); await logEvent(env, null, "tile_deleted", cur?.name || id); return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminBulkDeleteTiles(req, env, cors) { const b = await req.json().catch(() => ({})), ids = (Array.isArray(b.ids) ? b.ids : []).filter(x => typeof x === "string" && x.trim()); if (!ids.length) return json({ error: "No tiles selected." }, 400, cors); const rows = await sbRest(env, `bhoomi_tiles?id=in.${encodeURIComponent(encIn(ids))}&select=media_key`); await stDel(env, (rows || []).map(r => r.media_key).filter(Boolean)); await sbRest(env, `bhoomi_tiles?id=in.${encodeURIComponent(encIn(ids))}`, { method: "DELETE" }); await logEvent(env, null, "tiles_bulk_deleted", `${ids.length} tile(s)`); return json({ ok: true, deleted: ids.length, version: await bumpSyncVersion(env, false) }, 200, cors); }

// Demos, Cache, Logs, Export
async function handleAdminListDemos(env, cors) { return json({ demos: await sbRest(env, "bhoomi_demos?order=created_at.desc") }, 200, cors); }
async function handleAdminCreateDemo(req, env, cors) { const b = await req.json().catch(() => ({})), name = String(b.name || "").trim(); if (!name || !b.image) return json({ error: "Demo name & image required." }, 400, cors); const { bytes, mime, ext } = dataUriToBytes(b.image), id = genId("demo"), key = `demos/${id}.${ext}`; await stPut(env, key, bytes, mime); await sbRest(env, "bhoomi_demos", { method: "POST", body: JSON.stringify({ id, name, type_label: b.type_label || "Floor Demo", media_key: key, span_w_ft: Number(b.span_w_ft) || 8, span_h_ft: Number(b.span_h_ft) || 8, active: b.active !== false, created_at: Date.now() }) }); await logEvent(env, null, "demo_added", name); return json({ id, url: `/media/${key}`, version: await bumpSyncVersion(env, false) }, 201, cors); }
async function handleAdminUpdateDemo(id, req, env, cors) { const cur = (await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0]; if (!cur) return json({ error: "Demo not found." }, 404, cors); const b = await req.json().catch(() => ({})); let key = cur.media_key; if (b.image?.startsWith("data:image/")) { const { bytes, mime, ext } = dataUriToBytes(b.image); key = `demos/${id}_${Date.now()}.${ext}`; await stPut(env, key, bytes, mime); await stDel(env, cur.media_key); } await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name: b.name ?? cur.name, type_label: b.type_label ?? cur.type_label, media_key: key, span_w_ft: Number(b.span_w_ft ?? cur.span_w_ft), span_h_ft: Number(b.span_h_ft ?? cur.span_h_ft), active: b.active !== undefined ? !!b.active : cur.active }) }); return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminDeleteDemo(id, env, cors) { const cur = (await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}&select=media_key,name&limit=1`))?.[0]; if (cur?.media_key) await stDel(env, cur.media_key); await sbRest(env, `bhoomi_demos?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" }); await logEvent(env, null, "demo_deleted", cur?.name || id); return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminBulkDeleteDemos(req, env, cors) { const b = await req.json().catch(() => ({})), ids = (Array.isArray(b.ids) ? b.ids : []).filter(x => typeof x === "string" && x.trim()); if (!ids.length) return json({ error: "No demos selected." }, 400, cors); const rows = await sbRest(env, `bhoomi_demos?id=in.${encodeURIComponent(encIn(ids))}&select=media_key`); await stDel(env, (rows || []).map(r => r.media_key).filter(Boolean)); await sbRest(env, `bhoomi_demos?id=in.${encodeURIComponent(encIn(ids))}`, { method: "DELETE" }); await logEvent(env, null, "demos_bulk_deleted", `${ids.length} demo(s)`); return json({ ok: true, deleted: ids.length, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminListCache(env, cors) { return json({ items: await sbRest(env, "bhoomi_room_cache?order=last_hit_at.desc&limit=200") }, 200, cors); }
async function handleAdminDeleteCacheItem(key, env, cors) { await stDel(env, key); await sbRest(env, `bhoomi_room_cache?cache_key=eq.${encodeURIComponent(key)}`, { method: "DELETE" }); return json({ ok: true, version: await bumpSyncVersion(env, true) }, 200, cors); }
async function handleAdminBulkDeleteCache(keys, env, cors) { const clean = keys.filter(k => typeof k === "string" && k.startsWith("cache/") && !k.includes("..")); if (!clean.length) return json({ error: "No valid cache keys." }, 400, cors); await stDel(env, clean); await sbRest(env, `bhoomi_room_cache?cache_key=in.${encodeURIComponent(encIn(clean))}`, { method: "DELETE" }); await logEvent(env, null, "cache_bulk_deleted", `${clean.length} item(s)`); return json({ deleted: clean.length, version: await bumpSyncVersion(env, true) }, 200, cors); }
async function handleAdminPurgeCache(env, cors) { const rows = await sbRest(env, "bhoomi_room_cache?select=cache_key"); await stDel(env, rows.map(r => r.cache_key)); await sbRest(env, "bhoomi_room_cache?cache_key=neq.__none__", { method: "DELETE" }); await logEvent(env, null, "cache_purged", `${rows.length} items`); return json({ deleted: rows.length, version: await bumpSyncVersion(env, true) }, 200, cors); }
async function handleAdminListLogs(env, cors) { return json({ logs: await sbRest(env, "bhoomi_usage_logs?order=id.desc&limit=200") }, 200, cors); }
async function handleAdminClearLogs(env, cors) { await sbRest(env, "bhoomi_usage_logs?id=gt.0", { method: "DELETE" }); await logEvent(env, null, "logs_cleared", "Audit logs cleared"); return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors); }
async function handleAdminExport(env, cors) { const [users, tiles, demos, cache, logs, settings, paints, categories] = await Promise.all([sbRest(env, "bhoomi_users?select=id,name,phone,active,photo_limit,refine_limit,photos_used,refines_used,ws_key_last4,all_tiles,notes,created_at,last_seen_at&order=created_at.desc"), sbRest(env, "bhoomi_tiles?select=id,name,cat,finish,w_mm,h_mm,gloss,grout_color,is_global,active,created_at&order=created_at.desc"), sbRest(env, "bhoomi_demos?select=id,name,type_label,span_w_ft,span_h_ft,active,created_at&order=created_at.desc"), sbRest(env, "bhoomi_room_cache?order=last_hit_at.desc"), sbRest(env, "bhoomi_usage_logs?order=id.desc&limit=500"), getGlobalSettings(env), getWallPaints(env), getGlobalCategories(env)]); return json({ exported_at: new Date().toISOString(), settings, categories, wall_paints: paints, users, tiles, demos, cache, logs }, 200, cors); }

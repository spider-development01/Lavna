// =============================================================================
// BHOOMI — Cloudflare Pages Functions Unified API
// Supabase REST + Private Storage (bhoomi-media) + WaveSpeed + Realtime Sync
// + Admin Flux Seamless Tile Extractor + Wall SAM3/Flux Pipeline
// + Luxury Wall Paints + Private User Custom Tiles (with tile_limit)
// + Cloud Saved Projects (Editable SAM/Flux Snapshots)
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

const CLEAN_WALL_PROMPT = [
  "Replace ONLY the visible interior wall surfaces with completely smooth, uniform, matte off-white (#F2F2F2) freshly plastered architectural walls.",
  "Remove ALL old wallpaper, cracks, damp patches, peeling paint, stains, smudges, old wall tile grout lines, and heavy color casts so the walls are clean neutral white.",
  "Keep EVERY non-wall object in EXACT pixel-for-pixel alignment: floors, ceilings, baseboards/skirting, crown molding, doors, door frames, windows, curtains, blinds, switchboards, outlets, AC units, wall lamps, sconces, paintings, frames, mirrors, shelves, TVs, plants, and all furniture.",
  "Do NOT crop, zoom, shift, straighten, or regenerate the camera angle or geometry.",
  "Preserve the room's true natural directional window lighting, warm/cool indoor fixture gradients, corner ambient occlusion, and subtle realistic soft cast shadows falling onto the walls from furniture, curtains, lamps, and frames."
].join(" ");

function buildRefinePrompt(surfaceMode = "both") {
  const target =
    surfaceMode === "wall"
      ? "newly finished walls (wall tiles or luxury architectural wall paint)"
      : surfaceMode === "floor"
      ? "newly installed floor tiles"
      : "newly installed floor tiles and/or newly finished walls (wall tiles or luxury wall paint)";
  const lockLine =
    surfaceMode === "wall"
      ? "Keep the EXACT wall paint color/finish OR wall tile design, veins, dimensions, perspective, and grout line positions completely unchanged."
      : surfaceMode === "floor"
      ? "Keep the EXACT installed floor tile design, veins, color, dimensions, layout, perspective, and grout line positions completely unchanged."
      : "Keep the EXACT installed floor tile design, wall tile design, wall paint hue, veins, colors, dimensions, layout, perspective, and grout line positions completely unchanged.";
  return [
    `Enhance the photographic realism of the ${target} in this interior room photo so it looks shot on a full-frame architectural camera.`,
    "CRITICAL — STRICT DESIGN & COLOR LOCK:",
    lockLine,
    "Do NOT regenerate, invent, remove, thicken, mirror, or reshape any marble vein, pattern, or paint color. Treat the surfaces as fixed real architectural materials.",
    "LIGHTING & SHADOW REFINEMENT:",
    "- Soft, diffused natural architectural illumination with clean neutral white balance (no harsh orange, pink, or green color casts).",
    "- Add realistic, subtle contact shadows along baseboards/skirting, wall-ceiling corners, wall corners, switchboards, frames, curtains, AC units, furniture backs/legs, casters, sofa edges, cabinets, doors, and planters.",
    "- Blend gentle directional gradients matching the room's real windows and indoor fixtures; avoid harsh blotchy patches or dark rings.",
    "- Gently clean up any jagged edges or faint halos where floor and wall surfaces meet skirting, furniture, doors, or switches.",
    "SURFACE FINISH:",
    "- Match the authentic polish/sheen: restrained soft-edged reflections for glossy porcelain/enamel, soft broad sheen for satin/silk, completely diffuse matte finish for matte paint/tiles.",
    "BACKGROUND LOCK:",
    "- Keep ALL unmodified areas (untouched walls/floor, ceiling, furniture, doors, windows, fixtures, decor, switches, fabrics, camera angle) 100% faithful to the original photograph with zero alteration.",
    "PRIORITY: 1) Exact tile artwork & paint colors, 2) Exact background preservation, 3) Exact grout/perspective/scale, 4) Realistic soft contact shadows & lighting, 5) Authentic surface sheen."
  ].join("\n");
}

const TILE_EXTRACT_PROMPT = [
  "Extract the actual tile/stone slab shown in this image and output ONLY a completely flat, top-down, orthorectified, FULL-BLEED, SEAMLESS tileable studio catalogue texture image filling 100% of the canvas from edge to edge.",
  "CRITICAL REQUIREMENTS:",
  "- ABSOLUTELY NO border, NO outer frame, NO white or black margins, NO bevelled outer frame, NO drop shadow around edges, NO rounded corners, NO watermark, NO text, NO logos, NO ruler, NO hands, NO room background.",
  "- Make the texture seamlessly tileable horizontally and vertically so opposite edges match smoothly in tone, brightness, and vein flow when repeated in a 2x2 or larger floor/wall grid.",
  "- If the input is a 3D room render or angled real-life photograph, flatten and isolate ONLY the genuine interior face of the stone/ceramic/wood tile so it looks like an official manufacturer studio scan.",
  "- Keep the EXACT real-world base color, mineral veins, speckles, grain direction, and subtle stone character faithful to the source tile. Do NOT invent a completely different marble design.",
  "- Produce completely even, soft diffused studio lighting with ZERO glare hotspots, window reflections, dark vignettes, cast shadows, or dust.",
  "- Every single corner and edge pixel must contain genuine tile surface texture — zero blank space anywhere."
].join("\n");

const DEFAULT_SETTINGS = {
  photo_limit: 50,
  refine_limit: 25,
  tile_limit: 10,
  brightness: -10,
  clean: 80,
  feather: 4.0,
  grout_mm: 4.0,
  shadow: 95,
  gloss: 54,
  ai_mode: "with_ai",
};

// Curated High-Luxury Asian Paints-inspired Signature Collection
const DEFAULT_WALL_PAINTS = [
  { id: "ap_l103", name: "Morning Glory", code: "L103", brand: "Asian Paints", collection: "Royale Luxury", hex: "#F4F0E6", finish: "Matte", sheen: 0.0, undertone: "Warm Ivory", active: true, sort: 1 },
  { id: "ap_l101", name: "Alabaster Pure", code: "L101", brand: "Asian Paints", collection: "Royale Luxury", hex: "#EDEBE4", finish: "Silk", sheen: 0.14, undertone: "Crisp Neutral", active: true, sort: 2 },
  { id: "ap_l115", name: "Pure Silk", code: "L115", brand: "Asian Paints", collection: "Royale Aspira", hex: "#E7E1D5", finish: "Silk", sheen: 0.18, undertone: "Creamy Linen", active: true, sort: 3 },
  { id: "ap_8512", name: "Kaju Katli", code: "8512", brand: "Asian Paints", collection: "Nilaya Neutrals", hex: "#E2D9CC", finish: "Velvet", sheen: 0.10, undertone: "Warm Greige", active: true, sort: 4 },
  { id: "ap_8281", name: "Pebble Grey", code: "8281", brand: "Asian Paints", collection: "Architectural", hex: "#BEB9B1", finish: "Matte", sheen: 0.0, undertone: "Soft Stone", active: true, sort: 5 },
  { id: "ap_8307", name: "Warm Taupe", code: "8307", brand: "Asian Paints", collection: "Royale Luxury", hex: "#A99D8E", finish: "Eggshell", sheen: 0.12, undertone: "Earthy Taupe", active: true, sort: 6 },
  { id: "ap_8292", name: "Smoked Slate", code: "8292", brand: "Asian Paints", collection: "Signature Dark", hex: "#585E66", finish: "Matte", sheen: 0.0, undertone: "Charcoal", active: true, sort: 7 },
  { id: "ap_8298", name: "Obsidian Velvet", code: "8298", brand: "Asian Paints", collection: "Signature Dark", hex: "#33383F", finish: "Velvet", sheen: 0.14, undertone: "Deep Slate", active: true, sort: 8 },
  { id: "ap_7674", name: "Nilaya Sage", code: "7674", brand: "Asian Paints", collection: "Nilaya Botanical", hex: "#98A699", finish: "Matte", sheen: 0.0, undertone: "Calm Sage", active: true, sort: 9 },
  { id: "ap_7668", name: "Eucalyptus Mist", code: "7668", brand: "Asian Paints", collection: "Nilaya Botanical", hex: "#778778", finish: "Eggshell", sheen: 0.10, undertone: "Olive Sage", active: true, sort: 10 },
  { id: "ap_7589", name: "Royal Emerald", code: "7589", brand: "Asian Paints", collection: "Royale Play", hex: "#2D5246", finish: "Velvet", sheen: 0.16, undertone: "Jewel Green", active: true, sort: 11 },
  { id: "ap_7332", name: "Powder Blue", code: "7332", brand: "Asian Paints", collection: "Coastal Calm", hex: "#C1CED6", finish: "Silk", sheen: 0.14, undertone: "Airy Blue", active: true, sort: 12 },
  { id: "ap_7264", name: "Midnight Sapphire", code: "7264", brand: "Asian Paints", collection: "Signature Dark", hex: "#24344B", finish: "Velvet", sheen: 0.15, undertone: "Royal Navy", active: true, sort: 13 },
  { id: "ap_7982", name: "Terracotta Clay", code: "7982", brand: "Asian Paints", collection: "Earthy Luxe", hex: "#B5684C", finish: "Texture", sheen: 0.0, undertone: "Warm Tuscan", active: true, sort: 14 },
  { id: "ap_8092", name: "Dusty Rose", code: "8092", brand: "Asian Paints", collection: "Nilaya Plaster", hex: "#C49A93", finish: "Matte", sheen: 0.0, undertone: "Blush Clay", active: true, sort: 15 },
  { id: "ap_m042", name: "Champagne Gold", code: "M042", brand: "Asian Paints", collection: "Royale Metallics", hex: "#C8B085", finish: "Metallic", sheen: 0.48, undertone: "Warm Brass", active: true, sort: 16 },
  { id: "ap_m055", name: "Brushed Bronze", code: "M055", brand: "Asian Paints", collection: "Royale Metallics", hex: "#8B735B", finish: "Metallic", sheen: 0.44, undertone: "Antique Bronze", active: true, sort: 17 },
  { id: "ap_8472", name: "Espresso Luxe", code: "8472", brand: "Asian Paints", collection: "Signature Dark", hex: "#44362E", finish: "Silk", sheen: 0.18, undertone: "Dark Walnut", active: true, sort: 18 },
];

function classifyFinish(finishStr, glossVal) {
  const s = String(finishStr || "").toLowerCase();
  if (/matte|matt|rustic|unpolished|sugar|chalk|lime/.test(s)) return "matte";
  if (/textur|carv|anti.?skid|rough|structured|grip|slate|punch|stucco/.test(s)) return "textured";
  if (/high\s*gloss|mirror|super\s*gloss|ultra\s*gloss|enamel/.test(s)) return "high_gloss";
  if (/metallic|metal/.test(s)) return "metallic";
  if (/satin|semi|soft|silk|honed|lappato|velvet|eggshell/.test(s)) return "satin";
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
  if (finishType === "satin") return Math.min(0.42, Math.max(0.06, g));
  if (finishType === "metallic") return Math.min(0.75, Math.max(0.28, g));
  if (finishType === "high_gloss") return Math.max(0.65, g);
  if (finishType === "glossy") return Math.max(0.32, g);
  return g;
}

function normalizeSurfaceType(v) {
  const s = String(v || "floor").toLowerCase();
  if (s === "wall" || s === "both") return s;
  return "floor";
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
    if (path === "/api/health") return json({ ok: true, backend: "pages+supabase+v2", ts: Date.now() }, 200, cors);

    // Private Signed File Streams (validate Bearer OR scoped ?t= query token)
    if (path === "/api/admin/photos/file" && request.method === "GET") return handleAdminPhotoFile(request, url, env);
    if (path === "/api/my-tiles/file" && request.method === "GET") return handlePrivateScopedFile(request, url, env, "user_tiles/", "user_tile_media");
    if (path === "/api/projects/file" && request.method === "GET") return handlePrivateScopedFile(request, url, env, "projects/", "project_media");

    // User Auth, Bootstrap & Realtime Sync
    if (path === "/api/auth/login" && request.method === "POST") return handleUserLogin(request, env, cors);
    if (path === "/api/bootstrap" && request.method === "GET") return handleUserBootstrap(request, env, cors);
    if (path === "/api/sync" && request.method === "GET") return handleUserSync(request, env, cors);

    // User Room Photo Upload & Privacy Self-Delete
    if (path === "/api/photos" && request.method === "POST") return handleUserPhotoUpload(request, env, cors);
    if (path === "/api/my-photos" && request.method === "DELETE") return handleUserDeleteOwnPhotos(request, env, cors);

    // User Private Custom Tiles (strictly scoped to user + enforces tile_limit)
    if (path === "/api/my-tiles" && request.method === "GET") return handleUserListMyTiles(request, env, cors);
    if (path === "/api/my-tiles" && request.method === "POST") return handleUserCreateMyTile(request, env, cors);
    if (path.startsWith("/api/my-tiles/") && request.method === "PUT") return handleUserUpdateMyTile(decodeURIComponent(path.slice("/api/my-tiles/".length)), request, env, cors);
    if (path.startsWith("/api/my-tiles/") && request.method === "DELETE") return handleUserDeleteMyTile(decodeURIComponent(path.slice("/api/my-tiles/".length)), request, env, cors);

    // User Cloud Saved Projects (SAM3 + Flux + complete editable state)
    if (path === "/api/projects" && request.method === "GET") return handleUserListProjects(request, env, cors);
    if (path === "/api/projects" && request.method === "POST") return handleUserSaveProject(request, env, cors);
    if (path.startsWith("/api/projects/") && request.method === "GET") return handleUserLoadProject(decodeURIComponent(path.slice("/api/projects/".length)), request, env, cors);
    if (path.startsWith("/api/projects/") && request.method === "DELETE") return handleUserDeleteProject(decodeURIComponent(path.slice("/api/projects/".length)), request, env, cors);

    // User AI Endpoints (Floor & Wall SAM3 + Flux!)
    if (path === "/api/sam3" && request.method === "POST") return handleSam3Submit(request, env, cors);
    if (path === "/api/prep-floor" && request.method === "POST") return handlePrepSurfaceSubmit(request, env, cors);
    if (path === "/api/prep-wall" && request.method === "POST") return handlePrepSurfaceSubmit(request, env, cors, "wall");
    if (path === "/api/refine" && request.method === "POST") return handleRefineSubmit(request, env, cors);
    if (path === "/api/sam3-result" && request.method === "GET") return handleTaskPoll(request, env, cors);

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

      // Admin AI Tile Slab Extractor (Seamless Flux 3.1) — before tiles/*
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

      // Admin User Custom Tiles Moderation
      if (p === "user-tiles" && request.method === "GET") return handleAdminListAllUserTiles(env, cors);
      if (p === "user-tiles" && request.method === "DELETE") return handleAdminDeleteUserTile(request, env, cors);

      // Admin Wall Paints Catalog CRUD + Seed Luxury Asian Paints
      if (p === "wall-paints" && request.method === "GET") return json({ paints: await getWallPaintsCatalog(env) }, 200, cors);
      if (p === "wall-paints/seed-luxury" && request.method === "POST") return handleAdminSeedLuxuryPaints(env, cors);
      if (p === "wall-paints" && request.method === "POST") return handleAdminCreateWallPaint(request, env, cors);
      if (p === "wall-paints" && request.method === "DELETE") return handleAdminBulkDeleteWallPaints(request, env, cors);
      if (p.startsWith("wall-paints/")) {
        const id = decodeURIComponent(p.slice("wall-paints/".length));
        if (request.method === "PUT") return handleAdminUpdateWallPaint(id, request, env, cors);
        if (request.method === "DELETE") return handleAdminDeleteWallPaint(id, env, cors);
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
async function setSettingKey(env, key, value) {
  await sbRest(env, "bhoomi_settings?on_conflict=key", {
    method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([{ key, value, updated_at: Date.now() }]),
  });
}
async function getSettingKey(env, key, fallback = null) {
  const rows = await sbRest(env, `bhoomi_settings?key=eq.${encodeURIComponent(key)}&select=value&limit=1`);
  return rows?.[0]?.value !== undefined ? rows[0].value : fallback;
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
// TILE META MAP & WALL PAINTS CATALOG (Zero SQL Migration Needed!)
// =============================================================================
async function getTileMetaMap(env) {
  const v = await getSettingKey(env, "tile_meta_map", {});
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
async function saveTileMetaEntry(env, tileId, meta) {
  const map = await getTileMetaMap(env);
  if (meta === null) delete map[tileId];
  else map[tileId] = { ...(map[tileId] || {}), ...meta };
  await setSettingKey(env, "tile_meta_map", map);
}
async function getWallPaintsCatalog(env) {
  const existing = await getSettingKey(env, "wall_paints_catalog", null);
  if (Array.isArray(existing) && existing.length > 0) return existing;
  // Auto-seed luxury Asian Paints palette on first run
  await setSettingKey(env, "wall_paints_catalog", DEFAULT_WALL_PAINTS).catch(() => {});
  return DEFAULT_WALL_PAINTS;
}
function sanitizeHex(hex, fb = "#E7E1D5") {
  const s = String(hex || "").trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toUpperCase() : fb;
}
function normalizePaint(b, existing = null) {
  const finish = String(b.finish ?? existing?.finish ?? "Matte").trim() || "Matte";
  const rawSheen = b.sheen !== undefined ? Number(b.sheen) : (existing?.sheen ?? (/metallic/i.test(finish) ? 0.45 : /gloss|enamel/i.test(finish) ? 0.55 : /silk|velvet|eggshell|satin/i.test(finish) ? 0.14 : 0));
  const sheen = /matte|chalk|lime|texture/i.test(finish) ? 0 : clampNum(rawSheen, 0, 1, 0.12);
  return {
    id: existing?.id || genId("pnt"),
    name: String(b.name ?? existing?.name ?? "Custom Shade").trim().slice(0, 60),
    code: String(b.code ?? existing?.code ?? "").trim().slice(0, 20),
    brand: String(b.brand ?? existing?.brand ?? "Custom").trim().slice(0, 40),
    collection: String(b.collection ?? existing?.collection ?? "Studio Custom").trim().slice(0, 40),
    hex: sanitizeHex(b.hex ?? existing?.hex ?? "#E7E1D5"),
    finish,
    sheen: Number(sheen.toFixed(2)),
    undertone: String(b.undertone ?? existing?.undertone ?? "").trim().slice(0, 40),
    active: b.active !== undefined ? !!b.active : (existing ? existing.active !== false : true),
    sort: Number(b.sort ?? existing?.sort ?? 99),
  };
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
function encIn(ids) { return `(${ids.map(x => `"${String(x).replace(/"/g, "")}"`).join(",")})`; }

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
    tile_limit: (ov.tile_limit !== undefined && ov.tile_limit !== null && ov.tile_limit !== "") ? Math.max(0, Number(ov.tile_limit)) : Number(g.tile_limit ?? 10),
    brightness: clampNum(pick("brightness"), -30, 30, -10),
    clean: clampNum(pick("clean"), 0, 100, 80),
    feather: clampNum(pick("feather"), 0, 6, 4.0),
    grout_mm: clampNum(pick("grout_mm"), 0, 16, 4.0),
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
  const saveRow = async (k) => sbRest(env, "bhoomi_room_cache?on_conflict=cache_key", {
    method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ cache_key: cacheKey, sha, kind: k, size_bytes: bytes.byteLength, hits: 0, created_at: Date.now(), last_hit_at: Date.now() }),
  });
  try { await saveRow(kind); }
  catch (_) {
    // Fallback if older DB schema has CHECK constraint on kind
    await saveRow(kind.includes("plate") ? "cleanplate" : "mask").catch(() => {});
  }
  await bumpSyncVersion(env, false);
}
async function getUserTiles(user, env) {
  const [tiles, assigns, metaMap] = await Promise.all([
    sbRest(env, "bhoomi_tiles?active=eq.true&order=created_at.desc"),
    sbRest(env, `bhoomi_user_tiles?user_id=eq.${encodeURIComponent(user.id)}&select=tile_id`),
    getTileMetaMap(env),
  ]);
  const allowed = new Set((assigns || []).map(a => a.tile_id));
  return (tiles || [])
    .filter(t => user.all_tiles ? (t.is_global || allowed.has(t.id)) : allowed.has(t.id))
    .map(t => {
      const fType = classifyFinish(t.finish, t.gloss);
      const ex = metaMap[t.id] || {};
      return {
        id: t.id, name: t.name, cat: t.cat, finish: t.finish, finish_type: fType,
        surface_type: normalizeSurfaceType(ex.surface_type),
        pcs_per_box: ex.pcs_per_box ? Number(ex.pcs_per_box) : null,
        coverage_sqft_box: ex.coverage_sqft_box ? Number(ex.coverage_sqft_box) : null,
        w_mm: t.w_mm, h_mm: t.h_mm, gloss: normalizeGlossForFinish(fType, t.gloss),
        autoGrout: t.grout_color, url: `/media/${t.media_key}`, thumb: `/media/${t.media_key}`,
        is_custom: false,
      };
    });
}
async function getUserOwnCustomTiles(userId, env, includeSignedToken = true) {
  const prefix = `user_tiles/${userId}`;
  const files = await stList(env, prefix, 250);
  const jsonFiles = files.filter(f => f?.name?.endsWith(".json"));
  const tok = includeSignedToken ? await signToken({ role: "user_tile_media", uid: userId }, env, 60 * 60 * 24) : "";
  const items = await Promise.all(jsonFiles.map(async f => {
    try {
      const r = await stGet(env, `${prefix}/${f.name}`); if (!r) return null;
      const m = await r.json();
      const url = tok ? `/api/my-tiles/file?key=${encodeURIComponent(m.media_key)}&t=${encodeURIComponent(tok)}` : "";
      const fType = classifyFinish(m.finish, m.gloss);
      return {
        id: m.id, name: m.name, cat: m.cat || "Custom", finish: m.finish || "Glossy", finish_type: fType,
        surface_type: normalizeSurfaceType(m.surface_type),
        pcs_per_box: m.pcs_per_box ? Number(m.pcs_per_box) : null,
        coverage_sqft_box: m.coverage_sqft_box ? Number(m.coverage_sqft_box) : null,
        w_mm: Number(m.w_mm) || 600, h_mm: Number(m.h_mm) || 1200,
        gloss: normalizeGlossForFinish(fType, m.gloss),
        autoGrout: m.autoGrout || "#c9c6be",
        media_key: m.media_key, meta_key: m.meta_key,
        user_id: userId, user_name: m.user_name || "",
        created_at: m.created_at || 0,
        url, thumb: url, is_custom: true,
      };
    } catch (_) { return null; }
  }));
  return items.filter(Boolean).sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
}
async function getActiveDemos(env) {
  const rows = await sbRest(env, "bhoomi_demos?active=eq.true&order=created_at.desc");
  return (rows || []).map(d => ({ id: d.id, name: d.name, type: d.type_label, url: `/media/${d.media_key}`, span_w_ft: d.span_w_ft, span_h_ft: d.span_h_ft }));
}
function safeUserDto(u, eff, customTileCount = 0) {
  return {
    id: u.id, name: u.name, phone: u.phone || "",
    photos_used: u.photos_used, refines_used: u.refines_used,
    photo_limit: eff.photo_limit, refine_limit: eff.refine_limit,
    tile_limit: eff.tile_limit, tiles_used: customTileCount,
  };
}
async function buildUserPayload(user, env) {
  const [g, tiles, myTiles, wallPaints, demos, meta] = await Promise.all([
    getGlobalSettings(env),
    getUserTiles(user, env),
    getUserOwnCustomTiles(user.id, env, true),
    getWallPaintsCatalog(env),
    getActiveDemos(env),
    getSyncMeta(env),
  ]);
  const eff = mergeDefaults(g, user);
  const activePaints = (wallPaints || []).filter(p => p.active !== false).sort((a, b) => (a.sort ?? 99) - (b.sort ?? 99));
  return {
    version: meta.version, cache_epoch: meta.cache_epoch,
    user: safeUserDto(user, eff, myTiles.length),
    defaults: eff,
    tiles,
    my_tiles: myTiles,
    wall_paints: activePaints,
    demos,
  };
}

// =============================================================================
// PRIVATE SCOPED FILE STREAM (user_tiles/* & projects/*)
// =============================================================================
async function handlePrivateScopedFile(req, url, env, requiredPrefix, mediaRole) {
  const key = decodeURIComponent(url.searchParams.get("key") || "");
  if (!key || !key.startsWith(requiredPrefix) || key.includes("..") || key.endsWith(".json")) {
    return new Response("Bad key", { status: 400 });
  }
  const tok = bearer(req) || url.searchParams.get("t") || "";
  const p = await verifyToken(tok, env);
  if (!p) return new Response("Unauthorized", { status: 401 });
  const isAdmin = p.role === "admin" || p.role === "admin_media";
  if (!isAdmin) {
    const allowedRole = p.role === mediaRole || p.role === "user";
    if (!allowedRole || !p.uid || !key.startsWith(`${requiredPrefix}${p.uid}/`)) {
      return new Response("Forbidden", { status: 403 });
    }
  }
  const r = await stGet(env, key);
  if (!r) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  headers.set("Content-Type", r.headers.get("Content-Type") || "image/webp");
  headers.set("Cache-Control", "private, max-age=86400");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(r.body, { headers });
}

// =============================================================================
// PRIVATE USER CUSTOM TILES (Strict per-user isolation + tile_limit!)
// =============================================================================
async function handleUserListMyTiles(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const eff = mergeDefaults(await getGlobalSettings(env), user);
  const myTiles = await getUserOwnCustomTiles(user.id, env, true);
  return json({ tiles: myTiles, used: myTiles.length, limit: eff.tile_limit }, 200, cors);
}

async function handleUserCreateMyTile(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  if (!(await rateLimit(env, `mt:${user.id}`, 20, 60))) return json({ error: "Too many uploads — wait a moment." }, 429, cors);

  const eff = mergeDefaults(await getGlobalSettings(env), user);
  const existing = await getUserOwnCustomTiles(user.id, env, false);
  if (eff.tile_limit > 0 && existing.length >= eff.tile_limit) {
    return json({ error: `Tile storage limit reached (${existing.length}/${eff.tile_limit}). Delete an old custom tile or ask admin to raise your limit.` }, 403, cors);
  }

  const b = await req.json().catch(() => ({}));
  const name = String(b.name || "").trim().slice(0, 60);
  if (!name || !b.image) return json({ error: "Tile name and image required." }, 400, cors);

  const { bytes, mime, ext } = dataUriToBytes(b.image);
  const id = genId("utl");
  const mediaKey = `user_tiles/${user.id}/${id}.${ext}`;
  const metaKey = `user_tiles/${user.id}/${id}.json`;
  const fType = classifyFinish(b.finish_type || b.finish, b.gloss);
  const fLblMap = { matte: "Matte", textured: "Textured", satin: "Satin", glossy: "Glossy", high_gloss: "High Gloss" };
  const finish = String(b.finish || fLblMap[fType] || "Glossy").trim().slice(0, 30);

  const meta = {
    id, user_id: user.id, user_name: user.name,
    name, cat: String(b.cat || "Custom").trim().slice(0, 30),
    finish, finish_type: fType,
    surface_type: normalizeSurfaceType(b.surface_type),
    w_mm: clampNum(b.w_mm, 50, 3000, 600),
    h_mm: clampNum(b.h_mm, 50, 3000, 1200),
    pcs_per_box: b.pcs_per_box ? clampNum(b.pcs_per_box, 1, 100, 2) : null,
    coverage_sqft_box: b.coverage_sqft_box ? clampNum(b.coverage_sqft_box, 0.5, 200, 16) : null,
    gloss: normalizeGlossForFinish(fType, b.gloss),
    autoGrout: sanitizeHex(b.autoGrout, "#C9C6BE"),
    media_key: mediaKey, meta_key: metaKey,
    created_at: Date.now(),
  };

  await stPut(env, mediaKey, bytes, mime);
  await stPut(env, metaKey, new TextEncoder().encode(JSON.stringify(meta)), "application/json");
  await logEvent(env, user, "user_tile_added", `${name} (${meta.surface_type})`, clientIp(req));
  const version = await bumpSyncVersion(env, false);

  const tok = await signToken({ role: "user_tile_media", uid: user.id }, env, 60 * 60 * 24);
  const url = `/api/my-tiles/file?key=${encodeURIComponent(mediaKey)}&t=${encodeURIComponent(tok)}`;
  return json({ tile: { ...meta, url, thumb: url, is_custom: true }, used: existing.length + 1, limit: eff.tile_limit, version }, 201, cors);
}

async function handleUserUpdateMyTile(id, req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const metaKey = `user_tiles/${user.id}/${id}.json`;
  const r = await stGet(env, metaKey);
  if (!r) return json({ error: "Tile not found." }, 404, cors);
  const cur = await r.json();
  if (cur.user_id !== user.id) return json({ error: "Forbidden." }, 403, cors);

  const b = await req.json().catch(() => ({}));
  const fType = classifyFinish(b.finish_type ?? b.finish ?? cur.finish, b.gloss ?? cur.gloss);
  const updated = {
    ...cur,
    name: b.name !== undefined ? String(b.name).trim().slice(0, 60) : cur.name,
    cat: b.cat !== undefined ? String(b.cat).trim().slice(0, 30) : cur.cat,
    finish: b.finish !== undefined ? String(b.finish).trim().slice(0, 30) : cur.finish,
    finish_type: fType,
    surface_type: b.surface_type !== undefined ? normalizeSurfaceType(b.surface_type) : cur.surface_type,
    w_mm: b.w_mm !== undefined ? clampNum(b.w_mm, 50, 3000, cur.w_mm) : cur.w_mm,
    h_mm: b.h_mm !== undefined ? clampNum(b.h_mm, 50, 3000, cur.h_mm) : cur.h_mm,
    gloss: normalizeGlossForFinish(fType, b.gloss ?? cur.gloss),
    autoGrout: b.autoGrout ? sanitizeHex(b.autoGrout, cur.autoGrout) : cur.autoGrout,
  };
  await stPut(env, metaKey, new TextEncoder().encode(JSON.stringify(updated)), "application/json");
  const version = await bumpSyncVersion(env, false);
  return json({ ok: true, tile: updated, version }, 200, cors);
}

async function handleUserDeleteMyTile(id, req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const metaKey = `user_tiles/${user.id}/${id}.json`;
  const r = await stGet(env, metaKey);
  if (!r) return json({ error: "Tile not found." }, 404, cors);
  const cur = await r.json();
  if (cur.user_id !== user.id) return json({ error: "Forbidden." }, 403, cors);
  await stDel(env, [cur.media_key, cur.meta_key]);
  await logEvent(env, user, "user_tile_deleted", cur.name || id, clientIp(req));
  const version = await bumpSyncVersion(env, false);
  return json({ ok: true, version }, 200, cors);
}

async function handleAdminListAllUserTiles(env, cors) {
  const users = await sbRest(env, "bhoomi_users?select=id,name,phone");
  const mediaToken = await signToken({ role: "admin_media" }, env, 60 * 60 * 12);
  const out = [];
  await Promise.all((users || []).map(async u => {
    const list = await getUserOwnCustomTiles(u.id, env, false);
    for (const t of list) {
      out.push({
        ...t,
        user_name: u.name, user_phone: u.phone || "",
        url: `/api/my-tiles/file?key=${encodeURIComponent(t.media_key)}&t=${encodeURIComponent(mediaToken)}`,
        thumb: `/api/my-tiles/file?key=${encodeURIComponent(t.media_key)}&t=${encodeURIComponent(mediaToken)}`,
      });
    }
  }));
  out.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
  return json({ tiles: out }, 200, cors);
}

async function handleAdminDeleteUserTile(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const mediaKey = String(b.media_key || "");
  if (!mediaKey.startsWith("user_tiles/") || mediaKey.includes("..")) return json({ error: "Bad key." }, 400, cors);
  const metaKey = mediaKey.replace(/\.(webp|jpg|jpeg|png)$/i, ".json");
  await stDel(env, [mediaKey, metaKey]);
  await logEvent(env, null, "admin_user_tile_deleted", mediaKey);
  const version = await bumpSyncVersion(env, false);
  return json({ ok: true, version }, 200, cors);
}

// =============================================================================
// CLOUD SAVED PROJECTS (Editable SAM3 + Flux + Surface State Snapshots!)
// =============================================================================
async function handleUserListProjects(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const prefix = `projects/${user.id}`;
  const files = await stList(env, prefix, 100);
  const jsonFiles = files.filter(f => f?.name?.endsWith("_meta.json"));
  const tok = await signToken({ role: "project_media", uid: user.id }, env, 60 * 60 * 12);

  const items = await Promise.all(jsonFiles.map(async f => {
    try {
      const r = await stGet(env, `${prefix}/${f.name}`); if (!r) return null;
      const m = await r.json();
      return {
        ...m,
        thumb_url: m.thumb_key ? `/api/projects/file?key=${encodeURIComponent(m.thumb_key)}&t=${encodeURIComponent(tok)}` : "",
      };
    } catch (_) { return null; }
  }));
  return json({ projects: items.filter(Boolean).sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0)) }, 200, cors);
}

async function handleUserSaveProject(req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  if (!(await rateLimit(env, `proj:${user.id}`, 15, 60))) return json({ error: "Save rate limit reached." }, 429, cors);

  const b = await req.json().catch(() => ({}));
  const id = (b.id && /^prj_[a-z0-9]{6,24}$/.test(b.id)) ? b.id : genId("prj");
  const name = String(b.name || "Untitled Room").trim().slice(0, 72);
  const prefix = `projects/${user.id}`;
  const ts = Date.now();

  let roomKey = b.room_key || "";
  if (b.room_image?.startsWith("data:image/")) {
    const { bytes, mime, ext } = dataUriToBytes(b.room_image);
    roomKey = `${prefix}/${id}_room.${ext}`;
    await stPut(env, roomKey, bytes, mime);
  }
  let thumbKey = roomKey;
  if (b.preview_thumb?.startsWith("data:image/")) {
    const { bytes, mime, ext } = dataUriToBytes(b.preview_thumb);
    thumbKey = `${prefix}/${id}_thumb.${ext}`;
    await stPut(env, thumbKey, bytes, mime);
  }
  const assets = {};
  if (b.assets && typeof b.assets === "object") {
    for (const k of ["floor_mask", "wall_mask", "floor_plate", "wall_plate"]) {
      const val = b.assets[k];
      if (typeof val === "string" && val.startsWith("data:image/")) {
        const { bytes, mime, ext } = dataUriToBytes(val);
        const aKey = `${prefix}/${id}_${k}.${ext}`;
        await stPut(env, aKey, bytes, mime);
        assets[k] = aKey;
      } else if (typeof val === "string" && val.startsWith(`${prefix}/`)) {
        assets[k] = val;
      }
    }
  }
  // Store full editable state (surfaces, masks, quads, paints, tiles, grout, gloss, shadows)
  const stateKey = `${prefix}/${id}_state.json`;
  const stateData = {
    id, name, user_id: user.id, updated_at: ts,
    sha: b.sha || "",
    imgW: Number(b.imgW || 0), imgH: Number(b.imgH || 0),
    work_mode: ["floor", "wall", "both"].includes(b.work_mode) ? b.work_mode : "floor",
    room_key: roomKey, thumb_key: thumbKey, assets,
    surfaces: Array.isArray(b.surfaces) ? b.surfaces : [],
  };
  await stPut(env, stateKey, new TextEncoder().encode(JSON.stringify(stateData)), "application/json");

  const meta = {
    id, name, updated_at: ts, sha: b.sha || "",
    work_mode: stateData.work_mode,
    surface_count: stateData.surfaces.length,
    thumb_key: thumbKey, room_key: roomKey, state_key: stateKey,
    assets,
  };
  await stPut(env, `${prefix}/${id}_meta.json`, new TextEncoder().encode(JSON.stringify(meta)), "application/json");
  await logEvent(env, user, "project_saved", name, clientIp(req));
  return json({ ok: true, id, meta }, 201, cors);
}

async function handleUserLoadProject(id, req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const stateKey = `projects/${user.id}/${id}_state.json`;
  const r = await stGet(env, stateKey);
  if (!r) return json({ error: "Project not found." }, 404, cors);
  const st = await r.json();
  const tok = await signToken({ role: "project_media", uid: user.id }, env, 60 * 60 * 6);
  const sign = (k) => k ? `/api/projects/file?key=${encodeURIComponent(k)}&t=${encodeURIComponent(tok)}` : "";
  const signedAssets = {};
  for (const [k, v] of Object.entries(st.assets || {})) signedAssets[k] = sign(v);
  return json({
    project: {
      ...st,
      room_url: sign(st.room_key),
      asset_urls: signedAssets,
    },
  }, 200, cors);
}

async function handleUserDeleteProject(id, req, env, cors) {
  const user = await requireUser(req, env);
  if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const prefix = `projects/${user.id}`;
  const r = await stGet(env, `${prefix}/${id}_meta.json`);
  const keys = [`${prefix}/${id}_meta.json`, `${prefix}/${id}_state.json`];
  if (r) {
    try {
      const m = await r.json();
      if (m.room_key) keys.push(m.room_key);
      if (m.thumb_key) keys.push(m.thumb_key);
      for (const v of Object.values(m.assets || {})) if (v) keys.push(v);
    } catch (_) {}
  }
  await stDel(env, Array.from(new Set(keys)));
  await logEvent(env, user, "project_deleted", id, clientIp(req));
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
      const r = await stGet(env, `uploads/${f.name}`); if (!r) return null;
      const m = await r.json();
      return { ...m, url: `/api/admin/photos/file?key=${encodeURIComponent(m.image_key)}&t=${encodeURIComponent(mediaToken)}` };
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
  const p = await verifyToken(bearer(req) || url.searchParams.get("t") || "", env);
  if (!p || (p.role !== "admin" && p.role !== "admin_media")) return new Response("Unauthorized", { status: 401 });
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
  else { const b = await req.json().catch(() => ({})); if (Array.isArray(b.keys)) keys = b.keys; }
  const delSet = new Set();
  for (const k of keys) {
    if (typeof k !== "string" || !k.startsWith("uploads/") || k.includes("..")) continue;
    delSet.add(k);
    if (/\.(webp|jpg|jpeg|png)$/i.test(k)) delSet.add(k.replace(/\.(webp|jpg|jpeg|png)$/i, ".json"));
  }
  if (delSet.size) { await stDel(env, Array.from(delSet)); await logEvent(env, null, "photo_deleted", `${Math.ceil(delSet.size / 2)} item(s)`); }
  return json({ ok: true, deleted: Math.ceil(delSet.size / 2), version: await bumpSyncVersion(env, false) }, 200, cors);
}

async function handleAdminPurgeOldPhotos(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const days = Math.max(0, Number(b.older_than_days ?? 30));
  const cutoff = days === 0 ? Infinity : (Date.now() - days * 86400 * 1000);
  const files = await stList(env, "uploads", 250);
  const jsonFiles = files.filter(f => f?.name?.endsWith(".json"));
  const delKeys = []; let count = 0;
  await Promise.all(jsonFiles.map(async f => {
    try {
      const r = await stGet(env, `uploads/${f.name}`); if (!r) return;
      const m = await r.json();
      if ((m?.uploaded_at || 0) <= cutoff) { if (m.image_key) delKeys.push(m.image_key); if (m.meta_key) delKeys.push(m.meta_key); count++; }
    } catch (_) {}
  }));
  if (delKeys.length) { await stDel(env, delKeys); await logEvent(env, null, "photos_purged", days === 0 ? `All (${count})` : `>${days}d (${count})`); }
  return json({ ok: true, deleted: count, version: await bumpSyncVersion(env, false) }, 200, cors);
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
// WAVESPEED AI PROXY (Floor & Wall SAM3 + Flux + Admin Seamless Tile Extractor)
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
  const prompt = note ? `${TILE_EXTRACT_PROMPT}\nTile description hint: ${note}` : TILE_EXTRACT_PROMPT;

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
  await logEvent(env, { name: env.ADMIN_USER || "admin" }, "tile_ai_extract", note || "Seamless slab extracted", ip);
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
  const ip = clientIp(req); if (!(await rateLimit(env, `ai:${user.id}`, 24, 60))) return json({ error: "Too many requests — slow down a moment." }, 429, cors);
  const body = await req.json().catch(() => ({}));
  const sha = /^[a-f0-9]{64}$/.test(body.sha || "") ? body.sha : "";
  const samPrompt = body.prompt === "wall" ? "wall" : "floor";
  const cacheKind = samPrompt === "wall" ? "wall_mask" : "mask";
  dataUriToBytes(body.image);

  if (sha) {
    const hit = await getCachedAny(env, [`cache/${sha}_${samPrompt}.png`, `cache/${sha}_${samPrompt}.webp`]);
    if (hit) {
      await logEvent(env, user, `${samPrompt}_cache_hit`, sha.slice(0, 12), ip);
      await bumpSyncVersion(env, false);
      return json({ status: "completed", cached: true, mask: hit }, 200, cors);
    }
  }
  const eff = mergeDefaults(await getGlobalSettings(env), user), apiKey = await resolveWsKey(user, env);
  if (!apiKey) return json({ error: "AI key not configured." }, 401, cors);
  if (eff.photo_limit > 0 && !(await sbRpc(env, "bhoomi_consume_quota", { p_user_id: user.id, p_field: "photos_used", p_limit: eff.photo_limit }))) {
    return json({ error: `Scan limit reached (${eff.photo_limit}).` }, 403, cors);
  }
  const cacheKey = sha ? `cache/${sha}_${samPrompt}.png` : "";
  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/wavespeed-ai/sam3-image", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ image: body.image, prompt: samPrompt, apply_mask: false, output_format: "png", enable_sync_mode: false, enable_base64_output: true }),
  });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
    if (eff.photo_limit > 0) await refundQuota(env, user.id, "photos_used");
    await logEvent(env, user, `sam3_${samPrompt}_error`, wsData?.message || `HTTP ${wsRes.status}`, ip);
    return json({ error: wsData?.message || `${samPrompt === "wall" ? "Wall" : "Floor"} detection failed.` }, 502, cors);
  }
  await logEvent(env, user, `${samPrompt}_detect`, sha.slice(0, 12) || "photo", ip);
  await bumpSyncVersion(env, false);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) {
    return json({ status: "completed", cached: false, mask: await fetchAndCache(d.outputs[0], env, cacheKey, sha, cacheKind, "image/png") }, 200, cors);
  }
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}

async function handlePrepSurfaceSubmit(req, env, cors, forcedSurface = null) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req); if (!(await rateLimit(env, `prep:${user.id}`, 16, 60))) return json({ error: "Rate limit reached." }, 429, cors);
  const body = await req.json().catch(() => ({}));
  const sha = /^[a-f0-9]{64}$/.test(body.sha || "") ? body.sha : "";
  const surface = (forcedSurface || body.surface) === "wall" ? "wall" : "floor";
  const plateTag = surface === "wall" ? "wallplate" : "cleanplate";
  const { bytes, mime, ext } = dataUriToBytes(body.image);

  if (sha) {
    const hit = await getCachedAny(env, [`cache/${sha}_${plateTag}.jpg`, `cache/${sha}_${plateTag}.webp`]);
    if (hit) return json({ status: "completed", cached: true, image: hit }, 200, cors);
  }
  const apiKey = await resolveWsKey(user, env); if (!apiKey) return json({ error: "AI key not configured." }, 401, cors);
  const pubUrl = await uploadWs(bytes, mime, ext, apiKey);
  const cacheKey = sha ? `cache/${sha}_${plateTag}.jpg` : "";
  const prompt = surface === "wall" ? CLEAN_WALL_PROMPT : CLEAN_FLOOR_PROMPT;

  const wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [pubUrl], mode: "fast", output_format: "jpeg", prompt, resolution: "1k" }),
  });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
    await logEvent(env, user, `prep_${surface}_error`, wsData?.message || `HTTP ${wsRes.status}`, ip);
    return json({ error: wsData?.message || `${surface === "wall" ? "Wall" : "Floor"} lighting scan failed.` }, 502, cors);
  }
  await logEvent(env, user, plateTag, sha.slice(0, 12) || "photo", ip);
  await bumpSyncVersion(env, false);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) {
    return json({ status: "completed", cached: false, image: await fetchAndCache(d.outputs[0], env, cacheKey, sha, plateTag, "image/jpeg") }, 200, cors);
  }
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}

async function handleRefineSubmit(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Please sign in first." }, 401, cors);
  const ip = clientIp(req); if (!(await rateLimit(env, `ref:${user.id}`, 8, 60))) return json({ error: "Rate limit reached." }, 429, cors);
  const body = await req.json().catch(() => ({})), { bytes, mime, ext } = dataUriToBytes(body.image);
  const surfaceMode = ["floor", "wall", "both"].includes(body.surface_mode) ? body.surface_mode : "both";
  const eff = mergeDefaults(await getGlobalSettings(env), user), apiKey = await resolveWsKey(user, env);
  if (!apiKey) return json({ error: "AI key not configured." }, 401, cors);
  if (eff.refine_limit > 0 && !(await sbRpc(env, "bhoomi_consume_quota", { p_user_id: user.id, p_field: "refines_used", p_limit: eff.refine_limit }))) {
    return json({ error: `Refine limit reached (${eff.refine_limit}).` }, 403, cors);
  }
  let wsRes, wsData;
  try {
    const pubUrl = await uploadWs(bytes, mime, ext, apiKey);
    wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
      method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ images: [pubUrl], mode: "fast", output_format: "jpeg", prompt: buildRefinePrompt(surfaceMode), resolution: "1k" }),
    });
    wsData = await wsRes.json().catch(() => ({}));
  } catch (err) {
    if (eff.refine_limit > 0) await refundQuota(env, user.id, "refines_used");
    await logEvent(env, user, "refine_error", err.message, ip);
    throw err;
  }
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
    if (eff.refine_limit > 0) await refundQuota(env, user.id, "refines_used");
    await logEvent(env, user, "refine_error", wsData?.message || `HTTP ${wsRes.status}`, ip);
    return json({ error: wsData?.message || "Refine failed." }, 502, cors);
  }
  await logEvent(env, user, "ai_refine", `Refined (${surfaceMode})`, ip);
  await bumpSyncVersion(env, false);
  const d = wsData.data;
  if (d.status === "completed" && d.outputs?.length) return json({ status: "completed", image: await fetchAndCache(d.outputs[0], env, "", "", "refine", "image/jpeg") }, 200, cors);
  return json({ status: d.status || "processing", id: d.id }, 202, cors);
}

async function handleTaskPoll(req, env, cors) {
  const user = await requireUser(req, env); if (!user) return json({ error: "Sign in required." }, 401, cors);
  const u = new URL(req.url), id = (u.searchParams.get("id") || "").trim(), rk = u.searchParams.get("kind");
  const kind = rk === "refine" ? "refine"
    : rk === "cleanplate" ? "cleanplate"
    : rk === "wallplate" ? "wallplate"
    : rk === "wall_mask" ? "wall_mask"
    : "mask";
  const sha = /^[a-f0-9]{64}$/.test(u.searchParams.get("sha") || "") ? u.searchParams.get("sha") : "";
  if (!id || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) return json({ error: "Invalid task ID." }, 400, cors);
  const apiKey = await resolveWsKey(user, env);
  const wsRes = await fetch(`https://api.wavespeed.ai/api/v3/predictions/${encodeURIComponent(id)}/result`, { headers: { Authorization: `Bearer ${apiKey}` } });
  const wsData = await wsRes.json().catch(() => ({}));
  if (!wsRes.ok || wsData.code !== 200 || !wsData.data) return json({ error: wsData?.message || "Poll failed." }, 502, cors);
  const d = wsData.data, status = String(d.status || "").toLowerCase();
  if (status === "completed" && d.outputs?.length) {
    const isMask = kind === "mask" || kind === "wall_mask";
    const ext = isMask ? "png" : "jpg";
    const fallbackMime = isMask ? "image/png" : "image/jpeg";
    const tag = kind === "wall_mask" ? "wall" : (kind === "mask" ? "floor" : kind);
    const cacheKey = sha && kind !== "refine" ? `cache/${sha}_${tag}.${ext}` : "";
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
  const [users, tiles, demos, cache, logs, meta, photoFiles, paints] = await Promise.all([
    sbRest(env, "bhoomi_users?select=photos_used,refines_used,active"),
    sbRest(env, "bhoomi_tiles?select=id,active"), sbRest(env, "bhoomi_demos?select=id,active"),
    sbRest(env, "bhoomi_room_cache?select=size_bytes,hits"), sbRest(env, "bhoomi_usage_logs?select=id&limit=1000"),
    getSyncMeta(env), stList(env, "uploads", 250), getWallPaintsCatalog(env),
  ]);
  const photosCount = photoFiles.filter(f => f?.name?.endsWith(".json")).length;
  return json({
    version: meta.version, users: users.length, active_users: users.filter(u => u.active).length,
    photos_used: users.reduce((a, u) => a + (u.photos_used || 0), 0),
    refines_used: users.reduce((a, u) => a + (u.refines_used || 0), 0),
    tiles: tiles.length, active_tiles: tiles.filter(t => t.active).length,
    wall_paints: (paints || []).length, active_wall_paints: (paints || []).filter(p => p.active !== false).length,
    demos: demos.length, active_demos: demos.filter(d => d.active).length,
    uploaded_photos: photosCount, cache_items: cache.length,
    cache_bytes: cache.reduce((a, c) => a + (c.size_bytes || 0), 0),
    cache_hits: cache.reduce((a, c) => a + (c.hits || 0), 0),
    logs: logs.length, has_global_ws_key: !!(env.WAVESPEED_API_KEY || "").trim(),
  }, 200, cors);
}

async function handleAdminSaveSettings(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const bounds = {
    photo_limit: [0, 100000, 50], refine_limit: [0, 100000, 25], tile_limit: [0, 10000, 10],
    brightness: [-30, 30, -10], clean: [0, 100, 80], feather: [0, 6, 4.0],
    grout_mm: [0, 16, 4.0], shadow: [0, 100, 95], gloss: [0, 100, 54],
  };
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

// Wall Paints CRUD + Seed Luxury Asian Paints
async function handleAdminCreateWallPaint(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  if (!String(b.name || "").trim()) return json({ error: "Paint name is required." }, 400, cors);
  const list = await getWallPaintsCatalog(env);
  const item = normalizePaint(b, null);
  item.sort = b.sort !== undefined ? Number(b.sort) : (list.length + 1);
  list.unshift(item);
  await setSettingKey(env, "wall_paints_catalog", list);
  await logEvent(env, null, "wall_paint_added", `${item.name} (${item.hex})`);
  return json({ paint: item, version: await bumpSyncVersion(env, false) }, 201, cors);
}
async function handleAdminUpdateWallPaint(id, req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const list = await getWallPaintsCatalog(env);
  const idx = list.findIndex(p => p.id === id);
  if (idx < 0) return json({ error: "Paint not found." }, 404, cors);
  list[idx] = normalizePaint(b, list[idx]);
  await setSettingKey(env, "wall_paints_catalog", list);
  await logEvent(env, null, "wall_paint_updated", `${list[idx].name} (${list[idx].hex})`);
  return json({ paint: list[idx], version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminDeleteWallPaint(id, env, cors) {
  const list = await getWallPaintsCatalog(env);
  const next = list.filter(p => p.id !== id);
  await setSettingKey(env, "wall_paints_catalog", next);
  await logEvent(env, null, "wall_paint_deleted", id);
  return json({ ok: true, version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminBulkDeleteWallPaints(req, env, cors) {
  const b = await req.json().catch(() => ({}));
  const ids = new Set(Array.isArray(b.ids) ? b.ids : []);
  if (!ids.size) return json({ error: "No paints selected." }, 400, cors);
  const list = await getWallPaintsCatalog(env);
  const next = list.filter(p => !ids.has(p.id));
  await setSettingKey(env, "wall_paints_catalog", next);
  await logEvent(env, null, "wall_paints_bulk_deleted", `${list.length - next.length} shade(s)`);
  return json({ ok: true, deleted: list.length - next.length, version: await bumpSyncVersion(env, false) }, 200, cors);
}
async function handleAdminSeedLuxuryPaints(env, cors) {
  const list = await getWallPaintsCatalog(env);
  const existingIds = new Set(list.map(p => p.id));
  const added = [];
  for (const p of DEFAULT_WALL_PAINTS) {
    if (!existingIds.has(p.id)) { list.push({ ...p }); added.push(p); }
  }
  await setSettingKey(env, "wall_paints_catalog", list);
  await logEvent(env, null, "luxury_paints_seeded", `${added.length} added`);
  return json({ ok: true, added: added.length, total: list.length, version: await bumpSyncVersion(env, false) }, 200, cors);
}

// Users CRUD + Bulk
async function handleAdminListUsers(env, cors) {
  const [users, maps] = await Promise.all([sbRest(env, "bhoomi_users?order=created_at.desc"), sbRest(env, "bhoomi_user_tiles?select=user_id,tile_id")]);
  const tm = {}; for (const m of maps) (tm[m.user_id] = tm[m.user_id] || []).push(m.tile_id);
  const customCounts = {};
  await Promise.all((users || []).map(async u => {
    const fl = await stList(env, `user_tiles/${u.id}`, 200);
    customCounts[u.id] = fl.filter(f => f?.name?.endsWith(".json")).length;
  }));
  return json({
    users: users.map(u => {
      const def = u.defaults_json || {};
      return {
        id: u.id, name: u.name, phone: u.phone || "", active: !!u.active,
        photo_limit: u.photo_limit, refine_limit: u.refine_limit,
        tile_limit: def.tile_limit !== undefined && def.tile_limit !== null && def.tile_limit !== "" ? Number(def.tile_limit) : null,
        custom_tiles_used: customCounts[u.id] || 0,
        photos_used: u.photos_used, refines_used: u.refines_used,
        has_custom_key: !!u.ws_key_enc, key_last4: u.ws_key_last4 || "",
        defaults: def, all_tiles: !!u.all_tiles, tile_ids: tm[u.id] || [],
        notes: u.notes || "", created_at: u.created_at, last_seen_at: u.last_seen_at,
      };
    }),
  }, 200, cors);
}
async function handleAdminCreateUser(req, env, cors) {
  const b = await req.json().catch(() => ({})), name = String(b.name || "").trim();
  if (!name) return json({ error: "Name is required." }, 400, cors);
  const id = genId("usr"); let enc = null, last4 = null;
  if (b.wavespeed_api_key?.trim()) { const k = b.wavespeed_api_key.trim(); enc = await encryptVault(k, env); last4 = k.slice(-4); }
  const defaults = { ...(b.defaults || {}) };
  if (b.tile_limit === "" || b.tile_limit == null) delete defaults.tile_limit;
  else defaults.tile_limit = Math.max(0, Number(b.tile_limit) || 0);
  await sbRest(env, "bhoomi_users", { method: "POST", body: JSON.stringify({ id, name, phone: normalizePhone(b.phone) || null, active: b.active !== false, photo_limit: b.photo_limit === "" || b.photo_limit == null ? null : Math.max(0, Number(b.photo_limit) || 0), refine_limit: b.refine_limit === "" || b.refine_limit == null ? null : Math.max(0, Number(b.refine_limit) || 0), ws_key_enc: enc, ws_key_last4: last4, defaults_json: defaults, all_tiles: b.all_tiles !== false, notes: String(b.notes || "").slice(0, 300), created_at: Date.now() }) });
  if (Array.isArray(b.tile_ids) && b.tile_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.tile_ids.map(tid => ({ user_id: id, tile_id: tid }))) });
  await logEvent(env, { id, name }, "user_created", name);
  return json({ id, version: await bumpSyncVersion(env, false) }, 201, cors);
}
async function handleAdminUpdateUser(id, req, env, cors) {
  const cur = (await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}&limit=1`))?.[0]; if (!cur) return json({ error: "User not found." }, 404, cors);
  const b = await req.json().catch(() => ({})); let enc = cur.ws_key_enc, last4 = cur.ws_key_last4;
  if (b.clear_api_key) { enc = null; last4 = null; } else if (b.wavespeed_api_key?.trim()) { const k = b.wavespeed_api_key.trim(); enc = await encryptVault(k, env); last4 = k.slice(-4); }
  const nextDefaults = b.defaults !== undefined ? { ...(b.defaults || {}) } : { ...(cur.defaults_json || {}) };
  if (b.tile_limit !== undefined) {
    if (b.tile_limit === "" || b.tile_limit == null) delete nextDefaults.tile_limit;
    else nextDefaults.tile_limit = Math.max(0, Number(b.tile_limit) || 0);
  }
  await sbRest(env, `bhoomi_users?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name: b.name !== undefined ? String(b.name).trim() : cur.name, phone: b.phone !== undefined ? (normalizePhone(b.phone) || null) : cur.phone, active: b.active !== undefined ? !!b.active : cur.active, photo_limit: b.photo_limit === undefined ? cur.photo_limit : (b.photo_limit === "" || b.photo_limit == null ? null : Math.max(0, Number(b.photo_limit) || 0)), refine_limit: b.refine_limit === undefined ? cur.refine_limit : (b.refine_limit === "" || b.refine_limit == null ? null : Math.max(0, Number(b.refine_limit) || 0)), ws_key_enc: enc, ws_key_last4: last4, defaults_json: nextDefaults, all_tiles: b.all_tiles !== undefined ? !!b.all_tiles : cur.all_tiles, notes: b.notes !== undefined ? String(b.notes || "").slice(0, 300) : cur.notes }) });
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

// Tiles CRUD + Bulk (with surface_type, pcs_per_box, coverage_sqft_box in tile_meta_map)
async function handleAdminListTiles(env, cors) {
  const [tiles, maps, metaMap] = await Promise.all([
    sbRest(env, "bhoomi_tiles?order=created_at.desc"),
    sbRest(env, "bhoomi_user_tiles?select=user_id,tile_id"),
    getTileMetaMap(env),
  ]);
  const um = {}; for (const m of maps) (um[m.tile_id] = um[m.tile_id] || []).push(m.user_id);
  return json({
    tiles: tiles.map(t => {
      const ft = classifyFinish(t.finish, t.gloss);
      const ex = metaMap[t.id] || {};
      return {
        ...t, finish_type: ft, gloss: normalizeGlossForFinish(ft, t.gloss),
        surface_type: normalizeSurfaceType(ex.surface_type),
        pcs_per_box: ex.pcs_per_box ? Number(ex.pcs_per_box) : null,
        coverage_sqft_box: ex.coverage_sqft_box ? Number(ex.coverage_sqft_box) : null,
        user_ids: um[t.id] || [],
      };
    }),
  }, 200, cors);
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
  await saveTileMetaEntry(env, id, {
    surface_type: normalizeSurfaceType(b.surface_type),
    pcs_per_box: b.pcs_per_box ? clampNum(b.pcs_per_box, 1, 200, 4) : null,
    coverage_sqft_box: b.coverage_sqft_box ? clampNum(b.coverage_sqft_box, 0.5, 250, 16) : null,
  });
  if (Array.isArray(b.user_ids) && b.user_ids.length) await sbRest(env, "bhoomi_user_tiles?on_conflict=user_id,tile_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(b.user_ids.map(uid => ({ user_id: uid, tile_id: id }))) });
  await logEvent(env, null, "tile_added", `${name} (${finishLabel}, ${normalizeSurfaceType(b.surface_type)})`);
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
  if (b.surface_type !== undefined || b.pcs_per_box !== undefined || b.coverage_sqft_box !== undefined) {
    await saveTileMetaEntry(env, id, {
      ...(b.surface_type !== undefined ? { surface_type: normalizeSurfaceType(b.surface_type) } : {}),
      ...(b.pcs_per_box !== undefined ? { pcs_per_box: b.pcs_per_box ? clampNum(b.pcs_per_box, 1, 200, 4) : null } : {}),
      ...(b.coverage_sqft_box !== undefined ? { coverage_sqft_box: b.coverage_sqft_box ? clampNum(b.coverage_sqft_box, 0.5, 250, 16) : null } : {}),
    });
  }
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
  await saveTileMetaEntry(env, id, null).catch(() => {});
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
  const map = await getTileMetaMap(env); for (const id of ids) delete map[id];
  await setSettingKey(env, "tile_meta_map", map).catch(() => {});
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
  const [users, tiles, paints, demos, cache, logs, settings] = await Promise.all([
    sbRest(env, "bhoomi_users?select=id,name,phone,active,photo_limit,refine_limit,photos_used,refines_used,ws_key_last4,all_tiles,notes,created_at,last_seen_at&order=created_at.desc"),
    sbRest(env, "bhoomi_tiles?select=id,name,cat,finish,w_mm,h_mm,gloss,grout_color,is_global,active,created_at&order=created_at.desc"),
    getWallPaintsCatalog(env),
    sbRest(env, "bhoomi_demos?select=id,name,type_label,span_w_ft,span_h_ft,active,created_at&order=created_at.desc"),
    sbRest(env, "bhoomi_room_cache?order=last_hit_at.desc"),
    sbRest(env, "bhoomi_usage_logs?order=id.desc&limit=500"),
    getGlobalSettings(env),
  ]);
  return json({ exported_at: new Date().toISOString(), settings, users, tiles, wall_paints: paints, demos, cache, logs }, 200, cors);
}

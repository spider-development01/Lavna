const BUCKET = "bhoomi-media";
// Only catalog assets (tiles & demo rooms) may be served via /media/.
// Private customer uploads (uploads/*), AI cache (cache/*), and saved projects (projects/*) are blocked.
const PUBLIC_PREFIXES = ["tiles/", "demos/"];

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  let key = "";
  try {
    key = decodeURIComponent(url.pathname.slice("/media/".length));
  } catch (_) {
    return new Response("Bad key", { status: 400 });
  }

  if (!key || key.includes("..") || key.includes("\\") || key.startsWith("/") || key.endsWith(".json")) {
    return new Response("Bad key", { status: 400 });
  }
  if (!PUBLIC_PREFIXES.some(prefix => key.startsWith(prefix))) {
    return new Response("Forbidden", { status: 403 });
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return new Response("Missing server configuration", { status: 500 });
  }

  const base = env.SUPABASE_URL.replace(/\/+$/, "");
  const r = await fetch(`${base}/storage/v1/object/${BUCKET}/${key}`, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
  });
  if (!r.ok) return new Response("Not found", { status: 404 });

  const headers = new Headers();
  headers.set("Content-Type", r.headers.get("Content-Type") || "image/webp");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(r.body, { headers });
}

const BUCKET = "bhoomi-media";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const key = decodeURIComponent(url.pathname.slice("/media/".length));
  if (!key || key.includes("..") || key.startsWith("/")) {
    return new Response("Bad key", { status: 400 });
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return new Response("Missing Supabase secrets", { status: 500 });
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
  return new Response(r.body, { headers });
}

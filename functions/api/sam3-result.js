export async function onRequestGet(context) {
  const { request, env } = context;
  const cors = { "Content-Type": "application/json", "Cache-Control": "no-store" };

  try {
    const url = new URL(request.url);
    const id = (url.searchParams.get("id") || "").trim();
    const rawKind = url.searchParams.get("kind");
    const kind = rawKind === "refine" ? "refine" : (rawKind === "cleanplate" ? "cleanplate" : "mask");
    const sha = /^[a-f0-9]{64}$/.test(url.searchParams.get("sha") || "") ? url.searchParams.get("sha") : "";

    if (!id || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) {
      return new Response(JSON.stringify({ error: "Invalid task ID." }), { status: 400, headers: cors });
    }

    const apiKey = (env.WAVESPEED_API_KEY || "").trim();
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "THARAI AI key is not configured." }), { status: 401, headers: cors });
    }

    const wsRes = await fetch(`https://api.wavespeed.ai/api/v3/predictions/${encodeURIComponent(id)}/result`, {
      headers: { "Authorization": `Bearer ${apiKey}` },
    });
    const wsData = await wsRes.json();
    if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
      return new Response(
        JSON.stringify({ error: wsData.message || "AI check failed." }),
        { status: wsRes.status >= 400 ? wsRes.status : 502, headers: cors }
      );
    }

    const d = wsData.data;
    const status = String(d.status || "").toLowerCase();
    if (status === "completed" && d.outputs && d.outputs.length > 0) {
      const item = d.outputs[0];
      const fallbackMime = kind === "mask" ? "image/png" : "image/jpeg";
      const cacheKey = kind === "cleanplate" ? `${sha}_cleanplate.jpg` : (kind === "mask" ? `${sha}_floor.png` : null);
      let outUri;

      if (typeof item === "string" && (item.startsWith("http://") || item.startsWith("https://"))) {
        const r = await fetch(item);
        const ab = await r.arrayBuffer();
        const ct = (r.headers.get("Content-Type") || fallbackMime).split(";")[0].trim();
        if (cacheKey && env.LAVNA_CACHE && sha) await env.LAVNA_CACHE.put(cacheKey, ab);
        outUri = `data:${ct};base64,` + arrayBufferToBase64(ab);
      } else {
        outUri = item.startsWith("data:") ? item : (`data:${fallbackMime};base64,` + item);
        if (cacheKey && env.LAVNA_CACHE && sha) {
          const bin = atob(outUri.split(",", 2)[1]);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          await env.LAVNA_CACHE.put(cacheKey, arr.buffer);
        }
      }
      return new Response(JSON.stringify({ status: "completed", mask: outUri }), { status: 200, headers: cors });
    }

    return new Response(JSON.stringify({ status, error: d.error || null }), { status: 200, headers: cors });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message || "Poll error" }), { status: 500, headers: cors });
  }
}

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const cors = { "Content-Type": "application/json", "Cache-Control": "no-store" };

  try {
    // Optional showroom access PIN check (only active if you set LAVNA_ACCESS_PIN in Cloudflare)
    if (env.LAVNA_ACCESS_PIN) {
      const pin = request.headers.get("X-Lavna-Pin") || "";
      if (pin !== env.LAVNA_ACCESS_PIN) {
        return new Response(JSON.stringify({ error: "Invalid showroom PIN (set it under API button)." }), { status: 401, headers: cors });
      }
    }

    const body = await request.json();
    const image = body?.image || "";
    const prompt = body?.prompt === "wall" ? "wall" : "floor";
    const sha = /^[a-f0-9]{64}$/.test(body?.sha || "") ? body.sha : "";

    if (!image.startsWith("data:image/")) {
      return new Response(JSON.stringify({ error: "Invalid image payload." }), { status: 400, headers: cors });
    }

    // 1) Check optional R2 global cache first (₹0, ~40ms across all devices!)
    if (env.LAVNA_CACHE && sha) {
      const obj = await env.LAVNA_CACHE.get(`${sha}_${prompt}.png`);
      if (obj) {
        const ab = await obj.arrayBuffer();
        return new Response(
          JSON.stringify({ status: "completed", cached: true, mask: "data:image/png;base64," + arrayBufferToBase64(ab) }),
          { status: 200, headers: cors }
        );
      }
    }

    const apiKey = (env.WAVESPEED_API_KEY || request.headers.get("X-WaveSpeed-Key") || "").trim();
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "WAVESPEED_API_KEY secret is not configured in Cloudflare Pages." }),
        { status: 401, headers: cors }
      );
    }

    // 2) Submit ONCE (enable_sync_mode=false prevents proxy timeouts; browser polls /api/sam3-result)
    const wsRes = await fetch("https://api.wavespeed.ai/api/v3/wavespeed-ai/sam3-image", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        image,
        prompt,
        apply_mask: false,
        output_format: "png",
        enable_sync_mode: false,
        enable_base64_output: true,
      }),
    });

    const wsData = await wsRes.json();
    if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
      return new Response(
        JSON.stringify({ error: wsData.message || `WaveSpeed submit failed (${wsRes.status})` }),
        { status: wsRes.status >= 400 ? wsRes.status : 502, headers: cors }
      );
    }

    const d = wsData.data;
    if (d.status === "completed" && d.outputs && d.outputs.length > 0) {
      const mask = await normalizeOutputToDataUri(d.outputs[0], env, sha, prompt);
      return new Response(JSON.stringify({ status: "completed", cached: false, mask }), { status: 200, headers: cors });
    }

    return new Response(JSON.stringify({ status: d.status || "processing", id: d.id }), { status: 202, headers: cors });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message || "Proxy error" }), { status: 500, headers: cors });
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

async function normalizeOutputToDataUri(item, env, sha, prompt) {
  let uri = item;
  if (typeof item === "string" && (item.startsWith("http://") || item.startsWith("https://"))) {
    const r = await fetch(item);
    const ab = await r.arrayBuffer();
    if (env.LAVNA_CACHE && sha) await env.LAVNA_CACHE.put(`${sha}_${prompt}.png`, ab);
    return "data:image/png;base64," + arrayBufferToBase64(ab);
  }
  if (typeof item === "string" && !item.startsWith("data:")) {
    uri = "data:image/png;base64," + item;
  }
  if (env.LAVNA_CACHE && sha && typeof uri === "string" && uri.includes(",")) {
    const bin = atob(uri.split(",", 2)[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    await env.LAVNA_CACHE.put(`${sha}_${prompt}.png`, arr.buffer);
  }
  return uri;
}

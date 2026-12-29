export async function onRequestGet(context) {
  const { request, env } = context;
  const cors = { "Content-Type": "application/json", "Cache-Control": "no-store" };

  try {
    if (env.LAVNA_ACCESS_PIN) {
      const pin = request.headers.get("X-Lavna-Pin") || "";
      if (pin !== env.LAVNA_ACCESS_PIN) {
        return new Response(JSON.stringify({ error: "Invalid showroom PIN." }), { status: 401, headers: cors });
      }
    }

    const url = new URL(request.url);
    const id = (url.searchParams.get("id") || "").trim();
    const prompt = url.searchParams.get("prompt") === "wall" ? "wall" : "floor";
    const sha = /^[a-f0-9]{64}$/.test(url.searchParams.get("sha") || "") ? url.searchParams.get("sha") : "";

    if (!id || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) {
      return new Response(JSON.stringify({ error: "Invalid task ID." }), { status: 400, headers: cors });
    }

    const apiKey = (env.WAVESPEED_API_KEY || request.headers.get("X-WaveSpeed-Key") || "").trim();
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "WAVESPEED_API_KEY not set." }), { status: 401, headers: cors });
    }

    const wsRes = await fetch(`https://api.wavespeed.ai/api/v3/predictions/${encodeURIComponent(id)}/result`, {
      headers: { "Authorization": `Bearer ${apiKey}` },
    });
    const wsData = await wsRes.json();
    if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
      return new Response(
        JSON.stringify({ error: wsData.message || `WaveSpeed poll failed (${wsRes.status})` }),
        { status: wsRes.status >= 400 ? wsRes.status : 502, headers: cors }
      );
    }

    const d = wsData.data;
    const status = String(d.status || "").toLowerCase();
    if (status === "completed" && d.outputs && d.outputs.length > 0) {
      let item = d.outputs[0];
      let mask;
      if (typeof item === "string" && (item.startsWith("http://") || item.startsWith("https://"))) {
        const r = await fetch(item);
        const ab = await r.arrayBuffer();
        if (env.LAVNA_CACHE && sha) await env.LAVNA_CACHE.put(`${sha}_${prompt}.png`, ab);
        mask = "data:image/png;base64," + arrayBufferToBase64(ab);
      } else {
        mask = item.startsWith("data:") ? item : ("data:image/png;base64," + item);
        if (env.LAVNA_CACHE && sha) {
          const bin = atob(mask.split(",", 2)[1]);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          await env.LAVNA_CACHE.put(`${sha}_${prompt}.png`, arr.buffer);
        }
      }
      return new Response(JSON.stringify({ status: "completed", mask }), { status: 200, headers: cors });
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

*(Note: I cannot execute browser tests in this environment, so every GLSL shader line, typed-array index, Cloudflare Function export, and pointer event was manually checked. If anything tweaks slightly on your real photo or phone, paste a screenshot or DevTools console message and I'll patch that exact line!)*

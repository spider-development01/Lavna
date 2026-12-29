// Option 2 Upload Pre-Pass: FLUX 3.1 Fast Edit -> Clean Matte-White Floor (Shadow/Lighting Plate)
const CLEAN_FLOOR_PROMPT =
  "Replace ONLY the visible floor surface with a completely smooth, seamless, matte off-white (#F2F2F2) poured floor with zero grout lines, zero cracks, zero veins, and zero stains. Keep all furniture, legs, walls, baseboards, rugs, doors, objects, camera angle, natural window sunlight, and realistic soft cast shadows falling on the floor in exact pixel alignment. Do not crop, zoom, shift, or regenerate the background.";

export async function onRequestPost(context) {
  const { request, env } = context;
  const cors = { "Content-Type": "application/json", "Cache-Control": "no-store" };

  try {
    const body = await request.json();
    const image = body?.image || "";
    const sha = /^[a-f0-9]{64}$/.test(body?.sha || "") ? body.sha : "";

    if (!image.startsWith("data:image/")) {
      return new Response(JSON.stringify({ error: "Invalid image payload." }), { status: 400, headers: cors });
    }

    // Check optional R2 cache first (instant & free on repeat rooms)
    if (env.LAVNA_CACHE && sha) {
      const obj = await env.LAVNA_CACHE.get(`${sha}_cleanplate.jpg`);
      if (obj) {
        const ab = await obj.arrayBuffer();
        return new Response(
          JSON.stringify({ status: "completed", cached: true, image: "data:image/jpeg;base64," + arrayBufferToBase64(ab) }),
          { status: 200, headers: cors }
        );
      }
    }

    const apiKey = (env.WAVESPEED_API_KEY || "").trim();
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "THARAI AI key is not configured on the server." }), { status: 401, headers: cors });
    }

    // 1) Upload room image once to get a public HTTPS URL
    const [meta, b64] = image.split(",", 2);
    const mimeMatch = /data:([^;]+);/.exec(meta);
    const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
    const ext = mime.includes("png") ? "png" : "jpg";
    const binStr = atob(b64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

    const form = new FormData();
    form.append("file", new Blob([bytes], { type: mime }), `tharai-prep.${ext}`);

    const upRes = await fetch("https://api.wavespeed.ai/api/v3/media/upload/binary", {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}` },
      body: form,
    });
    const upData = await upRes.json();
    const publicUrl = upData?.data?.download_url || "";
    if (!upRes.ok || !publicUrl) {
      return new Response(
        JSON.stringify({ error: upData?.message || "Failed to upload room image." }),
        { status: upRes.status >= 400 ? upRes.status : 502, headers: cors }
      );
    }

    // 2) Submit ONCE to FLUX 3.1 Image Edit (fast, 1k, jpeg) — do not auto-retry to prevent double billing
    const wsRes = await fetch("https://api.wavespeed.ai/api/v3/black-forest-labs/flux-3.1-image/edit", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        images: [publicUrl],
        mode: "fast",
        output_format: "jpeg",
        prompt: CLEAN_FLOOR_PROMPT,
        resolution: "1k",
      }),
    });

    const wsData = await wsRes.json();
    if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
      return new Response(
        JSON.stringify({ error: wsData?.message || "Floor prep failed." }),
        { status: wsRes.status >= 400 ? wsRes.status : 502, headers: cors }
      );
    }

    const d = wsData.data;
    if (d.status === "completed" && d.outputs && d.outputs.length > 0) {
      const r = await fetch(d.outputs[0]);
      const ab = await r.arrayBuffer();
      if (env.LAVNA_CACHE && sha) await env.LAVNA_CACHE.put(`${sha}_cleanplate.jpg`, ab);
      return new Response(
        JSON.stringify({ status: "completed", cached: false, image: "data:image/jpeg;base64," + arrayBufferToBase64(ab) }),
        { status: 200, headers: cors }
      );
    }

    return new Response(JSON.stringify({ status: d.status || "processing", id: d.id }), { status: 202, headers: cors });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message || "Prep proxy error" }), { status: 500, headers: cors });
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

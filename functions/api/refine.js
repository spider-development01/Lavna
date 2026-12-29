const REFINE_PROMPT =
  "Enhance the photographic realism of the floor tiles in this interior room photo without altering the room layout, furniture, walls, decor, or camera angle. Keep the exact tile design, pattern, color, size, scale, perspective, and grout line positions unchanged. Only refine the lighting, natural ambient shadows, and surface reflections so the floor blends seamlessly with the room: add soft realistic contact shadows under all furniture legs, rugs, baseboards, and cabinets, match the room's natural window light and color temperature across the tile surface, add subtle realistic reflections where light hits glossy areas, and gently clean up any artificial or jagged mask edges along the walls and furniture. Keep the final image sharp, natural, and true to the original photograph.";

export async function onRequestPost(context) {
  const { request, env } = context;
  const cors = { "Content-Type": "application/json", "Cache-Control": "no-store" };

  try {
    const apiKey = (env.WAVESPEED_API_KEY || "").trim();
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "THARAI AI key is not configured on the server." }), { status: 401, headers: cors });
    }

    const body = await request.json();
    const image = body?.image || "";
    if (!image.startsWith("data:image/")) {
      return new Response(JSON.stringify({ error: "Invalid image payload." }), { status: 400, headers: cors });
    }

    // 1) Upload rendered simulation image to WaveSpeed media CDN to obtain a public HTTPS URL
    const [meta, b64] = image.split(",", 2);
    const mimeMatch = /data:([^;]+);/.exec(meta);
    const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
    const ext = mime.includes("png") ? "png" : (mime.includes("webp") ? "webp" : "jpg");
    const binStr = atob(b64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

    const form = new FormData();
    form.append("file", new Blob([bytes], { type: mime }), `tharai-room.${ext}`);

    const upRes = await fetch("https://api.wavespeed.ai/api/v3/media/upload/binary", {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}` },
      body: form,
    });
    const upData = await upRes.json();
    const publicUrl = upData?.data?.download_url || "";
    if (!upRes.ok || !publicUrl) {
      return new Response(
        JSON.stringify({ error: upData?.message || "Failed to upload room image for AI refinement." }),
        { status: upRes.status >= 400 ? upRes.status : 502, headers: cors }
      );
    }

    // 2) Submit to openai/gpt-image-2.5-flare/edit with the exact requested parameters
    const wsRes = await fetch("https://api.wavespeed.ai/api/v3/openai/gpt-image-2.5-flare/edit", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        background: "opaque",
        images: [publicUrl],
        output_format: "webp",
        prompt: REFINE_PROMPT,
        quality: "low",
        resolution: "1k",
      }),
    });

    const wsData = await wsRes.json();
    if (!wsRes.ok || wsData.code !== 200 || !wsData.data) {
      return new Response(
        JSON.stringify({ error: wsData?.message || "AI refinement submit failed." }),
        { status: wsRes.status >= 400 ? wsRes.status : 502, headers: cors }
      );
    }

    const d = wsData.data;
    if (d.status === "completed" && d.outputs && d.outputs.length > 0) {
      const r = await fetch(d.outputs[0]);
      const ab = await r.arrayBuffer();
      const ct = (r.headers.get("Content-Type") || "image/webp").split(";")[0].trim();
      return new Response(
        JSON.stringify({ status: "completed", image: `data:${ct};base64,` + arrayBufferToBase64(ab) }),
        { status: 200, headers: cors }
      );
    }

    return new Response(JSON.stringify({ status: d.status || "processing", id: d.id }), { status: 202, headers: cors });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message || "Refine proxy error" }), { status: 500, headers: cors });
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

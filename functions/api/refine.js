const REFINE_PROMPT = `Refine the photograph with a subtle, premium architectural photography finish. The previous result achieved a good polished floor appearance, so retain that overall direction while correcting harshness and preserving the original tile artwork.

CRITICAL: DO NOT REGENERATE THE FLOOR DESIGN.

TILE PATTERN LOCK:
The original marble veining is an existing physical design and must remain completely unchanged.

Preserve the exact original grey veins, including every irregular curve, branch, fine line, faded section, dark section and natural imperfection.

Do not invent additional veins.
Do not remove existing veins.
Do not extend, shorten, relocate or reshape any vein.
Do not increase vein thickness.
Do not create new marble patterns.
Do not reinterpret the marble texture.

Treat the original marble pattern as a fixed photographic texture that must be retained, not recreated.

LIGHTING CORRECTION:

The previous result was slightly too harsh. Refine it with softer, more sophisticated lighting.

- Reduce excessive contrast and harsh highlights.
- Eliminate reddish, pinkish or orange colour casts.
- Maintain a clean, neutral white balance with the original subtle warm-neutral character.
- Use soft, diffused natural illumination.
- Create gentle gradients of light rather than dramatic bright and dark patches.
- Avoid hard-edged shadows and aggressive ambient occlusion.
- Retain natural shadow depth beneath the sink pedestal and existing objects.
- Keep the floor luminous without making it overexposed.

POLISHED FLOOR FINISH:

Retain a beautiful premium polished porcelain appearance.

Use elegant, restrained glossy reflections with soft edges and realistic falloff.

Reflections should enhance the existing floor rather than obscure its marble details.

Maintain the original tile colour, grout lines, dimensions, perspective and surface pattern exactly.

BACKGROUND PRESERVATION:

Keep the entire background faithful to the original photograph.

Do not alter the colour, brightness, contrast, texture or geometry of the sink, cabinet, doors, walls, faucet, soap, plumbing, hanging fabric or doorway.

Do not introduce artificial sharpening, smoothing or reconstruction.

FINAL AESTHETIC:

Beautiful, premium, naturally illuminated marble flooring with refined gloss, soft architectural lighting, realistic contact shadows and excellent photographic depth.

The final photograph should look professionally photographed, elegant and expensive, but completely natural.

PRIORITY ORDER:
1. Exact preservation of original marble veins.
2. Preservation of original tile colour.
3. Preservation of original background.
4. Soft, realistic lighting.
5. Beautiful polished reflections.

Never sacrifice original image details for aesthetic enhancement.`;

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

    const [meta, b64] = image.split(",", 2);
    const mimeMatch = /data:([^;]+);/.exec(meta);
    const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
    const ext = mime.includes("png") ? "png" : "jpg";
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
        prompt: REFINE_PROMPT,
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
      const ct = (r.headers.get("Content-Type") || "image/jpeg").split(";")[0].trim();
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

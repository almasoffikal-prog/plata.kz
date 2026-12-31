function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, max-age=60" }
  });
}

export async function onRequestGet({ request, env }) {
  if (!env.MOBILEAPI_KEY) return json({ error: "MOBILEAPI_KEY Cloudflare Secret орнатылмаған." }, 503);

  const url = new URL(request.url);
  const name = (url.searchParams.get("name") || "").trim().slice(0, 80);
  if (name.length < 2) return json({ results: [] });

  let upstream;
  try {
    upstream = await fetch("https://api.mobileapi.dev/devices/search/?name=" + encodeURIComponent(name) + "&limit=8", {
      headers: { "Authorization": "Token " + env.MOBILEAPI_KEY, "Accept": "application/json" }
    });
  } catch {
    return json({ error: "Телефондар базасына қосылу мүмкін болмады." }, 502);
  }

  if (upstream.status === 401 || upstream.status === 403) return json({ error: "MobileAPI кілті жарамсыз." }, 502);
  if (upstream.status === 429) return json({ error: "API сұраныс лимиті аяқталды." }, 429);
  if (!upstream.ok) return json({ error: "MobileAPI қатесі: HTTP " + upstream.status }, 502);

  let data;
  try { data = await upstream.json(); } catch { return json({ error: "API жауабы оқылмады." }, 502); }

  const items = Array.isArray(data) ? data : (Array.isArray(data.devices) ? data.devices : (Array.isArray(data.results) ? data.results : []));
  const results = items.filter((d) => d && (!d.device_type || d.device_type === "phone")).slice(0, 8).map((d) => {
    let image = "";
    const b64 = d.main_image_b64 || d.image_b64 || "";
    if (typeof b64 === "string" && b64.length > 20) {
      image = b64.startsWith("data:image/") ? b64 : "data:image/jpeg;base64," + b64;
    } else if (typeof d.image_url === "string" && /^https:\/\//i.test(d.image_url)) {
      image = d.image_url;
    }
    return { id: d.id, name: String(d.name || d.full_name || ""), image };
  }).filter((d) => d.name);

  return json({ results });
}

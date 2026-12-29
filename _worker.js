const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function photoExt(type) {
  return type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
}
function validId(id) {
  return /^[0-9a-f-]{36}$/i.test(id);
}


function createShortLink(id) {
  const hex = id.replace(/-/g, "");
  const bytes = new Uint8Array(hex.match(/.{2}/g).map(part => parseInt(part, 16)));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function createShortCode() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const random = crypto.getRandomValues(new Uint8Array(6));
  let code = "";
  for (const byte of random) code += alphabet[byte & 63];
  return code;
}

async function createFreshShortLink(id, env) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const random = crypto.getRandomValues(new Uint8Array(6));
  let code = "";
  for (const byte of random) code += alphabet[byte & 63];
  const key = "short/" + code + ".json";
  // 6 таңбалы кездейсоқ кодтың соқтығысу ықтималдығы өте төмен;
  // артық R2 GET сұрауын жасамай, бірден сақтаймыз.
  await env.PHONECHECK_R2.put(key, JSON.stringify({ id }), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  return code;
}

async function resolveShortLink(code, env) {
  if (/^[A-Za-z0-9_-]{22}$/.test(code)) {
    try {
      const binary = atob(code.replaceAll("-", "+").replaceAll("_", "/") + "==");
      if (binary.length !== 16) return null;
      const hex = Array.from(binary, ch => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("");
      const id = hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
      return validId(id) ? id : null;
    } catch { return null; }
  }
  if (/^[A-Za-z0-9_-]{6,8}$/.test(code)) {
    const object = await env.PHONECHECK_R2.get("short/" + code + ".json");
    if (!object) return null;
    const value = await object.json();
    return validId(value.id) ? value.id : null;
  }
  return null;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}

async function offerPreview(request, code, id, env) {
  const object = await env.PHONECHECK_R2.get("offers/" + id + "/offer.json");
  if (!object) return new Response("Өтінім табылмады.", { status: 404 });
  const offer = await object.json();
  const origin = new URL(request.url).origin;
  const title = "Жаңа клиент";
  const priceText = Number(offer.price) > 0 ? Number(offer.price).toLocaleString("kk-KZ") + " ₸" : "Баға тексеруден кейін";
  const description = [offer.model, offer.memory, priceText].filter(Boolean).join(" · ");
  const canonical = origin + "/o/" + code;
  const image = origin + "/preview.png?v=20261229-" + encodeURIComponent(code);
  const html = `<!doctype html><html lang="kk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta property="og:type" content="website">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(canonical)}">
<meta property="og:image" content="${escapeHtml(image)}">
<meta property="og:image:width" content="300"><meta property="og:image:height" content="300">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${escapeHtml(image)}">
</head><body><p>${escapeHtml(title)}</p><p>${escapeHtml(description)}</p></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

async function servePreviewImage() {
  const url = "https://raw.githubusercontent.com/almasoffikal-prog/plata.kz/main/new-client-preview.png.b64";
  const response = await fetch(url);
  if (!response.ok) return new Response("Preview image unavailable", { status: 503 });
  const encoded = (await response.text()).trim();
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Response(bytes, { headers: {
    "Content-Type": "image/png",
    "Content-Length": String(bytes.length),
    "Cache-Control": "public, max-age=86400, immutable",
    "X-Content-Type-Options": "nosniff"
  }});
}

async function createOffer(request, env) {
  if (!env.PHONECHECK_R2) return json({ error: "R2 қоймасы қосылмаған." }, 503);
  let form;
  try { form = await request.formData(); }
  catch { return json({ error: "Форма деректерін оқу мүмкін болмады." }, 400); }

  const model = String(form.get("model") || "").trim().slice(0, 80);
  const memory = String(form.get("memory") || "").trim().slice(0, 40);
  const address = String(form.get("address") || "").trim().slice(0, 160);
  const notes = String(form.get("notes") || "").trim().slice(0, 500);
  const price = Number(form.get("price"));
  const latitude = Number(form.get("latitude"));
  const longitude = Number(form.get("longitude"));
  const hasLocation = form.get("latitude") !== null && form.get("longitude") !== null && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const photos = [form.get("photo1"), form.get("photo2")];

  if (!model || !memory || !Number.isSafeInteger(price) || price < 0)
    return json({ error: "Телефон моделі, жады және дұрыс баға міндетті." }, 400);
  for (const photo of photos) {
    if (!photo || typeof photo.arrayBuffer !== "function" || photo.size < 1)
      return json({ error: "Телефонның екі фотосын да таңдаңыз." }, 400);
    if (photo.size > MAX_PHOTO_BYTES) return json({ error: "Әр фото 8 МБ-тан аспауы керек." }, 413);
    if (!IMAGE_TYPES.has(photo.type)) return json({ error: "Фото JPG, PNG немесе WEBP болуы керек." }, 415);
  }

  const id = crypto.randomUUID();
  const keys = photos.map((photo, i) => "offers/" + id + "/photo" + (i + 1) + "." + photoExt(photo.type));
  const shortId = createShortCode();
  const offerUrl = new URL("/o/" + shortId, new URL(request.url).origin).toString();
  const whatsappMessage = "Сәлеметсіз бе! Телефонымды сатуға өтінім қалдырдым. Телефонның мәліметтері мен фотолары мына сілтемеде:\n" + offerUrl + "\n\n⚠️ Маңызды: өтінім сілтемесін өшірмеңіз. Маман телефон мәліметтері мен фотоларын осы сілтеме арқылы көреді.";
  const whatsappUrl = "https://wa.me/77055406412?text=" + encodeURIComponent(whatsappMessage);
  const offer = {
    id, model, memory, price, address, notes,
    latitude: hasLocation ? latitude : null,
    longitude: hasLocation ? longitude : null,
    photos: keys, createdAt: new Date().toISOString(),
    answer: null, offerUrl, whatsappUrl
  };
  try {
    // Фото, өтінім және қысқа сілтеме бір уақытта сақталады.
    await Promise.all([
      ...photos.map((photo, i) => env.PHONECHECK_R2.put(keys[i], photo, {
        httpMetadata: { contentType: photo.type, cacheControl: "private, max-age=300" }
      })),
      env.PHONECHECK_R2.put("offers/" + id + "/offer.json", JSON.stringify(offer), {
        httpMetadata: { contentType: "application/json; charset=utf-8" }
      }),
      env.PHONECHECK_R2.put("short/" + shortId + ".json", JSON.stringify({ id }), {
        httpMetadata: { contentType: "application/json; charset=utf-8" }
      })
    ]);
    return json({ id, shortId, url: "/o/" + shortId, whatsappUrl });
  } catch {
    await Promise.all([...keys.map(key => env.PHONECHECK_R2.delete(key).catch(() => {})),
      env.PHONECHECK_R2.delete("offers/" + id + "/offer.json").catch(() => {}),
      env.PHONECHECK_R2.delete("short/" + shortId + ".json").catch(() => {})]);
    return json({ error: "Сметаны сақтау кезінде сервер қатесі шықты." }, 500);
  }
}

async function getOffer(id, env) {
  if (!validId(id)) return json({ error: "Сілтеме дұрыс емес." }, 400);
  const object = await env.PHONECHECK_R2.get("offers/" + id + "/offer.json");
  if (!object) return json({ error: "Смета табылмады немесе сілтеме жарамсыз." }, 404);
  const offer = await object.json();
  return json({ id: offer.id, model: offer.model, memory: offer.memory, price: offer.price, address: offer.address, notes: offer.notes, latitude: Number.isFinite(offer.latitude) ? offer.latitude : null, longitude: Number.isFinite(offer.longitude) ? offer.longitude : null, locationUrl: Number.isFinite(offer.latitude) && Number.isFinite(offer.longitude) ? "https://www.google.com/maps?q=" + offer.latitude + "," + offer.longitude : null, createdAt: offer.createdAt });
}

async function getPhoto(id, num, env) {
  if (!validId(id) || !["1", "2"].includes(num)) return new Response("Not found", { status: 404 });
  const meta = await env.PHONECHECK_R2.get("offers/" + id + "/offer.json");
  if (!meta) return new Response("Not found", { status: 404 });
  const offer = await meta.json();
  const key = offer.photos && offer.photos[Number(num) - 1];
  if (!key) return new Response("Not found", { status: 404 });
  const object = await env.PHONECHECK_R2.get(key);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Cache-Control", "private, max-age=300");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(object.body, { headers });
}

async function saveAnswer(request, id, env) {
  if (!validId(id)) return json({ error: "Сілтеме дұрыс емес." }, 400);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Жауапты оқу мүмкін болмады." }, 400); }
  if (!["yes", "no"].includes(body.answer)) return json({ error: "Жауап дұрыс емес." }, 400);
  const key = "offers/" + id + "/offer.json";
  const object = await env.PHONECHECK_R2.get(key);
  if (!object) return json({ error: "Смета табылмады." }, 404);
  const offer = await object.json();
  offer.answer = { value: body.answer, answeredAt: new Date().toISOString() };
  await env.PHONECHECK_R2.put(key, JSON.stringify(offer), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  return json({ saved: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);

    if (url.pathname === "/preview.png" && request.method === "GET") return servePreviewImage();
    if (parts[0] === "o" && parts.length === 2 && request.method === "GET") {
      const code = parts[1];
      const id = await resolveShortLink(code, env);
      if (!id) return new Response("Қысқа сілтеме табылмады.", { status: 404 });
      const ua = request.headers.get("user-agent") || "";
      if (/WhatsApp|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|TelegramBot/i.test(ua)) {
        return offerPreview(request, code, id, env);
      }
      const destination = new URL("/", url.origin);
      destination.searchParams.set("offer", id);
      destination.searchParams.set("v", "offer");
      return Response.redirect(destination.toString(), 302);
    }

    if (url.pathname === "/api/offers" && request.method === "POST") return createOffer(request, env);
    if (url.pathname === "/api/offers" && request.method === "GET") return json({ service: "PhoneCheck API", status: "ok" });
    if (parts[0] === "api" && parts[1] === "offers" && parts[2] && parts[3] === "short" && ["GET", "POST"].includes(request.method)) {
      const id = parts[2];
      if (!validId(id) || !await env.PHONECHECK_R2.get("offers/" + id + "/offer.json")) return json({ error: "Өтінім табылмады." }, 404);
      const shortId = await createFreshShortLink(id, env);
      return json({ shortId, url: "/o/" + shortId });
    }
    if (parts[0] === "api" && parts[1] === "offers" && parts[2]) {
      const id = parts[2];
      if (parts.length === 3 && request.method === "GET") return getOffer(id, env);
      if (parts.length === 5 && parts[3] === "photo" && request.method === "GET") return getPhoto(id, parts[4], env);
      if (parts.length === 4 && parts[3] === "answer" && request.method === "POST") return saveAnswer(request, id, env);
    }
    return env.ASSETS.fetch(request);
  }
};
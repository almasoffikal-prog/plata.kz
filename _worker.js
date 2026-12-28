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

async function createOffer(request, env) {
  if (!env.PHONECHECK_R2) return json({ error: "R2 қоймасы қосылмаған." }, 503);
  let form;
  try { form = await request.formData(); }
  catch { return json({ error: "Форма деректерін оқу мүмкін болмады." }, 400); }

  const model = String(form.get("model") || "").trim().slice(0, 80);
  const memory = String(form.get("memory") || "").trim().slice(0, 40);
  const address = String(form.get("address") || "").trim().slice(0, 160);
  const notes = String(form.get("notes") || "").trim().slice(0, 500);
  const whatsapp = String(form.get("whatsapp") || "").replace(/\D/g, "");
  const price = Number(form.get("price"));
  const latitude = Number(form.get("latitude"));
  const longitude = Number(form.get("longitude"));
  const hasLocation = form.get("latitude") !== null && form.get("longitude") !== null && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const photos = [form.get("photo1"), form.get("photo2")];

  if (!model || !memory || !Number.isSafeInteger(price) || price < 1)
    return json({ error: "Телефон моделі, жады және дұрыс баға міндетті." }, 400);
  if (whatsapp.length < 10 || whatsapp.length > 15)
    return json({ error: "WhatsApp нөмірі дұрыс емес." }, 400);
  for (const photo of photos) {
    if (!photo || typeof photo.arrayBuffer !== "function" || photo.size < 1)
      return json({ error: "Телефонның екі фотосын да таңдаңыз." }, 400);
    if (photo.size > MAX_PHOTO_BYTES) return json({ error: "Әр фото 8 МБ-тан аспауы керек." }, 413);
    if (!IMAGE_TYPES.has(photo.type)) return json({ error: "Фото JPG, PNG немесе WEBP болуы керек." }, 415);
  }

  const id = crypto.randomUUID();
  const keys = [];
  try {
    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i];
      const key = "offers/" + id + "/photo" + (i + 1) + "." + photoExt(photo.type);
      await env.PHONECHECK_R2.put(key, await photo.arrayBuffer(), {
        httpMetadata: { contentType: photo.type, cacheControl: "private, max-age=300" }
      });
      keys.push(key);
    }
    const offer = { id, model, memory, price, whatsapp, address, notes, latitude: hasLocation ? latitude : null, longitude: hasLocation ? longitude : null, photos: keys, createdAt: new Date().toISOString(), answer: null };
    await env.PHONECHECK_R2.put("offers/" + id + "/offer.json", JSON.stringify(offer), {
      httpMetadata: { contentType: "application/json; charset=utf-8" }
    });
    return json({ id });
  } catch {
    await Promise.all(keys.map((key) => env.PHONECHECK_R2.delete(key).catch(() => {})));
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
    if (url.pathname === "/api/offers" && request.method === "POST") return createOffer(request, env);
    if (url.pathname === "/api/offers" && request.method === "GET") return json({ service: "PhoneCheck API", status: "ok" });
    if (parts[0] === "api" && parts[1] === "offers" && parts[2]) {
      const id = parts[2];
      if (parts.length === 3 && request.method === "GET") return getOffer(id, env);
      if (parts.length === 5 && parts[3] === "photo" && request.method === "GET") return getPhoto(id, parts[4], env);
      if (parts.length === 4 && parts[3] === "answer" && request.method === "POST") return saveAnswer(request, id, env);
    }
    return env.ASSETS.fetch(request);
  }
};
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

function extension(type) {
  return type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
}

export async function onRequestPost({ request, env }) {
  if (!env.PHONECHECK_R2) return json({ error: "R2 қоймасы қосылмаған." }, 503);
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Форма деректерін оқу мүмкін болмады." }, 400);
  }

  const model = String(form.get("model") || "").trim().slice(0, 80);
  const memory = String(form.get("memory") || "").trim().slice(0, 40);
  const address = String(form.get("address") || "").trim().slice(0, 160);
  const notes = String(form.get("notes") || "").trim().slice(0, 500);
  const whatsapp = String(form.get("whatsapp") || "").replace(/\D/g, "");
  const price = Number(form.get("price"));\n  const latitude = Number(form.get("latitude"));\n  const longitude = Number(form.get("longitude"));\n  const hasLocation = form.get("latitude") !== null && form.get("longitude") !== null && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const photo1 = form.get("photo1");
  const photo2 = form.get("photo2");

  if (!model || !memory || !Number.isSafeInteger(price) || price < 1) {
    return json({ error: "Телефон моделі, жады және дұрыс баға міндетті." }, 400);
  }
  if (whatsapp.length < 10 || whatsapp.length > 15) {
    return json({ error: "WhatsApp нөмірі дұрыс емес." }, 400);
  }
  for (const photo of [photo1, photo2]) {
    if (!photo || typeof photo.arrayBuffer !== "function" || photo.size < 1) {
      return json({ error: "Телефонның екі фотосын да таңдаңыз." }, 400);
    }
    if (photo.size > MAX_PHOTO_BYTES) return json({ error: "Әр фото 8 МБ-тан аспауы керек." }, 413);
    if (!IMAGE_TYPES.has(photo.type)) return json({ error: "Фото JPG, PNG немесе WEBP болуы керек." }, 415);
  }

  const id = crypto.randomUUID();
  const keys = [];
  try {
    for (const [index, photo] of [[1, photo1], [2, photo2]]) {
      const key = "offers/" + id + "/photo" + index + "." + extension(photo.type);
      await env.PHONECHECK_R2.put(key, await photo.arrayBuffer(), {
        httpMetadata: { contentType: photo.type, cacheControl: "private, max-age=300" }
      });
      keys.push(key);
    }
    const offer = {
      id, model, memory, price, whatsapp, address, notes,\n      latitude: hasLocation ? latitude : null,\n      longitude: hasLocation ? longitude : null,
      photos: keys,
      createdAt: new Date().toISOString(),
      answer: null
    };
    await env.PHONECHECK_R2.put("offers/" + id + "/offer.json", JSON.stringify(offer), {
      httpMetadata: { contentType: "application/json; charset=utf-8" }
    });
    return json({ id });
  } catch {
    await Promise.all(keys.map((key) => env.PHONECHECK_R2.delete(key).catch(() => {})));
    return json({ error: "Сметаны сақтау кезінде сервер қатесі шықты." }, 500);
  }
}

export async function onRequestGet() {
  return json({ service: "PhoneCheck API", status: "ok" });
}
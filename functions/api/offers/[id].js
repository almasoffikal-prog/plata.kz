function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

export async function onRequestGet({ params, env }) {
  if (!env.PHONECHECK_R2) return json({ error: "R2 қоймасы қосылмаған." }, 503);
  const id = String(params.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Сілтеме дұрыс емес." }, 400);
  const object = await env.PHONECHECK_R2.get("offers/" + id + "/offer.json");
  if (!object) return json({ error: "Смета табылмады немесе сілтеме жарамсыз." }, 404);
  let offer;
  try {
    offer = await object.json();
  } catch {
    return json({ error: "Смета дерегі оқылмады." }, 500);
  }
  return json({
    id: offer.id,
    model: offer.model,
    memory: offer.memory,
    price: offer.price,
    address: offer.address,
    locationUrl: Number.isFinite(offer.latitude) && Number.isFinite(offer.longitude)
      ? "https://www.google.com/maps?q=" + offer.latitude + "," + offer.longitude
      : null,
    notes: offer.notes,
    createdAt: offer.createdAt,
    answer: offer.answer
  });
}

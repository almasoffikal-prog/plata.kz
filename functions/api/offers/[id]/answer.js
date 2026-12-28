function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

export async function onRequestPost({ request, params, env }) {
  const id = String(params.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Сілтеме дұрыс емес." }, 400);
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
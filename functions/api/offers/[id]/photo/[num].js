export async function onRequestGet({ params, env }) {
  const id = String(params.id || "");
  const num = String(params.num || "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["1", "2"].includes(num)) {
    return new Response("Not found", { status: 404 });
  }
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
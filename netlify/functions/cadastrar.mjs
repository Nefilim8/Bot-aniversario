import { getStore } from "@netlify/blobs";
import { atualizarLista } from "../lib/lista.mjs";

export default async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const { id, name, date } = await req.json();

  if (!/^\d{17,20}$/.test(id)) {
    return new Response("ID do Discord inválido", { status: 400 });
  }
  if (!name || name.length > 40) {
    return new Response("Nome inválido", { status: 400 });
  }
  if (!/^\d{2}-\d{2}$/.test(date)) {
    return new Response("Data inválida", { status: 400 });
  }
  const [m, d] = date.split("-").map(Number);
  const check = new Date(Date.UTC(2000, m - 1, d)); // 2000 é bissexto, aceita 29/02
  if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return new Response("Data inválida", { status: 400 });
  }

  const store = getStore("birthdays");
  if (await store.get(id, { type: "json" })) {
    return new Response("Este ID já tem um aniversário cadastrado", { status: 409 });
  }

  await store.setJSON(id, { id, name: name.trim(), date });

  // Atualiza a lista no canal; se falhar, o cadastro continua salvo
  await atualizarLista().catch(() => {});

  return Response.json({ ok: true });
};

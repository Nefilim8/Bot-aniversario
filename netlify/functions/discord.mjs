import { getStore } from "@netlify/blobs";
import { createPublicKey, verify } from "node:crypto";
import { atualizarLista } from "../lib/lista.mjs";

// Resposta visível só para quem digitou o comando (flags 64)
const reply = (content) =>
  Response.json({ type: 4, data: { content, flags: 64 } });

// Confere se a mensagem veio mesmo do Discord
const assinaturaValida = (req, body) => {
  const sig = req.headers.get("x-signature-ed25519");
  const ts = req.headers.get("x-signature-timestamp");
  if (!sig || !ts) return false;
  const key = createPublicKey({
    key: {
      kty: "OKP",
      crv: "Ed25519",
      x: Buffer.from(process.env.DISCORD_PUBLIC_KEY, "hex").toString("base64url"),
    },
    format: "jwk",
  });
  return verify(null, Buffer.from(ts + body), key, Buffer.from(sig, "hex"));
};

const validDate = (date) => {
  if (!/^\d{2}-\d{2}$/.test(date)) return false;
  const [m, d] = date.split("-").map(Number);
  const c = new Date(Date.UTC(2000, m - 1, d));
  return c.getUTCMonth() === m - 1 && c.getUTCDate() === d;
};

export default async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const body = await req.text();
  let valida = false;
  try {
    valida = assinaturaValida(req, body);
  } catch {
    valida = false;
  }
  if (!valida) return new Response("invalid request signature", { status: 401 });

  const i = JSON.parse(body);

  // Teste de conexão feito pelo Discord ao salvar o endereço
  if (i.type === 1) return Response.json({ type: 1 });

  if (i.type === 2 && i.data?.name === "aniversario") {
    const user = i.member?.user || i.user;
    const entrada = i.data.options?.find((o) => o.name === "data")?.value || "";

    // Aceita dd/mm (ex: 15/07) e converte para o formato do site (mm-dd)
    const partes = entrada.match(/^(\d{1,2})\/(\d{1,2})$/);
    if (!partes) return reply("Use o formato dia/mês, por exemplo: 15/07");
    const dia = partes[1].padStart(2, "0");
    const mes = partes[2].padStart(2, "0");
    const date = `${mes}-${dia}`;
    if (!validDate(date)) return reply("Data inválida. Confira o dia e o mês.");

    const birthdays = getStore("birthdays");
    if (await birthdays.get(user.id, { type: "json" })) {
      return reply("Seu aniversário já está cadastrado. Peça para o admin corrigir, se precisar.");
    }

    const name = (i.member?.nick || user.global_name || user.username).slice(0, 40);
    await birthdays.setJSON(user.id, { id: user.id, name, date });
    await atualizarLista().catch(() => {});

    return reply(`Pronto, ${name}! Seu aniversário (${dia}/${mes}) foi salvo e já aparece na lista.`);
  }

  return reply("Comando não reconhecido.");
};

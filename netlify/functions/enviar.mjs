import { getStore } from "@netlify/blobs";

// Todo dia às 12:00 UTC = 9:00 em Brasília
export const config = { schedule: "0 12 * * *" };

const DEFAULT_MESSAGES = [
  "🎂 Hoje é aniversário de {mention}! Parabéns! 🎉",
];

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export default async () => {
  const now = new Date(
    new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" })
  );
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const year = now.getFullYear();

  const birthdays = getStore("birthdays");
  const cfg = getStore("config");

  const webhook = (await cfg.get("webhook")) || process.env.DISCORD_WEBHOOK_URL;
  if (!webhook) return new Response("Webhook não configurado", { status: 500 });

  const custom = await cfg.get("messages", { type: "json" });
  const messages = custom?.length ? custom : DEFAULT_MESSAGES;

  const { blobs } = await birthdays.list();
  const hoje = [];
  for (const { key } of blobs) {
    const { id, name, date } = await birthdays.get(key, { type: "json" });
    const [m, d] = date.split("-").map(Number);
    const isMatch =
      m === month &&
      (d === day || (m === 2 && d === 29 && day === 28 && !isLeap(year)));
    if (isMatch) hoje.push({ id, name });
  }

  if (hoje.length === 0) return new Response("Ninguém faz aniversário hoje");

  let enviados = 0;
  for (const p of hoje) {
    const content = pick(messages)
      .replaceAll("{mention}", `<@${p.id}>`)
      .replaceAll("{name}", p.name);

    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content,
        allowed_mentions: { users: [p.id] },
      }),
    });
    if (res.ok) enviados++;
  }

  return new Response(`Enviadas ${enviados} de ${hoje.length} mensagem(ns)`);
};

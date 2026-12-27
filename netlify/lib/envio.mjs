import { getStore } from "@netlify/blobs";

// Use {name} para o nome da pessoa e {user} (ou {mention}) para marcá-la
export const DEFAULT_MESSAGES = [
  "🎂 Hoje é dia de festa! Parabéns, {name}! Que seu dia seja incrível 🎉 {user}",
  "🥳 Mais um ano de vida pra {name}! Parabéns! {user}",
  "🎈 Hoje tem bolo, abraço e muita alegria: feliz aniversário, {name}! {user}",
  "🎁 Atenção, pessoal: hoje é aniversário do {name}! Desejem tudo de bom pra {user}!",
  "🍰 Parabéns, {name}! Que o novo ano venha cheio de coisas boas. {user}",
  "🎉 Chegou o dia do {name}! Vamos cantar parabéns? {user}",
  "✨ Feliz aniversário, {name}! Que você realize tudo o que sonha. {user}",
  "🥂 Brindando à sua vida, {name}! Parabéns! {user}",
  "🎊 Hoje o servidor inteiro comemora: feliz aniversário, {name}! {user}",
  "🌟 Mais um ano de histórias boas. Parabéns, {name}! {user}",
  "🎂 Dia de ser celebrado! Feliz aniversário, {name}! Aproveite o seu dia. {user}",
  "💜 {name}, que seu aniversário seja tão especial quanto você. Parabéns! {user}",
];

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const dataBrasilia = () => {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  return { month: now.getMonth() + 1, day: now.getDate(), year: now.getFullYear() };
};

const montar = (modelo, p) =>
  modelo
    .replaceAll("{user}", `<@${p.id}>`)
    .replaceAll("{mention}", `<@${p.id}>`)
    .replaceAll("{name}", p.name);

async function carregarConfig() {
  const cfg = getStore("config");
  const webhook = (await cfg.get("webhook")) || process.env.DISCORD_WEBHOOK_URL || "";
  const custom = await cfg.get("messages", { type: "json" });
  const messages = custom?.length ? custom : DEFAULT_MESSAGES;
  return { webhook, messages };
}

async function aniversariantesHoje() {
  const { month, day, year } = dataBrasilia();
  const birthdays = getStore("birthdays");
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
  return hoje;
}

async function postar(webhook, content, users = []) {
  const res = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, allowed_mentions: { users } }),
  });
  return res.ok;
}

// Envio de verdade: usado pelo agendamento e pelo botão "Enviar agora"
export async function enviarHoje() {
  const { webhook, messages } = await carregarConfig();
  if (!webhook) throw new Error("Webhook não configurado");

  const hoje = await aniversariantesHoje();
  let enviados = 0;
  for (const p of hoje) {
    if (await postar(webhook, montar(pick(messages), p), [p.id])) enviados++;
  }
  return { aniversariantes: hoje.length, enviados };
}

// Simulação: não envia nada, só mostra o que sairia hoje
export async function simularHoje() {
  const { messages } = await carregarConfig();
  const { month, day } = dataBrasilia();
  const hoje = await aniversariantesHoje();
  return {
    data: `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`,
    aniversariantes: hoje.map((p) => ({
      name: p.name,
      id: p.id,
      mensagem: montar(pick(messages), p),
    })),
  };
}

// Mensagem de teste no canal salvo
export async function testarWebhook() {
  const { webhook } = await carregarConfig();
  if (!webhook) throw new Error("Webhook não configurado");
  const ok = await postar(webhook, "🧪 Teste: o bot de aniversário está conectado a este canal.");
  if (!ok) throw new Error("O Discord recusou o webhook. Confira o link.");
  return true;
}

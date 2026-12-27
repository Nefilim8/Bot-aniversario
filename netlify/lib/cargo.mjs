import { getStore } from "@netlify/blobs";

const API = "https://discord.com/api/v10";

const headers = () => ({
  "Content-Type": "application/json",
  Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`,
});

// Cria o cargo na primeira vez e guarda o ID para as próximas
async function garantirCargo(config) {
  const salvo = await config.get("cargo", { type: "json" });
  if (salvo?.id) return salvo.id;

  const res = await fetch(`${API}/guilds/${process.env.DISCORD_GUILD_ID}/roles`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      name: "Aniversariante do dia",
      color: 0xf1c40f,
      hoist: true,
      mentionable: false,
    }),
  });
  if (!res.ok)
    throw new Error(`Não consegui criar o cargo (erro ${res.status}). Confira se o bot tem a permissão Gerenciar cargos.`);

  const role = await res.json();
  await config.setJSON("cargo", { id: role.id });
  return role.id;
}

// Tira o cargo de quem não faz aniversário hoje e dá para quem faz
export async function atualizarCargo(idsHoje) {
  if (!process.env.DISCORD_GUILD_ID || !process.env.DISCORD_BOT_TOKEN)
    return { ok: false, motivo: "DISCORD_GUILD_ID ou DISCORD_BOT_TOKEN não configurado" };

  const config = getStore("config");
  const roleId = await garantirCargo(config);
  const anteriores = (await config.get("cargoMembros", { type: "json" })) || [];
  const base = `${API}/guilds/${process.env.DISCORD_GUILD_ID}/members`;

  // Remove de quem já não faz aniversário
  for (const id of anteriores) {
    if (!idsHoje.includes(id)) {
      await fetch(`${base}/${id}/roles/${roleId}`, { method: "DELETE", headers: headers() });
    }
  }

  // Dá para quem faz aniversário hoje
  const atuais = [];
  for (const id of idsHoje) {
    if (anteriores.includes(id)) {
      atuais.push(id);
      continue;
    }
    const res = await fetch(`${base}/${id}/roles/${roleId}`, { method: "PUT", headers: headers() });
    if (res.ok) atuais.push(id);
  }

  await config.setJSON("cargoMembros", atuais);
  return { ok: true, comCargo: atuais.length };
}

import { getStore } from "@netlify/blobs";

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

// A descrição de uma embed aceita até 4096 caracteres; deixamos folga
const LIMITE = 3800;

export async function atualizarLista() {
  const config = getStore("config");
  const birthdays = getStore("birthdays");

  const lista = await config.get("lista", { type: "json" });
  if (!lista?.url) return { ok: false, motivo: "Webhook da lista não configurado" };

  const { blobs } = await birthdays.list();
  const items = await Promise.all(
    blobs.map(({ key }) => birthdays.get(key, { type: "json" }))
  );
  items.sort((a, b) => a.date.localeCompare(b.date));

  // Apaga as mensagens da lista anterior
  for (const id of lista.ids || []) {
    await fetch(`${lista.url}/messages/${id}`, { method: "DELETE" });
  }

  // Monta o texto, mês a mês, de janeiro a dezembro
  const linhas = [];
  let mesAtual = 0;
  for (const p of items) {
    const [m, d] = p.date.split("-").map(Number);
    if (m !== mesAtual) {
      if (linhas.length) linhas.push("");
      linhas.push(`**${MESES[m - 1]}**`);
      mesAtual = m;
    }
    linhas.push(`${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")} · ${p.name}`);
  }
  if (linhas.length === 0) linhas.push("Nenhum aniversário cadastrado ainda.");

  // Divide em blocos que caibam em uma embed
  const blocos = [];
  let atual = "";
  for (const linha of linhas) {
    const candidato = atual ? `${atual}\n${linha}` : linha;
    if (candidato.length > LIMITE && atual) {
      blocos.push(atual);
      atual = linha;
    } else {
      atual = candidato;
    }
  }
  if (atual) blocos.push(atual);

  // Posta as novas mensagens e guarda os IDs para apagar na próxima vez
  const ids = [];
  for (const bloco of blocos) {
    const res = await fetch(`${lista.url}?wait=true`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        embeds: [{ title: "🎂 Aniversários", description: bloco, color: 0x5865f2 }],
        allowed_mentions: { parse: [] },
      }),
    });
    if (!res.ok) throw new Error(`O Discord recusou a lista (erro ${res.status})`);
    const msg = await res.json();
    ids.push(msg.id);
  }

  await config.setJSON("lista", { url: lista.url, ids });
  return { ok: true, mensagens: ids.length };
}

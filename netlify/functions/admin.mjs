import { getStore } from "@netlify/blobs";
import { createHash, timingSafeEqual } from "node:crypto";
import { DEFAULT_MESSAGES, enviarHoje, simularHoje, testarWebhook } from "../lib/envio.mjs";
import { atualizarLista } from "../lib/lista.mjs";
import { lerData } from "../lib/data.mjs";

const isAdmin = (req) => {
  const given = req.headers.get("x-admin-secret") || "";
  const expected = process.env.ADMIN_SECRET || "";
  if (!expected) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
};

const json = (body, status = 200) => Response.json(body, { status });

const ID_RE = /^\d{17,20}$/;
const WEBHOOK_RE = /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[\w-]+$/;

const maskWebhook = (url) => (url ? `…${url.slice(-6)}` : "");

// Lista que o painel edita: as personalizadas, ou as padrão se não houver nenhuma
const baseMensagens = async (config) => {
  const custom = await config.get("messages", { type: "json" });
  return custom?.length ? custom : [...DEFAULT_MESSAGES];
};

const textoValido = (text) => {
  const t = (text || "").trim();
  if (!t) return { erro: "Mensagem vazia" };
  if (t.length > 300) return { erro: "Máximo de 300 caracteres" };
  return { texto: t };
};

export default async (req) => {
  if (!isAdmin(req)) return json({ error: "Senha incorreta" }, 401);

  const birthdays = getStore("birthdays");
  const config = getStore("config");

  if (req.method === "GET") {
    const { blobs } = await birthdays.list();
    const items = await Promise.all(
      blobs.map(({ key }) => birthdays.get(key, { type: "json" }))
    );
    items.sort((a, b) => a.date.localeCompare(b.date));

    const webhook = (await config.get("webhook")) || "";
    const lista = await config.get("lista", { type: "json" });
    const custom = (await config.get("messages", { type: "json" })) || [];
    return json({
      items,
      webhookMasked: maskWebhook(webhook),
      hasWebhook: !!webhook,
      listaMasked: maskWebhook(lista?.url || ""),
      hasLista: !!lista?.url,
      messages: custom.length ? custom : DEFAULT_MESSAGES,
      usingDefault: custom.length === 0,
    });
  }

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const body = await req.json();

  switch (body.action) {
    case "add-birthday": {
      const { id, name } = body;
      if (!ID_RE.test(id)) return json({ error: "ID inválido" }, 400);
      if (!name || name.trim().length === 0 || name.length > 40)
        return json({ error: "Nome inválido" }, 400);
      const data = lerData(body.date);
      if (data.erro) return json({ error: data.erro }, 400);
      // Um ID só pode ter um cadastro: para corrigir, apague antes
      if (await birthdays.get(id, { type: "json" }))
        return json({ error: "Este ID já tem um aniversário cadastrado. Apague o cadastro antes de adicionar de novo." }, 409);
      await birthdays.setJSON(id, { id, name: name.trim(), date: data.date, year: data.year });
      await atualizarLista().catch(() => {});
      return json({ ok: true });
    }

    case "bulk-add": {
      // Cada linha: Nome, ID, DD/MM/AAAA (vírgula, ponto e vírgula ou tab, que vem de planilha)
      const linhas = String(body.text || "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (linhas.length === 0) return json({ error: "Cole pelo menos uma linha" }, 400);
      if (linhas.length > 300) return json({ error: "Máximo de 300 linhas por vez" }, 400);

      const adicionados = [];
      const pulados = [];

      for (const [i, linha] of linhas.entries()) {
        const numero = i + 1;
        const partes = linha.split(/[,;\t]/).map((s) => s.trim());
        if (partes.length !== 3) {
          pulados.push({ linha: numero, texto: linha, motivo: "Formato: Nome, ID, DD/MM/AAAA" });
          continue;
        }
        const [name, id, dataTexto] = partes;

        if (!name || name.length > 40) {
          pulados.push({ linha: numero, texto: linha, motivo: "Nome inválido" });
          continue;
        }
        if (!ID_RE.test(id)) {
          pulados.push({ linha: numero, texto: linha, motivo: "ID inválido (17 a 20 números)" });
          continue;
        }
        const data = lerData(dataTexto);
        if (data.erro) {
          pulados.push({ linha: numero, texto: linha, motivo: data.erro });
          continue;
        }
        if (adicionados.some((a) => a.id === id)) {
          pulados.push({ linha: numero, texto: linha, motivo: "ID repetido nesta lista" });
          continue;
        }
        if (await birthdays.get(id, { type: "json" })) {
          pulados.push({ linha: numero, texto: linha, motivo: "Este ID já está cadastrado" });
          continue;
        }

        await birthdays.setJSON(id, { id, name, date: data.date, year: data.year });
        adicionados.push({ id, name });
      }

      if (adicionados.length) await atualizarLista().catch(() => {});
      return json({ ok: true, adicionados: adicionados.length, pulados });
    }

    case "delete-birthday": {
      if (!ID_RE.test(body.id)) return json({ error: "ID inválido" }, 400);
      await birthdays.delete(body.id);
      await atualizarLista().catch(() => {});
      return json({ ok: true });
    }

    case "set-webhook": {
      const url = (body.url || "").trim();
      if (!WEBHOOK_RE.test(url))
        return json({ error: "Link de webhook inválido" }, 400);
      await config.set("webhook", url);
      return json({ ok: true });
    }

    case "set-lista-webhook": {
      const url = (body.url || "").trim();
      if (!WEBHOOK_RE.test(url))
        return json({ error: "Link de webhook inválido" }, 400);
      // Link novo: as mensagens antigas ficam no canal anterior, então começa sem IDs
      await config.setJSON("lista", { url, ids: [] });
      const lista = await atualizarLista().catch((e) => ({ ok: false, motivo: e.message }));
      return json({ ok: true, lista });
    }

    case "update-lista": {
      try {
        return json(await atualizarLista());
      } catch (e) {
        return json({ ok: false, motivo: e.message });
      }
    }

    // ---- Mensagens ----

    case "add-message": {
      const { texto, erro } = textoValido(body.text);
      if (erro) return json({ error: erro }, 400);
      const list = await baseMensagens(config);
      if (list.length >= 50) return json({ error: "Limite de 50 mensagens" }, 400);
      list.push(texto);
      await config.setJSON("messages", list);
      return json({ ok: true });
    }

    case "update-message": {
      const { texto, erro } = textoValido(body.text);
      if (erro) return json({ error: erro }, 400);
      const list = await baseMensagens(config);
      const i = Number(body.index);
      if (!Number.isInteger(i) || i < 0 || i >= list.length)
        return json({ error: "Índice inválido" }, 400);
      list[i] = texto;
      await config.setJSON("messages", list);
      return json({ ok: true });
    }

    case "delete-message": {
      const list = await baseMensagens(config);
      const i = Number(body.index);
      if (!Number.isInteger(i) || i < 0 || i >= list.length)
        return json({ error: "Índice inválido" }, 400);
      list.splice(i, 1);
      await config.setJSON("messages", list);
      return json({ ok: true });
    }

    case "reset-messages": {
      // Lista vazia faz o bot voltar a usar as mensagens padrão
      await config.setJSON("messages", []);
      return json({ ok: true });
    }

    // ---- Comando do Discord ----

    case "register-command": {
      const res = await fetch(
        `https://discord.com/api/v10/applications/${process.env.DISCORD_APP_ID}/commands`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`,
          },
          body: JSON.stringify([
            {
              name: "aniversario",
              description: "Cadastra seu aniversário",
              options: [
                {
                  type: 3,
                  name: "data",
                  description: "Dia/mês/ano (ano opcional). Ex: 15/07/1990",
                  required: true,
                },
              ],
            },
          ]),
        }
      );
      if (!res.ok)
        return json({ error: `Discord recusou o comando (erro ${res.status})` }, 400);
      return json({ ok: true });
    }

    // ---- Modo de teste ----

    case "test-webhook": {
      try {
        await testarWebhook();
        return json({ ok: true });
      } catch (e) {
        return json({ error: e.message }, 400);
      }
    }

    case "preview-today":
      return json(await simularHoje());

    case "send-today": {
      try {
        return json({ ok: true, ...(await enviarHoje()) });
      } catch (e) {
        return json({ error: e.message }, 400);
      }
    }

    default:
      return json({ error: "Ação inválida" }, 400);
  }
};

// Aceita DD/MM/AAAA, DD-MM-AAAA, DD/MM ou DD-MM (o ano é opcional)
export function lerData(texto) {
  const m = String(texto || "").trim().match(/^(\d{1,2})[-\/](\d{1,2})(?:[-\/](\d{4}))?$/);
  if (!m) return { erro: "Use o formato DD/MM/AAAA (o ano é opcional)." };

  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const ano = m[3] ? Number(m[3]) : null;

  // Sem ano, usa 2000 para testar (é bissexto, então aceita 29/02)
  const c = new Date(Date.UTC(ano ?? 2000, mes - 1, dia));
  if (c.getUTCMonth() !== mes - 1 || c.getUTCDate() !== dia)
    return { erro: "Data inválida" };

  if (ano !== null && (ano < 1900 || ano > new Date().getFullYear()))
    return { erro: "Ano inválido" };

  return {
    date: `${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`,
    year: ano,
  };
}

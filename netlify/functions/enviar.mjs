import { enviarHoje } from "../lib/envio.mjs";

// Todo dia às 00:01 de Brasília = 03:01 UTC
export const config = { schedule: "1 3 * * *" };

export default async () => {
  const r = await enviarHoje();
  console.log(`Aniversários: ${r.aniversariantes}, enviados: ${r.enviados}`);
};

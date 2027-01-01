// Aero Ótica: sobe o servidor (Railway: `npm start`). Aplica migrações, liga as rotinas e escuta em PORT.
import { abrirBanco } from "./db.js";
import { migrar } from "./migrar.js";
import { montarApp, lerConfig, conferirAmbiente } from "./app.js";
import { segredo } from "./semente.js";
import { semearPedidosTeste } from "./dados-teste.js";
import { copiarCatalogo } from "./catalogo-local.js";
import { criarRotinas, limparBanco } from "./rotinas.js";

const { faltam, avisos } = conferirAmbiente();
for (const a of avisos) console.warn(`[aviso] ${a}`);
if (faltam.length) {
  console.error(`[erro] o servidor não subiu: falta configurar ${faltam.join(", ")}`);
  process.exit(1);
}
const cfg = lerConfig();
const db = await abrirBanco();
if (db.tipo !== "pg") console.warn("[aviso] sem DATABASE_URL: usando banco em memória (PGlite). Os dados somem ao reiniciar.");
await migrar(db);
// token do webhook do Asaas: variável, se existir; senão um gerado e guardado no banco
if (!cfg.asaasWebhookToken) cfg.asaasWebhookToken = await segredo(db, "asaas_webhook_token");

// DADOS DE TESTE até o lançamento (db/dados-teste.json). Falha aqui nunca derruba o servidor.
await semearPedidosTeste(db, cfg).catch((e) => console.error("[dados-teste] falhou:", e.message));

// No PC (rodar-local.bat): usa o catálogo do site no ar. Sem internet, fica o catálogo inicial. Nunca roda com DATABASE_URL.
if (process.env.CATALOGO_DE && db.tipo === "pglite") {
  await copiarCatalogo(db, process.env.CATALOGO_DE).then(
    (n) => console.log(`[catálogo] ${n} produtos copiados de ${process.env.CATALOGO_DE}`),
    (e) => console.error("[catálogo] não deu para copiar do site; fica o catálogo inicial:", e.message));
}

const app = await montarApp({ db, cfg });
await app.pagador.garantirWebhook();
app.log.info({ pagamento: app.pagador.modo, asaas: cfg.asaasChave ? cfg.asaasUrl : null, emailAtivo: cfg.emailAtivo, urlPublica: cfg.urlPublica }, "configuração");

/* Rotinas (§6.1): expira Pix e cartão vencidos e reprocessa avisos do Asaas que falharam a cada minuto; no modo simulado aplica
   os resultados agendados a cada 3 s; uma vez por dia (e ao subir) limpa o que venceu. */
const rotinas = criarRotinas(app.log);
const relogios = [
  // os avisos do Asaas que falharam vêm antes de expirar: um deles pode ser o pagamento
  setInterval(() => rotinas.rodar("expirar", async () => {
    await app.pedidos.reprocessarEventos().catch((e) => app.log.error(e, "reprocessar avisos do Asaas falhou"));
    return app.pedidos.expirarVencidos();
  }), 60_000),
  setInterval(() => rotinas.rodar("limpeza", () => limparBanco(db)), 24 * 3600_000),
];
if (app.pagador.modo === "simulado") relogios.push(setInterval(() => rotinas.rodar("simulacoes", app.pedidos.processarSimulacoes), 3_000));
rotinas.rodar("limpeza", () => limparBanco(db));

await app.listen({ port: Number(process.env.PORT) || 3000, host: "0.0.0.0" });

/* Deploy novo: termina as requisições e rotinas em andamento antes de sair. O Railway só espera se o serviço tiver
   RAILWAY_DEPLOYMENT_DRAINING_SECONDS (padrão 0); o limite daqui fica abaixo dos 30 s recomendados. */
let desligando = false;
async function desligar(sinal) {
  if (desligando) return;
  desligando = true;
  app.log.info(`${sinal}: desligando`);
  setTimeout(() => process.exit(1), 25_000).unref();
  relogios.forEach(clearInterval);
  await app.close();
  await rotinas.terminar();
  await db.fechar();
  process.exit(0);
}
process.on("SIGTERM", () => desligar("SIGTERM"));
process.on("SIGINT", () => desligar("SIGINT"));

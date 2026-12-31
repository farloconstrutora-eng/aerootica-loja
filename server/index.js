// Aero Ótica: sobe o servidor (Railway: `npm start`). Aplica migrações, liga as rotinas e escuta em PORT.
import { abrirBanco } from "./db.js";
import { migrar } from "./migrar.js";
import { montarApp, lerConfig } from "./app.js";
import { segredo } from "./semente.js";
import { semearPedidosTeste } from "./dados-teste.js";
import { copiarCatalogo } from "./catalogo-local.js";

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

/* Rotinas (§6.1): expira Pix e cartão vencidos a cada minuto; no modo simulado aplica os resultados agendados a cada 3 s. */
let rodando = false;
async function rotina(nome, fn) {
  if (rodando) return;
  rodando = true;
  try {
    const n = await fn();
    if (n) app.log.info({ rotina: nome, n }, "rotina");
  } catch (e) {
    app.log.error(e, `rotina ${nome} falhou`);
  } finally {
    rodando = false;
  }
}
const t1 = setInterval(async () => {
  await rotina("eventos do Asaas", app.pedidos.reprocessarEventos); // antes de expirar: um deles pode ser o pagamento
  await rotina("expirar", app.pedidos.expirarVencidos);
}, 60_000);
const t2 = app.pagador.modo === "simulado" ? setInterval(() => rotina("simulacoes", app.pedidos.processarSimulacoes), 3_000) : null;

await app.listen({ port: Number(process.env.PORT) || 3000, host: "0.0.0.0" });

async function desligar(sinal) {
  app.log.info(`${sinal}: desligando`);
  clearInterval(t1);
  if (t2) clearInterval(t2);
  await app.close();
  await db.fechar();
  process.exit(0);
}
process.on("SIGTERM", () => desligar("SIGTERM"));
process.on("SIGINT", () => desligar("SIGINT"));

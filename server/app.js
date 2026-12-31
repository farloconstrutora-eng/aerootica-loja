// Monta o servidor: API em /api (contrato v1.7) + arquivos do site. Usado pelo index.js e pelos testes.
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { ErroApi } from "./util.js";
import { criarPagador } from "./pagamentos.js";
import { criarServicoPedidos } from "./pedidos.js";
import { rotasAuth } from "./rotas/auth.js";
import { rotasLoja } from "./rotas/loja.js";
import { rotasAdmin } from "./rotas/admin.js";
import { rotasPagamento } from "./rotas/pagamento.js";
import { rotasTopo, topoNoHtml } from "./topo.js";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
/* Só estas pastas do repositório vão para a internet (nunca server/, db/, node_modules, .env). */
const PUBLICO = [/^\/entrega\//, /^\/assets\//, /^\/data\//, /^\/modelo-800\//, /^\/index\.html$/, /^\/robots\.txt$/];

export function lerConfig(env = process.env) {
  const n = (v, padrao) => (Number(v) > 0 ? Number(v) : padrao);
  return {
    producao: env.NODE_ENV === "production",
    urlPublica: (env.URL_PUBLICA || (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : "")).replace(/\/$/, ""),
    asaasChave: env.ASAAS_API_KEY || "",
    asaasUrl: env.ASAAS_API_URL || "https://api-sandbox.asaas.com/v3",
    asaasWebhookToken: env.ASAAS_WEBHOOK_TOKEN || "",
    asaasWebhookEmail: env.ASAAS_WEBHOOK_EMAIL || "",
    pixPrazoMin: n(env.PIX_PRAZO_MIN, 30),
    cartaoPrazoMin: n(env.CARTAO_PRAZO_MIN, 60),
    pedidoPrazoMaxMin: n(env.PEDIDO_PRAZO_MAX_MIN, 180),
    parcelasMax: n(env.PARCELAS_MAX, 6),
    emailAtivo: env.EMAIL_ATIVO === "true",
    cookieSegredo: env.COOKIE_SEGREDO || "",
  };
}

export async function montarApp({ db, cfg = lerConfig(), logger = true } = {}) {
  const app = Fastify({ logger: logger ? { level: "info", redact: ["req.headers.cookie", "req.headers['asaas-access-token']"] } : false, trustProxy: true, bodyLimit: 1024 * 1024 });
  const pagador = criarPagador(db, cfg);
  const pedidos = criarServicoPedidos(db, pagador, cfg);
  app.decorate("db", db);
  app.decorate("cfg", cfg);
  app.decorate("pagador", pagador);
  app.decorate("pedidos", pedidos);

  await app.register(cookie, { secret: cfg.cookieSegredo || undefined });
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
  await app.register(fastifyStatic, { root: RAIZ, serve: false });

  /* Erros no formato do contrato §1: { erro: { codigo, mensagem, campos } } */
  app.setErrorHandler((e, req, reply) => {
    if (e instanceof ErroApi) {
      if (e.status >= 500) req.log.error({ codigo: e.codigo, extra: e.extra }, e.message);
      const corpo = { codigo: e.codigo, mensagem: e.message };
      if (e.campos) corpo.campos = e.campos;
      // só estes campos vão para a tela (o resto do extra é do log)
      for (const k of ["itens", "valores", "pedido"]) if (e.extra?.[k]) corpo[k] = e.extra[k];
      return reply.status(e.status).send({ erro: corpo });
    }
    if (e.code === "FST_REQ_FILE_TOO_LARGE") return reply.status(422).send({ erro: { codigo: "validacao", mensagem: "A foto passa de 5 MB." } });
    if (e.validation || e.statusCode === 400) return reply.status(400).send({ erro: { codigo: "validacao", mensagem: "Pedido inválido." } });
    req.log.error(e);
    return reply.status(500).send({ erro: { codigo: "erro_interno", mensagem: "Não deu certo. Tente de novo." } });
  });

  await app.register(async (api) => {
    api.addHook("onSend", async (req, reply, corpo) => {
      if (!reply.getHeader("Cache-Control")) reply.header("Cache-Control", "no-store");
      return corpo;
    });
    api.get("/saude", async () => {
      await db.query("select 1");
      return { ok: true, pagamento: pagador.modo, emailAtivo: cfg.emailAtivo };
    });
    await rotasAuth(api);
    await rotasLoja(api);
    await rotasPagamento(api);
    await rotasAdmin(api);
    await rotasTopo(api);
    api.setNotFoundHandler((req, reply) => reply.status(404).send({ erro: { codigo: "nao_encontrado", mensagem: "Rota não encontrada." } }));
  }, { prefix: "/api" });

  /* ---------- Site ---------- */
  // As páginas de entrega/ recebem a linha que liga o front ao servidor (sem ela, o api.js roda o modo demo, como no GitHub Pages).
  const LIGA_API = '<script>window.AERO_API_BASE="/api";</script>';
  async function servirHtml(reply, arquivo, ligarApi) {
    let html;
    try { html = await readFile(arquivo, "utf8"); } catch { return false; }
    // página inicial: as fotos do topo trocadas pelo painel já vão no HTML (sem falha nenhuma derrubar a página)
    if (ligarApi && /modelo-800[\\/]index\.html$/.test(arquivo)) html = await topoNoHtml(db, html).catch(() => html);
    if (ligarApi) {
      const i = html.search(/<script[^>]+assets\/js\/api\.js/);
      html = i >= 0 ? html.slice(0, i) + LIGA_API + "\n  " + html.slice(i) : html.replace("</head>", `  ${LIGA_API}\n</head>`);
    }
    reply.type("text/html; charset=utf-8").header("Cache-Control", "no-cache").send(html);
    return true;
  }

  app.get("/", (req, reply) => reply.redirect("/entrega/modelo-800/"));
  app.get("/entrega", (req, reply) => reply.redirect("/entrega/modelo-800/"));
  app.get("/entrega/", (req, reply) => reply.redirect("/entrega/modelo-800/"));
  app.get("/previa", async (req, reply) => {
    await servirHtml(reply, path.join(RAIZ, "index.html"), false);
    return reply;
  });

  app.get("/*", async (req, reply) => {
    let rota = decodeURIComponent(req.url.split("?")[0]);
    if (rota.includes("..") || rota.includes("\0")) return reply.status(400).send("Pedido inválido.");
    if (rota.endsWith("/")) rota += "index.html";
    if (!PUBLICO.some((r) => r.test(rota))) return reply.status(404).type("text/plain; charset=utf-8").send("Página não encontrada.");
    if (rota.endsWith(".html")) {
      if (await servirHtml(reply, path.join(RAIZ, rota), rota.startsWith("/entrega/"))) return reply;
      return reply.status(404).type("text/plain; charset=utf-8").send("Página não encontrada.");
    }
    const longo = /\.(webp|jpg|png|woff2)$/.test(rota);
    return reply.sendFile(rota.slice(1), { maxAge: longo ? 7 * 864e5 : 0, immutable: false });
  });

  return app;
}

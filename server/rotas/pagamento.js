// Pedido e pagamento do comprador (contrato §6), webhook do Asaas e a página do cartão no modo simulado.
import crypto from "node:crypto";
import { COLS_PEDIDO, pedido as mapPedido } from "../modelos.js";
import { exigeLogin, limitar } from "../sessao.js";
import { falha } from "../util.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function tokenConfere(recebido, esperado) {
  if (!esperado || typeof recebido !== "string") return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function rotasPagamento(api) {
  const { db, cfg, pedidos, pagador } = api;

  api.post("/pedidos", async (req, reply) => {
    const u = await exigeLogin(req);
    limitar(req, "pedido", 30, 15 * 60000); // cada pedido segura peças do estoque
    const o = await pedidos.criar(u, req.body || {});
    return reply.status(201).send(o);
  });

  /* O que a tela precisa saber para montar o pagamento */
  api.get("/pagamento/opcoes", async () => ({ parcelasMax: cfg.parcelasMax }));

  api.post("/pedidos/:id/pagamento", async (req) => {
    const u = await exigeLogin(req);
    return pedidos.pagar(u, req.params.id, req.body || {});
  });
  // nome usado no texto do contrato §6.1 ("POST /pedidos/:id/pagar"); mesma coisa
  api.post("/pedidos/:id/pagar", async (req) => {
    const u = await exigeLogin(req);
    return pedidos.pagar(u, req.params.id, req.body || {});
  });

  /* O comprador desiste do próprio pedido enquanto ele espera o pagamento */
  api.post("/pedidos/:id/cancelar", async (req) => {
    const u = await exigeLogin(req);
    return pedidos.cancelarPeloCliente(u, req.params.id);
  });

  api.get("/pedidos/:id", async (req) => {
    const u = await exigeLogin(req);
    await pedidos.processarSimulacoes();
    const { rows } = await db.query(`select ${COLS_PEDIDO} from pedidos where id = $1`, [req.params.id]);
    const o = rows[0];
    if (!o || (o.usuario_id !== u.id && u.papel !== "admin")) throw falha(404, "nao_encontrado", "Pedido não encontrado.");
    return mapPedido(o);
  });

  /* ---------- Webhook do Asaas (§6). Erro ao processar responde 500, para o Asaas mandar de novo; a rotina de 1 min também
     tenta (pedidos.js, reprocessarEventos). Depois de algumas tentativas responde 200, para o Asaas não parar a fila inteira. ---------- */
  api.post("/webhooks/asaas", async (req, reply) => {
    if (!tokenConfere(req.headers["asaas-access-token"], cfg.asaasWebhookToken)) {
      req.log.warn("webhook do Asaas com token errado ou ausente");
      return reply.status(401).send({ erro: { codigo: "nao_autenticado", mensagem: "Token inválido." } });
    }
    const ev = req.body && typeof req.body === "object" ? req.body : {};
    const r = await pedidos.receberEvento(ev);
    req.log.info({ evento: ev.event, resultado: r.resultado }, "webhook do Asaas");
    if (!r.ok) return reply.status(500).send({ erro: { codigo: "erro_interno", mensagem: "Evento não processado. Mande de novo." } });
    return r.repetido ? { ok: true, repetido: true } : { ok: true };
  });

  /* ---------- Modo simulado: página do "Asaas" para o cartão (aprovar, recusar ou voltar sem pagar) ---------- */
  async function pedidoDoComprador(req) {
    if (pagador.modo !== "simulado") throw falha(404, "nao_encontrado", "Rota não encontrada.");
    const u = await exigeLogin(req);
    const { rows } = await db.query(`select ${COLS_PEDIDO} from pedidos where id = $1 and usuario_id = $2`, [req.params.id, u.id]);
    if (!rows[0]) throw falha(404, "nao_encontrado", "Pedido não encontrado.");
    return mapPedido(rows[0]);
  }
  const voltar = (o) => `/entrega/modelo-800/pedido.html?id=${encodeURIComponent(o.id)}&retorno=asaas`;

  api.get("/simulador/cartao/:id", async (req, reply) => {
    const o = await pedidoDoComprador(req);
    const total = (o.total / 100).toFixed(2).replace(".", ",");
    const parc = o.pagamento.parcelas > 1 ? ` em ${o.pagamento.parcelas}x` : "";
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Pagamento de teste · Aero Ótica</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#f4f4f2;color:#1b1b1b;margin:0;display:grid;place-items:center;min-height:100vh}
main{background:#fff;border:1px solid #ddd;border-radius:14px;padding:28px;max-width:420px;width:calc(100% - 32px)}
h1{font-size:20px;margin:0 0 4px}p{margin:0 0 18px;color:#555}.tag{display:inline-block;font-size:12px;background:#fff3cd;color:#7a5200;border-radius:6px;padding:2px 8px;margin-bottom:12px}
form{margin:0 0 10px}button{width:100%;min-height:46px;border-radius:10px;border:1px solid #1b1b1b;font:inherit;cursor:pointer;background:#fff}
button.ok{background:#1b1b1b;color:#fff}</style></head><body><main>
<span class="tag">Pagamento de teste: nenhum cartão é cobrado</span>
<h1>Pedido nº ${esc(o.numero)}</h1><p>R$ ${esc(total)}${esc(parc)} no cartão. Escolha o que acontece:</p>
<form method="post"><input type="hidden" name="r" value="aprovado"><button class="ok">Aprovar pagamento</button></form>
<form method="post"><input type="hidden" name="r" value="recusado"><button>Recusar o cartão</button></form>
<form method="post"><input type="hidden" name="r" value="voltar"><button>Voltar para a loja sem pagar</button></form>
</main></body></html>`;
    return reply.type("text/html; charset=utf-8").header("Cache-Control", "no-store").send(html);
  });

  // formulário comum (urlencoded) só nesta página: o resto da API aceita só JSON, que outro site não consegue mandar
  await api.register(async (sim) => {
    sim.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (req, corpo, feito) => {
      feito(null, Object.fromEntries(new URLSearchParams(corpo)));
    });
    sim.post("/simulador/cartao/:id", async (req, reply) => {
      const o = await pedidoDoComprador(req);
      const r = req.body?.r;
      if (o.status === "aguardando_pagamento" && (r === "aprovado" || r === "recusado")) {
        await pagador.agendar(o.id, r === "aprovado" ? "confirmar" : "recusar", 3);
      }
      return reply.redirect(voltar(o), 303);
    });
  });
}

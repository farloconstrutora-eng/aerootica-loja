// Correções da revisão de 31/12/2026: compra, frete, pagamento e estoque. O Asaas é um servidor falso (HTTP de verdade).
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";
import { criarPagador } from "../pagamentos.js";
import { fretePara, diasUteisAPartirDeHoje } from "../util.js";

let db, app, adm, srv;
const as = { cob: new Map(), clientes: new Set(), log: [], webhooks: [], fora: false, atraso: 0, n: 0 };
const ENT = { cep: "74000000", rua: "Rua Teste", numero: "1", bairro: "Centro", cidade: "Goiânia", uf: "GO" };
const calado = { warn: console.warn, error: console.error };

function asaasFalso() {
  srv = http.createServer((q, r) => {
    let b = "";
    q.on("data", (c) => { b += c; });
    q.on("end", async () => {
      const corpo = b ? JSON.parse(b) : null, rota = q.url.replace("/v3", "").split("?")[0];
      as.log.push(`${q.method} ${rota}`);
      if (as.atraso) await new Promise((k) => setTimeout(k, as.atraso));
      const resp = (st, j) => { r.writeHead(st, { "Content-Type": "application/json" }); r.end(JSON.stringify(j)); };
      const erro = (code, description, st = 400) => resp(st, { errors: [{ code, description }] });
      if (as.fora) return erro("fora", "instável", 503);
      const [, tipo, id, acao] = rota.split("/");
      if (tipo === "customers") { const c = `cus_${++as.n}`; as.clientes.add(c); as.ultimoCpf = corpo.cpfCnpj; return resp(200, { id: c }); }
      if (tipo === "webhooks" && q.method === "GET") return resp(200, { data: as.webhooks });
      if (tipo === "webhooks" && q.method === "PUT") { Object.assign(as.webhooks.find((w) => w.id === id), corpo); return resp(200, {}); }
      if (q.method === "POST" && !id) {
        if (!as.clientes.has(corpo.customer)) return erro("invalid_customer", "Customer inválido ou não informado.");
        const c = { id: `pay_${++as.n}`, status: "PENDING", ...corpo, value: corpo.value ?? corpo.totalValue, installment: corpo.installmentCount ? `ins_${as.n}` : undefined };
        as.cob.set(c.id, c);
        return resp(200, { id: c.id, installment: c.installment, invoiceUrl: `https://asaas.exemplo/i/${c.id}` });
      }
      const c = tipo === "installments" ? [...as.cob.values()].find((x) => x.installment === id) : as.cob.get(id);
      if (!c) return erro("not_found", "não achei", 404);
      if (acao === "pixQrCode") return resp(200, { encodedImage: "iVBORw0KGgo=", payload: `PIX-${id}` });
      if (acao === "refund") { if (c.status !== "RECEIVED") return erro("invalid_action", "não recebida"); c.status = "REFUNDED"; return resp(200, c); }
      if (q.method === "DELETE") { if (c.status !== "PENDING") return erro("invalid_action", "já paga"); c.deleted = true; return resp(200, {}); }
      return resp(200, c);
    });
  });
  return new Promise((k) => { srv.listen(0, "127.0.0.1", () => k(`http://127.0.0.1:${srv.address().port}/v3`)); });
}
const vivas = (id) => [...as.cob.values()].filter((c) => c.externalReference === id && !c.deleted && c.status === "PENDING").map((c) => c.id);

const cookieDe = (r) => [r.headers["set-cookie"]].flat().filter(Boolean).map((x) => x.split(";")[0]).join("; ");
async function req(method, url, cookie, corpo, extra = {}) {
  const r = await app.inject({ method, url, payload: corpo, remoteAddress: extra.ip || "10.1.0.1", headers: { ...(cookie ? { cookie } : {}), ...extra.headers } });
  let j; try { j = JSON.parse(r.body); } catch { j = r.body; }
  return { status: r.statusCode, json: j, res: r };
}
let n = 0;
async function cliente({ cpf = "12345678909" } = {}) {
  n++;
  const r = await req("POST", "/api/auth/cadastro", null, { nome: `Cliente ${n}`, email: `cc${n}@teste.local`, senha: "senha-cliente-1", telefone: "62999990000", nascimento: "1990-01-01", cpf, aceiteLgpd: true }, { ip: `10.2.0.${n}` });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return cookieDe(r.res);
}
/* peça só deste teste, com o estoque pedido */
let np = 0;
async function peca(estoque = 1, preco = 10000) {
  const id = `cc${String(++np).padStart(3, "0")}`;
  await db.query(`insert into produtos (id, nome, categoria, linha, preco, fotos, estoque, ativo) values ($1, $2, 'armacoes', 'propria', $3, '[{"url":"/x.webp"}]', $4, true)`, [id, `Peça ${id}`, preco, estoque]);
  return id;
}
const criar = (c, itens, mais = {}) => req("POST", "/api/pedidos", c, { itens: itens.map((i) => (typeof i === "string" ? { produtoId: i, quantidade: 1 } : i)), entrega: ENT, ...mais }, { ip: `10.3.0.${++np % 250}` });
async function pedido(c, itens, mais) { const r = await criar(c, itens, mais); assert.equal(r.status, 201, JSON.stringify(r.json)); return r.json; }
const pagar = (c, id, d = { metodo: "pix" }) => req("POST", `/api/pedidos/${id}/pagamento`, c, d);
let ne = 0;
const evento = (event, payment, id = `evt_c${++ne}`) => req("POST", "/api/webhooks/asaas", null, { id, event, payment }, { headers: { "asaas-access-token": "tok" } });
const receber = (cob, id) => { const c = as.cob.get(cob); c.status = "RECEIVED"; return evento("PAYMENT_RECEIVED", { id: c.id, installment: c.installment, value: c.value, billingType: c.billingType, externalReference: c.externalReference }, id); };
const um = async (sql, p) => (await db.query(sql, p)).rows[0];
const ped = (id) => um("select status, pagamento, problema, asaas_cobranca_id as cob, pagamento_expira_em as ate from pedidos where id = $1", [id]);
const estoque = async (id) => (await um("select estoque from produtos where id = $1", [id])).estoque;
const avisos = async (id) => (await db.query("select tipo from notificacoes where pedido_id = $1 and tipo <> 'estoque_baixo' order by criada_em", [id])).rows.map((x) => x.tipo);
const vencer = (id, quanto = "1 minute") => db.query(`update pedidos set pagamento_expira_em = now() - interval '${quanto}' where id = $1`, [id]);
const painel = (id, corpo) => req("PATCH", `/api/admin/pedidos/${id}`, adm, corpo);

before(async () => {
  console.warn = () => {}; console.error = () => {}; // os erros são de propósito
  process.env.ADMIN_EMAIL = "admin@teste.local"; process.env.ADMIN_SENHA = "senha-admin-123";
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  const url = await asaasFalso();
  app = await montarApp({ db, cfg: { ...lerConfig({ ASAAS_API_KEY: "k", ASAAS_API_URL: url }), asaasWebhookToken: "tok" }, logger: false });
  adm = cookieDe((await req("POST", "/api/auth/login", null, { email: "admin@teste.local", senha: "senha-admin-123" })).res);
});
after(async () => { Object.assign(console, calado); await app.close(); await db.fechar(); srv.close(); });
beforeEach(() => { as.fora = false; as.atraso = 0; });

/* ---------- 1. pagamento que não pode se perder ---------- */
test("webhook com erro responde 500, o reenvio é aplicado e só então conta como repetido", async () => {
  const c = await cliente(), o = await pedido(c, [await peca()]);
  await pagar(c, o.id);
  const { cob } = await ped(o.id), tx = db.tx;
  db.tx = async () => { throw new Error("Connection terminated unexpectedly"); };
  try { assert.equal((await receber(cob, "evt_cai")).status, 500); } finally { db.tx = tx; }
  assert.equal((await ped(o.id)).status, "aguardando_pagamento");
  assert.equal((await receber(cob, "evt_cai")).status, 200);
  assert.equal((await ped(o.id)).status, "pago");
  assert.equal((await receber(cob, "evt_cai")).json.repetido, true);
  assert.deepEqual(await avisos(o.id), ["pedido_pago"]);
});

test("evento parado é aplicado pela rotina; depois de 8 erros a loja é avisada e o Asaas recebe 200", async () => {
  const c = await cliente(), o = await pedido(c, [await peca()]);
  await pagar(c, o.id);
  const { cob } = await ped(o.id), tx = db.tx;
  db.tx = async () => { throw new Error("caiu"); };
  try {
    await receber(cob, "evt_parado");
    await db.query("update webhook_eventos set recebido_em = now() - interval '5 minutes' where id = 'evt_parado'");
  } finally { db.tx = tx; }
  assert.equal(await app.pedidos.reprocessarEventos(), 1);
  assert.equal((await ped(o.id)).status, "pago");
  assert.equal(await app.pedidos.reprocessarEventos(), 0);

  const o2 = await pedido(c, [await peca()]);
  await pagar(c, o2.id);
  const cob2 = (await ped(o2.id)).cob;
  db.tx = async () => { throw new Error("caiu"); };
  const st = [];
  try { for (let i = 0; i < 9; i++) st.push((await receber(cob2, "evt_ruim")).status); } finally { db.tx = tx; }
  assert.deepEqual(st, [500, 500, 500, 500, 500, 500, 500, 200, 200]);
  assert.deepEqual(await avisos(o2.id), ["pagamento_conferir"]);
});

test("antes de expirar pergunta ao Asaas: pago confirma; sem resposta espera, mas não para sempre", async () => {
  const c = await cliente(), p = await peca(), o = await pedido(c, [p]);
  await pagar(c, o.id);
  as.cob.get((await ped(o.id)).cob).status = "RECEIVED"; // o webhook se perdeu
  await vencer(o.id);
  assert.equal(await app.pedidos.expirarVencidos(), 0);
  assert.equal((await ped(o.id)).status, "pago");
  assert.equal(await estoque(p), 0);

  const p2 = await peca(), o2 = await pedido(c, [p2]);
  await pagar(c, o2.id);
  await vencer(o2.id);
  as.fora = true;
  assert.equal(await app.pedidos.expirarVencidos(), 0);
  assert.equal((await ped(o2.id)).status, "aguardando_pagamento");
  await vencer(o2.id, "3 hours");
  assert.equal(await app.pedidos.expirarVencidos(), 1);
  assert.equal(await estoque(p2), 1);
  // a cobrança que não deu para cancelar sai quando o Asaas volta
  as.fora = false;
  await app.pedidos.expirarVencidos();
  assert.deepEqual(vivas(o2.id), []);
});

test("um pedido com erro não impede os outros de expirar", async () => {
  const c = await cliente(), pa = await peca(), pb = await peca();
  const a = await pedido(c, [pa]), b = await pedido(c, [pb]);
  await vencer(a.id, "2 minutes"); await vencer(b.id);
  await db.query("update pedidos set itens = '{}'::jsonb where id = $1", [a.id]); // a devolução deste dá erro
  await app.pedidos.expirarVencidos();
  assert.equal((await ped(b.id)).status, "expirado");
  assert.equal(await estoque(pb), 1);
  await db.query("update pedidos set status = 'cancelado' where id = $1", [a.id]);
});

/* ---------- 2. pagamento em dobro ---------- */
test("duas abas pagando juntas: uma cobrança só, com o mesmo código; recarregar devolve o mesmo Pix", async () => {
  const c = await cliente(), o = await pedido(c, [await peca()]);
  as.atraso = 30;
  const r = await Promise.all([pagar(c, o.id), pagar(c, o.id)]);
  as.atraso = 0;
  assert.deepEqual(r.map((x) => x.status), [200, 200]);
  assert.equal(vivas(o.id).length, 1);
  assert.equal(r[0].json.pix.copiaECola, r[1].json.pix.copiaECola);
  const de_novo = await pagar(c, o.id);
  assert.equal(de_novo.json.pix.copiaECola, r[0].json.pix.copiaECola);
  assert.equal(de_novo.json.pix.expiraEm, r[0].json.pix.expiraEm);
  // trocar para o cartão cancela o Pix
  const cartao = await pagar(c, o.id, { metodo: "cartao", parcelas: 3 });
  assert.match(cartao.json.redirecionarPara, /asaas\.exemplo/);
  assert.equal(vivas(o.id).length, 1);
  assert.equal(as.cob.get(vivas(o.id)[0]).installmentCount, 3);
});

test("pagou o Pix e escolheu cartão antes do aviso chegar: confirma o Pix em vez de cobrar de novo; o estorno vai no Pix", async () => {
  const c = await cliente(), o = await pedido(c, [await peca()]);
  await pagar(c, o.id);
  const pix = (await ped(o.id)).cob;
  as.cob.get(pix).status = "RECEIVED";
  const r = await pagar(c, o.id, { metodo: "cartao" });
  assert.equal(r.status, 409);
  assert.equal(r.json.erro.codigo, "transicao_invalida");
  assert.equal((await ped(o.id)).status, "pago");
  assert.deepEqual(vivas(o.id), []);
  assert.equal((await painel(o.id, { status: "cancelado" })).json.pagamento.status, "estorno_pendente");
  assert.equal(as.cob.get(pix).status, "REFUNDED");
});

test("segundo pagamento do mesmo pedido volta para o cliente e a loja é avisada uma vez", async () => {
  const c = await cliente(), o = await pedido(c, [await peca()]);
  await pagar(c, o.id);
  const pix = (await ped(o.id)).cob;
  // cobrança antiga que escapou (o cancelamento não pegou)
  as.cob.set("pay_velha", { ...as.cob.get(pix), id: "pay_velha", billingType: "CREDIT_CARD" });
  await receber("pay_velha");
  let p = await ped(o.id);
  assert.deepEqual([p.status, p.cob, p.pagamento.metodo], ["pago", "pay_velha", "cartao"]); // vale a que foi paga
  assert.deepEqual(vivas(o.id), []); // o Pix não pode mais ser pago
  as.cob.get(pix).deleted = false;
  await receber(pix);
  await evento("PAYMENT_CONFIRMED", { id: pix, value: as.cob.get(pix).value, externalReference: o.id });
  assert.equal(as.cob.get(pix).status, "REFUNDED");
  await evento("PAYMENT_REFUNDED", { id: pix, externalReference: o.id });
  p = await ped(o.id);
  assert.deepEqual([p.status, p.pagamento.status], ["pago", "confirmado"]);
  assert.deepEqual(await avisos(o.id), ["pedido_pago", "pagamento_em_dobro"]);
  await painel(o.id, { status: "cancelado" });
  assert.equal(as.cob.get("pay_velha").status, "REFUNDED");
});

test("cancelado ou expirado que recebe pagamento depois: o dinheiro volta (também quando o pagamento constava expirado)", async () => {
  const c = await cliente(), p = await peca(), o = await pedido(c, [p]);
  await pagar(c, o.id);
  const { cob } = await ped(o.id);
  await vencer(o.id);
  await app.pedidos.expirarVencidos();
  assert.equal((await painel(o.id, { status: "cancelado" })).status, 409); // já expirou: não cancela por cima
  await db.query("update pedidos set status = 'cancelado' where id = $1", [o.id]); // como ficava antes
  await receber(cob);
  assert.equal(as.cob.get(cob).status, "REFUNDED");
  assert.equal((await ped(o.id)).pagamento.status, "estorno_pendente");
  assert.equal(await estoque(p), 1);
});

/* ---------- 3 e 17. webhook e cliente de outra conta ---------- */
test("webhook que já existe no Asaas é acertado: token, eventos e fila ligada", async () => {
  as.webhooks = [{ id: "wh_1", url: "https://loja.x/api/webhooks/asaas", authToken: "velho", enabled: false, interrupted: true, events: [] }];
  await criarPagador(db, { ...app.cfg, urlPublica: "https://loja.x", asaasWebhookToken: "novo" }).garantirWebhook();
  const w = as.webhooks[0];
  assert.deepEqual([w.authToken, w.enabled, w.interrupted], ["novo", true, false]);
  assert.ok(w.events.includes("PAYMENT_RECEIVED") && w.events.includes("PAYMENT_CHARGEBACK_REQUESTED"));
  assert.equal(as.webhooks.length, 1);
});

test("id de cliente de outra conta do Asaas: cria o cliente de novo e cobra", async () => {
  const c = await cliente(), o = await pedido(c, [await peca()]);
  await db.query("update usuarios set asaas_cliente_id = 'cus_sandbox' where id = (select usuario_id from pedidos where id = $1)", [o.id]);
  assert.equal((await pagar(c, o.id)).status, 200);
  assert.notEqual((await um("select asaas_cliente_id as id from usuarios where id = (select usuario_id from pedidos where id = $1)", [o.id])).id, "cus_sandbox");
});

/* ---------- 7. cancelar pelo cliente ---------- */
test("o cliente cancela o próprio pedido que espera pagamento: peça volta, cobrança cai; pago ou de outra pessoa, não", async () => {
  const c = await cliente(), outro = await cliente(), p = await peca(), o = await pedido(c, [p]);
  await pagar(c, o.id);
  const url = `/api/pedidos/${o.id}/cancelar`;
  assert.equal((await req("POST", url)).status, 401);
  assert.equal((await req("POST", url, outro)).status, 404);
  const r = await req("POST", url, c);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "cancelado");
  assert.equal(await estoque(p), 1);
  assert.deepEqual(vivas(o.id), []);
  assert.equal((await req("POST", url, c)).status, 409);
  assert.equal(await estoque(p), 1);

  const o2 = await pedido(c, [p]);
  await pagar(c, o2.id);
  as.cob.get((await ped(o2.id)).cob).status = "RECEIVED"; // pagou e o aviso ainda não chegou
  assert.equal((await req("POST", `/api/pedidos/${o2.id}/cancelar`, c)).status, 409);
  assert.equal((await ped(o2.id)).status, "pago");
});

/* ---------- 8. devolvido ou contestado direto no Asaas ---------- */
test("estorno feito no Asaas em pedido pago: marca, avisa e não deixa enviar; cancelar devolve a peça sem estornar de novo", async () => {
  const c = await cliente(), p = await peca(), o = await pedido(c, [p]);
  await pagar(c, o.id);
  const { cob } = await ped(o.id);
  await receber(cob);
  await evento("PAYMENT_REFUNDED", { id: cob, externalReference: o.id });
  assert.equal((await ped(o.id)).pagamento.status, "estornado");
  assert.deepEqual(await avisos(o.id), ["pedido_pago", "pedido_estornado"]);
  const r = await painel(o.id, { status: "separado" });
  assert.equal(r.status, 409);
  assert.equal(r.json.erro.codigo, "pagamento_devolvido");
  assert.match(r.json.erro.mensagem, /Não envie/);
  as.log.length = 0;
  assert.equal((await painel(o.id, { status: "cancelado" })).json.status, "cancelado");
  assert.ok(!as.log.some((l) => /refund/.test(l)));
  assert.equal(await estoque(p), 1);
});

test("contestação no cartão bloqueia o envio até o Asaas confirmar o pagamento de novo", async () => {
  const c = await cliente(), o = await pedido(c, [await peca()]);
  await pagar(c, o.id, { metodo: "cartao" });
  const { cob } = await ped(o.id);
  await receber(cob);
  await evento("PAYMENT_CHARGEBACK_REQUESTED", { id: cob, externalReference: o.id });
  await evento("PAYMENT_CHARGEBACK_DISPUTE", { id: cob, externalReference: o.id });
  assert.equal((await ped(o.id)).pagamento.status, "em_disputa");
  assert.equal((await painel(o.id, { status: "separado" })).status, 409);
  await evento("PAYMENT_CONFIRMED", { id: cob, value: as.cob.get(cob).value, externalReference: o.id });
  assert.equal((await ped(o.id)).pagamento.status, "confirmado");
  assert.equal((await painel(o.id, { status: "separado" })).status, 200);
  assert.deepEqual(await avisos(o.id), ["pedido_pago", "pagamento_contestado", "disputa_encerrada"]);
});

test("estorno parcial abre um problema no pedido; resolver libera o envio", async () => {
  const c = await cliente(), o = await pedido(c, [await peca()]);
  await pagar(c, o.id);
  const { cob } = await ped(o.id);
  await receber(cob);
  await evento("PAYMENT_PARTIALLY_REFUNDED", { id: cob, externalReference: o.id });
  const p = await ped(o.id);
  assert.equal(p.pagamento.status, "estornado_parcial");
  assert.ok(p.problema && !p.problema.resolvidoEm);
  assert.equal((await painel(o.id, { status: "separado" })).status, 409);
  await painel(o.id, { problema: { resolucao: "Desconto combinado" } });
  assert.equal((await painel(o.id, { status: "separado" })).status, 200);
  // parcelado: o Asaas avisa parcela por parcela; só é estorno total quando todas voltaram
  const o2 = await pedido(c, [await peca()]);
  await pagar(c, o2.id, { metodo: "cartao", parcelas: 2 });
  const c2 = as.cob.get((await ped(o2.id)).cob);
  await receber(c2.id);
  await evento("PAYMENT_REFUNDED", { id: c2.id, installment: c2.installment, externalReference: o2.id });
  assert.equal((await ped(o2.id)).pagamento.status, "estornado_parcial");
  await evento("PAYMENT_REFUNDED", { id: "pay_parcela2", installment: c2.installment, externalReference: o2.id });
  assert.equal((await ped(o2.id)).pagamento.status, "estornado");
});

/* ---------- 10, 12, 22. frete e valores ---------- */
async function comEnvio(responder, fn) {
  const orig = globalThis.fetch, pacotes = [], env = { t: process.env.MELHOR_ENVIO_TOKEN, o: process.env.CEP_ORIGEM };
  process.env.MELHOR_ENVIO_TOKEN = "tk"; process.env.CEP_ORIGEM = "74843640";
  globalThis.fetch = async (url, op) => {
    if (!String(url).includes("melhorenvio")) return orig(url, op);
    pacotes.push(JSON.parse(op.body).package);
    return responder(pacotes.length);
  };
  try { return await fn(pacotes); } finally {
    globalThis.fetch = orig;
    for (const [k, v] of [["MELHOR_ENVIO_TOKEN", env.t], ["CEP_ORIGEM", env.o]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
}
const pac = (preco, dias = 8) => ({ ok: true, json: async () => [{ id: 1, name: "PAC", custom_price: preco, custom_delivery_time: dias }] });
const SP = { ...ENT, cidade: "São Paulo", uf: "SP" };

test("o frete que a tela mostrou vale no pedido mesmo se o Melhor Envio cair no meio", () =>
  comEnvio((k) => (k === 1 ? pac("42.90") : { ok: false, status: 503 }), async () => {
    const c = await cliente();
    assert.equal((await req("GET", "/api/frete?cep=01001001&quantidade=1")).json.valor, 4290);
    const o = await pedido(c, [await peca()], { entrega: { ...SP, cep: "01001001" }, totalVisto: 14290 });
    assert.deepEqual([o.frete, o.total], [4290, 14290]);
  }));

test("preço ou frete diferente do que a tela mostrou: 409 com os valores novos e nada reservado", () =>
  comEnvio(() => pac("50.00"), async () => {
    const c = await cliente(), p = await peca();
    const r = await criar(c, [p], { entrega: { ...SP, cep: "01001002" }, totalVisto: 10000 });
    assert.equal(r.status, 409);
    assert.equal(r.json.erro.codigo, "valores_mudaram");
    assert.deepEqual(r.json.erro.valores, { subtotal: 10000, frete: 5000, total: 15000, prazoDias: 9 });
    assert.equal(await estoque(p), 1);
    assert.equal((await criar(c, [p], { entrega: { ...SP, cep: "01001002" }, totalVisto: 15000 })).status, 201);
  }));

test("frete soma peso e volume das armações; 1 peça continua com a caixa de sempre", () =>
  comEnvio(() => pac("30.00"), async (pacotes) => {
    await fretePara("01001003");
    await fretePara("01001003", process.env, 3);
    await fretePara("01001003", process.env, 12);
    await fretePara("01001003", process.env, 3); // guardada
    assert.deepEqual(pacotes, [
      { height: 8, width: 12, length: 18, weight: 0.3 },
      { height: 24, width: 12, length: 18, weight: 0.9 },
      { height: 80, width: 24, length: 18, weight: 3.6 },
    ]);
  }));

test("cotação sem prazo de entrega não vira NaN", () =>
  comEnvio(() => pac("30.00", null), async () => assert.equal((await fretePara("01001004")).prazoDias, 7)));

test("dias úteis pulam os feriados nacionais, os fixos e os que andam com a Páscoa", () => {
  assert.equal(diasUteisAPartirDeHoje(2, "2026-12-31"), "2027-01-05"); // 1º de janeiro
  assert.equal(diasUteisAPartirDeHoje(1, "2027-03-25"), "2027-03-29"); // Sexta-feira Santa
  assert.equal(diasUteisAPartirDeHoje(1, "2027-02-05"), "2027-02-10"); // Carnaval
  assert.equal(diasUteisAPartirDeHoje(1, "2027-05-26"), "2027-05-28"); // Corpus Christi
  assert.equal(diasUteisAPartirDeHoje(2, "2026-06-10"), "2026-06-12");
});

/* ---------- 11 e 23. endereço e itens ---------- */
test("CEP de entrega grátis com outra cidade ou estado: 422 no campo; acento e maiúscula não importam", async () => {
  const c = await cliente(), p = await peca(3);
  const r = await criar(c, [p], { entrega: { ...SP, cep: "74000000" } });
  assert.equal(r.status, 422);
  assert.deepEqual(Object.keys(r.json.erro.campos), ["entrega.cidade", "entrega.uf"]);
  assert.equal((await criar(c, [p], { entrega: { ...ENT, cep: "74000-000", cidade: " GOIANIA ", uf: "go" } })).status, 201);
  assert.equal((await criar(c, [p], { entrega: { ...ENT, cep: "74905010", cidade: "aparecida de goiania" } })).status, 201);
  assert.ok((await criar(c, [p], { entrega: { ...ENT, cep: "7400" } })).json.erro.campos["entrega.cep"]);
});

test("pedido com dado estranho: 422, nunca 500", async () => {
  const c = await cliente(), p = await peca(30);
  assert.equal((await criar(c, [null])).status, 422);
  assert.equal((await criar(c, [{ produtoId: p, quantidade: 25 }])).status, 422);
  const o = await criar(c, [p], { entrega: { ...ENT, rua: "Rua\u0000 A", numero: "9".repeat(500) } });
  assert.equal(o.status, 201, JSON.stringify(o.json));
  assert.equal(o.json.entrega.rua, "Rua A");
  assert.ok(o.json.entrega.numero.length <= 30);
});

/* ---------- 13. limite e prazo ---------- */
test("no máximo 2 pedidos esperando pagamento; o 3º diz qual está aberto; os de teste não contam", async () => {
  const c = await cliente(), p = await peca(9);
  const a = await pedido(c, [p]), b = await pedido(c, [p]);
  const r = await criar(c, [p]);
  assert.equal(r.status, 409);
  assert.equal(r.json.erro.codigo, "pedidos_em_aberto");
  assert.equal(r.json.erro.pedido.id, b.id);
  assert.equal(await estoque(p), 7);
  await req("POST", `/api/pedidos/${a.id}/cancelar`, c);
  assert.equal((await criar(c, [p])).status, 201);
  await db.query("update pedidos set asaas_cobranca_id = 'teste_' || id where id = $1", [b.id]);
  assert.equal((await criar(c, [p])).status, 201);
});

test("mesma chave = mesmo pedido (a resposta da 1ª vez se perdeu)", async () => {
  const c = await cliente(), p = await peca(5);
  const [a, b] = await Promise.all([pedido(c, [p], { chave: "k1" }), pedido(c, [p], { chave: "k1" })]);
  assert.equal(a.id, b.id);
  assert.equal(await estoque(p), 4);
});

test("gerar cobrança renova o prazo só até o total do pedido", async () => {
  const c = await cliente(), o = await pedido(c, [await peca()]);
  await db.query("update pedidos set criado_em = now() - interval '170 minutes', pagamento_expira_em = now() + interval '1 minute' where id = $1", [o.id]);
  const r = await pagar(c, o.id, { metodo: "cartao" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(new Date((await ped(o.id)).ate) - Date.now() < 11 * 60000);
  await db.query("update pedidos set criado_em = now() - interval '4 hours', pagamento_expira_em = now() - interval '1 second' where id = $1", [o.id]);
  assert.equal((await pagar(c, o.id)).status, 409);
  assert.equal((await ped(o.id)).status, "expirado");
});

test("criar pedido tem limite por IP", async () => {
  const st = [];
  for (let i = 0; i < 31; i++) st.push((await req("POST", "/api/pedidos", adm, { itens: [] }, { ip: "10.9.9.9" })).status);
  assert.equal(st.filter((s) => s === 422).length, 30);
  assert.equal(st.at(-1), 429);
});

/* ---------- 15. CPF ---------- */
test("CPF só fica na conta se a pessoa marcou; senão serve só para a cobrança", async () => {
  const c = await cliente({ cpf: null }), o = await pedido(c, [await peca()]);
  const conta = async () => (await req("GET", "/api/conta", c)).json.cpf;
  assert.equal((await pagar(c, o.id)).status, 422);
  assert.equal((await pagar(c, o.id, { metodo: "pix", cpf: "11111111111" })).status, 422);
  assert.equal((await pagar(c, o.id, { metodo: "pix", cpf: "529.982.247-25", salvarCpf: false })).status, 200);
  assert.equal(as.ultimoCpf, "52998224725");
  assert.equal(await conta(), null);
  assert.ok(!JSON.stringify(await um("select * from pedidos where id = $1", [o.id])).includes("52998224725"));
  assert.equal((await um("select asaas_cliente_id as id from usuarios where id = (select usuario_id from pedidos where id = $1)", [o.id])).id, null);
  assert.equal((await pagar(c, o.id, { metodo: "cartao", cpf: "52998224725", salvarCpf: true })).status, 200);
  assert.equal(await conta(), "52998224725");
});

/* ---------- 16 ---------- */
test("valor pago diferente avisa a loja uma vez e não confirma", async () => {
  const c = await cliente(), o = await pedido(c, [await peca()]);
  await pagar(c, o.id);
  const { cob } = await ped(o.id);
  for (const ev of ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"]) await evento(ev, { id: cob, value: 1, externalReference: o.id });
  assert.equal((await ped(o.id)).status, "aguardando_pagamento");
  assert.deepEqual(await avisos(o.id), ["pagamento_conferir"]);
});

/* ---------- 18 ---------- */
test("Pix novo gerado enquanto a rotina rodava não é expirado", async () => {
  const c = await cliente(), p = await peca(), o = await pedido(c, [p]);
  await pagar(c, o.id);
  await vencer(o.id, "1 second");
  as.atraso = 60;
  const novo = pagar(c, o.id); // entra na fila antes da rotina
  await new Promise((k) => setTimeout(k, 10));
  await app.pedidos.expirarVencidos();
  assert.equal((await novo).status, 200);
  assert.equal((await ped(o.id)).status, "aguardando_pagamento");
  assert.equal(await estoque(p), 0);
  assert.equal(vivas(o.id).length, 1);
});

/* ---------- estoque de peça que saiu do cadastro ---------- */
test("devolver peça ou cor que não existe mais: não dá erro e a loja é avisada", async () => {
  const c = await cliente(), some = await peca(), fica = await peca(2);
  await db.query("insert into produto_cores (id, produto_id, nome, estoque) values ('cc_azul', $1, 'Azul', 1), ('cc_preto', $1, 'Preto', 1)", [fica]);
  const o = await pedido(c, [some, { produtoId: fica, corId: "cc_azul", quantidade: 1 }]);
  await db.query("delete from produtos where id = $1", [some]);
  await db.query("delete from produto_cores where id = 'cc_azul'");
  assert.equal((await painel(o.id, { status: "cancelado" })).status, 200);
  const a = await um("select texto from notificacoes where pedido_id = $1 and tipo = 'estoque_conferir'", [o.id]);
  assert.ok(a.texto.includes(`Peça ${some}`) && a.texto.includes("Azul"), a.texto);
});

/* ---------- 25 e formulário ---------- */
test("a tela lê o máximo de parcelas do servidor; formulário comum só na página do simulador", async () => {
  assert.deepEqual((await req("GET", "/api/pagamento/opcoes")).json, { parcelasMax: 6 });
  const r = await app.inject({ method: "POST", url: "/api/auth/logout", payload: "a=1", headers: { "content-type": "application/x-www-form-urlencoded" } });
  assert.ok(r.statusCode >= 400, String(r.statusCode));
});

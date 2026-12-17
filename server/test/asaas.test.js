// Pagador do Asaas com a API simulada (fetch falso): confere rotas, corpo e o que volta para o pedido.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarPagador } from "../pagamentos.js";

function fetchFalso(respostas) {
  const chamadas = [];
  globalThis.fetch = async (url, op) => {
    const rota = `${op.method} ${url.replace("https://api-sandbox.asaas.com/v3", "")}`;
    chamadas.push({ rota, corpo: op.body ? JSON.parse(op.body) : null, token: op.headers.access_token });
    const r = respostas[rota.split("?")[0]] ?? { status: 404, json: { errors: [{ code: "x", description: "sem resposta" }] } };
    const v = typeof r === "function" ? r(chamadas.at(-1)) : r;
    return { ok: (v.status || 200) < 300, status: v.status || 200, text: async () => JSON.stringify(v.json ?? v) };
  };
  return chamadas;
}
const dbFalso = { query: async () => ({ rows: [] }) };
const cfg = { asaasChave: "$aact_teste", asaasUrl: "https://api-sandbox.asaas.com/v3", pixPrazoMin: 30, urlPublica: "https://loja.exemplo" };
const usuario = { id: "u_1", nome: "Cliente Exemplo", email: "c@exemplo.com", telefone: "62999990000", cpf: "12345678909" };
const pedido = { id: "o_1", numero: "100101", total: 13990 };

test("Pix: cria o cliente uma vez, cobra o total e devolve QR Code e copia-e-cola", async () => {
  const ch = fetchFalso({
    "POST /customers": { id: "cus_1" },
    "POST /payments": { id: "pay_1" },
    "GET /payments/pay_1/pixQrCode": { encodedImage: "iVBORw0KGgo=", payload: "000201...", expirationDate: "2026-12-17 23:59:59" },
  });
  const pag = criarPagador(dbFalso, cfg);
  const u = { ...usuario };
  const r = await pag.cobrarPix({ pedido, usuario: u });
  assert.equal(r.cobrancaId, "pay_1");
  assert.equal(r.pix.copiaECola, "000201...");
  assert.equal(ch[0].token, "$aact_teste");
  assert.equal(ch[1].corpo.billingType, "PIX");
  assert.equal(ch[1].corpo.value, 139.9);
  assert.equal(ch[1].corpo.externalReference, "o_1");
  assert.equal(u.asaas_cliente_id, "cus_1");
  await pag.cobrarPix({ pedido, usuario: u });
  assert.equal(ch.filter((c) => c.rota === "POST /customers").length, 1);
});

test("Cartão parcelado: manda installmentCount e totalValue; se o Asaas recusar a successUrl, cria sem ela", async () => {
  let tentativa = 0;
  const ch = fetchFalso({
    "POST /payments": () => (++tentativa === 1
      ? { status: 400, json: { errors: [{ code: "invalid_callback", description: "O domínio da successUrl deve ser o mesmo cadastrado" }] } }
      : { id: "pay_2", installment: "ins_1", invoiceUrl: "https://sandbox.asaas.com/i/abc" }),
  });
  const r = await criarPagador(dbFalso, cfg).cobrarCartao({ pedido, usuario: { ...usuario, asaas_cliente_id: "cus_1" }, parcelas: 3 });
  assert.equal(r.url, "https://sandbox.asaas.com/i/abc");
  assert.equal(r.parcelamentoId, "ins_1");
  assert.equal(ch[0].corpo.installmentCount, 3);
  assert.equal(ch[0].corpo.totalValue, 139.9);
  assert.ok(ch[0].corpo.callback.successUrl.startsWith("https://loja.exemplo/entrega/modelo-800/pedido.html?id=o_1"));
  assert.equal(ch[1].corpo.callback, undefined);
});

test("Sem CPF: pede o CPF antes de falar com o Asaas", async () => {
  const ch = fetchFalso({});
  await assert.rejects(criarPagador(dbFalso, cfg).cobrarPix({ pedido, usuario: { ...usuario, cpf: null } }), (e) => e.status === 422 && !!e.campos.cpf);
  assert.equal(ch.length, 0);
});

test("Estorno: parcelado vai em /installments, à vista em /payments; recusa do Asaas vira erro", async () => {
  const ch = fetchFalso({ "POST /installments/ins_1/refund": { ok: true }, "POST /payments/pay_1/refund": { status: 400, json: { errors: [{ code: "x", description: "saldo insuficiente" }] } } });
  const pag = criarPagador(dbFalso, cfg);
  await pag.estornar({ parcelamentoId: "ins_1" });
  await assert.rejects(pag.estornar({ cobrancaId: "pay_1" }));
  assert.deepEqual(ch.map((c) => c.rota), ["POST /installments/ins_1/refund", "POST /payments/pay_1/refund"]);
});

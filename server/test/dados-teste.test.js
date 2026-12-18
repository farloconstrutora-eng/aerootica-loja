// Pedidos de teste do painel: um de cada situação, datas recuadas, estoque coerente e só uma vez por versão.
import { test } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { lerConfig } from "../app.js";
import { semearPedidosTeste, CENARIOS } from "../dados-teste.js";
import { hashSenha } from "../util.js";

test("cria os pedidos de teste uma vez, em todos os status, sem furar o estoque", async () => {
  const db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  const cfg = lerConfig({});
  const conf = { email: "Comprador@Teste.local", versao: 1 };
  const nada = await semearPedidosTeste(db, cfg, { conf, log: () => {} });
  assert.equal(nada.motivo, "conta não encontrada");

  await db.query("insert into usuarios (id, nome, email, senha_hash, telefone) values ('u_t', 'Comprador Teste', 'comprador@teste.local', $1, '62999990000')", [await hashSenha("12345678")]);
  const estoqueAntes = (await db.query("select sum(estoque)::int as s from produtos")).rows[0].s;
  const r = await semearPedidosTeste(db, cfg, { conf, log: () => {} });
  assert.equal(r.pedidos, CENARIOS.length);

  const { rows } = await db.query("select status, pagamento->>'status' as pg, criado_em from pedidos where usuario_id = 'u_t'");
  const st = rows.map((x) => x.status).sort();
  for (const s of ["pago", "separado", "enviado", "cancelado", "expirado", "aguardando_pagamento"]) assert.ok(st.includes(s), s);
  assert.ok(rows.some((x) => x.pg === "estornado"));
  assert.ok(rows.some((x) => x.pg === "recusado" && x.status === "aguardando_pagamento"));
  assert.ok(rows.some((x) => Date.now() - new Date(x.criado_em) > 10 * 864e5), "tem pedido de mais de 10 dias");

  // peças reservadas = pedidos que seguram estoque (pago, separado, enviado, aguardando)
  const presas = (await db.query("select coalesce(sum((i->>'quantidade')::int),0)::int as n from pedidos, jsonb_array_elements(itens) i where status in ('pago','separado','enviado','aguardando_pagamento')")).rows[0].n;
  const estoqueDepois = (await db.query("select sum(estoque)::int as s from produtos")).rows[0].s;
  assert.equal(estoqueAntes - estoqueDepois, presas);
  assert.ok((await db.query("select count(*)::int as n from notificacoes where tipo = 'pedido_estornado'")).rows[0].n === 1);

  const de_novo = await semearPedidosTeste(db, cfg, { conf, log: () => {} });
  assert.equal(de_novo.motivo, "já aplicado");
  assert.equal((await db.query("select count(*)::int as n from pedidos")).rows[0].n, CENARIOS.length);
  await db.fechar();
});

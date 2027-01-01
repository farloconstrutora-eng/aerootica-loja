// Cores do mesmo modelo (FARLO-206/207): cadastro no painel, fotos por cor, loja, compra com cor e produto sem cor.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";

let db, app, adm, cli;
const ENT = { cep: "74000000", rua: "Rua Teste", numero: "1", bairro: "Centro", cidade: "Goiânia", uf: "GO" };

async function req(metodo, url, { corpo, cookie, headers } = {}) {
  const r = await app.inject({ method: metodo, url, payload: corpo, headers: { ...(cookie ? { cookie } : {}), ...(headers || {}) } });
  return { status: r.statusCode, json: r.body ? (() => { try { return JSON.parse(r.body); } catch { return r.body; } })() : null, res: r };
}
const cookieDe = (res) => [res.headers["set-cookie"]].flat().filter(Boolean).map((x) => x.split(";")[0]).join("; ");

async function enviarFoto(url) {
  const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#c80" } }).png().toBuffer();
  const b = "----limite" + Date.now();
  const corpo = Buffer.concat([
    Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="foto"; filename="f.png"\r\nContent-Type: image/png\r\n\r\n`),
    png, Buffer.from(`\r\n--${b}--\r\n`),
  ]);
  return req("POST", url, { cookie: adm, corpo, headers: { "content-type": `multipart/form-data; boundary=${b}` } });
}
const estoqueCor = async (id) => (await db.query("select estoque from produto_cores where id = $1", [id])).rows[0].estoque;
const estoqueProd = async (id) => (await db.query("select estoque from produtos where id = $1", [id])).rows[0].estoque;

before(async () => {
  process.env.ADMIN_EMAIL = "admin@teste.local";
  process.env.ADMIN_SENHA = "senha-admin-123";
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  app = await montarApp({ db, cfg: { ...lerConfig({}), asaasWebhookToken: "t" }, logger: false });
  adm = cookieDe((await req("POST", "/api/auth/login", { corpo: { email: "admin@teste.local", senha: "senha-admin-123" } })).res);
  const c = await req("POST", "/api/auth/cadastro", { corpo: { nome: "Cliente Cor", email: "cor@teste.local", senha: "senha-cliente-1", telefone: "62999990000", nascimento: "1990-01-01", aceiteLgpd: true } });
  assert.equal(c.status, 201, JSON.stringify(c.json));
  cli = cookieDe(c.res);
});
after(async () => { await app.close(); await db.fechar(); });

test("produto sem cor: loja devolve cores vazia, compra sem corId e item com corId/corNome null", async () => {
  const p = await req("GET", "/api/produtos/a010");
  assert.equal(p.status, 200);
  assert.deepEqual(p.json.cores, []);
  assert.equal(p.json.corSelecionada, null);
  assert.ok(p.json.fotos.length > 0);
  const o = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: "a010", quantidade: 1 }], entrega: ENT } });
  assert.equal(o.status, 201, JSON.stringify(o.json));
  assert.equal(o.json.itens[0].corId, null);
  assert.equal(o.json.itens[0].corNome, null);
});

test("painel: CRUD de cores, fotos por cor, ordem e validação", async () => {
  const pid = "a020";
  const fotosProduto = (await req("GET", `/api/produtos/${pid}`)).json.fotos;
  const r1 = await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Preto", hex: "#000000" } });
  assert.equal(r1.status, 201, JSON.stringify(r1.json));
  const r2 = await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Dourado", estoque: 2 } });
  const [preto, dourado] = r2.json.cores;
  assert.deepEqual([preto.nome, preto.hex, preto.estoque, dourado.nome, dourado.hex, dourado.estoque], ["Preto", "#000000", null, "Dourado", null, 2]);
  assert.equal((await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "X", hex: "preto" } })).status, 422);
  assert.equal((await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "" } })).status, 422);
  assert.equal((await req("POST", `/api/admin/produtos/${pid}/cores`, { corpo: { nome: "Sem login" } })).status, 401);

  // foto vai para a cor; as fotos do produto ficam como estavam
  const f = await enviarFoto(`/api/admin/produtos/${pid}/fotos?cor=${dourado.id}`);
  assert.equal(f.status, 200, JSON.stringify(f.json));
  const dourado2 = f.json.cores.find((c) => c.id === dourado.id);
  assert.equal(dourado2.fotos.length, 1);
  assert.match(dourado2.fotos[0].url, /^\/api\/fotos\/f_.+\.webp$/);
  assert.deepEqual(f.json.fotos, fotosProduto);
  assert.equal((await app.inject({ url: dourado2.fotos[0].url })).statusCode, 200);
  assert.equal((await enviarFoto(`/api/admin/produtos/${pid}/fotos?cor=c_nao_existe`)).status, 404);

  // ordem das cores: dourado vira a padrão
  const ord = await req("PUT", `/api/admin/produtos/${pid}/cores/ordem`, { cookie: adm, corpo: { ordem: [dourado.id, preto.id] } });
  assert.equal(ord.status, 200, JSON.stringify(ord.json));
  assert.deepEqual(ord.json.cores.map((c) => c.nome), ["Dourado", "Preto"]);
  assert.equal((await req("PUT", `/api/admin/produtos/${pid}/cores/ordem`, { cookie: adm, corpo: { ordem: [dourado.id] } })).status, 409);

  // loja: só cores ativas; ?cor= escolhe a cor, cor desconhecida cai na padrão
  const desat = await req("PATCH", `/api/admin/produtos/${pid}/cores/${preto.id}`, { cookie: adm, corpo: { ativo: false } });
  assert.equal(desat.status, 200);
  assert.equal(desat.json.cores.length, 2); // painel vê todas
  let loja = await req("GET", `/api/produtos/${pid}?cor=${preto.id}`);
  assert.deepEqual(loja.json.cores.map((c) => c.nome), ["Dourado"]);
  assert.equal(loja.json.corSelecionada, dourado.id);
  await req("PATCH", `/api/admin/produtos/${pid}/cores/${preto.id}`, { cookie: adm, corpo: { ativo: true, nome: "Preto fosco" } });
  loja = await req("GET", `/api/produtos/${pid}?cor=${preto.id}`);
  assert.equal(loja.json.corSelecionada, preto.id);
  assert.deepEqual(loja.json.cores.map((c) => c.nome), ["Dourado", "Preto fosco"]);
  const vitrine = await req("GET", "/api/produtos?busca=20");
  assert.equal(vitrine.json.itens[0].cores.length, 2);

  // apagar a cor apaga as fotos dela
  const fotoId = /f_[^.]+/.exec(dourado2.fotos[0].url)[0];
  const del = await req("DELETE", `/api/admin/produtos/${pid}/cores/${dourado.id}`, { cookie: adm });
  assert.equal(del.status, 200);
  assert.deepEqual(del.json.cores.map((c) => c.nome), ["Preto fosco"]);
  assert.equal((await db.query("select 1 from fotos where id = $1", [fotoId])).rows.length, 0);
  assert.equal((await req("DELETE", `/api/admin/produtos/${pid}/cores/${dourado.id}`, { cookie: adm })).status, 404);
});

test("produto só com fotos na cor: pode ser ativado, a loja mostra as fotos da cor padrão e sai da loja sem foto", async () => {
  const p = await req("POST", "/api/admin/produtos", { cookie: adm, corpo: { nome: "Modelo Cores", categoria: "armacoes", linha: "propria", preco: 20000, estoque: 5 } });
  const id = p.json.id;
  assert.equal((await req("PATCH", `/api/admin/produtos/${id}`, { cookie: adm, corpo: { ativo: true } })).status, 422);
  const c = (await req("POST", `/api/admin/produtos/${id}/cores`, { cookie: adm, corpo: { nome: "Tartaruga" } })).json.cores[0];
  await enviarFoto(`/api/admin/produtos/${id}/fotos?cor=${c.id}`);
  assert.equal((await req("PATCH", `/api/admin/produtos/${id}`, { cookie: adm, corpo: { ativo: true } })).status, 200);
  const loja = await req("GET", `/api/produtos/${id}`);
  assert.deepEqual(loja.json.fotos, loja.json.cores[0].fotos);
  const semFoto = await req("DELETE", `/api/admin/produtos/${id}/fotos?cor=${c.id}&url=${encodeURIComponent(loja.json.fotos[0].url)}`, { cookie: adm });
  assert.equal(semFoto.status, 200);
  assert.equal(semFoto.json.ativo, false);
});

test("compra com cor: item guarda corId/corNome, estoque da cor desconta e volta, painel mostra a foto da cor", async () => {
  const pid = "a030";
  const a = (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Preto" } })).json.cores[0];
  await req("PATCH", `/api/admin/produtos/${pid}`, { cookie: adm, corpo: { estoque: 5 } });
  const b = (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Dourado", estoque: 1 } })).json.cores[1];
  const comFoto = await enviarFoto(`/api/admin/produtos/${pid}/fotos?cor=${b.id}`);
  const fotoDourado = comFoto.json.cores[1].fotos[0].url;

  // mesmo modelo em duas cores = dois itens; sem corId vai a cor padrão
  const o = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: pid, corId: b.id, quantidade: 1 }, { produtoId: pid, quantidade: 1 }], entrega: ENT } });
  assert.equal(o.status, 201, JSON.stringify(o.json));
  assert.deepEqual(o.json.itens.map((i) => [i.corId, i.corNome]), [[b.id, "Dourado"], [a.id, "Preto"]]);
  assert.equal(await estoqueCor(b.id), 0);
  assert.equal(await estoqueCor(a.id), null);
  assert.equal(await estoqueProd(pid), 3);

  // dourado acabou: 409 com a cor em falta
  const falta = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: pid, corId: b.id, quantidade: 1 }], entrega: ENT } });
  assert.equal(falta.status, 409);
  assert.deepEqual(falta.json.erro.itens, [{ produtoId: pid, corId: b.id, disponivel: 0 }]);
  // cor que não existe (ou foi apagada) não vende
  const sumiu = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: pid, corId: "c_x", quantidade: 1 }], entrega: ENT } });
  assert.deepEqual(sumiu.json.erro.itens, [{ produtoId: pid, corId: "c_x", disponivel: 0 }]);

  // painel: foto da cor no item dourado; o preto (cor sem foto) cai na foto do produto
  const fotoProduto = (await req("GET", `/api/produtos/${pid}`)).json.fotos[0].url;
  const det = await req("GET", `/api/admin/pedidos/${o.json.id}`, { cookie: adm });
  assert.deepEqual(det.json.itens.map((i) => i.foto), [fotoDourado, fotoProduto]);
  const meus = await req("GET", `/api/pedidos/${o.json.id}`, { cookie: cli });
  assert.equal(meus.status, 200);
  assert.equal(meus.json.itens[0].corNome, "Dourado");

  // cancelar devolve o estoque da cor e do produto
  const canc = await req("PATCH", `/api/admin/pedidos/${o.json.id}`, { cookie: adm, corpo: { status: "cancelado" } });
  assert.equal(canc.status, 200, JSON.stringify(canc.json));
  assert.equal(await estoqueCor(b.id), 1);
  assert.equal(await estoqueProd(pid), 5);
});

/* cada cliente tem no máximo 2 pedidos esperando pagamento: os dos testes anteriores saem da conta */
const liberar = () => db.query("update pedidos set status = 'cancelado' where status = 'aguardando_pagamento'");

test("pago depois de expirar sem estoque do produto: estorna e a cor não perde a unidade", async () => {
  await liberar();
  const pid = "a040";
  await req("PATCH", `/api/admin/produtos/${pid}`, { cookie: adm, corpo: { estoque: 1 } });
  const cor = (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Azul", estoque: 1 } })).json.cores[0];
  const o = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: pid, corId: cor.id, quantidade: 1 }], entrega: ENT } });
  assert.equal(o.status, 201, JSON.stringify(o.json));
  await db.query("update pedidos set pagamento_expira_em = now() - interval '1 minute' where id = $1", [o.json.id]);
  await app.pedidos.expirarVencidos();
  assert.equal(await estoqueCor(cor.id), 1);
  await db.query("update produtos set estoque = 0 where id = $1", [pid]); // a peça saiu por outro canal
  assert.equal(await app.pedidos.confirmarPagamento(o.json.id), "estornado_sem_estoque");
  assert.equal(await estoqueCor(cor.id), 1);
  assert.equal(await estoqueProd(pid), 0);
});

test("estoque por cor: ajuste com corId mexe na cor e no total, sem ficar negativo; cor sem estoque próprio só no total", async () => {
  const pid = "a050";
  await req("PATCH", `/api/admin/produtos/${pid}`, { cookie: adm, corpo: { estoque: 10 } });
  // Preto (sem estoque próprio) primeiro, para o total não virar a soma das cores
  const preto = (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Preto" } })).json.cores[0];
  const azul = (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Azul", estoque: 1 } })).json.cores[1];
  const aj = (corpo) => req("POST", `/api/admin/produtos/${pid}/estoque`, { cookie: adm, corpo });

  // entrada de 2 azuis: cor 3, total 12
  assert.equal((await aj({ ajuste: 2, motivo: "entrada", corId: azul.id })).status, 200);
  assert.deepEqual([await estoqueCor(azul.id), await estoqueProd(pid)], [3, 12]);
  // vendi 5 azuis na loja, mas só há 3: tira 3 da cor e 3 do total
  const r = await aj({ ajuste: -5, motivo: "vendi na loja", corId: azul.id });
  assert.equal(r.status, 200);
  assert.deepEqual([await estoqueCor(azul.id), await estoqueProd(pid)], [0, 9]);
  const mov = await db.query("select ajuste, motivo from movimentos_estoque where produto_id = $1 order by id desc limit 1", [pid]);
  assert.deepEqual([mov.rows[0].ajuste, mov.rows[0].motivo], [-3, "vendi na loja (cor Azul)"]);
  // cor com estoque null: só o total
  await aj({ ajuste: -1, corId: preto.id });
  assert.deepEqual([await estoqueCor(preto.id), await estoqueProd(pid)], [null, 8]);
  // sem corId: como antes
  await aj({ ajuste: 1 });
  assert.equal(await estoqueProd(pid), 9);
  // cor inexistente ou de outro produto: 404
  assert.equal((await aj({ ajuste: 1, corId: "c_nao_existe" })).status, 404);
  const outra = (await req("POST", "/api/admin/produtos/a051/cores", { cookie: adm, corpo: { nome: "Verde" } })).json.cores[0];
  assert.equal((await aj({ ajuste: 1, corId: outra.id })).status, 404);
  assert.equal(await estoqueProd(pid), 9);
});

test("estoque por cor: com todas as cores ativas com estoque próprio, o total vira a soma delas", async () => {
  const pid = "a052";
  await req("PATCH", `/api/admin/produtos/${pid}`, { cookie: adm, corpo: { estoque: 7 } });
  const a = (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Azul", estoque: 2 } })).json.cores[0];
  assert.equal(await estoqueProd(pid), 2); // única cor ativa, com estoque: total = 2
  const b = (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Preto" } })).json.cores[1];
  assert.equal(await estoqueProd(pid), 2); // uma cor sem estoque próprio: total fica como está
  const r = await req("PATCH", `/api/admin/produtos/${pid}/cores/${b.id}`, { cookie: adm, corpo: { estoque: 3 } });
  assert.equal(r.json.estoque, 5);
  await req("PATCH", `/api/admin/produtos/${pid}/cores/${a.id}`, { cookie: adm, corpo: { ativo: false } });
  assert.equal(await estoqueProd(pid), 3); // cor desativada sai da soma
  await req("DELETE", `/api/admin/produtos/${pid}/cores/${b.id}`, { cookie: adm });
  assert.equal(await estoqueProd(pid), 3); // nenhuma cor ativa: total fica como está
  const mov = await db.query("select count(*)::int as n from movimentos_estoque where produto_id = $1 and motivo = 'soma do estoque das cores'", [pid]);
  assert.equal(mov.rows[0].n, 3);
});

test("pedido com o mesmo produto sem corId e com a cor padrão: vira um item só e dá 409 (não 500) quando passa da cor", async () => {
  await liberar();
  const pid = "a053";
  await req("PATCH", `/api/admin/produtos/${pid}`, { cookie: adm, corpo: { estoque: 5 } });
  await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Preto" } });
  const c = (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Azul", estoque: 1 } })).json.cores[1];
  await req("PUT", `/api/admin/produtos/${pid}/cores/ordem`, { cookie: adm, corpo: { ordem: [c.id, (await req("GET", `/api/produtos/${pid}`)).json.cores.find((x) => x.id !== c.id).id] } });
  const pedir = (itens) => req("POST", "/api/pedidos", { cookie: cli, corpo: { itens, entrega: ENT } });
  // Azul é a cor padrão e tem 1 peça: 1 sem corId + 1 com o corId dela = 2 azuis
  const itens = [{ produtoId: pid, quantidade: 1 }, { produtoId: pid, corId: c.id, quantidade: 1 }];
  const r = await pedir(itens);
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.deepEqual(r.json.erro.itens, [{ produtoId: pid, corId: c.id, disponivel: 1 }]);
  assert.equal(await estoqueCor(c.id), 1);
  await req("PATCH", `/api/admin/produtos/${pid}/cores/${c.id}`, { cookie: adm, corpo: { estoque: 2 } });
  const ok = await pedir(itens);
  assert.equal(ok.status, 201, JSON.stringify(ok.json));
  assert.deepEqual(ok.json.itens.map((i) => [i.corId, i.quantidade]), [[c.id, 2]]);
  assert.equal(await estoqueCor(c.id), 0);
});

test("estoque por cor: cor desativada não mexe no total (ajuste, edição e devolução do pedido refazem a soma)", async () => {
  await liberar();
  const pid = "a054";
  await req("PATCH", `/api/admin/produtos/${pid}`, { cookie: adm, corpo: { estoque: 9 } });
  const azul = (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Azul", estoque: 2 } })).json.cores[0];
  const preto = (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo: { nome: "Preto", estoque: 3 } })).json.cores[1];
  assert.equal(await estoqueProd(pid), 5);
  const o = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: pid, corId: preto.id, quantidade: 1 }], entrega: ENT } });
  assert.equal(o.status, 201, JSON.stringify(o.json));
  await req("PATCH", `/api/admin/produtos/${pid}/cores/${preto.id}`, { cookie: adm, corpo: { ativo: false } });
  assert.equal(await estoqueProd(pid), 2);
  const aj = (corpo) => req("POST", `/api/admin/produtos/${pid}/estoque`, { cookie: adm, corpo });

  assert.equal((await aj({ ajuste: 4, motivo: "entrada", corId: preto.id })).status, 200);
  assert.deepEqual([await estoqueCor(preto.id), await estoqueProd(pid)], [6, 2]);
  await req("PATCH", `/api/admin/produtos/${pid}/cores/${azul.id}`, { cookie: adm, corpo: { nome: "Azul claro" } });
  assert.equal(await estoqueProd(pid), 2);
  const canc = await req("PATCH", `/api/admin/pedidos/${o.json.id}`, { cookie: adm, corpo: { status: "cancelado" } });
  assert.equal(canc.status, 200, JSON.stringify(canc.json));
  assert.deepEqual([await estoqueCor(preto.id), await estoqueProd(pid)], [7, 2]);
  assert.equal((await aj({ ajuste: -2, motivo: "vendi na loja", corId: preto.id })).status, 200);
  assert.deepEqual([await estoqueCor(preto.id), await estoqueCor(azul.id), await estoqueProd(pid)], [5, 2, 2]);
  // o site vende os 2 azuis
  const r = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: pid, corId: azul.id, quantidade: 2 }], entrega: ENT } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
});

test("estoque da cor: null e \"\" gravam null no POST e no PATCH (usa o total do produto)", async () => {
  const pid = "a055";
  const criar = async (corpo) => (await req("POST", `/api/admin/produtos/${pid}/cores`, { cookie: adm, corpo })).json.cores.at(-1);
  const a = await criar({ nome: "Nulo", estoque: null });
  const b = await criar({ nome: "Vazio", estoque: "" });
  const c = await criar({ nome: "Sem campo" });
  assert.deepEqual([await estoqueCor(a.id), await estoqueCor(b.id), await estoqueCor(c.id)], [null, null, null]);
  for (const v of [null, ""]) {
    await req("PATCH", `/api/admin/produtos/${pid}/cores/${a.id}`, { cookie: adm, corpo: { estoque: 2 } });
    assert.equal(await estoqueCor(a.id), 2);
    const r = await req("PATCH", `/api/admin/produtos/${pid}/cores/${a.id}`, { cookie: adm, corpo: { estoque: v } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(await estoqueCor(a.id), null);
  }
  // 0 continua sendo 0
  await req("PATCH", `/api/admin/produtos/${pid}/cores/${a.id}`, { cookie: adm, corpo: { estoque: 0 } });
  assert.equal(await estoqueCor(a.id), 0);
});

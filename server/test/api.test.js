// Testes das regras que não podem quebrar: estoque, transições de pedido, estorno, expiração, permissões e webhook.
// Rodam contra PGlite (Postgres em memória) com o app de verdade: `npm test`.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";
import { garantirAdmin, segredo } from "../semente.js";

let db, app;
const cfg = { ...lerConfig({}), asaasWebhookToken: "token-de-teste-webhook" };

before(async () => {
  process.env.ADMIN_EMAIL = "admin@teste.local";
  process.env.ADMIN_SENHA = "senha-admin-123";
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  app = await montarApp({ db, cfg, logger: false });
});
after(async () => { await app.close(); await db.fechar(); });

function cookieDe(res) {
  const c = res.headers["set-cookie"];
  return (Array.isArray(c) ? c : [c]).filter(Boolean).map((x) => x.split(";")[0]).join("; ");
}
async function req(metodo, url, { corpo, cookie, headers } = {}) {
  const r = await app.inject({ method: metodo, url, payload: corpo, headers: { ...(cookie ? { cookie } : {}), ...(headers || {}) } });
  return { status: r.statusCode, json: r.body ? (() => { try { return JSON.parse(r.body); } catch { return r.body; } })() : null, res: r };
}
let n = 0;
async function novoCliente() {
  n++;
  const r = await req("POST", "/api/auth/cadastro", { corpo: { nome: `Cliente Teste ${n}`, email: `c${n}@teste.local`, senha: "senha-cliente-1", telefone: "62999990000", nascimento: "1990-01-01", aceiteLgpd: true } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return cookieDe(r.res);
}
async function admin() {
  const r = await req("POST", "/api/auth/login", { corpo: { email: "admin@teste.local", senha: "senha-admin-123" } });
  assert.equal(r.status, 200);
  return cookieDe(r.res);
}
const estoque = async (id) => (await db.query("select estoque from produtos where id = $1", [id])).rows[0].estoque;
const ENT = { cep: "74000000", rua: "Rua Teste", numero: "1", bairro: "Centro", cidade: "Goiânia", uf: "go" };

test("catálogo semeado: 185 peças, busca pelo número e paginação", async () => {
  const todos = await req("GET", "/api/produtos");
  assert.ok(todos.json.itens.length >= 180);
  const pag = await req("GET", "/api/produtos?pagina=2&porPagina=12");
  assert.equal(pag.json.itens.length, 12);
  assert.equal(pag.json.pagina, 2);
  const num = await req("GET", "/api/produtos?busca=n%C2%BA%2081");
  assert.deepEqual(num.json.itens.map((p) => p.id), ["a081"]);
  const marca = await req("GET", "/api/produtos?marca=vizzano");
  assert.ok(marca.json.itens.length > 0 && marca.json.itens.every((p) => p.marca === "Vizzano"));
});

test("painel: 401 sem sessão e 403 com conta de cliente", async () => {
  assert.equal((await req("GET", "/api/admin/pedidos")).status, 401);
  const c = await novoCliente();
  assert.equal((await req("GET", "/api/admin/pedidos", { cookie: c })).status, 403);
  assert.equal((await req("GET", "/api/admin/pedidos", { cookie: await admin() })).status, 200);
});

test("painel: URL com letra codificada (%61 = a) não pula a checagem de admin", async () => {
  assert.equal((await req("GET", "/api/%61dmin/pedidos")).status, 401);
  assert.equal((await req("GET", "/api/%61dmin/clientes")).status, 401);
  assert.equal((await req("PATCH", "/api/%61dmin/produtos/a001", { corpo: { preco: 100 } })).status, 401);
});

test("cadastro: e-mail repetido e senha curta voltam 422 com campos", async () => {
  await novoCliente();
  const rep = await req("POST", "/api/auth/cadastro", { corpo: { nome: "Outra Pessoa", email: `c${n}@teste.local`, senha: "12345678", telefone: "62999990000", nascimento: "1990-01-01", aceiteLgpd: true } });
  assert.equal(rep.status, 422);
  assert.equal(rep.json.erro.codigo, "email_em_uso");
  const curta = await req("POST", "/api/auth/cadastro", { corpo: { nome: "Outra Pessoa", email: "x@teste.local", senha: "123", telefone: "62999990000", nascimento: "1990-01-01", aceiteLgpd: true } });
  assert.equal(curta.status, 422);
  assert.ok(curta.json.erro.campos.senha);
});

test("pedido reserva estoque; sem estoque volta 409 com as peças em falta", async () => {
  const c = await novoCliente();
  const antes = await estoque("a002");
  const r = await req("POST", "/api/pedidos", { cookie: c, corpo: { itens: [{ produtoId: "a002", quantidade: 1 }], entrega: ENT } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal(r.json.status, "aguardando_pagamento");
  assert.equal(r.json.entrega.tipo, "local");
  assert.equal(r.json.entrega.uf, "GO");
  assert.equal(await estoque("a002"), antes - 1);
  // a002 tinha 1 unidade e acabou de ser reservada: outro pedido da mesma peça volta 409
  const falta = await req("POST", "/api/pedidos", { cookie: c, corpo: { itens: [{ produtoId: "a002", quantidade: 1 }], entrega: ENT } });
  assert.equal(falta.status, 409);
  assert.equal(falta.json.erro.codigo, "estoque_insuficiente");
  assert.deepEqual(falta.json.erro.itens, [{ produtoId: "a002", disponivel: 0 }]);
});

test("Pix simulado confirma, cria notificação; painel avança e cancela com estorno e estoque de volta", async () => {
  const c = await novoCliente();
  const adm = await admin();
  const antes = await estoque("a003");
  const o = (await req("POST", "/api/pedidos", { cookie: c, corpo: { itens: [{ produtoId: "a003", quantidade: 1 }], entrega: ENT } })).json;
  const pg = await req("POST", `/api/pedidos/${o.id}/pagamento`, { cookie: c, corpo: { metodo: "pix" } });
  assert.equal(pg.status, 200, JSON.stringify(pg.json));
  assert.match(pg.json.pix.qrCodeImagem, /^data:image\/png;base64,/);
  assert.ok(pg.json.pix.copiaECola.length > 10);
  // adianta a simulação (o Pix confirma 8 s depois)
  await db.query("update simulacoes set executar_em = now() - interval '1 second' where pedido_id = $1", [o.id]);
  const pago = await req("GET", `/api/pedidos/${o.id}`, { cookie: c });
  assert.equal(pago.json.status, "pago");
  assert.equal(pago.json.pagamento.status, "confirmado");
  const nots = await req("GET", "/api/admin/notificacoes/resumo", { cookie: adm });
  assert.ok(nots.json.naoLidas >= 1);
  // a data do último aviso muda só quando chega aviso, não quando alguém lê
  await req("POST", "/api/admin/notificacoes/lidas", { cookie: adm });
  const lidas = await req("GET", "/api/admin/notificacoes/resumo", { cookie: adm });
  assert.equal(lidas.json.naoLidas, 0);
  assert.ok(lidas.json.ultimaEm && lidas.json.ultimaEm === nots.json.ultimaEm);

  // não pula etapa
  const pulo = await req("PATCH", `/api/admin/pedidos/${o.id}`, { cookie: adm, corpo: { status: "enviado" } });
  assert.equal(pulo.status, 409);
  assert.equal((await req("PATCH", `/api/admin/pedidos/${o.id}`, { cookie: adm, corpo: { status: "separado" } })).json.status, "separado");

  const canc = await req("PATCH", `/api/admin/pedidos/${o.id}`, { cookie: adm, corpo: { status: "cancelado" } });
  assert.equal(canc.json.status, "cancelado");
  assert.equal(canc.json.pagamento.status, "estorno_pendente");
  assert.equal(await estoque("a003"), antes);
  await db.query("update simulacoes set executar_em = now() - interval '1 second' where pedido_id = $1", [o.id]);
  const est = await req("GET", `/api/admin/pedidos/${o.id}`, { cookie: adm });
  assert.equal(est.json.pagamento.status, "estornado");
  // cancelar de novo não devolve estoque em dobro
  assert.equal((await req("PATCH", `/api/admin/pedidos/${o.id}`, { cookie: adm, corpo: { status: "cancelado" } })).status, 200);
  assert.equal(await estoque("a003"), antes);
});

test("pedido vencido expira, devolve o estoque uma vez só (rotina idempotente)", async () => {
  const c = await novoCliente();
  const antes = await estoque("a004");
  const o = (await req("POST", "/api/pedidos", { cookie: c, corpo: { itens: [{ produtoId: "a004", quantidade: 1 }], entrega: ENT } })).json;
  assert.equal(await estoque("a004"), antes - 1);
  await db.query("update pedidos set pagamento_expira_em = now() - interval '1 minute' where id = $1", [o.id]);
  await Promise.all([app.pedidos.expirarVencidos(), app.pedidos.expirarVencidos()]);
  await app.pedidos.expirarVencidos();
  assert.equal(await estoque("a004"), antes);
  assert.equal((await req("GET", `/api/pedidos/${o.id}`, { cookie: c })).json.status, "expirado");
});

test("cartão simulado: recusa mantém o pedido aguardando; outra pessoa não vê o pedido", async () => {
  const c = await novoCliente();
  const outro = await novoCliente();
  const o = (await req("POST", "/api/pedidos", { cookie: c, corpo: { itens: [{ produtoId: "a005", quantidade: 1 }], entrega: { ...ENT, cep: "01001000", cidade: "São Paulo", uf: "SP" } } })).json;
  assert.equal(o.entrega.tipo, "correio");
  assert.equal(o.frete, null);
  const pg = await req("POST", `/api/pedidos/${o.id}/pagamento`, { cookie: c, corpo: { metodo: "cartao", parcelas: 3 } });
  assert.match(pg.json.redirecionarPara, /^\/api\/simulador\/cartao\//);
  assert.equal(pg.json.pedido.pagamento.parcelas, 3);
  const form = await app.inject({ method: "POST", url: pg.json.redirecionarPara, payload: "r=recusado", headers: { cookie: c, "content-type": "application/x-www-form-urlencoded" } });
  assert.equal(form.statusCode, 303);
  await db.query("update simulacoes set executar_em = now() - interval '1 second' where pedido_id = $1", [o.id]);
  const depois = await req("GET", `/api/pedidos/${o.id}`, { cookie: c });
  assert.equal(depois.json.status, "aguardando_pagamento");
  assert.equal(depois.json.pagamento.status, "recusado");
  assert.equal((await req("GET", `/api/pedidos/${o.id}`, { cookie: outro })).status, 404);
  assert.equal((await req("GET", `/api/conta/pedidos/${o.id}`, { cookie: outro })).status, 404);
});

test("webhook do Asaas: token obrigatório, confere valor e não processa evento repetido", async () => {
  const c = await novoCliente();
  const o = (await req("POST", "/api/pedidos", { cookie: c, corpo: { itens: [{ produtoId: "a006", quantidade: 1 }], entrega: ENT } })).json;
  await db.query("update pedidos set asaas_cobranca_id = 'pay_teste' where id = $1", [o.id]);
  const ev = (id, valor) => ({ id, event: "PAYMENT_RECEIVED", payment: { id: "pay_teste", externalReference: o.id, value: valor, status: "RECEIVED" } });
  assert.equal((await req("POST", "/api/webhooks/asaas", { corpo: ev("evt_1", o.total / 100) })).status, 401);
  const H = { "asaas-access-token": "token-de-teste-webhook" };
  await req("POST", "/api/webhooks/asaas", { corpo: ev("evt_errado", 1), headers: H });
  assert.equal((await req("GET", `/api/pedidos/${o.id}`, { cookie: c })).json.status, "aguardando_pagamento");
  assert.equal((await req("POST", "/api/webhooks/asaas", { corpo: ev("evt_ok", o.total / 100), headers: H })).status, 200);
  assert.equal((await req("GET", `/api/pedidos/${o.id}`, { cookie: c })).json.status, "pago");
  const rep = await req("POST", "/api/webhooks/asaas", { corpo: ev("evt_ok", o.total / 100), headers: H });
  assert.equal(rep.json.repetido, true);
  const avisos = (await db.query("select tipo from notificacoes where pedido_id = $1 order by criada_em", [o.id])).rows.map((x) => x.tipo);
  assert.deepEqual(avisos, ["pagamento_conferir", "pedido_pago"]); // o valor errado avisa a loja; o certo paga uma vez só
});

test("painel: produto novo nasce escondido, não ativa sem foto, estoque ajusta com registro", async () => {
  const adm = await admin();
  const p = await req("POST", "/api/admin/produtos", { cookie: adm, corpo: { nome: "Produto Exemplo 1", categoria: "sol", linha: "propria", preco: 9990, ativo: false, estoque: 2 } });
  assert.equal(p.status, 201, JSON.stringify(p.json));
  assert.equal(p.json.ativo, false);
  const ativar = await req("PATCH", `/api/admin/produtos/${p.json.id}`, { cookie: adm, corpo: { ativo: true } });
  assert.equal(ativar.status, 422);
  assert.ok(ativar.json.erro.campos.fotos);
  const promo = await req("PATCH", `/api/admin/produtos/${p.json.id}`, { cookie: adm, corpo: { precoPromocional: 12000 } });
  assert.equal(promo.status, 422);
  const aj = await req("POST", `/api/admin/produtos/${p.json.id}/estoque`, { cookie: adm, corpo: { ajuste: -5, motivo: "venda na loja" } });
  assert.equal(aj.json.estoque, 0);
  const mov = await db.query("select sum(ajuste)::int as s from movimentos_estoque where produto_id = $1", [p.json.id]);
  assert.equal(mov.rows[0].s, 0);
  // sem pedido: apaga de vez
  assert.equal((await req("DELETE", `/api/admin/produtos/${p.json.id}`, { cookie: adm })).status, 204);
  assert.equal((await db.query("select 1 from produtos where id = $1", [p.json.id])).rows.length, 0);
});

test("tipo da peça (FARLO-198): obrigatório no painel; a loja filtra óculos de grau (armacoes) e de sol", async () => {
  const adm = await admin();
  const sem = await req("POST", "/api/admin/produtos", { cookie: adm, corpo: { nome: "Sem tipo", linha: "propria", preco: 9990, ativo: false } });
  assert.equal(sem.status, 422);
  assert.equal(sem.json.erro.campos.categoria, "Escolha o tipo.");
  const p = await req("POST", "/api/admin/produtos", { cookie: adm, corpo: { nome: "Sol Teste", categoria: "sol", linha: "grife", marca: "Vizzano", preco: 19990, ativo: false, estoque: 3 } });
  assert.equal(p.status, 201, JSON.stringify(p.json));
  assert.equal(p.json.categoria, "sol");
  await db.query(`update produtos set fotos = $2::jsonb, ativo = true where id = $1`, [p.json.id, JSON.stringify([{ url: "/x.webp", alt: "Sol Teste" }])]);
  const ids = async (q) => (await req("GET", `/api/produtos?${q}`)).json.itens.map((x) => x.id);
  const sol = await req("GET", "/api/produtos?categoria=sol&pagina=1&porPagina=12");
  assert.equal(sol.json.total, 1);
  assert.equal(sol.json.itens[0].id, p.json.id);
  assert.ok(!(await ids("categoria=armacoes")).includes(p.json.id));
  assert.ok((await ids("")).includes(p.json.id));
  const grau = await req("PATCH", `/api/admin/produtos/${p.json.id}`, { cookie: adm, corpo: { categoria: "armacoes" } });
  assert.equal(grau.status, 200, JSON.stringify(grau.json));
  assert.ok((await ids("categoria=armacoes")).includes(p.json.id));
  assert.equal((await req("GET", "/api/produtos?categoria=sol&pagina=1")).json.total, 0);
  assert.equal((await req("PATCH", `/api/admin/produtos/${p.json.id}`, { cookie: adm, corpo: { categoria: "lente" } })).status, 422);
  assert.equal((await req("DELETE", `/api/admin/produtos/${p.json.id}`, { cookie: adm })).status, 204);
});

test("site: páginas de entrega/ ligadas à API; código do servidor não sai", async () => {
  const pag = await app.inject({ url: "/entrega/modelo-800/painel.html" });
  assert.equal(pag.statusCode, 200);
  assert.match(pag.body, /window\.AERO_API_BASE="\/api"/);
  for (const u of ["/server/app.js", "/package.json", "/db/migrations/0001_inicial.sql", "/.env", "/node_modules/pg/package.json"]) {
    assert.equal((await app.inject({ url: u })).statusCode, 404, u);
  }
  assert.equal((await app.inject({ url: "/entrega/" })).statusCode, 302);
});

test("admin sem ADMIN_SENHA: nasce sem senha e cria a senha pelo link de primeiro acesso", async () => {
  const antes = { e: process.env.ADMIN_EMAIL, s: process.env.ADMIN_SENHA };
  process.env.ADMIN_EMAIL = "dona@teste.local";
  delete process.env.ADMIN_SENHA;
  const linhas = [];
  await garantirAdmin(db, { log: (l) => linhas.push(l), urlPublica: "https://loja.exemplo" });
  process.env.ADMIN_EMAIL = antes.e; process.env.ADMIN_SENHA = antes.s;
  const link = linhas.find((l) => l.includes("PRIMEIRO ACESSO"));
  assert.ok(link, linhas.join("\n"));
  const token = /token=([\w-]+)/.exec(link)[1];
  assert.equal((await req("POST", "/api/auth/login", { corpo: { email: "dona@teste.local", senha: "pendente" } })).status, 401);
  assert.equal((await req("POST", "/api/auth/senha/redefinir", { corpo: { token, senha: "senha-da-dona-1" } })).status, 204);
  assert.equal((await req("POST", "/api/auth/senha/redefinir", { corpo: { token, senha: "outra-senha-22" } })).status, 400);
  const login = await req("POST", "/api/auth/login", { corpo: { email: "dona@teste.local", senha: "senha-da-dona-1" } });
  assert.equal(login.status, 200);
  assert.equal(login.json.papel, "admin");
  // segredo gerado uma vez e reaproveitado
  assert.equal(await segredo(db, "teste"), await segredo(db, "teste"));
});

test("painel: itens do pedido trazem a primeira foto do produto; sem foto, apagado ou consulta com erro vem null", async () => {
  // produtos só deste teste (cópias da a150), para não mexer no catálogo que os outros testes usam
  const capa = "../assets/img/produtos/teste-199.webp";
  const novo = (id, fotos) => db.query(
    `insert into produtos (id, nome, categoria, linha, marca, preco, descricao, fotos, estoque, ativo)
     select $1, nome, categoria, linha, marca, preco, descricao, $2::jsonb, 5, true from produtos where id = 'a150'`, [id, JSON.stringify(fotos)]);
  const consulta = db.query;
  try {
    await novo("t199a", [{ url: capa, alt: "Teste" }, { url: "../assets/img/produtos/outra.webp", alt: "Teste" }]);
    await novo("t199b", []);
    // reaproveita a conta do 1º teste: cadastro novo esbarra no limite de tentativas
    const lg = await req("POST", "/api/auth/login", { corpo: { email: "c1@teste.local", senha: "senha-cliente-1" } });
    assert.equal(lg.status, 200, JSON.stringify(lg.json));
    const c = cookieDe(lg.res);
    const r = await req("POST", "/api/pedidos", { cookie: c, corpo: { itens: [{ produtoId: "t199a", quantidade: 1 }, { produtoId: "t199b", quantidade: 1 }], entrega: ENT } });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.itens[0].foto, undefined); // só o painel recebe a foto
    const adm = await admin();
    const um = await req("GET", `/api/admin/pedidos/${r.json.id}`, { cookie: adm });
    assert.deepEqual(um.json.itens.map((i) => [i.produtoId, i.foto]), [["t199a", capa], ["t199b", null]]);
    const lista = await req("GET", `/api/admin/pedidos?busca=${r.json.numero}`, { cookie: adm });
    assert.equal(lista.json.itens.find((o) => o.id === r.json.id).itens[0].foto, capa);

    // a consulta das fotos falha depois que o PATCH já gravou: a rota responde 200 com o pedido cancelado e foto null
    db.query = (sql, ...resto) => (/fotos->0/.test(String(sql)) ? Promise.reject(new Error("falha simulada")) : consulta.call(db, sql, ...resto));
    const canc = await req("PATCH", `/api/admin/pedidos/${r.json.id}`, { cookie: adm, corpo: { status: "cancelado" } });
    assert.equal(canc.status, 200, JSON.stringify(canc.json));
    assert.equal(canc.json.status, "cancelado");
    assert.deepEqual(canc.json.itens.map((i) => i.foto), [null, null]);
    for (const u of [`/api/admin/pedidos/${r.json.id}`, `/api/admin/pedidos?busca=${r.json.numero}`]) {
      assert.equal((await req("GET", u, { cookie: adm })).status, 200, u);
    }
    db.query = consulta;

    // produto que não existe mais no cadastro: espaço neutro no painel, sem quebrar a rota
    await db.query("delete from produtos where id = 't199a'");
    const sem = await req("GET", `/api/admin/pedidos/${r.json.id}`, { cookie: adm });
    assert.deepEqual(sem.json.itens.map((i) => i.foto), [null, null]);
  } finally {
    db.query = consulta;
    await db.query("delete from produtos where id in ('t199a', 't199b')");
  }
});

test("problema no pedido (FARLO-233): abre, resolve, fica no histórico e o cliente não vê nada", async () => {
  // reaproveita a conta do 1º teste: cadastro novo esbarra no limite de tentativas
  const c = cookieDe((await req("POST", "/api/auth/login", { corpo: { email: "c1@teste.local", senha: "senha-cliente-1" } })).res);
  const adm = await admin();
  const o = (await req("POST", "/api/pedidos", { cookie: c, corpo: { itens: [{ produtoId: "a010", quantidade: 1 }], entrega: ENT } })).json;
  const url = `/api/admin/pedidos/${o.id}`;
  const patch = (corpo, cookie = adm) => req("PATCH", url, { cookie, corpo });
  const semRastro = (p) => {
    assert.ok(!("problema" in p));
    assert.ok(p.historico.length && p.historico.every((h) => h.status && !h.evento), JSON.stringify(p.historico));
  };

  // só o painel marca
  assert.equal((await patch({ problema: { motivo: "atraso" } }, null)).status, 401);
  assert.equal((await patch({ problema: { motivo: "atraso" } }, c)).status, 403);

  // validação
  const ruim = await patch({ problema: { motivo: "sumiu" } });
  assert.equal(ruim.status, 422);
  assert.ok(ruim.json.erro.campos.motivo);
  assert.equal((await patch({ problema: null })).status, 422);
  assert.equal((await patch({ problema: { motivo: "outro", nota: "x".repeat(501) } })).status, 422);
  assert.equal((await patch({ problema: { resolucao: "Reenviado" } })).status, 409); // nada aberto ainda

  // abrir: não muda o status nem o prazo de pagamento (senão o pedido nunca expira e o estoque fica preso)
  const aberto = await patch({ problema: { motivo: "nao_chegou", nota: " Vizinho não recebeu " } });
  assert.equal(aberto.status, 200, JSON.stringify(aberto.json));
  assert.equal(aberto.json.status, "aguardando_pagamento");
  assert.equal(aberto.json.problema.motivo, "nao_chegou");
  assert.equal(aberto.json.problema.nota, "Vizinho não recebeu");
  assert.equal(aberto.json.problema.resolvidoEm, null);
  assert.ok((await db.query("select pagamento_expira_em from pedidos where id = $1", [o.id])).rows[0].pagamento_expira_em);
  assert.equal((await patch({ problema: { motivo: "defeito" } })).status, 409); // um aberto por vez
  const naLista = await req("GET", `/api/admin/pedidos?busca=${o.numero}`, { cookie: adm });
  assert.equal(naLista.json.itens.find((x) => x.id === o.id).problema.motivo, "nao_chegou");

  // o cliente paga e o pedido anda com o problema aberto; nenhuma resposta dele traz o problema
  const pg = await req("POST", `/api/pedidos/${o.id}/pagamento`, { cookie: c, corpo: { metodo: "pix" } });
  assert.equal(pg.status, 200, JSON.stringify(pg.json));
  semRastro(pg.json.pedido);
  await db.query("update simulacoes set executar_em = now() - interval '1 second' where pedido_id = $1", [o.id]);
  semRastro((await req("GET", `/api/pedidos/${o.id}`, { cookie: c })).json);
  const andou = await patch({ status: "separado" });
  assert.equal(andou.json.status, "separado");
  assert.equal(andou.json.problema.resolvidoEm, null);

  // resolver
  assert.equal((await patch({ problema: { resolucao: "  " } })).status, 422);
  const ok = await patch({ problema: { resolucao: "Reenviado hoje" } });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.problema.motivo, "nao_chegou");
  assert.equal(ok.json.problema.resolucao, "Reenviado hoje");
  assert.ok(ok.json.problema.resolvidoEm && ok.json.problema.resolvidoPor);
  assert.deepEqual(ok.json.historico.map((h) => h.evento || h.status),
    ["aguardando_pagamento", "problema_aberto", "pago", "separado", "problema_resolvido"]);

  const minhas = await req("GET", "/api/conta/pedidos", { cookie: c });
  assert.equal(minhas.status, 200, JSON.stringify(minhas.json));
  minhas.json.itens.forEach(semRastro);
  semRastro((await req("GET", `/api/conta/pedidos/${o.id}`, { cookie: c })).json);
});

test("pedido pelo correio guarda o serviço cotado (PAC ou SEDEX) para a loja postar por ele", async () => {
  // outro IP: o cadastro tem limite de 10 por IP e os testes acima já usaram
  const cad = await app.inject({ method: "POST", url: "/api/auth/cadastro", remoteAddress: "10.0.0.77", payload: { nome: "Cliente Correio", email: "correio@teste.local", senha: "senha-cliente-1", telefone: "62999990000", nascimento: "1990-01-01", aceiteLgpd: true } });
  assert.equal(cad.statusCode, 201, cad.body);
  const c = cookieDe(cad);
  const orig = globalThis.fetch, env = { t: process.env.MELHOR_ENVIO_TOKEN, o: process.env.CEP_ORIGEM };
  process.env.MELHOR_ENVIO_TOKEN = "tk"; process.env.CEP_ORIGEM = "74843640";
  globalThis.fetch = async () => ({ ok: true, json: async () => [{ id: 1, name: "PAC", custom_price: "30.00", custom_delivery_time: 8 }, { id: 2, name: "SEDEX", custom_price: "25.50", custom_delivery_time: 3 }] });
  try {
    const r = await req("POST", "/api/pedidos", { cookie: c, corpo: { itens: [{ produtoId: "a011", quantidade: 1 }], entrega: { ...ENT, cep: "01310100", cidade: "São Paulo", uf: "SP" } } });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.frete, 2550);
    assert.equal(r.json.entrega.tipo, "correio");
    assert.equal(r.json.entrega.servico, "SEDEX");
  } finally {
    globalThis.fetch = orig;
    if (env.t === undefined) delete process.env.MELHOR_ENVIO_TOKEN; else process.env.MELHOR_ENVIO_TOKEN = env.t;
    if (env.o === undefined) delete process.env.CEP_ORIGEM; else process.env.CEP_ORIGEM = env.o;
  }
});

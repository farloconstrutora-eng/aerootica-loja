// Defeitos do painel corrigidos na FARLO-239: estorno que falha, pagamento que chega em pedido cancelado,
// venda no balcão sem estoque e busca de cliente por e-mail com número.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";

let db, app, adm, cli;
const ENT = { cep: "74000000", rua: "Rua Teste", numero: "1", bairro: "Centro", cidade: "Goiânia", uf: "GO" };
const cookieDe = (r) => [].concat(r.headers["set-cookie"]).map((x) => x.split(";")[0]).join("; ");
async function req(method, url, cookie, payload) {
  const r = await app.inject({ method, url, payload, headers: { cookie } });
  return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null };
}
async function cadastro(nome, email, telefone) {
  const r = await app.inject({ method: "POST", url: "/api/auth/cadastro", payload: { nome, email, telefone, senha: "senha-cliente-1", nascimento: "1990-01-01", aceiteLgpd: true } });
  assert.equal(r.statusCode, 201, r.body);
  return cookieDe(r);
}
async function pedido(produtoId) {
  const r = await req("POST", "/api/pedidos", cli, { itens: [{ produtoId, quantidade: 1 }], entrega: ENT });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json;
}
const ver = async (id) => (await req("GET", `/api/admin/pedidos/${id}`, adm)).json;
const avisos = async (id) => (await db.query("select tipo from notificacoes where pedido_id = $1 order by criada_em, id", [id])).rows.map((n) => n.tipo);
/* faz o Asaas "recusar" o estorno durante fn */
async function semEstorno(fn) {
  const { estornar } = app.pagador;
  app.pagador.estornar = async () => { throw new Error("recusado"); };
  try { return await fn(); } finally { app.pagador.estornar = estornar; }
}

before(async () => {
  process.env.ADMIN_EMAIL = "admin@teste.local";
  process.env.ADMIN_SENHA = "senha-admin-123";
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  app = await montarApp({ db, cfg: lerConfig({}), logger: false });
  adm = cookieDe(await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "admin@teste.local", senha: "senha-admin-123" } }));
  cli = await cadastro("Joana Exemplo", "joana1@teste.local", "62999990001");
  await cadastro("Paula Exemplo", "paula2@teste.local", "11988881234");
});
after(async () => { await app.close(); await db.fechar(); });

test("estorno que falhou e a loja fez pelo app do Asaas: a confirmação tira o aviso", async () => {
  const o = await pedido("a003");
  await app.pedidos.confirmarPagamento(o.id);
  await semEstorno(() => req("PATCH", `/api/admin/pedidos/${o.id}`, adm, { status: "cancelado" }));
  assert.equal((await ver(o.id)).pagamento.status, "estorno_falhou");
  assert.equal(await app.pedidos.concluirEstorno(o.id), "estornado");
  assert.equal((await ver(o.id)).pagamento.status, "estornado");
  assert.deepEqual(await avisos(o.id), ["pedido_pago", "estorno_falhou", "pedido_estornado"]);
});

test("pagamento que chega em pedido cancelado é devolvido uma vez só", async () => {
  const o = await pedido("a004");
  await req("PATCH", `/api/admin/pedidos/${o.id}`, adm, { status: "cancelado" });
  assert.equal(await app.pedidos.confirmarPagamento(o.id), "estorno_de_cancelado");
  assert.equal((await ver(o.id)).pagamento.status, "estorno_pendente");
  assert.equal(await app.pedidos.confirmarPagamento(o.id), "ignorado(cancelado)"); // o Asaas manda CONFIRMED e RECEIVED
  assert.equal(await app.pedidos.concluirEstorno(o.id), "estornado");
  assert.equal(await app.pedidos.confirmarPagamento(o.id), "ignorado(cancelado)");
});

test("Pix simulado de pedido cancelado não se confirma depois", async () => {
  const o = await pedido("a005");
  assert.equal((await req("POST", `/api/pedidos/${o.id}/pagamento`, cli, { metodo: "pix" })).status, 200);
  await req("PATCH", `/api/admin/pedidos/${o.id}`, adm, { status: "cancelado" });
  assert.equal((await db.query("select 1 from simulacoes where pedido_id = $1", [o.id])).rows.length, 0);
  assert.equal((await ver(o.id)).pagamento.status, "pendente");
});

test("pagamento depois do prazo, sem estoque, com estorno recusado: a loja é avisada", async () => {
  await req("PATCH", "/api/admin/produtos/a006", adm, { estoque: 1 });
  const o = await pedido("a006");
  await db.query("update pedidos set pagamento_expira_em = now() - interval '1 minute' where id = $1", [o.id]);
  await app.pedidos.expirarVencidos();
  await db.query("update produtos set estoque = 0 where id = 'a006'");
  await semEstorno(() => app.pedidos.confirmarPagamento(o.id));
  const pg = (await ver(o.id)).pagamento;
  assert.equal(pg.status, "estorno_falhou");
  assert.equal(pg.estornadoEm, undefined);
  assert.ok((await avisos(o.id)).includes("estorno_falhou"));
  // o segundo aviso do mesmo pagamento (RECEIVED, ou outra parcela) não reabre o pedido, nem com a peça de volta ao estoque
  await db.query("update produtos set estoque = 1 where id = 'a006'");
  const antes = await avisos(o.id);
  assert.equal(await app.pedidos.confirmarPagamento(o.id), "ignorado(expirado)");
  assert.equal((await ver(o.id)).pagamento.status, "estorno_falhou");
  assert.deepEqual(await avisos(o.id), antes);
});

test("\"Vendi na loja\" com estoque zerado avisa e não registra saída", async () => {
  const saidas = async (id) => (await db.query("select count(*)::int as n from movimentos_estoque where produto_id = $1", [id])).rows[0].n;
  await req("PATCH", "/api/admin/produtos/a007", adm, { estoque: 0 });
  const antes = await saidas("a007");
  const r = await req("POST", "/api/admin/produtos/a007/estoque", adm, { ajuste: -1, motivo: "venda na loja" });
  assert.equal(r.status, 409);
  assert.equal(r.json.erro.codigo, "sem_estoque");
  assert.equal(await saidas("a007"), antes);

  // cor zerada, com o produto ainda em estoque pela outra cor
  await req("POST", "/api/admin/produtos/a008/cores", adm, { nome: "Azul", estoque: 0 });
  const cores = (await req("POST", "/api/admin/produtos/a008/cores", adm, { nome: "Preto", estoque: 2 })).json.cores;
  const vender = (c) => req("POST", "/api/admin/produtos/a008/estoque", adm, { ajuste: -1, motivo: "venda na loja", corId: c.id });
  assert.equal((await vender(cores[0])).status, 409);
  assert.equal((await vender(cores[1])).json.estoque, 1);
});

test("aviso de peça acabando: só na passagem para 2 ou menos, pela venda na loja, pelo site e por cor", async () => {
  const lista = async () => (await db.query("select titulo, texto, pedido_id from notificacoes where tipo = 'estoque_baixo' order by criada_em, id")).rows;
  const vender = (id, ajuste, corId) => req("POST", `/api/admin/produtos/${id}/estoque`, adm, { ajuste, motivo: "venda na loja", corId });
  const { nome } = (await db.query("select nome from produtos where id = 'a010'")).rows[0];
  await req("PATCH", "/api/admin/produtos/a010", adm, { estoque: 4 });
  await vender("a010", -1);
  assert.equal((await lista()).length, 0); // 4 → 3
  await pedido("a010");
  assert.deepEqual(await lista(), [{ titulo: `Acabando: ${nome}`, texto: "Restam 2 peças no estoque.", pedido_id: null }]); // 3 → 2 pelo site
  await vender("a010", -1);
  assert.equal((await lista()).length, 1); // 2 → 1: já avisou
  await vender("a010", 5);
  await vender("a010", -4);
  assert.equal((await lista()).length, 1); // passou de novo, mas o aviso anterior não foi lido
  await req("POST", "/api/admin/notificacoes/lidas", adm);
  await vender("a010", 5);
  await vender("a010", -7);
  assert.equal((await lista()).at(-1).texto, "Acabou o estoque.");

  const cor = (await req("POST", "/api/admin/produtos/a011/cores", adm, { nome: "Azul", estoque: 3 })).json.cores[0];
  await req("POST", "/api/admin/produtos/a011/cores", adm, { nome: "Preto", estoque: 9 });
  await vender("a011", -2, cor.id);
  const ultimo = (await lista()).at(-1);
  assert.match(ultimo.titulo, /\(cor Azul\)$/);
  assert.equal(ultimo.texto, "Resta 1 peça no estoque.");
});

test("\"Sem comprar há mais de 6 meses\" não traz quem nunca comprou", async () => {
  const parados = async () => (await req("GET", "/api/admin/clientes?semComprarDias=180", adm)).json.itens.map((c) => c.nome);
  assert.deepEqual(await parados(), []); // Paula nunca comprou
  const o = await pedido("a012");
  await app.pedidos.confirmarPagamento(o.id);
  await db.query("update pedidos set criado_em = now() - interval '200 days'");
  assert.deepEqual(await parados(), ["Joana Exemplo"]);
});

test("busca de cliente e de pedido: número no e-mail ou no nome não acha todo telefone", async () => {
  const nomes = async (q) => (await req("GET", `/api/admin/clientes?busca=${encodeURIComponent(q)}`, adm)).json.itens.map((c) => c.nome);
  assert.deepEqual(await nomes("joana1@"), ["Joana Exemplo"]);
  assert.deepEqual(await nomes("paula2@teste.local"), ["Paula Exemplo"]);
  assert.deepEqual(await nomes("(11) 98888-1234"), ["Paula Exemplo"]);
  assert.deepEqual(await nomes("+55 11 98888-1234"), ["Paula Exemplo"]);
  assert.equal((await req("GET", "/api/admin/pedidos?busca=armando1", adm)).json.total, 0);
});

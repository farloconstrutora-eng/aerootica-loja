// Correções do painel (revisão de 31/12): edição em dois aparelhos, repetição depois de queda de rede e o que não pode sumir calado.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";

let db, app, adm, jpg, clientes = 0;
const ENT = { cep: "74000000", rua: "Rua Teste", numero: "1", bairro: "Centro", cidade: "Goiânia", uf: "GO" };
const cookieDe = (r) => [].concat(r.headers["set-cookie"]).map((x) => x.split(";")[0]).join("; ");
async function req(method, url, payload, { cookie = adm, op } = {}) {
  const r = await app.inject({ method, url, payload, headers: { cookie, ...(op ? { "idempotency-key": op } : {}) } });
  return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null };
}
async function enviarFoto(id, { op, cor } = {}) {
  const r = await app.inject({ method: "POST", url: `/api/admin/produtos/${id}/fotos${cor ? `?cor=${cor}` : ""}`,
    headers: { cookie: adm, "content-type": "multipart/form-data; boundary=X", ...(op ? { "idempotency-key": op } : {}) },
    payload: Buffer.concat([Buffer.from('--X\r\nContent-Disposition: form-data; name="foto"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'), jpg, Buffer.from("\r\n--X--\r\n")]) });
  return { status: r.statusCode, json: JSON.parse(r.body) };
}
const P = "/api/admin/produtos";
const ver = async (id) => (await req("GET", `${P}/${id}`)).json;
/* um cliente por compra: cada pedido fica esperando pagamento, e a loja pode limitar quantos um cliente deixa abertos */
async function comprar(itens) {
  const r = await app.inject({ method: "POST", url: "/api/auth/cadastro", payload: { nome: "Joana Exemplo", email: `joana${++clientes}@teste.local`, telefone: "62999990001", senha: "senha-cliente-1", nascimento: "1990-01-01", aceiteLgpd: true } });
  return req("POST", "/api/pedidos", { itens, entrega: ENT }, { cookie: cookieDe(r) });
}
const urls = (p) => p.fotos.map((f) => f.url);
const tirar = (id, url, op) => req("DELETE", `${P}/${id}/fotos?url=${encodeURIComponent(url)}`, undefined, { op });

before(async () => {
  process.env.ADMIN_EMAIL = "admin@teste.local";
  process.env.ADMIN_SENHA = "senha-admin-123";
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  app = await montarApp({ db, cfg: lerConfig({}), logger: false });
  adm = cookieDe(await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "admin@teste.local", senha: "senha-admin-123" } }));
  jpg = await sharp({ create: { width: 80, height: 40, channels: 3, background: "#c0a080" } }).jpeg().toBuffer();
});
after(async () => { await app.close(); await db.fechar(); });

test("estoque editado com a tela velha não desfaz a venda feita pelo site", async () => {
  await req("PATCH", `${P}/a050`, { estoque: 5 });
  assert.equal((await comprar([{ produtoId: "a050", quantidade: 3 }])).status, 201);
  assert.equal((await req("PATCH", `${P}/a050`, { estoque: 6, estoqueBase: 5 })).json.estoque, 3); // chegou 1: 2 + 1
  assert.equal((await req("PATCH", `${P}/a050`, { estoque: 0, estoqueBase: 5 })).json.estoque, 0); // nunca negativo
  assert.equal((await req("PATCH", `${P}/a050`, { estoque: 9 })).json.estoque, 9); // sem o campo novo, vale o digitado
});

test("estoque de cor editado com a tela velha não desfaz a venda; o total segue a soma", async () => {
  const c = (await req("POST", `${P}/a051/cores`, { nome: "Azul", estoque: 5 })).json.cores[0];
  assert.equal((await comprar([{ produtoId: "a051", corId: c.id, quantidade: 2 }])).status, 201);
  const p = (await req("PATCH", `${P}/a051/cores/${c.id}`, { estoque: 6, estoqueBase: 5 })).json;
  assert.deepEqual([p.cores[0].estoque, p.estoque], [4, 4]);
  // sem estoque próprio → com (e o contrário): vale o que foi digitado
  assert.equal((await req("PATCH", `${P}/a051/cores/${c.id}`, { estoque: null, estoqueBase: 4 })).json.cores[0].estoque, null);
  assert.equal((await req("PATCH", `${P}/a051/cores/${c.id}`, { estoque: 2, estoqueBase: null })).json.cores[0].estoque, 2);
});

test("salvar um campo não apaga a marca nem os outros campos", async () => {
  const antes = await ver("a052");
  assert.ok(antes.marca);
  const depois = (await req("PATCH", `${P}/a052`, { descricao: "Texto novo" })).json;
  const { descricao: _a, atualizadoEm: _b, ...x } = antes;
  const { descricao, atualizadoEm: _c, ...y } = depois;
  assert.equal(descricao, "Texto novo");
  assert.deepEqual(y, x);
});

test("foto é apagada pela url: a tela velha não apaga a foto errada", async () => {
  const [original] = urls(await ver("a053"));
  const a = (await enviarFoto("a053")).json.fotoNova;
  const b = (await enviarFoto("a053")).json.fotoNova;
  assert.deepEqual(urls(await ver("a053")), [original, a, b]);
  await tirar("a053", original); // um aparelho tira a 1ª; o outro, com a lista antiga, tira a do meio
  assert.deepEqual(urls((await tirar("a053", a)).json), [b]);
  const r = await tirar("a053", a);
  assert.equal(r.status, 409);
  assert.equal(r.json.erro.codigo, "fotos_mudaram");
  assert.deepEqual(urls(await ver("a053")), [b]);
  assert.equal((await req("DELETE", `${P}/a053/fotos/0`)).status, 404); // a rota por posição saiu
});

test("ordem das fotos pela url; lista que mudou dá 409 e não perde foto", async () => {
  const [o] = urls(await ver("a054"));
  const a = (await enviarFoto("a054")).json.fotoNova;
  assert.deepEqual(urls((await req("PUT", `${P}/a054/fotos/ordem`, { ordem: [a, o] })).json), [a, o]);
  for (const ordem of [[a], [a, o, "/api/fotos/x.webp"], [a, a]]) {
    const r = await req("PUT", `${P}/a054/fotos/ordem`, { ordem });
    assert.deepEqual([r.status, r.json.erro.codigo], [409, "fotos_mudaram"]);
  }
  assert.equal((await req("PUT", `${P}/a054/fotos/ordem`, {})).status, 422);
  assert.deepEqual(urls(await ver("a054")), [a, o]);
});

test("repetir a mesma operação não duplica produto, foto, cor nem estoque", async () => {
  const novo = { nome: "Peça Repetida", categoria: "sol", linha: "propria", preco: 9990, estoque: 2 };
  const p1 = (await req("POST", P, novo, { op: "op-produto" })).json;
  const p2 = await req("POST", P, novo, { op: "op-produto" });
  assert.deepEqual([p2.status, p2.json.id], [201, p1.id]);
  assert.equal((await req("GET", `${P}?busca=Repetida`)).json.itens.length, 1);

  const f1 = (await enviarFoto(p1.id, { op: "op-foto" })).json;
  const f2 = (await enviarFoto(p1.id, { op: "op-foto" })).json;
  assert.equal(f2.fotoNova, f1.fotoNova);
  assert.equal(f2.fotos.length, 1);

  const c1 = (await req("POST", `${P}/${p1.id}/cores`, { nome: "Azul" }, { op: "op-cor" })).json;
  const c2 = (await req("POST", `${P}/${p1.id}/cores`, { nome: "Azul" }, { op: "op-cor" })).json;
  assert.equal(c2.corNova, c1.corNova);
  assert.equal(c2.cores.length, 1);

  for (let i = 0; i < 2; i++) await req("PATCH", `${P}/${p1.id}`, { estoque: 5, estoqueBase: 2 }, { op: "op-estoque" });
  assert.equal((await ver(p1.id)).estoque, 5);
  for (let i = 0; i < 2; i++) await req("POST", `${P}/${p1.id}/estoque`, { ajuste: -1, motivo: "venda na loja" }, { op: "op-venda" });
  assert.equal((await ver(p1.id)).estoque, 4);

  // apagar: a repetição responde bem, em vez de reclamar que já não existe
  assert.equal((await tirar(p1.id, f1.fotoNova, "op-tira")).status, 200);
  assert.equal((await tirar(p1.id, f1.fotoNova, "op-tira")).status, 200);
  for (let i = 0; i < 2; i++) assert.equal((await req("DELETE", `${P}/${p1.id}/cores/${c1.corNova}`, undefined, { op: "op-tira-cor" })).status, 200);
});

test("a 8ª foto repetida não esbarra no limite; a 9ª sim", async () => {
  for (let i = 1; i < 7; i++) await enviarFoto("a055");
  assert.equal((await enviarFoto("a055", { op: "op-oitava" })).json.fotos.length, 8);
  assert.equal((await enviarFoto("a055", { op: "op-oitava" })).status, 200);
  assert.equal((await enviarFoto("a055")).status, 422);
});

test("operação recusada não fica marcada como feita", async () => {
  assert.equal((await req("PATCH", `${P}/a056`, { precoPromocional: 99999999 }, { op: "op-x" })).status, 422);
  assert.equal((await req("PATCH", `${P}/a056`, { precoPromocional: 9000, preco: 100 }, { op: "op-x" })).status, 422);
  assert.equal((await req("PATCH", `${P}/a056`, { precoPromocional: 9000 }, { op: "op-x" })).json.precoPromocional, 9000);
});

test("preço alto demais dá 422 com o motivo, e não erro 500", async () => {
  const r = await req("PATCH", `${P}/a056`, { preco: 999999999900 });
  assert.equal(r.status, 422);
  assert.equal(r.json.erro.campos.preco, "O preço máximo é R$ 99.999,99.");
  const pr = await req("PATCH", `${P}/a056`, { precoPromocional: -5 });
  assert.deepEqual([pr.status, pr.json.erro.campos.precoPromocional], [422, "Informe o preço."]);
});

test("cor com pedido que ainda pode ser cancelado não é apagada; depois do envio, é", async () => {
  await req("PATCH", `${P}/a057`, { estoque: 0 });
  await req("POST", `${P}/a057/cores`, { nome: "Azul", estoque: 1 });
  const [azul, preto] = (await req("POST", `${P}/a057/cores`, { nome: "Preto", estoque: 2 })).json.cores;
  const o = (await comprar([{ produtoId: "a057", corId: azul.id, quantidade: 1 }])).json;
  const r = await req("DELETE", `${P}/a057/cores/${azul.id}`);
  assert.deepEqual([r.status, r.json.erro.codigo], [409, "cor_com_pedido"]);
  assert.ok(r.json.erro.mensagem.includes(`nº ${o.numero}`));
  assert.equal((await req("DELETE", `${P}/a057/cores/${preto.id}`)).status, 200); // sem pedido, apaga
  // cancelou: a peça volta para a cor
  await req("PATCH", `/api/admin/pedidos/${o.id}`, { status: "cancelado" });
  assert.deepEqual(((p) => [p.estoque, p.cores[0].estoque])(await ver("a057")), [1, 1]);
  assert.equal((await req("DELETE", `${P}/a057/cores/${azul.id}`)).status, 200);
});

test("pedido de um registro que virou cor na junção também segura a cor", async () => {
  const o = (await comprar([{ produtoId: "a059", quantidade: 1 }])).json;
  const cor = (await req("POST", `${P}/a058/cores`, { nome: "Preto", estoque: 1 })).json.corNova;
  await db.query("update produtos set ativo = false where id = 'a059'");
  await db.query("insert into produto_redirecionamentos (id_antigo, produto_id, cor_id) values ('a059', 'a058', $1)", [cor]);
  const r = await req("DELETE", `${P}/a058/cores/${cor}`);
  assert.equal(r.status, 409);
  assert.ok(r.json.erro.mensagem.includes(o.numero));
});

test("apagar produto juntado, ou com pedido, só esconde: o link antigo continua abrindo", async () => {
  await db.query("update produtos set ativo = false where id = 'a061'");
  await db.query("insert into produto_redirecionamentos (id_antigo, produto_id) values ('a061', 'a060')");
  assert.equal((await req("DELETE", `${P}/a061`)).status, 204);
  assert.equal((await app.inject("/api/produtos/a061")).json().id, "a060");
  await db.query("insert into juncao_backup (produto_id, antes) values ('a063', $1)", [JSON.stringify({ registros: [{ id: "a063" }, { id: "a062" }] })]);
  assert.equal((await req("DELETE", `${P}/a062`)).status, 204);
  assert.equal((await ver("a062")).ativo, false);
  // sem pedido e sem junção: apaga de verdade; de novo, 404
  assert.equal((await req("DELETE", `${P}/a064`)).status, 204);
  assert.equal((await req("GET", `${P}/a064`)).status, 404);
  assert.equal((await req("DELETE", `${P}/a064`)).status, 404);
});

test("nome com cifrão não estraga o HTML da página inicial", async () => {
  await req("PATCH", `${P}/a065`, { nome: "Peça $' de R$ 50" });
  await req("PUT", "/api/admin/topo/1", { ativo: true, produtoId: "a065" });
  const v = JSON.parse((await db.query("select valor from configuracoes where chave = 'topo_foto_1'")).rows[0].valor);
  await db.query("update configuracoes set valor = $1 where chave = 'topo_foto_1'", [JSON.stringify({ ...v, imagem: ["ft_a", "ft_b"] })]);
  assert.ok((await app.inject("/entrega/modelo-800/index.html")).body.includes(`alt="Foto com Peça $' de R$ 50."`));
});

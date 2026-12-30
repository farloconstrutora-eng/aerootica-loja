// Botão das fotos do topo: o painel escolhe o produto e a loja recebe o link.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";

let db, app, adm, cli;
const cookieDe = (r) => [].concat(r.headers["set-cookie"]).map((x) => x.split(";")[0]).join("; ");
async function req(method, url, cookie, payload) {
  const r = await app.inject({ method, url, payload, headers: cookie ? { cookie } : {} });
  return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null };
}
const salvar = (n, d) => req("PUT", `/api/admin/topo/${n}`, adm, { ativo: true, ...d });
const naLoja = async (n) => (await req("GET", "/api/topo")).json.fotos[n - 1];

before(async () => {
  process.env.ADMIN_EMAIL = "admin@teste.local";
  process.env.ADMIN_SENHA = "senha-admin-123";
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  app = await montarApp({ db, cfg: lerConfig({}), logger: false });
  adm = cookieDe(await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "admin@teste.local", senha: "senha-admin-123" } }));
  cli = cookieDe(await app.inject({ method: "POST", url: "/api/auth/cadastro", payload: { nome: "Joana Exemplo", email: "joana@teste.local", telefone: "62999990001", senha: "senha-cliente-1", nascimento: "1990-01-01", aceiteLgpd: true } }));
});
after(async () => { await app.close(); await db.fechar(); });

test("sem nada salvo, as 5 fotos têm botão e vão para a vitrine", async () => {
  const { status, json } = await req("GET", "/api/topo");
  assert.equal(status, 200);
  assert.equal(json.fotos.length, 5);
  for (const f of json.fotos) assert.deepEqual({ ...f, foto: 0 }, { foto: 0, ativo: true, texto: "Ver óculos", produto: null, imagem: null });
});

test("só a conta da loja lê e muda os botões pelo painel", async () => {
  assert.equal((await req("GET", "/api/admin/topo")).status, 401);
  assert.equal((await req("GET", "/api/admin/topo", cli)).status, 403);
  assert.equal((await req("PUT", "/api/admin/topo/1", null, { ativo: false })).status, 401);
  assert.equal((await req("PUT", "/api/admin/topo/1", cli, { ativo: false })).status, 403);
  assert.equal((await naLoja(1)).ativo, true);
});

test("produto e texto escolhidos chegam na loja, sem mexer nas outras fotos", async () => {
  const r = await salvar(2, { produtoId: "a005", texto: "  Quero este " });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const f = await naLoja(2);
  assert.equal(f.produto.id, "a005");
  assert.equal(f.texto, "Quero este");
  assert.equal((await naLoja(1)).produto, null);
  await salvar(2, { ativo: false, produtoId: "a005" });
  assert.equal((await naLoja(2)).ativo, false);
});

test("produto que sai da loja: o botão volta para a vitrine e o painel continua sabendo qual era", async () => {
  await salvar(3, { produtoId: "a006" });
  await db.query("update produtos set ativo = false where id = 'a006'");
  assert.equal((await naLoja(3)).produto, null);
  const f = (await req("GET", "/api/admin/topo", adm)).json.fotos[2];
  assert.equal(f.produtoId, "a006");
  assert.equal(f.produto, null);
  assert.equal((await salvar(3, { produtoId: "a006" })).status, 422);
  await db.query("update produtos set ativo = true where id = 'a006'");
  assert.equal((await naLoja(3)).produto.id, "a006");
});

test("cor: vai no link; cor desativada sai do link; cor de outro produto é recusada", async () => {
  const p = (await req("POST", "/api/admin/produtos/a007/cores", adm, { nome: "Azul" })).json;
  const cor = p.cores.at(-1).id;
  assert.equal((await salvar(4, { produtoId: "a007", corId: cor })).status, 200);
  assert.equal((await naLoja(4)).produto.cor, cor);
  assert.equal((await salvar(4, { produtoId: "a008", corId: cor })).status, 422);
  await db.query("update produto_cores set ativo = false where id = $1", [cor]);
  assert.deepEqual([(await naLoja(4)).produto.id, (await naLoja(4)).produto.cor], ["a007", null]);
});

test("registro juntado a outro produto leva ao que ficou", async () => {
  await salvar(5, { produtoId: "a009" });
  await db.query("update produtos set ativo = false where id = 'a009'");
  const cols = (await db.query("select column_name from information_schema.columns where table_name = 'produto_redirecionamentos'")).rows.map((r) => r.column_name);
  assert.ok(cols.includes("id_antigo"));
  const cor = (await req("POST", "/api/admin/produtos/a010/cores", adm, { nome: "Preto" })).json.cores.at(-1).id;
  await db.query("insert into produto_redirecionamentos (id_antigo, produto_id, cor_id) values ('a009', 'a010', $1)", [cor]);
  assert.deepEqual((({ id, cor: c }) => [id, c])((await naLoja(5)).produto), ["a010", cor]);
});

test("recusa foto que não existe, produto inventado e texto comprido", async () => {
  for (const n of ["0", "6", "x", "1.5"]) assert.equal((await salvar(n, {})).status, 404);
  assert.equal((await salvar(1, { produtoId: "nao-existe" })).status, 422);
  assert.equal((await salvar(1, { texto: "x".repeat(25) })).status, 422);
  assert.equal((await req("PUT", "/api/admin/topo/1", adm, { texto: "sem ativo" })).status, 422);
});

test("imagem da foto: troca, chega no HTML da página inicial e volta para a original", async () => {
  const sharp = (await import("sharp")).default;
  const png = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#c0a080" } }).png().toBuffer();
  const enviar = (cookie) => app.inject({ method: "POST", url: "/api/admin/topo/2/imagem", headers: { cookie, "content-type": "multipart/form-data; boundary=X" },
    payload: Buffer.concat([Buffer.from('--X\r\nContent-Disposition: form-data; name="foto"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'), png, Buffer.from("\r\n--X--\r\n")]) });
  assert.equal((await enviar(cli)).statusCode, 403);
  const r = await enviar(adm);
  assert.equal(r.statusCode, 200, r.body);
  const im = r.json().imagem;
  const f = await app.inject(im.url);
  assert.equal(f.statusCode, 200);
  const m = await sharp(f.rawPayload).metadata();
  assert.deepEqual([m.width, m.height], [900, 1200]);
  assert.equal((await naLoja(2)).imagem.url480, im.url480);
  const html = (await app.inject("/entrega/modelo-800/index.html")).body;
  assert.ok(html.includes(`src="${im.url}"`) && html.includes(`${im.url480} 480w`), "a foto nova já vai no HTML");
  assert.ok(!html.includes('src="../assets/img/site/topo-2-900.webp'));
  // mudar o botão não perde a imagem; enviar outra apaga a anterior
  await salvar(2, { texto: "Quero" });
  assert.equal((await naLoja(2)).imagem.url, im.url);
  const r2 = await enviar(adm);
  assert.equal((await app.inject(im.url)).statusCode, 404);
  assert.equal((await req("DELETE", "/api/admin/topo/2/imagem", adm)).status, 200);
  assert.equal((await naLoja(2)).imagem, null);
  assert.equal((await app.inject(r2.json().imagem.url)).statusCode, 404);
  assert.ok((await app.inject("/entrega/modelo-800/index.html")).body.includes('src="../assets/img/site/topo-2-900.webp'));
});

// Correções da vitrine (revisão de 31/12): busca por palavras, marca da linha própria, número e página gigantes.
// A mesma busca roda no modo demo (entrega/assets/js/api.js): o último teste confere que os dois respondem igual.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";

let db, app, adm;
const cookieDe = (r) => [].concat(r.headers["set-cookie"]).map((x) => x.split(";")[0]).join("; ");
const get = async (url) => { const r = await app.inject({ url, headers: { cookie: adm } }); return { status: r.statusCode, json: r.json() }; };
const busca = async (t, rota = "produtos") => (await get(`/api/${rota}?busca=${encodeURIComponent(t)}`)).json.itens;
const ids = async (t, rota) => (await busca(t, rota)).map((p) => p.id);

before(async () => {
  process.env.ADMIN_EMAIL = "admin@teste.local";
  process.env.ADMIN_SENHA = "senha-admin-123";
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  app = await montarApp({ db, cfg: lerConfig({}), logger: false });
  adm = cookieDe(await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "admin@teste.local", senha: "senha-admin-123" } }));
});
after(async () => { await app.close(); await db.fechar(); });

test("busca: duas palavras casam em qualquer ordem, e óculos/armação não filtram", async () => {
  const gp = await busca("gatinho preto");
  assert.ok(gp.length > 3, "a frase exata só achava 3");
  assert.ok(gp.every((p) => /gatinho/i.test(p.nome) && /pret[oa]/i.test(p.nome)));
  assert.deepEqual(await ids("preto gatinho"), gp.map((p) => p.id));
  const preta = await ids("preta");
  assert.ok(preta.length);
  assert.deepEqual(await ids("armação preta"), preta);
  assert.deepEqual(await ids("Óculos de cor PRETA"), preta);
  assert.equal((await ids("óculos")).length, 185);
  assert.deepEqual(await ids("gatinho xyz"), []);
});

test("busca: masculino, feminino e plural acham as mesmas peças", async () => {
  for (const [a, b] of [["redondo", "redonda"], ["quadrados", "quadrada"], ["pretas", "preto"], ["azuis", "azul"], ["marrons", "marrom"], ["retangulares", "retangular"]]) {
    const l = await ids(a);
    assert.ok(l.length, a);
    assert.deepEqual(l, await ids(b), `${a} = ${b}`);
  }
  // "rosa" não pode virar "ros" e trazer rosé e grosso
  assert.ok((await busca("rosa")).every((p) => /rosa/i.test(`${p.nome} ${p.marca}`)));
});

test("busca: cada palavra pode estar no nome, na marca, numa cor ou no tipo; cor escondida não conta", async () => {
  await db.query("insert into produto_cores (id, produto_id, nome, ordem, ativo) values ('cv1', 'a020', 'Lilás', 0, true), ('cv2', 'a021', 'Lilás', 0, false)");
  await db.query("update produtos set categoria = 'sol' where id = 'a020'");
  assert.deepEqual(await ids("lilas"), ["a020"]);
  assert.deepEqual(await ids("óculos de sol lilás"), ["a020"]);
  assert.deepEqual(await ids("sol"), ["a020"]);
  assert.equal((await ids("óculos de grau")).length, 184);
  assert.ok(!(await ids("grau lilás")).length);
  await db.query("delete from produto_cores where id in ('cv1', 'cv2')");
  await db.query("update produtos set categoria = 'armacoes' where id = 'a020'");
});

test("busca: % e _ valem como letra, e número continua achando a peça (também no painel)", async () => {
  for (const t of ["%", "_", "100%", "\\"]) assert.deepEqual(await ids(t), [], t);
  for (const t of ["81", "081", "nº 81", "n. 81", "a081", "óculos nº 81"]) {
    assert.deepEqual(await ids(t), ["a081"], t);
    assert.deepEqual(await ids(t, "admin/produtos"), ["a081"], `painel: ${t}`);
  }
  assert.deepEqual(await ids("gatinho preto", "admin/produtos"), await ids("gatinho preto"));
});

test("número gigante na busca ou na página não derruba a rota", async () => {
  for (const u of ["/api/produtos?busca=9999999999999999999999&pagina=1", "/api/produtos?pagina=99999999999999999999&porPagina=8", "/api/produtos?pagina=1e999"]) {
    const r = await get(u);
    assert.equal(r.status, 200, u);
    assert.deepEqual(r.json.itens, [], u);
  }
  assert.equal((await get("/api/produtos?pagina=99999999999999999999")).json.total, 185, "o total segue certo: a loja volta para a última página");
});

test("peça da linha própria sem marca sai como Aero, no filtro também; o banco não muda", async () => {
  const novo = await app.inject({ method: "POST", url: "/api/admin/produtos", headers: { cookie: adm },
    payload: { nome: "Peça nova da casa", categoria: "armacoes", linha: "propria", marca: null, preco: 15990 } });
  assert.equal(novo.statusCode, 201);
  const { id, marca } = novo.json();
  assert.equal(marca, "Aero");
  await db.query("update produtos set ativo = true where id = $1", [id]);
  const aero = (await get("/api/produtos?marca=Aero")).json.itens.map((p) => p.id);
  assert.ok(aero.includes(id));
  assert.deepEqual(aero, (await get("/api/produtos?linha=propria")).json.itens.map((p) => p.id));
  assert.ok((await ids("aero da casa")).includes(id));
  assert.equal((await db.query("select marca from produtos where id = $1", [id])).rows[0].marca, null);
  await db.query("update produtos set linha = 'grife' where id = $1", [id]);
  assert.equal((await get(`/api/produtos/${id}`)).json.marca, null, "grife sem marca continua sem marca");
  await db.query("delete from produtos where id = $1", [id]);
});

test("modo demo (api.js sem servidor) busca igual ao servidor", async () => {
  const guardado = new Map();
  const win = { localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) } };
  const ctx = vm.createContext({ window: win, localStorage: win.localStorage, setTimeout, console });
  const roda = async (f) => vm.runInContext(await readFile(new URL(f, import.meta.url), "utf8"), ctx);
  await roda("../../entrega/data/produtos.js");
  win.AERO_CORES_EXEMPLO = {}; // as cores de exemplo só existem no demo
  await roda("../../entrega/assets/js/api.js");
  const demo = async (f) => (await win.AeroAPI.loja.produtos(f)).itens.map((p) => p.id);
  const termos = ["", "óculos", "armação preta", "gatinho preto", "preto gatinho", "redondos", "azuis", "azul marinho", "óculos de sol", "grau", "vizzano", "gatinho vizzano",
    "morena rosa", "rosa", "retangulares", "marrons", "81", "nº 81", "a081", "óculos 81", "81 preto", "%", "_", "-", "xyz", "9999999999999999999999"];
  const l = await Promise.all(termos.map((t) => demo({ busca: t })));
  for (const [i, t] of termos.entries()) assert.deepEqual([...l[i]], await ids(t), `"${t}"`);
  assert.deepEqual([...await demo({ marca: "aero" })], (await get("/api/produtos?marca=aero")).json.itens.map((p) => p.id));
});

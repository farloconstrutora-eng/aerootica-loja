// Como o produto aparece na vitrine: foto da armação (padrão) ou foto de pose, escolhida no painel.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";

let db, app, adm;
const cookieDe = (r) => [].concat(r.headers["set-cookie"]).map((x) => x.split(";")[0]).join("; ");
async function req(method, url, payload) {
  const r = await app.inject({ method, url, payload, headers: { cookie: adm } });
  return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null };
}
const naLoja = async (id) => (await app.inject(`/api/produtos/${id}`)).json().vitrine;
const foto = (url) => JSON.stringify([{ url, alt: "x" }]);

before(async () => {
  process.env.ADMIN_EMAIL = "admin@teste.local";
  process.env.ADMIN_SENHA = "senha-admin-123";
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  app = await montarApp({ db, cfg: lerConfig({}), logger: false });
  adm = cookieDe(await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "admin@teste.local", senha: "senha-admin-123" } }));
  await db.query("update produtos set fotos = $2 where id = $1", ["a010", JSON.stringify([{ url: "/capa.webp", alt: "capa" }, { url: "/pose.webp", alt: "pose", w: 1200, h: 1600 }])]);
});
after(async () => { await app.close(); await db.fechar(); });

test("sem escolher nada, o produto aparece com a foto da armação", async () => {
  assert.deepEqual(await naLoja("a010"), { modo: "armacao", foto: null });
});

test("pose com uma foto do produto chega na loja; trocar para armação limpa a foto", async () => {
  const r = await req("PATCH", "/api/admin/produtos/a010", { vitrine: { modo: "pose", foto: "/pose.webp" } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(await naLoja("a010"), { modo: "pose", foto: "/pose.webp" });
  await req("PATCH", "/api/admin/produtos/a010", { nome: "Outro nome" });
  assert.equal((await naLoja("a010")).modo, "pose", "salvar outro campo não mexe na vitrine");
  await req("PATCH", "/api/admin/produtos/a010", { vitrine: { modo: "armacao", foto: "/pose.webp" } });
  assert.deepEqual(await naLoja("a010"), { modo: "armacao", foto: null });
});

test("recusa pose sem foto, com foto de outro produto ou modo inventado", async () => {
  assert.equal((await req("PATCH", "/api/admin/produtos/a010", { vitrine: { modo: "pose" } })).status, 422);
  const r = await req("PATCH", "/api/admin/produtos/a010", { vitrine: { modo: "pose", foto: "../assets/img/produtos/a011.webp" } });
  assert.equal(r.status, 422);
  assert.ok(r.json.erro.campos.vitrine);
  assert.equal((await req("PATCH", "/api/admin/produtos/a010", { vitrine: { modo: "grande" } })).status, 422);
});

test("foto de uma cor vale; apagar a cor volta para a foto da armação", async () => {
  const cor = (await req("POST", "/api/admin/produtos/a011/cores", { nome: "Preto" })).json.cores.at(-1).id;
  await db.query("update produto_cores set fotos = $2 where id = $1", [cor, foto("/cor-pose.webp")]);
  assert.equal((await req("PATCH", "/api/admin/produtos/a011", { vitrine: { modo: "pose", foto: "/cor-pose.webp" } })).status, 200);
  assert.equal((await naLoja("a011")).foto, "/cor-pose.webp");
  assert.equal((await req("DELETE", `/api/admin/produtos/a011/cores/${cor}`)).status, 200);
  assert.deepEqual(await naLoja("a011"), { modo: "armacao", foto: null });
});

test("apagar a foto de pose volta para a foto da armação; apagar outra foto não muda nada", async () => {
  await req("PATCH", "/api/admin/produtos/a010", { vitrine: { modo: "pose", foto: "/pose.webp" } });
  assert.equal((await req("DELETE", "/api/admin/produtos/a010/fotos?url=/capa.webp")).status, 200);
  assert.equal((await naLoja("a010")).foto, "/pose.webp");
  assert.equal((await req("DELETE", "/api/admin/produtos/a010/fotos?url=/pose.webp")).status, 200);
  assert.deepEqual((await req("GET", "/api/admin/produtos?busca=a010")).json.itens[0].vitrine, { modo: "armacao", foto: null });
});

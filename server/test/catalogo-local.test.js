// Cópia do catálogo do site no ar para o banco local em memória.
import { test } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";
import { copiarCatalogo } from "../catalogo-local.js";

const novo = async () => { const db = await abrirBanco({ url: "" }); await migrar(db, { log: () => {} }); return { db, app: await montarApp({ db, cfg: lerConfig({}), logger: false }) }; };
const lista = async (app) => (await app.inject("/api/produtos")).json();

test("o banco local fica igual ao site: produtos, cores, fotos e produtos juntados", async (t) => {
  const site = await novo(), local = await novo();
  t.after(async () => { for (const x of [site, local]) { await x.app.close(); await x.db.fechar(); } });
  await site.db.query(`insert into produtos (id, ordem, nome, categoria, linha, preco, estoque, ativo, fotos) values ('a191', 0, 'Óculos de sol', 'sol', 'propria', 13990, 1, true, '[{"url":"/api/fotos/x.webp","alt":"x"}]')`);
  await site.db.query("insert into produto_cores (id, produto_id, nome, estoque) values ('c1', 'a001', 'Preto', 2)");
  await site.db.query("update produtos set ativo = false where id in ('a002', 'a003')");
  await site.db.query("insert into produto_redirecionamentos (id_antigo, produto_id, cor_id) values ('a002', 'a001', 'c1')");
  const base = await site.app.listen({ port: 0, host: "127.0.0.1" });

  await assert.rejects(copiarCatalogo({ tipo: "pg" }, base), /só roda no banco local/);
  for (let vez = 0; vez < 2; vez++) assert.equal(await copiarCatalogo(local.db, base), 184);
  const [a, b] = [await lista(site.app), await lista(local.app)];
  assert.deepEqual(b.itens.map((p) => [p.id, p.nome, p.categoria, p.preco, p.estoque, p.cores.map((c) => c.id)]), a.itens.map((p) => [p.id, p.nome, p.categoria, p.preco, p.estoque, p.cores.map((c) => c.id)]));
  assert.deepEqual(b.antigos, a.antigos);
  assert.equal(b.itens.find((p) => p.id === "a191").fotos[0].url, `${base}/api/fotos/x.webp`);
});

test("site fora do ar: avisa e o catálogo local continua como estava", async (t) => {
  const local = await novo();
  t.after(async () => { await local.app.close(); await local.db.fechar(); });
  await assert.rejects(copiarCatalogo(local.db, "http://127.0.0.1:1"));
  assert.equal((await lista(local.app)).itens.length, 185);
});

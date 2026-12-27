// Junção das cores (FARLO-227): simulação, gravação, segunda execução, volta, busca por cor/nº antigo e links antigos.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";
import { lerPlano, analisar, gravar, voltar } from "../juncao.js";

let db, app, adm, cli, plano, pedidoAntigo;
const ENT = { cep: "74000000", rua: "Rua Teste", numero: "1", bairro: "Centro", cidade: "Goiânia", uf: "GO" };
async function req(metodo, url, { corpo, cookie } = {}) {
  const r = await app.inject({ method: metodo, url, payload: corpo, headers: cookie ? { cookie } : {} });
  return { status: r.statusCode, json: /json/.test(r.headers["content-type"] || "") ? JSON.parse(r.body) : null, res: r };
}
const cookieDe = (res) => [res.headers["set-cookie"]].flat().filter(Boolean).map((x) => x.split(";")[0]).join("; ");
const um = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const busca = async (t) => (await req("GET", `/api/produtos?busca=${encodeURIComponent(t)}`)).json.itens.map((p) => p.id);

before(async () => {
  process.env.ADMIN_EMAIL = "admin@juncao.local";
  process.env.ADMIN_SENHA = "senha-admin-123";
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  app = await montarApp({ db, cfg: { ...lerConfig({}), asaasWebhookToken: "t" }, logger: false });
  adm = cookieDe((await req("POST", "/api/auth/login", { corpo: { email: "admin@juncao.local", senha: "senha-admin-123" } })).res);
  const c = await req("POST", "/api/auth/cadastro", { corpo: { nome: "Cliente J", email: "j@teste.local", senha: "senha-cliente-1", telefone: "62999990000", nascimento: "1990-01-01", aceiteLgpd: true } });
  cli = cookieDe(c.res);
  plano = await lerPlano();
});
after(async () => { await app.close(); await db.fechar(); });

test("plano: 140 modelos (28 com cores), cobre os 185 registros e nenhuma foto da a021 2133", () => {
  assert.equal(plano.modelos.length, 140);
  assert.equal(plano.modelos.filter((m) => m.cores.length > 1).length, 28);
  assert.equal(plano.modelos.flatMap((m) => Object.keys(m.registros)).length, 185);
  assert.ok(!JSON.stringify(plano).includes("_27A2133"));
  assert.equal(plano.fora.length, 8);
});

test("simulação não grava; junção grava, a segunda execução não duplica e a volta desfaz", async () => {
  await db.query("update produtos set estoque = 3 where id = 'a005'");
  await db.query("update produtos set estoque = 2 where id = 'a130'");
  // mudado pelo painel: preço diferente num registro do grupo (pula o modelo) e nome trocado (não sobrescreve)
  await db.query("update produtos set preco = preco + 1000 where id = 'a181'");
  await db.query("update produtos set nome = 'Óculos de sol 086' where id = 'a086'");
  // pedido antigo com um registro que vai sair (cancelado: só para ver depois) e um aguardando pagamento (pula o modelo)
  const o = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: "a005", quantidade: 1 }], entrega: ENT } });
  assert.equal(o.status, 201, JSON.stringify(o.json));
  pedidoAntigo = o.json.id;
  assert.equal((await req("PATCH", `/api/admin/pedidos/${pedidoAntigo}`, { cookie: adm, corpo: { status: "cancelado" } })).status, 200);
  const aberto = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: "a010", quantidade: 1 }], entrega: ENT } });
  assert.equal(aberto.status, 201);

  const antes = await um("select count(*)::int as n from produtos where ativo");
  const sim = await analisar(db, plano);
  assert.equal((await um("select count(*)::int as n from produto_cores")).n, 0, "simulação não grava");
  assert.deepEqual(sim.pulados.map((p) => p.id).sort(), ["a007", "a147"]);
  assert.match(sim.pulados.find((p) => p.id === "a147").motivo, /preço/);
  assert.match(sim.pulados.find((p) => p.id === "a007").motivo, /aguardando pagamento/);
  assert.ok(sim.painel.some((p) => p.id === "a086" && p.campo === "nome"));
  assert.equal(sim.pares.length, 11);
  assert.equal(sim.aVendaAntes, antes.n);
  // 45 registros saem; a007 e a147 ficam como estão (2 registros a menos)
  assert.equal(sim.desativar, 43);

  const r = await gravar(db, plano);
  assert.equal(r.modelos.length, 138);
  assert.equal((await um("select count(*)::int as n from produtos where ativo")).n, sim.aVendaDepois);
  const a004 = await um("select nome, estoque, fotos from produtos where id = 'a004'");
  assert.equal(a004.nome, "Vizzano gatinho metal");
  const cores = (await db.query("select id, nome, estoque, fotos from produto_cores where produto_id = 'a004' order by ordem")).rows;
  assert.deepEqual(cores.map((c) => [c.id, c.nome, c.estoque]), [["jn-a004-1", "Preto e dourado", 1], ["jn-a004-2", "Cobre e dourado", 3]]);
  assert.equal(a004.estoque, 4);
  assert.ok(cores[0].fotos.length >= 1 && cores[0].fotos[0].url.startsWith("/api/fotos/jn-a004-"));
  assert.equal((await req("GET", cores[0].fotos[0].url)).status, 200);
  assert.equal((await um("select nome from produtos where id = 'a086'")).nome, "Óculos de sol 086", "nome mudado no painel fica");
  assert.equal((await um("select ativo from produtos where id = 'a005'")).ativo, false);
  // par repetido: fica o estoque do registro que fica, sem somar
  assert.equal((await um("select estoque from produto_cores where id = 'jn-a104-1'")).estoque, 1);
  // modelo de uma cor só: fotos tratadas no produto, sem cor
  const a002 = await um("select fotos from produtos where id = 'a002'");
  assert.equal(a002.fotos.length, 3);
  assert.equal((await um("select count(*)::int as n from produto_cores where produto_id = 'a002'")).n, 0);

  const contar = async () => (await um(`select (select count(*) from produto_cores)::int + (select count(*) from fotos)::int * 1000
    + (select count(*) from produto_redirecionamentos)::int * 1000000 as n`)).n;
  const n1 = await contar();
  const r2 = await gravar(db, plano);
  assert.equal(r2.modelos.length, 0);
  assert.equal(r2.jaFeitos.length, 138);
  assert.equal(await contar(), n1, "segunda execução não duplica");

  // busca por cor e pelo nº de um registro juntado
  assert.ok((await busca("vermelho")).includes("a056"));
  assert.ok((await busca("cobre")).includes("a004"));
  assert.deepEqual(await busca("a005"), ["a004"]);
  assert.deepEqual(await busca("5"), ["a004"]);
  assert.deepEqual(await busca("130"), ["a104"]);

  // link antigo: abre o produto que ficou, na cor do registro
  const link = await req("GET", "/api/produtos/a005");
  assert.equal(link.status, 200);
  assert.equal(link.json.id, "a004");
  assert.equal(link.json.corSelecionada, "jn-a004-2");
  assert.equal((await req("GET", "/api/produtos/a130")).json.id, "a104");
  const lista = await req("GET", "/api/produtos");
  assert.deepEqual(lista.json.antigos.a005, { id: "a004", cor: "jn-a004-2" });

  // pedido antigo continua abrindo; carrinho salvo com o id antigo vira o produto e a cor que ficaram
  const velho = await req("GET", `/api/conta/pedidos/${pedidoAntigo}`, { cookie: cli });
  assert.equal(velho.status, 200);
  assert.equal(velho.json.itens[0].produtoId, "a005");
  assert.equal((await req("GET", `/api/admin/pedidos/${pedidoAntigo}`, { cookie: adm })).status, 200);
  const novo = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: "a005", quantidade: 1 }], entrega: ENT } });
  assert.equal(novo.status, 201, JSON.stringify(novo.json));
  assert.deepEqual([novo.json.itens[0].produtoId, novo.json.itens[0].corId, novo.json.itens[0].corNome], ["a004", "jn-a004-2", "Cobre e dourado"]);
  assert.equal((await um("select estoque from produto_cores where id = 'jn-a004-2'")).estoque, 2);

  // volta: tudo como antes; a venda feita depois da junção não se perde
  assert.equal(await voltar(db), 138);
  assert.equal((await um("select count(*)::int as n from produto_cores")).n, 0);
  assert.equal((await um("select count(*)::int as n from produto_redirecionamentos")).n, 0);
  assert.equal((await um("select count(*)::int as n from fotos where id like 'jn-%'")).n, 0);
  assert.equal((await um("select count(*)::int as n from produtos where ativo")).n, antes.n);
  const v4 = await um("select nome, estoque from produtos where id = 'a004'");
  assert.equal(v4.nome, "Vizzano gatinho metal preto e dourado");
  assert.equal(v4.estoque, 1);
  assert.equal((await um("select estoque from produtos where id = 'a005'")).estoque, 2, "a venda da cor depois da junção fica no a005");
  assert.equal((await um("select fotos from produtos where id = 'a002'")).fotos[0].url, "../assets/img/produtos/a002.webp");
  assert.equal((await req("GET", "/api/produtos/a005")).json.id, "a005");
  assert.deepEqual(await busca("a005"), ["a005"]);
});

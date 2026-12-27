// Junção das cores (FARLO-227): simulação, gravação, segunda execução, volta, busca por cor/nº antigo e links antigos.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";
import { lerPlano, analisar, gravar, voltar } from "../juncao.js";
import { reservarEstoque } from "../pedidos.js";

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
  // tons e descrições de teste (os de verdade vêm da FARLO-229 e da FARLO-228)
  plano.tons = {}; plano.descricoes = {};
  for (const m of plano.modelos.filter((x) => x.cores.length > 1)) {
    plano.tons[m.id] = Object.fromEntries(m.cores.map((c) => [c.nome, "#112233"]));
    plano.descricoes[m.id] = `Descrição sem cor da ${m.id}.`;
  }
  // correções aprovadas: a086/a092/a093 viram óculos de sol; a da a001 não vale (o nome no banco é outro)
  const sol = { tipo: { atual: "armacoes", novo: "sol" } };
  plano.correcoes = { a086: { ...sol, nome: { atual: "Óculos de sol 086", novo: "Morena Rosa sem aro haste dourada" } }, a092: sol, a093: sol,
    a001: { nome: { atual: "Nome que não está no banco", novo: "Outro" } } };
});
after(async () => { await app.close(); await db.fechar(); });

test("plano: 140 modelos (28 com cores), cobre os 185 registros e nenhuma foto da a021 2133", () => {
  assert.equal(plano.modelos.length, 140);
  assert.equal(plano.modelos.filter((m) => m.cores.length > 1).length, 28);
  assert.equal(plano.modelos.flatMap((m) => Object.keys(m.registros)).length, 185);
  assert.ok(!JSON.stringify(plano).includes("_27A2133"));
  assert.equal(plano.fora.length, 8);
});

test("sem tons ou descrições: a simulação diz quanto falta e o --gravar para sem gravar nada", async () => {
  const sem = { ...plano, tons: null, descricoes: { a004: "x" } };
  const r = await analisar(db, sem);
  assert.equal(r.podeGravar, false);
  assert.deepEqual(r.semArquivo, ["tons.json"]);
  assert.equal(r.faltam.tons.length, 62);
  assert.equal(r.faltam.descricoes.length, 27);
  await assert.rejects(gravar(db, sem), /falta o arquivo tons.json; 62 cor\(es\) sem tom; 27 descrição/);
  assert.equal((await um("select count(*)::int as n from produto_cores")).n, 0);
  assert.equal((await um("select count(*)::int as n from juncao_backup")).n, 0);
});

test("gravação trava os registros antes de ler estoque e pedidos", async () => {
  const sqls = [];
  await db.tx(async (q) => analisar({ query: (s, p) => { sqls.push(s); return q.query(s, p); } }, plano, { travar: true }));
  const trava = sqls.findIndex((s) => /from produtos where id = any\(\$1\) order by id for update/.test(s));
  assert.equal(trava, 0, "a trava é a primeira leitura");
  assert.ok(sqls.findIndex((s) => /from pedidos/.test(s)) > trava);
});

test("simulação não grava; junção grava, a segunda execução não duplica e a volta desfaz", async () => {
  await db.query("update produtos set estoque = 4 where id = 'a005'");
  await db.query("update produtos set estoque = 2 where id = 'a130'");
  // mudado pelo painel: preço diferente num registro do grupo (pula o modelo) e nome trocado (não sobrescreve)
  await db.query("update produtos set preco = preco + 1000 where id = 'a181'");
  await db.query("update produtos set nome = 'Óculos de sol 086' where id = 'a086'");
  await db.query("update produtos set descricao = 'Escrita no painel.' where id = 'a008'");
  // pedido antigo com um registro que vai sair (cancelado: só para ver depois) e um aguardando pagamento (pula o modelo)
  const o = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: "a005", quantidade: 1 }], entrega: ENT } });
  assert.equal(o.status, 201, JSON.stringify(o.json));
  pedidoAntigo = o.json.id;
  assert.equal((await req("PATCH", `/api/admin/pedidos/${pedidoAntigo}`, { cookie: adm, corpo: { status: "cancelado" } })).status, 200);
  const aberto = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: "a010", quantidade: 1 }], entrega: ENT } });
  assert.equal(aberto.status, 201);
  // pedido pago com a a005 (reserva 1: a005 fica com 3), cancelado depois da junção
  const pago = await req("POST", "/api/pedidos", { cookie: cli, corpo: { itens: [{ produtoId: "a005", quantidade: 1 }], entrega: ENT } });
  assert.equal(pago.status, 201);
  await db.query("update pedidos set status = 'pago' where id = $1", [pago.json.id]);

  const antes = await um("select count(*)::int as n from produtos where ativo");
  const sim = await analisar(db, plano);
  assert.equal((await um("select count(*)::int as n from produto_cores")).n, 0, "simulação não grava");
  assert.deepEqual(sim.pulados.map((p) => p.id).sort(), ["a007", "a147"]);
  assert.match(sim.pulados.find((p) => p.id === "a147").motivo, /preço/);
  assert.match(sim.pulados.find((p) => p.id === "a007").motivo, /aguardando pagamento/);
  assert.ok(!sim.painel.some((p) => p.id === "a086" && p.campo === "nome"), "correção aprovada não é listada como painel");
  assert.ok(sim.painel.some((p) => p.id === "a008" && p.campo === "descrição"));
  assert.deepEqual(sim.semCorrecao.map((c) => c.id), ["a001"]);
  assert.equal(sim.corrigidos.length, 4);
  assert.equal(sim.pares.length, 11);
  assert.equal(sim.aVendaAntes, antes.n);
  // 45 registros saem; a007 e a147 ficam como estão (2 registros a menos)
  assert.equal(sim.desativar, 43);

  const r = await gravar(db, plano);
  assert.equal(r.modelos.length, 138);
  assert.equal((await um("select count(*)::int as n from produtos where ativo")).n, sim.aVendaDepois);
  const a004 = await um("select nome, estoque, fotos from produtos where id = 'a004'");
  assert.equal(a004.nome, "Vizzano gatinho metal");
  assert.equal((await um("select descricao from produtos where id = 'a004'")).descricao, "Descrição sem cor da a004.");
  assert.equal((await um("select descricao from produtos where id = 'a008'")).descricao, "Escrita no painel.", "descrição do painel fica");
  assert.equal((await um("select hex from produto_cores where id = 'jn-a004-1'")).hex, "#112233");
  const a086 = await um("select nome, categoria from produtos where id = 'a086'");
  assert.deepEqual([a086.nome, a086.categoria], ["Morena Rosa sem aro haste dourada", "sol"]);
  assert.equal((await um("select categoria from produtos where id = 'a093'")).categoria, "sol");
  assert.equal((await um("select nome from produtos where id = 'a001'")).nome, "Armação aviador hexagonal aro preto ponte dupla");
  const cores = (await db.query("select id, nome, estoque, fotos from produto_cores where produto_id = 'a004' order by ordem")).rows;
  assert.deepEqual(cores.map((c) => [c.id, c.nome, c.estoque]), [["jn-a004-1", "Preto e dourado", 1], ["jn-a004-2", "Cobre e dourado", 3]]);
  assert.equal(a004.estoque, 4);
  assert.ok(cores[0].fotos.length >= 1 && cores[0].fotos[0].url.startsWith("/api/fotos/jn-a004-"));
  assert.equal((await req("GET", cores[0].fotos[0].url)).status, 200);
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

  // registro desativado não é reservado, nem produto que ganhou cores (pedido que leu o produto antes da junção)
  const falta = await db.tx((q) => reservarEstoque(q, { id: "o_x", itens: [{ produtoId: "a005", quantidade: 1 }, { produtoId: "a004", corId: null, quantidade: 1 }] }, "teste", { novo: true }));
  assert.deepEqual(falta.map((f) => f.produtoId), ["a005", "a004"]);
  assert.equal((await um("select estoque from produtos where id = 'a004'")).estoque, 3);
  // cor que não existe mais (apagada pela volta) vira falta, não reserva no produto
  const semCor = await db.tx((q) => reservarEstoque(q, { id: "o_y", itens: [{ produtoId: "a004", corId: "jn-a004-9", quantidade: 1 }] }, "teste", { novo: true }));
  assert.deepEqual(semCor.map((f) => f.corId), ["jn-a004-9"]);
  assert.equal((await um("select estoque from produtos where id = 'a004'")).estoque, 3);

  // pedido pago com a a005 cancelado depois da junção: a peça volta para a cor que ficou, não para o registro desativado
  assert.equal((await req("PATCH", `/api/admin/pedidos/${pago.json.id}`, { cookie: adm, corpo: { status: "cancelado" } })).status, 200);
  assert.equal((await um("select estoque from produto_cores where id = 'jn-a004-2'")).estoque, 3);
  assert.equal((await um("select estoque from produtos where id = 'a004'")).estoque, 4);
  assert.equal((await um("select estoque from produtos where id = 'a005'")).estoque, 3);

  // volta com pedido em aberto numa cor da junção: o modelo fica juntado e vai para a lista
  const v1 = await voltar(db);
  assert.equal(v1.desfeitos, 137);
  assert.deepEqual(v1.pulados.map((p) => p.id), ["a004"]);
  assert.equal((await um("select count(*)::int as n from produto_cores where produto_id = 'a004'")).n, 2);
  // o pedido foi entregue: a volta desfaz a a004, e a venda feita depois da junção não se perde
  await db.query("update pedidos set status = 'enviado' where id = $1", [novo.json.id]);
  assert.equal((await voltar(db)).desfeitos, 1);
  assert.equal((await um("select count(*)::int as n from produto_cores")).n, 0);
  assert.equal((await um("select count(*)::int as n from produto_redirecionamentos")).n, 0);
  assert.equal((await um("select count(*)::int as n from fotos where id like 'jn-%'")).n, 0);
  assert.equal((await um("select count(*)::int as n from produtos where ativo")).n, antes.n);
  const v4 = await um("select nome, estoque from produtos where id = 'a004'");
  assert.equal(v4.nome, "Vizzano gatinho metal preto e dourado");
  assert.notEqual((await um("select descricao from produtos where id = 'a004'")).descricao, "Descrição sem cor da a004.");
  const v86 = await um("select nome, categoria from produtos where id = 'a086'");
  assert.deepEqual([v86.nome, v86.categoria], ["Óculos de sol 086", "armacoes"]);
  assert.equal(v4.estoque, 1);
  assert.equal((await um("select estoque from produtos where id = 'a005'")).estoque, 3, "a venda e a devolução da cor depois da junção ficam no a005");
  assert.equal((await um("select fotos from produtos where id = 'a002'")).fotos[0].url, "../assets/img/produtos/a002.webp");
  assert.equal((await req("GET", "/api/produtos/a005")).json.id, "a005");
  assert.deepEqual(await busca("a005"), ["a005"]);
});

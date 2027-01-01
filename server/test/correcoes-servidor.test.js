// Correções da revisão de 31/12: subida, queda do banco, rotinas, endereços, prévia do link, compressão e cabeçalhos.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig, conferirAmbiente } from "../app.js";
import { semearPedidosTeste } from "../dados-teste.js";
import { criarRotinas, limparBanco } from "../rotinas.js";
import { enviarEmail } from "../email.js";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOJA = "/entrega/modelo-800/";
const mudo = { info() {}, warn() {}, error() {} };
let db, app;
const log = [];
const pega = (url, headers = {}) => app.inject({ url, headers });

before(async () => {
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  app = await montarApp({ db, cfg: lerConfig({ NODE_ENV: "production", URL_PUBLICA: "https://loja.exemplo" }), logger: { stream: { write: (l) => log.push(l) } } });
});
after(async () => { await app.close(); await db.fechar(); });

/* ---------- subida ---------- */
test("ambiente: demonstração sobe como sempre; no Railway sem banco e na loja lançada sem variável, não", () => {
  const faltam = (env) => conferirAmbiente(env).faltam;
  assert.deepEqual(faltam({}), []);
  assert.deepEqual(faltam({ NODE_ENV: "production", DATABASE_URL: "" }), [], "rodar no PC não depende de NODE_ENV");
  assert.deepEqual(faltam({ RAILWAY_ENVIRONMENT: "production", DATABASE_URL: "postgres://x" }), [], "o que está no ar hoje");
  for (const v of ["RAILWAY_ENVIRONMENT", "RAILWAY_ENVIRONMENT_NAME", "RAILWAY_ENVIRONMENT_ID"]) assert.deepEqual(faltam({ [v]: "x" }), ["DATABASE_URL"]);
  assert.deepEqual(faltam({ LOJA_LANCADA: "true", DATABASE_URL: "x", ASAAS_API_KEY: " " }), ["ASAAS_API_KEY", "ASAAS_API_URL", "ASAAS_WEBHOOK_TOKEN", "URL_PUBLICA"]);
  assert.match(conferirAmbiente({ RAILWAY_ENVIRONMENT: "x", DATABASE_URL: "x" }).avisos.join(), /demonstração.*simulado/);
});

test("o servidor não sobe e diz o que falta", () => {
  const r = spawnSync(process.execPath, ["server/index.js"], { cwd: RAIZ, encoding: "utf8", timeout: 20_000, env: { PATH: process.env.PATH, RAILWAY_ENVIRONMENT: "production" } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /falta configurar DATABASE_URL/);
});

test("com LOJA_LANCADA=true os pedidos de teste não voltam", async () => {
  assert.equal(lerConfig({ LOJA_LANCADA: "true" }).lojaLancada, true);
  const r = await semearPedidosTeste(db, { ...lerConfig({}), lojaLancada: true }, { conf: { email: "x@teste.local", versao: 99 }, log: () => {} });
  assert.equal(r.motivo, "loja lançada");
});

/* ---------- queda do banco: um Postgres de mentira que atende e depois cai ou emudece ---------- */
function bancoFalso(t, aoConsultar) {
  const msg = (tipo, corpo = Buffer.alloc(0)) => { const b = Buffer.alloc(5); b.write(tipo); b.writeInt32BE(corpo.length + 4, 1); return Buffer.concat([b, corpo]); };
  const pronto = msg("Z", Buffer.from("I"));
  const abertas = new Set();
  const srv = net.createServer((s) => {
    abertas.add(s);
    s.on("error", () => {});
    let entrou = false;
    s.on("data", (d) => {
      if (!entrou) { entrou = true; return s.write(Buffer.concat([msg("R", Buffer.alloc(4)), pronto])); }
      if (d[0] === 0x58) return s.end(); // Terminate
      aoConsultar(s, d.toString(), () => s.write(Buffer.concat([msg("C", Buffer.from("OK\0")), pronto])));
    });
  });
  t.after(() => { for (const s of abertas) s.destroy(); srv.close(); });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(`postgres://u@127.0.0.1:${srv.address().port}/x`)));
}

test("banco cai com transação aberta: só aquele pedido falha, o servidor continua", async (t) => {
  const caidas = [];
  const aoCair = (e) => caidas.push(e.message);
  process.on("uncaughtException", aoCair);
  t.after(() => process.off("uncaughtException", aoCair));
  const url = await bancoFalso(t, (s, sql, ok) => (sql.includes("cai aqui") ? s.destroy() : ok()));
  const b = await abrirBanco({ url });
  await assert.rejects(b.tx((q) => q.query("select 'cai aqui'")), /terminated/);
  await new Promise((ok) => setTimeout(ok, 50));
  assert.deepEqual(caidas, []);
  await b.tx((q) => q.query("select 1")); // a próxima usa uma conexão nova
  await b.fechar();
});

test("conexão que emudece: a consulta desiste no prazo e a transação solta a conexão", async (t) => {
  const url = await bancoFalso(t, (s, sql, ok) => { if (!sql.includes("mudo")) ok(); });
  const b = await abrirBanco({ url, prazoMs: 200 });
  const ini = Date.now();
  await assert.rejects(b.query("select 'mudo'"), /timeout/);
  await assert.rejects(b.tx((q) => q.query("select 'mudo'")), /timeout/);
  assert.ok(Date.now() - ini < 2_000);
  await b.tx((q) => q.query("select 1"));
  await b.fechar();
});

test("a migração espera o banco voltar; erro que não é queda falha na hora", async () => {
  let n = 0;
  const falso = (erro) => ({ query: async () => { n++; if (n < 2 || erro.fixo) throw Object.assign(new Error("x"), erro); return { rows: [] }; }, sozinho: async () => "migrou" });
  await migrar(falso({ code: "ECONNREFUSED" }), { log: () => {} });
  assert.equal(n, 2);
  n = 0;
  await assert.rejects(migrar(falso({ code: "28P01", fixo: true }), { log: () => {} }));
  assert.equal(n, 1);
});

/* ---------- rotinas ---------- */
test("rotina presa não segura as outras nem roda duas vezes ao mesmo tempo", async () => {
  const r = criarRotinas(mudo);
  let presa = 0, livre = 0, solta;
  const travada = () => { presa++; return new Promise((ok) => { solta = ok; }); };
  r.rodar("a", travada);
  r.rodar("a", travada);
  r.rodar("b", () => { livre++; });
  await new Promise((ok) => setTimeout(ok, 10));
  assert.deepEqual([presa, livre], [1, 1]);
  solta();
  await r.terminar();
  r.rodar("a", () => { presa++; throw new Error("falhou"); });
  await r.terminar();
  assert.equal(presa, 2, "depois de terminar (ou falhar), roda de novo");
});

test("limpeza diária: sai o aviso do Asaas processado há mais de 90 dias; o que falhou fica", async () => {
  const novo = (id, dias) => db.query(`insert into webhook_eventos (id, evento, payload, processado_em) values ($1, 'x', '{}', ${dias == null ? "null" : `now() - interval '${dias} days'`})`, [id]);
  await novo("velho", 91); await novo("recente", 89); await novo("falhou", null);
  assert.equal(await limparBanco(db), 1);
  assert.deepEqual((await db.query("select id from webhook_eventos order by id")).rows.map((r) => r.id), ["falhou", "recente"]);
});

/* ---------- endereços ---------- */
test("pasta sem a barra no fim vai para o endereço certo e guarda o que vem depois do ?", async () => {
  for (const [de, para] of [["/entrega/modelo-800", LOJA], ["/entrega/modelo-800?cor=1&utm_source=ig", LOJA + "?cor=1&utm_source=ig"], ["/modelo-800", "/modelo-800/"], ["/?utm_source=ig", LOJA + "?utm_source=ig"], ["/entrega", LOJA]]) {
    const r = await pega(de);
    assert.equal(r.statusCode, 302, de);
    assert.equal(r.headers.location, para);
  }
  assert.equal((await pega("//evil.example/entrega/modelo-800")).statusCode, 404);
});

test("material de trabalho não sai; o site antigo e a prévia continuam", async () => {
  for (const u of ["/data/juncao/plano.json", "/data//juncao/plano.json", "/data/./juncao/plano.json", "/data/juncao", "/data/juncao/fotos/x.webp", "/server", "/db"]) assert.equal((await pega(u)).statusCode, 404, u);
  for (const u of ["/data/produtos.js", "/modelo-800/", "/modelo-800/painel.html", "/previa", "/robots.txt", LOJA + "asaas-demo.html"]) assert.equal((await pega(u)).statusCode, 200, u);
});

test("endereço ou valor inválido é erro de quem pediu (4xx), não do servidor", async () => {
  for (const u of ["/entrega/%5cserver", "/entrega/..%5cserver", "/entrega/%00", "/entrega/%", "/entrega/" + "a".repeat(300), "/api/produtos?busca=99999999999999999999", "/api/produtos?busca=%00", "/api/produtos/%00", "/api/produtos?pagina=99999999999999999999"]) {
    const r = await pega(u);
    assert.ok(r.statusCode >= 400 && r.statusCode < 500, `${u}: ${r.statusCode}`);
  }
  const login = (payload, tipo) => app.inject({ method: "POST", url: "/api/auth/login", payload, headers: { "content-type": tipo } });
  assert.equal((await login("a".repeat(1_100_000), "application/json")).statusCode, 413);
  const r = await login("<a/>", "text/xml");
  assert.equal(r.statusCode, 415);
  assert.equal(r.json().erro.codigo, "validacao");
});

/* ---------- log, cabeçalhos e compressão ---------- */
test("o log guarda o endereço sem o link de criar senha nem o que foi buscado", async () => {
  log.length = 0;
  await pega(LOJA + "redefinir-senha.html?token=SEGREDO");
  await pega("/nao-existe?token=SEGREDO");
  await app.inject({ method: "POST", url: "/nao-existe?token=SEGREDO" });
  await pega("/api/nao-existe?token=SEGREDO");
  assert.ok(log.some((l) => l.includes("redefinir-senha.html")));
  assert.ok(!log.join("").includes("SEGREDO"));
});

test("cabeçalhos de proteção em toda resposta; HSTS só por https", async () => {
  for (const u of [LOJA, "/api/produtos", "/api/nao-existe", "/nao-existe", "/entrega/assets/css/aero.css"]) {
    const h = (await pega(u, { "x-forwarded-proto": "https" })).headers;
    assert.equal(h["x-content-type-options"], "nosniff", u);
    assert.equal(h["x-frame-options"], "SAMEORIGIN", u);
    assert.equal(h["referrer-policy"], "strict-origin-when-cross-origin", u);
    assert.match(h["strict-transport-security"], /max-age=\d+/, u);
  }
  assert.equal((await pega(LOJA)).headers["strict-transport-security"], undefined);
});

test("texto vai compactado e igual ao original; foto sai como é, com o mesmo cache", async () => {
  for (const u of [LOJA, "/api/produtos", "/entrega/assets/js/api.js", "/entrega/assets/css/aero.css"]) {
    const [puro, br] = [await pega(u), await pega(u, { "accept-encoding": "gzip, br" })];
    assert.equal(puro.headers["content-encoding"], undefined);
    assert.equal(br.headers["content-encoding"], "br", u);
    assert.match(br.headers.vary, /accept-encoding/i);
    assert.equal(br.headers["cache-control"], puro.headers["cache-control"]);
    assert.ok(zlib.brotliDecompressSync(br.rawPayload).equals(puro.rawPayload), u);
    assert.ok(br.rawPayload.length < puro.rawPayload.length / 2, u);
  }
  await db.query("insert into fotos (id, tipo, dados) values ('grande', 'image/webp', $1)", [Buffer.alloc(5000, 7)]);
  for (const [u, cache] of [["/entrega/assets/img/produtos/a001.webp", /max-age=604800/], ["/api/fotos/grande.webp", /max-age=31536000, immutable/]]) {
    const f = await pega(u, { "accept-encoding": "gzip, br" });
    assert.equal(f.statusCode, 200);
    assert.equal(f.headers["content-encoding"], undefined, u);
    assert.match(f.headers["cache-control"], cache);
  }
  const css = await pega("/entrega/assets/css/aero.css", { "accept-encoding": "br" });
  const de_novo = await pega("/entrega/assets/css/aero.css", { "accept-encoding": "br", "if-none-match": css.headers.etag });
  assert.equal(de_novo.statusCode, 304);
});

/* ---------- prévia do link do produto ---------- */
test("link do produto leva nome, descrição e foto da peça no HTML", async () => {
  await db.query(`update produtos set nome = $1, descricao = $2, fotos = '[{"url":"/api/fotos/x.webp","alt":""}]' where id = 'a010'`, [`Armação "Lua" <b>&</b> $1 $&`, "Leve\n e  resistente"]);
  const h = (await pega(LOJA + "produto.html?id=a010&utm_source=ig")).body;
  const nome = "Armação &quot;Lua&quot; &lt;b&gt;&amp;&lt;/b&gt; $1 $&amp; | Aero Ótica";
  assert.ok(h.includes(`<title>${nome}</title>`));
  assert.ok(h.includes(`<meta property="og:title" content="${nome}">`));
  assert.ok(h.includes('<meta name="description" content="Leve e resistente">'));
  assert.ok(h.includes('<meta property="og:description" content="Leve e resistente">'));
  assert.ok(h.includes('<meta property="og:image" content="https://loja.exemplo/api/fotos/x.webp">'));
  assert.ok(!h.includes("og:image:width"));
  assert.ok(h.includes(`<link rel="canonical" href="https://loja.exemplo${LOJA}produto.html?id=a010">`));
  assert.match(h, /<meta name="robots" content="noindex">/);
  assert.match(h, /AERO_API_BASE="\/api"/);
  assert.ok((await pega(LOJA + "produto.html?id=a001")).body.includes('content="https://loja.exemplo/entrega/assets/img/produtos/a001.webp"'));
});

test("link com cor mostra a foto da cor; peça juntada mostra a que ficou; id errado mostra a página de sempre", async () => {
  await db.query(`insert into produto_cores (id, produto_id, nome, ordem, fotos) values ('c1', 'a020', 'Preto', 0, '[{"url":"/api/fotos/c1.webp"}]'), ('c2', 'a020', 'Azul', 1, '[{"url":"/api/fotos/c2.webp"}]')`);
  await db.query("update produtos set ativo = false where id in ('a021', 'a022')");
  await db.query("insert into produto_redirecionamentos (id_antigo, produto_id, cor_id) values ('a021', 'a020', 'c2')");
  const foto = async (q) => /og:image" content="([^"]*)"/.exec((await pega(LOJA + "produto.html" + q)).body)[1];
  assert.equal(await foto("?id=a020"), "https://loja.exemplo/api/fotos/c1.webp");
  assert.equal(await foto("?id=a020&cor=c2"), "https://loja.exemplo/api/fotos/c2.webp");
  assert.equal(await foto("?id=a021"), "https://loja.exemplo/api/fotos/c2.webp");
  for (const q of ["", "?id=", "?id=nao-tem", "?id=a022", "?id=%00", "?id=a&id=b", "?id=%3Cscript%3E"]) {
    const r = await pega(LOJA + "produto.html" + q);
    assert.equal(r.statusCode, 200, q);
    assert.match(r.body, /<title>Produto \| Aero Ótica<\/title>/, q);
    assert.ok(!r.body.includes("<script>&"), q);
    assert.match(r.body, /og:image" content="https:\/\/loja\.exemplo\/entrega\/assets\/img\/site\/og-aero\.jpg"/, q);
  }
});

/* ---------- e-mail (nodemailer novo) ---------- */
test("e-mail sai inteiro pelo SMTP: remetente, destino, assunto com acento e link", async (t) => {
  let conversa = "";
  const srv = net.createServer((s) => {
    let dados = false;
    s.write("220 teste\r\n");
    s.on("data", (d) => {
      const x = d.toString();
      conversa += x;
      if (dados) { if (/\r\n\.\r\n$/.test(x)) { dados = false; s.write("250 ok\r\n"); } return; }
      if (/^EHLO/.test(x)) s.write("250-teste\r\n250 AUTH PLAIN\r\n");
      else if (/^AUTH/.test(x)) s.write("235 ok\r\n");
      else if (/^DATA/.test(x)) { dados = true; s.write("354 manda\r\n"); }
      else if (/^QUIT/.test(x)) s.end("221 tchau\r\n");
      else s.write("250 ok\r\n");
    });
    s.on("error", () => {});
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  t.after(() => srv.close());
  const link = "https://loja.exemplo/entrega/modelo-800/redefinir-senha.html?token=abc-123";
  const env = { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(srv.address().port), SMTP_USER: "contato@loja.exemplo", SMTP_SENHA: "x" };
  assert.equal(await enviarEmail({ emailAtivo: true }, { para: "maria+teste@exemplo.com", tipo: "redefinir_senha", link, nome: "Maria" }, env), true);
  assert.match(conversa, /MAIL FROM:<contato@loja\.exemplo>/);
  assert.match(conversa, /RCPT TO:<maria\+teste@exemplo\.com>/);
  assert.match(conversa, /From: =\?UTF-8\?[QB]\?.*<contato@loja\.exemplo>/s);
  assert.match(conversa.replace(/=\r\n/g, "").replace(/=3D/g, "="), /redefinir-senha\.html\?token=abc-123/);
});

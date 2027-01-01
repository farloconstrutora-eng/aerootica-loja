// Correções da revisão de 31/12/2026: contas, login, sessão, e-mail e dados do cliente. SMTP falso local: nenhum e-mail sai.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { abrirBanco } from "../db.js";
import { migrar } from "../migrar.js";
import { montarApp, lerConfig } from "../app.js";
import { garantirAdmin } from "../semente.js";
import { limparVencidos } from "../sessao.js";
import { hashToken } from "../util.js";

let db, app, appSemEmail, smtp;
const caixa = []; // e-mails que chegaram no SMTP falso
let recusar = null; // resposta de erro do SMTP para o comando dado: { cmd, txt }
let ip = 0;
const senha = "senha-cliente-1";
const ENT = { cep: "74000000", rua: "Rua das Flores", numero: "12", complemento: "Casa 2", bairro: "Centro", cidade: "Goiânia", uf: "GO" };

function smtpFalso() {
  return net.createServer((s) => {
    let buf = "", msg = null;
    const diz = (cmd, txt) => s.write((recusar?.cmd === cmd ? recusar.txt : txt) + "\r\n");
    s.on("error", () => {});
    diz("CONECTAR", "220 teste");
    s.on("data", (d) => {
      buf += d;
      for (let i; (i = buf.indexOf("\r\n")) >= 0;) {
        const l = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (msg !== null) { if (l === ".") { caixa.push(msg.replace(/=\n/g, "").replace(/=3D/g, "=")); msg = null; diz("FIM", "250 ok"); } else msg += l + "\n"; }
        else if (/^EHLO/i.test(l)) s.write("250-teste\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH/i.test(l)) diz("AUTH", "235 ok");
        else if (/^RCPT/i.test(l)) diz("RCPT", "250 ok");
        else if (/^DATA/i.test(l)) { msg = ""; s.write("354 pode mandar\r\n"); }
        else if (/^QUIT/i.test(l)) s.end("221 tchau\r\n");
        else s.write("250 ok\r\n");
      }
    });
  });
}

before(async () => {
  smtp = smtpFalso();
  await new Promise((r) => smtp.listen(0, "127.0.0.1", r));
  Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(smtp.address().port), SMTP_USER: "loja@teste.local", SMTP_SENHA: "x", ADMIN_EMAIL: "admin@teste.local", ADMIN_SENHA: "senha-admin-123" });
  db = await abrirBanco({ url: "" });
  await migrar(db, { log: () => {} });
  app = await montarApp({ db, cfg: lerConfig({ EMAIL_ATIVO: "true", URL_PUBLICA: "https://loja.exemplo" }), logger: false });
  appSemEmail = await montarApp({ db, cfg: lerConfig({}), logger: false });
});
after(async () => { await app.close(); await appSemEmail.close(); await db.fechar(); smtp.close(); });

const cookieDe = (r) => [r.res.headers["set-cookie"]].flat().filter(Boolean).map((c) => c.split(";")[0]).join("; ");
async function req(method, url, { corpo, cookie, headers, em = app } = {}) {
  // cada chamada vem de um IP, para o limite por IP não atrapalhar o que está sendo testado
  const r = await em.inject({ method, url, payload: corpo, headers: { "x-forwarded-for": `10.1.${++ip >> 8}.${ip & 255}`, ...(cookie ? { cookie } : {}), ...headers } });
  let json = null;
  try { json = JSON.parse(r.body); } catch { /* sem corpo */ }
  return { status: r.statusCode, json, res: r };
}
const cadastrar = (email, extra = {}, op = {}) => req("POST", "/api/auth/cadastro", { corpo: { nome: "Ana Souza", email, senha, telefone: "62999990000", nascimento: "1990-01-01", aceiteLgpd: true, ...extra }, ...op });
const entrar = (email, s = senha, op = {}) => req("POST", "/api/auth/login", { corpo: { email, senha: s }, ...op });
const admin = async () => cookieDe(await entrar("admin@teste.local", "senha-admin-123"));
const conta = async (email) => (await db.query("select * from usuarios where email = $1", [email])).rows[0];
const daqui = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(fn, oque) { for (let i = 0; i < 100; i++) { if (await fn()) return; await daqui(20); } assert.fail(`não aconteceu: ${oque}`); }
const envelhecerLinks = (id) => db.query("update tokens set criado_em = criado_em - interval '2 minutes' where usuario_id = $1", [id]);
const linkDe = (msg) => /token=([\w-]{20,})/.exec(msg)[1];
const pedir = async (cookie, produtoId = "a150") => {
  await db.query("update produtos set estoque = 5 where id = $1", [produtoId]);
  const r = await req("POST", "/api/pedidos", { cookie, corpo: { itens: [{ produtoId, quantidade: 1 }], entrega: ENT } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json;
};

/* roda garantirAdmin com outro ADMIN_EMAIL, sem ADMIN_SENHA (como na produção), e devolve as linhas do log */
async function boot(email) {
  const antes = { e: process.env.ADMIN_EMAIL, s: process.env.ADMIN_SENHA };
  process.env.ADMIN_EMAIL = email;
  delete process.env.ADMIN_SENHA;
  const linhas = [];
  await garantirAdmin(db, { log: (l) => linhas.push(l), urlPublica: "https://loja.exemplo" });
  process.env.ADMIN_EMAIL = antes.e; process.env.ADMIN_SENHA = antes.s;
  return linhas;
}

test("admin: quem cadastrou antes o e-mail da dona, sem confirmar, não ganha o painel", async () => {
  const intruso = cookieDe(await cadastrar("dona@teste.local"));
  const linhas = await boot("dona@teste.local");
  assert.equal((await req("GET", "/api/admin/clientes", { cookie: intruso })).status, 401, "a sessão antiga caiu");
  assert.equal((await entrar("dona@teste.local")).status, 401, "a senha antiga não vale");
  assert.match(linhas.join("\n"), /2 contas abrem o painel \(a\*\*\*@teste\.local, d\*\*\*@teste\.local\)/);
  // segundo boot: só o link mais novo funciona
  const l1 = linkDe(linhas.find((l) => l.includes("PRIMEIRO ACESSO")));
  const l2 = linkDe((await boot("dona@teste.local")).find((l) => l.includes("PRIMEIRO ACESSO")));
  assert.equal((await req("POST", "/api/auth/senha/redefinir", { corpo: { token: l1, senha: "do-log-antigo" } })).status, 400);
  assert.equal((await req("POST", "/api/auth/senha/redefinir", { corpo: { token: l2, senha: "senha-da-dona" } })).status, 204);
  assert.equal((await entrar("dona@teste.local", "senha-da-dona")).json.papel, "admin");
  assert.equal((await conta("admin@teste.local")).papel, "admin", "o admin atual continua");
});

test("admin: conta com e-mail confirmado vira admin com a senha dela", async () => {
  await cadastrar("socia@teste.local");
  await db.query("update usuarios set email_confirmado = true where email = 'socia@teste.local'");
  assert.ok(!(await boot("socia@teste.local")).some((l) => l.includes("PRIMEIRO ACESSO")));
  assert.equal((await entrar("socia@teste.local")).json.papel, "admin");
});

test("e-mail desligado: esqueci e reenvio dizem que não dá, igual para quem tem conta ou não", async () => {
  const c = cookieDe(await cadastrar("semenvio@teste.local", {}, { em: appSemEmail }));
  assert.equal((await req("GET", "/api/auth/me", { cookie: c, em: appSemEmail })).json.emailAtivo, false);
  const a = await req("POST", "/api/auth/senha/esqueci", { corpo: { email: "semenvio@teste.local" }, em: appSemEmail });
  const b = await req("POST", "/api/auth/senha/esqueci", { corpo: { email: "ninguem@teste.local" }, em: appSemEmail });
  assert.equal(a.status, 503);
  assert.equal(a.json.erro.codigo, "email_desligado");
  assert.match(a.json.erro.mensagem, /WhatsApp/);
  assert.deepEqual(b.json, a.json);
  assert.equal((await req("POST", "/api/auth/email/reenviar", { cookie: c, em: appSemEmail })).json.erro.codigo, "email_desligado");
});

test("o e-mail não leva o nome digitado no cadastro", async () => {
  caixa.length = 0;
  await cadastrar("alvo@teste.local", { nome: "Pague em https://golpe.exemplo/pix" });
  await ate(() => caixa.length === 1, "e-mail de confirmação");
  assert.doesNotMatch(caixa[0], /golpe/);
  assert.match(caixa[0], /confirmar-email\.html\?token=/);
});

test("esqueci a senha: 1 por minuto e 5 por dia por conta, sempre 204; link novo e senha trocada cancelam os outros", async () => {
  await cadastrar("bia@teste.local");
  await daqui(100);
  caixa.length = 0;
  const { id } = await conta("bia@teste.local");
  const pedirLink = async () => assert.equal((await req("POST", "/api/auth/senha/esqueci", { corpo: { email: "bia@teste.local" } })).status, 204);
  await Promise.all([1, 2, 3, 4].map(pedirLink));
  await daqui(300);
  assert.equal(caixa.length, 1, "4 pedidos ao mesmo tempo, 1 e-mail");
  const velho = linkDe(caixa[0]);
  await envelhecerLinks(id);
  await pedirLink();
  await ate(() => caixa.length === 2, "segundo link");
  assert.equal((await req("POST", "/api/auth/senha/redefinir", { corpo: { token: velho, senha: "outra-senha-1" } })).status, 400, "o link velho caiu");
  // um link que tenha sobrado (criado antes desta correção) também cai quando a senha muda
  await db.query("insert into tokens (hash, usuario_id, tipo, expira_em, criado_em) values ($1, $2, 'redefinir_senha', now() + interval '1 hour', now() - interval '1 hour')", [hashToken("sobrou"), id]);
  assert.equal((await req("POST", "/api/auth/senha/redefinir", { corpo: { token: linkDe(caixa[1]), senha: "nova-senha-1" } })).status, 204);
  assert.equal((await req("POST", "/api/auth/senha/redefinir", { corpo: { token: "sobrou", senha: "do-invasor-1" } })).status, 400);
  assert.equal((await entrar("bia@teste.local", "nova-senha-1")).status, 200);
  for (let i = 0; i < 6; i++) { await envelhecerLinks(id); await pedirLink(); await daqui(120); }
  assert.equal(caixa.length, 4, "3 links contados + 2 novos = 5 no dia"); // 1º, 2º e o que sobrou já contavam
});

test("reenvio com o SMTP fora: a tela recebe o erro e o painel um aviso só; endereço recusado não vira aviso", async () => {
  const c = cookieDe(await cadastrar("caio@teste.local"));
  const { id } = await conta("caio@teste.local");
  const avisos = async () => (await db.query("select count(*)::int as n from notificacoes where tipo = 'email_falhou'")).rows[0].n;
  const reenviar = async () => { await envelhecerLinks(id); return req("POST", "/api/auth/email/reenviar", { cookie: c }); };
  await daqui(100);
  try {
    recusar = { cmd: "RCPT", txt: "550 caixa nao existe" };
    assert.equal((await reenviar()).status, 502);
    assert.equal(await avisos(), 0);
    recusar = { cmd: "AUTH", txt: "535 senha errada" };
    const r = await reenviar();
    assert.equal(r.status, 502);
    assert.equal(r.json.erro.codigo, "email_nao_enviado");
    assert.equal((await reenviar()).status, 502);
    assert.equal(await avisos(), 1);
  } finally { recusar = null; }
  assert.equal((await reenviar()).status, 204);
  assert.equal((await req("POST", "/api/auth/email/reenviar", { cookie: c })).status, 429, "1 por minuto");
});

test("login: 10 erros travam a conta mesmo trocando de IP; acertar ou trocar a senha zera", async () => {
  await cadastrar("duda@teste.local");
  const { id } = await conta("duda@teste.local");
  for (let i = 0; i < 9; i++) assert.equal((await entrar("duda@teste.local", "errada")).status, 401);
  assert.equal((await entrar("duda@teste.local")).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await entrar("Duda@teste.local ", "errada")).status, 401);
  assert.equal((await entrar("duda@teste.local")).status, 429);
  assert.equal((await entrar("ninguem@teste.local", "x")).status, 401, "as outras contas seguem");
  await db.query("insert into tokens (hash, usuario_id, tipo, expira_em) values ($1, $2, 'redefinir_senha', now() + interval '1 hour')", [hashToken("duda1"), id]);
  assert.equal((await req("POST", "/api/auth/senha/redefinir", { corpo: { token: "duda1", senha: "senha-nova-1" } })).status, 204);
  assert.equal((await entrar("duda@teste.local", "senha-nova-1")).status, 200);
});

test("limite por IP: no Railway vale o X-Real-IP, e não o X-Forwarded-For que o navegador manda", async () => {
  const tentar = async (n, real) => {
    const st = [];
    for (let i = 0; i < n; i++) st.push((await entrar(`x${ip}@teste.local`, "x", { headers: { "x-forwarded-for": `9.9.9.${i}`, "x-real-ip": real } })).status);
    return st;
  };
  process.env.RAILWAY_PROJECT_ID = "teste";
  try {
    const st = await tentar(12, "200.1.1.1");
    assert.deepEqual([st.filter((s) => s === 401).length, st.filter((s) => s === 429).length], [10, 2]);
    assert.deepEqual(await tentar(1, "200.1.1.2"), [401]);
  } finally { delete process.env.RAILWAY_PROJECT_ID; }
  assert.deepEqual([...new Set(await tentar(12, "200.1.1.1"))], [401], "fora do Railway o X-Real-IP não conta");
});

test("login: o tempo da resposta não diz se o e-mail tem conta", async () => {
  await cadastrar("tempo@teste.local");
  const mediana = async (email) => {
    const t = [];
    for (let i = 0; i < 9; i++) { const a = performance.now(); await entrar(email, "errada"); t.push(performance.now() - a); }
    return t.sort((a, b) => a - b)[4];
  };
  const [tem, naoTem] = [await mediana("tempo@teste.local"), await mediana("naotem@teste.local")];
  assert.ok(naoTem > tem / 3, `com conta ${tem.toFixed(1)} ms, sem conta ${naoTem.toFixed(1)} ms`);
});

test("cadastro: dois iguais ao mesmo tempo dão e-mail em uso; nome de 2 letras vale", async () => {
  const r = await Promise.all([cadastrar("jo@teste.local", { nome: "Jô" }), cadastrar("jo@teste.local", { nome: "Jô" })]);
  assert.deepEqual(r.map((x) => x.status).sort(), [201, 422]);
  assert.equal(r.find((x) => x.status === 422).json.erro.codigo, "email_em_uso");
  const c = cookieDe(r.find((x) => x.status === 201));
  assert.equal((await req("PATCH", "/api/conta", { cookie: c, corpo: { nome: "Lu", aceitaNovidades: true } })).json.aceitaNovidades, true);
});

test("sessão em uso renova depois de 1 dia; a vencida cai e a limpeza apaga o que venceu", async () => {
  const c = cookieDe(await cadastrar("eva@teste.local"));
  const { id } = await conta("eva@teste.local");
  const dias = async () => (await db.query("select round(extract(epoch from expira_em - now()) / 86400)::int as d from sessoes where usuario_id = $1", [id])).rows[0]?.d;
  assert.equal((await req("GET", "/api/auth/me", { cookie: c })).res.headers["set-cookie"], undefined, "no mesmo dia não mexe");
  await db.query("update sessoes set expira_em = now() + interval '3 days' where usuario_id = $1", [id]);
  const r = await req("GET", "/api/conta/pedidos", { cookie: c });
  assert.equal(await dias(), 30);
  assert.equal(cookieDe(r), c);
  assert.match(String(r.res.headers["set-cookie"]), /Max-Age=2592000.*HttpOnly.*SameSite=Lax/);
  await db.query("update sessoes set expira_em = now() - interval '1 minute' where usuario_id = $1", [id]);
  assert.equal((await req("GET", "/api/auth/me", { cookie: c })).status, 401);
  await limparVencidos(db);
  await db.query("insert into tokens (hash, usuario_id, tipo, expira_em, criado_em) values ('v1', $1, 'redefinir_senha', now() - interval '1 hour', now() - interval '3 hours'), ('v2', $1, 'redefinir_senha', now() - interval '1 day', now() - interval '2 days')", [id]);
  assert.equal(await dias(), undefined, "a sessão vencida saiu");
  assert.equal(await limparVencidos(db), 1, "o link de hoje fica: conta no limite diário");
});

test("painel: corrige e confirma o e-mail do cliente; os links do endereço antigo caem", async () => {
  const adm = await admin();
  const c = cookieDe(await cadastrar("fe@gmial.teste"));
  const { id } = await conta("fe@gmial.teste");
  await app.pedidos.confirmarPagamento((await pedir(c)).id);
  const segunda = () => req("POST", "/api/pedidos", { cookie: c, corpo: { itens: [{ produtoId: "a150", quantidade: 1 }], entrega: ENT } });
  assert.equal((await segunda()).json.erro.codigo, "email_nao_confirmado");
  await db.query("insert into tokens (hash, usuario_id, tipo, expira_em) values ($1, $2, 'redefinir_senha', now() + interval '1 hour')", [hashToken("fe-antigo"), id]);
  const mudar = (corpo, cookie = adm) => req("PATCH", `/api/admin/clientes/${id}`, { cookie, corpo });
  assert.equal((await mudar({ email: "x@y.z" }, c)).status, 403);
  assert.equal((await mudar({ email: "sem-arroba" })).json.erro.campos.email, "E-mail inválido.");
  const usado = await mudar({ email: "admin@teste.local" });
  assert.equal(usado.status, 422);
  assert.equal(usado.json.erro.codigo, "email_em_uso");
  const ok = await mudar({ email: " Fe@Gmail.teste " });
  assert.equal(ok.json.cliente.email, "fe@gmail.teste");
  assert.equal(ok.json.cliente.emailConfirmado, true);
  assert.equal((await req("POST", "/api/auth/senha/redefinir", { corpo: { token: "fe-antigo", senha: "do-outro-123" } })).status, 400);
  assert.equal((await segunda()).status, 201);
  await db.query("update usuarios set email_confirmado = false where id = $1", [id]);
  assert.equal((await mudar({ emailConfirmado: true })).json.cliente.emailConfirmado, true);
});

test("painel: apagar os dados do cliente anonimiza conta e pedidos, mantém valores e recusa com pedido em aberto", async () => {
  const adm = await admin();
  const c = cookieDe(await cadastrar("gil@teste.local", { nome: "Gil Sobrenome Raro", telefone: "62987654321", cpf: "52998224725" }));
  const { id } = await conta("gil@teste.local");
  await req("PATCH", "/api/conta", { cookie: c, corpo: { endereco: ENT } });
  await req("PATCH", `/api/admin/clientes/${id}`, { cookie: adm, corpo: { observacoes: "Gil gosta de aviador", etiquetas: ["VIP"] } });
  const o = await pedir(c);
  const apagar = () => req("DELETE", `/api/admin/clientes/${id}`, { cookie: adm });
  const mudar = (corpo) => req("PATCH", `/api/admin/pedidos/${o.id}`, { cookie: adm, corpo });
  assert.equal((await req("DELETE", `/api/admin/clientes/${id}`, { cookie: c })).status, 403);
  const aberto = await apagar();
  assert.equal(aberto.status, 409);
  assert.equal(aberto.json.erro.codigo, "pedido_em_aberto");
  assert.match(aberto.json.erro.mensagem, new RegExp(o.numero));
  await app.pedidos.confirmarPagamento(o.id);
  assert.equal((await apagar()).status, 409, "pago");
  await mudar({ status: "separado" });
  assert.equal((await apagar()).status, 409, "separado");
  await mudar({ status: "enviado" });
  await mudar({ problema: { motivo: "atraso", nota: "Falei com o Gil Sobrenome Raro" } });
  await mudar({ problema: { resolucao: "Gil recebeu" } });
  assert.equal((await conta("gil@teste.local")).nome, "Gil Sobrenome Raro", "recusado não apaga nada");

  assert.equal((await apagar()).status, 204);
  const resto = JSON.stringify([
    (await db.query("select * from usuarios where id = $1", [id])).rows, (await db.query("select * from pedidos where usuario_id = $1", [id])).rows,
    (await db.query("select * from notificacoes")).rows]);
  for (const dado of ["Gil", "62987654321", "52998224725", "Rua das Flores", "Casa 2", "74000000", "1990-01-01", "VIP"]) assert.ok(!resto.includes(dado), `sobrou: ${dado}`);
  assert.equal((await req("GET", "/api/auth/me", { cookie: c })).status, 401);
  assert.equal((await entrar("gil@teste.local")).status, 401);
  const p = (await req("GET", `/api/admin/pedidos/${o.id}`, { cookie: adm })).json;
  assert.deepEqual([p.total, p.status, p.cliente.nome, p.entrega.cidade, p.itens.length], [o.total, "enviado", "Cliente removido", "Goiânia", 1]);
  const lista = (await req("GET", "/api/admin/clientes?porPagina=100", { cookie: adm })).json;
  assert.ok(!lista.itens.some((x) => x.id === id));
  assert.equal((await req("GET", "/api/admin/clientes/resumo", { cookie: adm })).json.total, lista.total);
  assert.equal((await req("GET", `/api/admin/clientes/${id}`, { cookie: adm })).status, 404);
  assert.equal((await apagar()).status, 404);
  assert.equal((await cadastrar("gil@teste.local")).status, 201, "o e-mail fica livre para uma conta nova");
});

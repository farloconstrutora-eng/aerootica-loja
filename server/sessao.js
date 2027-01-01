// Sessão por cookie httpOnly (contrato §1). O cookie leva um token aleatório; o banco guarda só o hash.
import { COLS_USUARIO } from "./modelos.js";
import { falha, hashToken, tokenAleatorio } from "./util.js";

export const COOKIE = "aero_sessao";
const DIAS = 30;

export async function abrirSessao(req, reply, usuarioId) {
  const token = tokenAleatorio();
  await req.server.db.query(
    "insert into sessoes (token_hash, usuario_id, expira_em) values ($1, $2, now() + make_interval(days => $3))",
    [hashToken(token), usuarioId, DIAS],
  );
  porCookie(req, reply, token);
}

function porCookie(req, reply, token) {
  reply.setCookie(COOKIE, token, {
    path: "/", httpOnly: true, sameSite: "lax", secure: req.server.cfg.producao, maxAge: DIAS * 86400,
  });
}

/* Sessão em uso não cai a cada 30 dias: passou 1 dia desde a última renovação, o prazo recomeça. O prazo no banco muda em
   usuarioDaSessao; o cookie novo sai aqui (gancho onSend da API), porque as rotas só passam o req. */
export async function renovarCookie(req, reply, corpo) {
  if (req._renovar) porCookie(req, reply, req._renovar);
  return corpo;
}

export async function fecharSessao(req, reply) {
  const token = req.cookies[COOKIE];
  if (token) await req.server.db.query("delete from sessoes where token_hash = $1", [hashToken(token)]);
  reply.clearCookie(COOKIE, { path: "/" });
}

/* Usuário da sessão ou null. Guarda em req para não consultar duas vezes. */
export async function usuarioDaSessao(req) {
  if (req._usuario !== undefined) return req._usuario;
  const token = req.cookies[COOKIE];
  let u = null;
  if (token) {
    const { rows } = await req.server.db.query(
      `select ${COLS_USUARIO.split(",").map((c) => "u." + c.trim()).join(", ")}, u.asaas_cliente_id,
              s.expira_em < now() + make_interval(days => $2) as renovar
       from sessoes s join usuarios u on u.id = s.usuario_id
       where s.token_hash = $1 and s.expira_em > now()`,
      [hashToken(token), DIAS - 1],
    );
    u = rows[0] || null;
    if (u?.renovar) {
      await req.server.db.query("update sessoes set expira_em = now() + make_interval(days => $2) where token_hash = $1", [hashToken(token), DIAS]);
      req._renovar = token;
    }
  }
  req._usuario = u;
  return u;
}

export async function exigeLogin(req) {
  const u = await usuarioDaSessao(req);
  if (!u) throw falha(401, "nao_autenticado", "Entre na sua conta para continuar.");
  return u;
}

export async function exigeAdmin(req) {
  const u = await exigeLogin(req);
  if (u.papel !== "admin") throw falha(403, "sem_permissao", "Esta conta não tem acesso ao painel.");
  return u;
}

/* Os links de senha que sobraram não podem trocar a senha de novo. */
export async function cancelarLinksSenha(q, usuarioId) {
  await q.query("update tokens set usado_em = now() where usuario_id = $1 and tipo = 'redefinir_senha' and usado_em is null", [usuarioId]);
}

/* Apaga sessões e links vencidos (o servidor chama uma vez por dia). O link fica 1 dia a mais: o limite diário de e-mails
   por conta conta os links criados nas últimas 24 h. Devolve quantas linhas saíram. */
export async function limparVencidos(db) {
  const { rows } = await db.query(
    `with s as (delete from sessoes where expira_em < now() returning 1),
          t as (delete from tokens where expira_em < now() and criado_em < now() - interval '1 day' returning 1)
     select ((select count(*) from s) + (select count(*) from t))::int as n`);
  return rows[0].n;
}

/* IP de quem chama. No Railway, o X-Real-IP é escrito pelo proxy deles; o X-Forwarded-For (req.ip) pode vir forjado pelo navegador. */
function ipDe(req) {
  const railway = process.env.RAILWAY_PROJECT_ID || process.env.RAILWAY_ENVIRONMENT_ID || process.env.RAILWAY_PUBLIC_DOMAIN;
  return (railway && req.headers["x-real-ip"]) || req.ip;
}

/* Limite de tentativas em memória: vale por réplica, suficiente para 1 instância. chave → { vezes: [instantes], janelaMs } */
const tentativas = new Map();
let proximaFaxina = 0;

/* Conta uma tentativa da chave (IP, e-mail...) e recusa quando passa do máximo na janela. */
export function limitarChave(k, max, janelaMs) {
  const agora = Date.now();
  if (agora >= proximaFaxina) { // uma passada por minuto, e não a cada tentativa
    proximaFaxina = agora + 60_000;
    for (const [kk, t] of tentativas) if (agora - t.vezes.at(-1) >= t.janelaMs) tentativas.delete(kk);
  }
  const vezes = (tentativas.get(k)?.vezes || []).filter((t) => agora - t < janelaMs);
  if (vezes.length >= max) throw falha(429, "muitas_tentativas", "Muitas tentativas. Espere alguns minutos e tente de novo.");
  vezes.push(agora);
  tentativas.set(k, { vezes, janelaMs });
}
export const limitar = (req, chave, max, janelaMs) => limitarChave(`${chave}:${ipDe(req)}`, max, janelaMs);
export const zerarLimite = (k) => tentativas.delete(k);

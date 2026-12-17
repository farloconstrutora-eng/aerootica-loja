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
  reply.setCookie(COOKIE, token, {
    path: "/", httpOnly: true, sameSite: "lax", secure: req.server.cfg.producao, maxAge: DIAS * 86400,
  });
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
      `select ${COLS_USUARIO.split(",").map((c) => "u." + c.trim()).join(", ")}, u.asaas_cliente_id
       from sessoes s join usuarios u on u.id = s.usuario_id
       where s.token_hash = $1 and s.expira_em > now()`,
      [hashToken(token)],
    );
    u = rows[0] || null;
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

/* Limite simples por IP (login, cadastro, esqueci a senha). Em memória: vale por réplica, suficiente para 1 instância. */
const tentativas = new Map();
export function limitar(req, chave, max, janelaMs) {
  const k = `${chave}:${req.ip}`;
  const agora = Date.now();
  const lista = (tentativas.get(k) || []).filter((t) => agora - t < janelaMs);
  if (lista.length >= max) throw falha(429, "muitas_tentativas", "Muitas tentativas. Espere alguns minutos e tente de novo.");
  lista.push(agora);
  tentativas.set(k, lista);
  if (tentativas.size > 5000) for (const [kk, v] of tentativas) if (!v.some((t) => agora - t < janelaMs)) tentativas.delete(kk);
}

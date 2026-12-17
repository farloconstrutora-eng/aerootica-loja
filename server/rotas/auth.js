// /auth (contrato §3 e §3.1) e /conta (§4).
import { z } from "zod";
import { COLS_USUARIO, COLS_PEDIDO, usuario as mapUsuario, pedido as mapPedido } from "../modelos.js";
import { abrirSessao, fecharSessao, exigeLogin, limitar } from "../sessao.js";
import { analisar, falha, validacao, digitos, idNovo, hashSenha, conferirSenha, tokenAleatorio, hashToken, paginar, validarCpf } from "../util.js";
import { enviarEmail } from "../email.js";

const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.").refine((s) => {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && s >= "1900-01-01" && d <= new Date();
}, "Data inválida.");

const endereco = z.object({
  cep: z.string().transform(digitos).refine((s) => s.length === 8, "CEP com 8 números."),
  rua: z.string().trim().min(1, "Campo obrigatório.").max(200),
  numero: z.string().trim().min(1, "Campo obrigatório.").max(20),
  complemento: z.string().trim().max(100).optional().default(""),
  bairro: z.string().trim().min(1, "Campo obrigatório.").max(100),
  cidade: z.string().trim().min(1, "Campo obrigatório.").max(100),
  uf: z.string().trim().regex(/^[A-Za-z]{2}$/, "Use a sigla do estado.").transform((s) => s.toUpperCase()),
});

const cadastro = z.object({
  nome: z.string({ error: "Informe seu nome." }).trim().min(3, "Informe seu nome.").max(120),
  email: z.string({ error: "E-mail inválido." }).trim().toLowerCase().pipe(z.email("E-mail inválido.")).refine((s) => s.length <= 200, "E-mail inválido."),
  senha: z.string({ error: "Use pelo menos 8 caracteres." }).min(8, "Use pelo menos 8 caracteres.").max(200),
  telefone: z.string({ error: "Telefone com DDD." }).transform(digitos).refine((s) => s.length >= 10 && s.length <= 11, "Telefone com DDD."),
  nascimento: dataISO,
  cpf: z.string().optional().nullable(),
  aceitaNovidades: z.boolean().optional().default(false),
  aceiteLgpd: z.literal(true, { error: "É preciso aceitar a política de privacidade." }),
});

const contaPatch = z.object({
  nome: z.string().trim().min(3, "Informe seu nome.").max(120).optional(),
  telefone: z.string().transform(digitos).refine((s) => s.length >= 10 && s.length <= 11, "Telefone com DDD.").optional(),
  nascimento: dataISO.nullable().optional(),
  cpf: z.string().nullable().optional().refine((s) => !s || validarCpf(s), "CPF inválido."),
  endereco: endereco.nullable().optional(),
  aceitaNovidades: z.boolean().optional(),
});

async function criarToken(db, usuarioId, tipo, horas) {
  const token = tokenAleatorio();
  await db.query("insert into tokens (hash, usuario_id, tipo, expira_em) values ($1, $2, $3, now() + make_interval(hours => $4))", [hashToken(token), usuarioId, tipo, horas]);
  return token;
}

async function usarToken(db, token, tipo) {
  if (!token || typeof token !== "string") return null;
  const { rows } = await db.query(
    "update tokens set usado_em = now() where hash = $1 and tipo = $2 and usado_em is null and expira_em > now() returning usuario_id",
    [hashToken(token), tipo],
  );
  return rows[0]?.usuario_id || null;
}

async function buscarUsuario(db, id) {
  const { rows } = await db.query(`select ${COLS_USUARIO} from usuarios where id = $1`, [id]);
  return rows[0];
}

export async function rotasAuth(api) {
  const { db, cfg } = api;
  const urlConfirmar = (t) => `${cfg.urlPublica}/entrega/modelo-800/confirmar-email.html?token=${encodeURIComponent(t)}`;
  const urlRedefinir = (t) => `${cfg.urlPublica}/entrega/modelo-800/redefinir-senha.html?token=${encodeURIComponent(t)}`;

  api.post("/auth/cadastro", async (req, reply) => {
    limitar(req, "cadastro", 10, 15 * 60000);
    const d = analisar(cadastro, req.body);
    if (d.cpf && !validarCpf(d.cpf)) throw validacao({ cpf: "CPF inválido." });
    const existe = await db.query("select 1 from usuarios where email = $1", [d.email]);
    if (existe.rows.length) throw falha(422, "email_em_uso", "Este e-mail já tem conta.", { email: "Já existe uma conta com este e-mail." });
    const id = idNovo("u_");
    await db.query(
      `insert into usuarios (id, nome, email, senha_hash, telefone, nascimento, cpf, aceita_novidades, aceite_lgpd_em)
       values ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
      [id, d.nome, d.email, await hashSenha(d.senha), d.telefone, d.nascimento, d.cpf ? digitos(d.cpf) : null, d.aceitaNovidades],
    );
    const token = await criarToken(db, id, "confirmar_email", 24 * 7);
    await enviarEmail(cfg, { para: d.email, tipo: "confirmar_email", link: urlConfirmar(token), nome: d.nome });
    await abrirSessao(req, reply, id);
    return reply.status(201).send(mapUsuario(await buscarUsuario(db, id)));
  });

  api.post("/auth/login", async (req, reply) => {
    limitar(req, "login", 10, 15 * 60000);
    const email = String(req.body?.email || "").trim().toLowerCase();
    const senha = String(req.body?.senha || "");
    const { rows } = await db.query(`select ${COLS_USUARIO}, senha_hash from usuarios where email = $1`, [email]);
    const u = rows[0];
    if (!u || !(await conferirSenha(senha, u.senha_hash))) throw falha(401, "credenciais_invalidas", "E-mail ou senha incorretos.");
    await abrirSessao(req, reply, u.id);
    return mapUsuario(u);
  });

  api.post("/auth/logout", async (req, reply) => {
    await fecharSessao(req, reply);
    return reply.status(204).send();
  });

  api.get("/auth/me", async (req) => mapUsuario(await exigeLogin(req)));

  api.post("/auth/senha/esqueci", async (req, reply) => {
    limitar(req, "esqueci", 5, 15 * 60000);
    const email = String(req.body?.email || "").trim().toLowerCase();
    const { rows } = await db.query("select id, nome from usuarios where email = $1", [email]);
    if (rows[0]) {
      const token = await criarToken(db, rows[0].id, "redefinir_senha", 2);
      await enviarEmail(cfg, { para: email, tipo: "redefinir_senha", link: urlRedefinir(token), nome: rows[0].nome });
    }
    return reply.status(204).send(); // não revela se o e-mail existe
  });

  api.post("/auth/senha/redefinir", async (req, reply) => {
    limitar(req, "redefinir", 10, 15 * 60000);
    const senha = String(req.body?.senha || "");
    if (senha.length < 8) throw validacao({ senha: "Use pelo menos 8 caracteres." }, "Use pelo menos 8 caracteres.");
    const uid = await usarToken(db, req.body?.token, "redefinir_senha");
    if (!uid) throw falha(400, "token_invalido", "Este link expirou. Peça um novo.");
    await db.query("update usuarios set senha_hash = $2 where id = $1", [uid, await hashSenha(senha)]);
    await db.query("delete from sessoes where usuario_id = $1", [uid]); // sai de todos os aparelhos
    return reply.status(204).send();
  });

  api.post("/auth/email/confirmar", async (req) => {
    const uid = await usarToken(db, req.body?.token, "confirmar_email");
    if (!uid) throw falha(400, "token_invalido", "Este link expirou ou já foi usado.");
    await db.query("update usuarios set email_confirmado = true where id = $1", [uid]);
    return mapUsuario(await buscarUsuario(db, uid));
  });

  api.post("/auth/email/reenviar", async (req, reply) => {
    const u = await exigeLogin(req);
    if (u.email_confirmado) return reply.status(204).send();
    const { rows } = await db.query(
      `select count(*) filter (where criado_em > now() - interval '1 minute')::int as minuto,
              count(*) filter (where criado_em > now() - interval '1 day')::int as dia
       from tokens where usuario_id = $1 and tipo = 'confirmar_email'`,
      [u.id],
    );
    if (rows[0].minuto >= 1 || rows[0].dia >= 6) throw falha(429, "muitas_tentativas", "Espere um minuto para pedir de novo.");
    const token = await criarToken(db, u.id, "confirmar_email", 24 * 7);
    await enviarEmail(cfg, { para: u.email, tipo: "confirmar_email", link: urlConfirmar(token), nome: u.nome });
    return reply.status(204).send();
  });

  /* ---------- /conta ---------- */
  api.get("/conta", async (req) => mapUsuario(await exigeLogin(req)));

  api.patch("/conta", async (req) => {
    const u = await exigeLogin(req);
    const d = analisar(contaPatch, req.body);
    const sets = [];
    const vals = [u.id];
    const por = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
    if (d.nome !== undefined) por("nome", d.nome);
    if (d.telefone !== undefined) por("telefone", d.telefone);
    if (d.nascimento !== undefined) por("nascimento", d.nascimento);
    if (d.cpf !== undefined) por("cpf", d.cpf ? digitos(d.cpf) : null);
    if (d.endereco !== undefined) por("endereco", d.endereco ? JSON.stringify(d.endereco) : null);
    if (d.aceitaNovidades !== undefined) por("aceita_novidades", d.aceitaNovidades);
    if (d.cpf !== undefined && digitos(d.cpf || "") !== (u.cpf || "")) sets.push("asaas_cliente_id = null"); // CPF novo: cliente novo no Asaas
    if (sets.length) await db.query(`update usuarios set ${sets.join(", ")} where id = $1`, vals);
    return mapUsuario(await buscarUsuario(db, u.id));
  });

  api.get("/conta/pedidos", async (req) => {
    const u = await exigeLogin(req);
    await api.pedidos.processarSimulacoes();
    const pg = paginar(req.query);
    const [lista, total] = await Promise.all([
      db.query(`select ${COLS_PEDIDO} from pedidos where usuario_id = $1 order by criado_em desc limit $2 offset $3`, [u.id, pg.porPagina, pg.offset]),
      db.query("select count(*)::int as n from pedidos where usuario_id = $1", [u.id]),
    ]);
    return { itens: lista.rows.map(mapPedido), total: total.rows[0].n, pagina: pg.pagina, porPagina: pg.porPagina };
  });

  api.get("/conta/pedidos/:id", async (req) => {
    const u = await exigeLogin(req);
    await api.pedidos.processarSimulacoes();
    const { rows } = await db.query(`select ${COLS_PEDIDO} from pedidos where id = $1 and usuario_id = $2`, [req.params.id, u.id]);
    if (!rows[0]) throw falha(404, "nao_encontrado", "Pedido não encontrado.");
    return mapPedido(rows[0]);
  });
}

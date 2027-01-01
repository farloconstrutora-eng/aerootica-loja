// /auth (contrato §3 e §3.1) e /conta (§4).
import { z } from "zod";
import { COLS_USUARIO, COLS_PEDIDO, usuario as mapUsuario, pedido as mapPedido } from "../modelos.js";
import { abrirSessao, fecharSessao, exigeLogin, limitar, limitarChave, zerarLimite, renovarCookie, cancelarLinksSenha } from "../sessao.js";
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

export const campoEmail = z.string({ error: "E-mail inválido." }).trim().toLowerCase().pipe(z.email("E-mail inválido.")).refine((s) => s.length <= 200, "E-mail inválido.");

const cadastro = z.object({
  nome: z.string({ error: "Informe seu nome." }).trim().min(2, "Informe seu nome.").max(120), // 2 letras, como na tela
  email: campoEmail,
  senha: z.string({ error: "Use pelo menos 8 caracteres." }).min(8, "Use pelo menos 8 caracteres.").max(200),
  telefone: z.string({ error: "Telefone com DDD." }).transform(digitos).refine((s) => s.length >= 10 && s.length <= 11, "Telefone com DDD."),
  nascimento: dataISO,
  cpf: z.string().optional().nullable(),
  aceitaNovidades: z.boolean().optional().default(false),
  aceiteLgpd: z.literal(true, { error: "É preciso aceitar a política de privacidade." }),
});

const contaPatch = z.object({
  nome: z.string().trim().min(2, "Informe seu nome.").max(120).optional(),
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

/* Link novo da conta: no máximo 1 por minuto e `porDia` em 24 h (null = passou). A trava na conta segura pedidos simultâneos.
   Link de senha novo cancela os anteriores. */
async function linkNovo(db, usuarioId, tipo, horas, porDia) {
  return db.tx(async (q) => {
    await q.query("select 1 from usuarios where id = $1 for update", [usuarioId]);
    const { rows } = await q.query(
      `select count(*) filter (where criado_em > now() - interval '1 minute')::int as minuto,
              count(*) filter (where criado_em > now() - interval '1 day')::int as dia
       from tokens where usuario_id = $1 and tipo = $2`,
      [usuarioId, tipo],
    );
    if (rows[0].minuto >= 1 || rows[0].dia >= porDia) return null;
    if (tipo === "redefinir_senha") await cancelarLinksSenha(q, usuarioId);
    return criarToken(q, usuarioId, tipo, horas);
  });
}

const chaveLogin = (email) => `login-conta:${email.slice(0, 200)}`;
const HASH_FALSO = await hashSenha(tokenAleatorio());

export async function rotasAuth(api) {
  const { db, cfg } = api;
  api.addHook("onSend", renovarCookie);
  // emailAtivo: com o envio desligado, a tela não fala em link de confirmação
  const contaDe = (u) => ({ ...mapUsuario(u), emailAtivo: cfg.emailAtivo });
  const semEmail = () => falha(503, "email_desligado", "Não estamos enviando e-mail agora. Fale com a loja pelo WhatsApp.");
  /* Aviso no painel quando o e-mail da loja para de sair. Um só enquanto não for lido: a falha se repete a cada envio. */
  const aoFalhar = () => db.query(
    `insert into notificacoes (id, tipo, titulo, texto) select $1, 'email_falhou', 'Os e-mails da loja não estão saindo', $2
     where not exists (select 1 from notificacoes where tipo = 'email_falhou' and not lida)`,
    [idNovo("n_"), "Os clientes não recebem o link de confirmar a conta nem o de criar senha nova. Avise quem cuida do site."],
  ).catch((e) => console.error("[email] aviso no painel falhou:", e.message));
  const urlConfirmar = (t) => `${cfg.urlPublica}/entrega/modelo-800/confirmar-email.html?token=${encodeURIComponent(t)}`;
  const urlRedefinir = (t) => `${cfg.urlPublica}/entrega/modelo-800/redefinir-senha.html?token=${encodeURIComponent(t)}`;

  api.post("/auth/cadastro", async (req, reply) => {
    limitar(req, "cadastro", 10, 15 * 60000);
    const d = analisar(cadastro, req.body);
    if (d.cpf && !validarCpf(d.cpf)) throw validacao({ cpf: "CPF inválido." });
    const existe = await db.query("select 1 from usuarios where email = $1", [d.email]);
    const emUso = () => falha(422, "email_em_uso", "Este e-mail já tem conta.", { email: "Já existe uma conta com este e-mail." });
    if (existe.rows.length) throw emUso();
    const id = idNovo("u_");
    const novo = await db.query(
      `insert into usuarios (id, nome, email, senha_hash, telefone, nascimento, cpf, aceita_novidades, aceite_lgpd_em)
       values ($1, $2, $3, $4, $5, $6, $7, $8, now()) on conflict (email) do nothing returning id`,
      [id, d.nome, d.email, await hashSenha(d.senha), d.telefone, d.nascimento, d.cpf ? digitos(d.cpf) : null, d.aceitaNovidades],
    );
    if (!novo.rows.length) throw emUso(); // outro cadastro igual entrou no meio (duplo envio)
    const token = await criarToken(db, id, "confirmar_email", 24 * 7);
    enviarEmail(cfg, { para: d.email, tipo: "confirmar_email", link: urlConfirmar(token), aoFalhar });
    await abrirSessao(req, reply, id);
    return reply.status(201).send(contaDe(await buscarUsuario(db, id)));
  });

  api.post("/auth/login", async (req, reply) => {
    limitar(req, "login", 10, 15 * 60000);
    const email = String(req.body?.email || "").trim().toLowerCase();
    const senha = String(req.body?.senha || "");
    limitarChave(chaveLogin(email), 10, 15 * 60000); // por conta: o mesmo e-mail atacado de vários IPs. Entrar zera
    const { rows } = await db.query(`select ${COLS_USUARIO}, senha_hash from usuarios where email = $1`, [email]);
    const u = rows[0];
    // sem conta (ou sem senha criada), confere contra um hash falso: o tempo da resposta não diz se o e-mail tem conta
    const certa = await conferirSenha(senha, u?.senha_hash.startsWith("scrypt$") ? u.senha_hash : HASH_FALSO);
    if (!u || !certa) throw falha(401, "credenciais_invalidas", "E-mail ou senha incorretos.");
    zerarLimite(chaveLogin(email));
    await abrirSessao(req, reply, u.id);
    return contaDe(u);
  });

  api.post("/auth/logout", async (req, reply) => {
    await fecharSessao(req, reply);
    return reply.status(204).send();
  });

  api.get("/auth/me", async (req) => contaDe(await exigeLogin(req)));

  async function mandarLinkSenha(email) {
    const { rows } = await db.query("select id from usuarios where email = $1 and anonimizado_em is null", [email]);
    const token = rows[0] && await linkNovo(db, rows[0].id, "redefinir_senha", 2, 5);
    if (token) await enviarEmail(cfg, { para: email, tipo: "redefinir_senha", link: urlRedefinir(token), aoFalhar });
  }
  api.post("/auth/senha/esqueci", async (req, reply) => {
    if (!cfg.emailAtivo) throw semEmail();
    limitar(req, "esqueci", 5, 15 * 60000);
    // sem await e sempre 204: nem a resposta nem o tempo dela dizem se o e-mail tem conta ou passou do limite
    mandarLinkSenha(String(req.body?.email || "").trim().toLowerCase()).catch((e) => req.log.error(e, "link de senha nova"));
    return reply.status(204).send();
  });

  api.post("/auth/senha/redefinir", async (req, reply) => {
    limitar(req, "redefinir", 10, 15 * 60000);
    const senha = String(req.body?.senha || "");
    if (senha.length < 8) throw validacao({ senha: "Use pelo menos 8 caracteres." }, "Use pelo menos 8 caracteres.");
    const email = await db.tx(async (q) => {
      const uid = await usarToken(q, req.body?.token, "redefinir_senha");
      if (!uid) return null;
      const { rows } = await q.query("update usuarios set senha_hash = $2 where id = $1 returning email", [uid, await hashSenha(senha)]);
      await cancelarLinksSenha(q, uid);
      await q.query("delete from sessoes where usuario_id = $1", [uid]); // sai de todos os aparelhos
      return rows[0].email;
    });
    if (!email) throw falha(400, "token_invalido", "Este link expirou. Peça um novo.");
    zerarLimite(chaveLogin(email));
    return reply.status(204).send();
  });

  api.post("/auth/email/confirmar", async (req) => {
    const uid = await usarToken(db, req.body?.token, "confirmar_email");
    if (!uid) throw falha(400, "token_invalido", "Este link expirou ou já foi usado.");
    await db.query("update usuarios set email_confirmado = true where id = $1", [uid]);
    return contaDe(await buscarUsuario(db, uid));
  });

  api.post("/auth/email/reenviar", async (req, reply) => {
    const u = await exigeLogin(req);
    if (u.email_confirmado) return reply.status(204).send();
    if (!cfg.emailAtivo) throw semEmail();
    const token = await linkNovo(db, u.id, "confirmar_email", 24 * 7, 6);
    if (!token) throw falha(429, "muitas_tentativas", "Espere um minuto para pedir de novo.");
    // aqui dá para esperar o envio: a pessoa está logada e precisa saber se saiu
    if (!(await enviarEmail(cfg, { para: u.email, tipo: "confirmar_email", link: urlConfirmar(token), aoFalhar }))) {
      throw falha(502, "email_nao_enviado", "Não deu para enviar o e-mail. Tente mais tarde ou fale com a loja pelo WhatsApp.");
    }
    return reply.status(204).send();
  });

  /* ---------- /conta ---------- */
  api.get("/conta", async (req) => contaDe(await exigeLogin(req)));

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
    return contaDe(await buscarUsuario(db, u.id));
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

// Semente do banco: catálogo real (185 armações de entrega/data/produtos.js) com estoque de exemplo, e a conta admin.
// Roda junto com as migrações; só insere o que ainda não existe (seguro rodar várias vezes).
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { hashSenha, tokenAleatorio, hashToken } from "./util.js";
import { cancelarLinksSenha } from "./sessao.js";
import { mascarar } from "./email.js";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function lerCatalogo() {
  const js = await readFile(path.join(RAIZ, "entrega", "data", "produtos.js"), "utf8");
  const ctx = { window: {} };
  vm.runInNewContext(js, ctx, { timeout: 2000 });
  return ctx.window.AERO_PRODUTOS || [];
}

/* PROVISÓRIO: estoque inicial. Decisão do Pedro (16/12, FARLO-157): sem a quantidade real por enquanto,
   1 unidade de cada armação. O estoque real a Dani acerta pelo painel. */
export function estoqueExemplo() {
  return 1;
}

export async function semear(db, { log = console.log } = {}) {
  const { rows } = await db.query("select count(*)::int as n from produtos");
  if (rows[0].n === 0) {
    const catalogo = await lerCatalogo();
    await db.tx(async (q) => {
      for (const p of catalogo) {
        const fotos = (p.fotos || []).filter((f) => f && f.url).map((f) => ({ url: f.url, alt: f.alt || p.nome }));
        const estoque = estoqueExemplo(p.id);
        await q.query(
          `insert into produtos (id, ordem, nome, categoria, linha, marca, preco, descricao, fotos, estoque, ativo)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [p.id, Number(String(p.id).replace(/\D/g, "")) || null, p.nome, p.categoria, p.linha, p.marca || null,
            Math.round(p.preco * 100), p.desc || "", JSON.stringify(fotos), estoque, fotos.length > 0],
        );
        if (estoque > 0) {
          await q.query(`insert into movimentos_estoque (produto_id, ajuste, motivo) values ($1, $2, 'estoque inicial (1 de cada, provisório)')`, [p.id, estoque]);
        }
      }
      // a sequência segue depois do maior nº do catálogo, para produtos novos irem para o fim da vitrine
      await q.query(`select setval('produtos_ordem_seq', greatest((select coalesce(max(ordem), 0) from produtos), 1))`);
    });
    log(`[semente] catálogo: ${catalogo.length} produtos`);
  }

  await garantirAdmin(db, { log });
}

/* Conta admin a partir de ADMIN_EMAIL. Com ADMIN_SENHA (uso local e testes), a senha vem dela.
   Sem ADMIN_SENHA (produção), a conta nasce sem senha e o log mostra um link de primeiro acesso, de uso único,
   para a própria pessoa criar a senha. Enquanto a senha não for criada, cada novo boot gera um link novo (só o último vale).
   Conta que já existia só vira admin com a senha dela se o e-mail estiver confirmado: sem isso, quem cadastrasse antes o
   e-mail da dona ganhava o painel. */
export async function garantirAdmin(db, { log = console.log, urlPublica = urlDoAmbiente() } = {}) {
  const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (!email) return;
  const senha = process.env.ADMIN_SENHA || "";
  const existe = await db.query("select id, papel, email_confirmado from usuarios where email = $1", [email]);
  let id = existe.rows[0]?.id;
  if (!id) {
    id = "u_admin_" + Date.now().toString(36);
    await db.query(
      `insert into usuarios (id, nome, email, senha_hash, papel, email_confirmado, aceite_lgpd_em)
       values ($1, $2, $3, $4, 'admin', true, now())`,
      [id, process.env.ADMIN_NOME || "Administração", email, senha ? await hashSenha(senha) : "pendente"],
    );
    log(`[admin] conta do painel criada para ${email}`);
  } else if (existe.rows[0].papel !== "admin") {
    if (existe.rows[0].email_confirmado) {
      await db.query("update usuarios set papel = 'admin' where id = $1", [id]);
    } else {
      const nova = senha ? await hashSenha(senha) : "pendente";
      await db.tx(async (q) => {
        await q.query("update usuarios set papel = 'admin', email_confirmado = true, senha_hash = $2 where id = $1", [id, nova]);
        await q.query("delete from sessoes where usuario_id = $1", [id]);
        await q.query("delete from tokens where usuario_id = $1", [id]);
      });
      log(`[admin] ${email} já tinha conta sem e-mail confirmado: a senha antiga e as sessões dela foram canceladas`);
    }
    log(`[admin] ${email} virou admin`);
  }
  const { rows } = await db.query("select senha_hash from usuarios where id = $1", [id]);
  if (rows[0].senha_hash === "pendente") {
    const token = tokenAleatorio();
    await cancelarLinksSenha(db, id); // os links dos boots anteriores estão no log
    await db.query("insert into tokens (hash, usuario_id, tipo, expira_em) values ($1, $2, 'redefinir_senha', now() + interval '48 hours')", [hashToken(token), id]);
    log(`[admin] PRIMEIRO ACESSO de ${email}: abra este link para criar a senha do painel (vale 48 h, uso único): ${urlPublica}/entrega/modelo-800/redefinir-senha.html?token=${token}`);
  }
  const admins = (await db.query("select email from usuarios where papel = 'admin' order by criado_em")).rows;
  if (admins.length > 1) log(`[admin] atenção: ${admins.length} contas abrem o painel (${admins.map((a) => mascarar(a.email)).join(", ")}). Confira se todas ainda devem ter acesso.`);
}

function urlDoAmbiente() {
  return (process.env.URL_PUBLICA || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "http://localhost:3000")).replace(/\/$/, "");
}

/* Segredo guardado no banco; criado na primeira vez. */
export async function segredo(db, chave) {
  const atual = await db.query("select valor from configuracoes where chave = $1", [chave]);
  if (atual.rows[0]) return atual.rows[0].valor;
  const valor = crypto.randomBytes(30).toString("hex");
  await db.query("insert into configuracoes (chave, valor) values ($1, $2) on conflict (chave) do nothing", [chave, valor]);
  return (await db.query("select valor from configuracoes where chave = $1", [chave])).rows[0].valor;
}

// Converte linhas do banco nos objetos do contrato (§2). As consultas que alimentam estas funções usam as colunas abaixo.
import { promocaoValendo } from "./util.js";

const iso = (v) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
const dia = (v) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
/* A linha própria é da marca Aero: peça cadastrada sem marca (o painel só pede a marca da grife) sai com ela. */
export const MARCA_PROPRIA = "Aero";
const json = (v, padrao) => (v == null ? padrao : typeof v === "string" ? JSON.parse(v) : v);

export const COLS_USUARIO = `id, nome, email, telefone, nascimento::text as nascimento, cpf, papel, email_confirmado, endereco,
  aceita_novidades, observacoes, etiquetas, aceite_lgpd_em, criado_em`;

/* Usuario do contrato. `interno` acrescenta observacoes e etiquetas (só painel). O painel nunca recebe CPF (§7). */
export function usuario(r, { interno = false, semCpf = false } = {}) {
  if (!r) return null;
  const u = {
    id: r.id, nome: r.nome, email: r.email, telefone: r.telefone || "", nascimento: dia(r.nascimento),
    cpf: r.cpf || null, papel: r.papel, endereco: json(r.endereco, null), aceitaNovidades: !!r.aceita_novidades,
    emailConfirmado: !!r.email_confirmado, aceiteLgpdEm: iso(r.aceite_lgpd_em), criadoEm: iso(r.criado_em),
  };
  if (semCpf) delete u.cpf;
  if (interno) {
    u.observacoes = r.observacoes || "";
    u.etiquetas = r.etiquetas || [];
  }
  return u;
}

export const COLS_PRODUTO = `id, nome, categoria, linha, marca, preco, preco_promocional, promocao_ate::text as promocao_ate,
  descricao, fotos, giro, estoque, ativo, vitrine_modo, vitrine_foto, criado_em, atualizado_em`;

/* `publico`: na loja, promoção vencida sai como null (recomendação do contrato §2, tela e servidor nunca divergem). */
export function produto(r, { publico = false } = {}) {
  if (!r) return null;
  const vale = promocaoValendo(r);
  const p = {
    id: r.id, nome: r.nome, categoria: r.categoria, linha: r.linha, marca: r.marca || (r.linha === "propria" ? MARCA_PROPRIA : null), preco: r.preco,
    precoPromocional: publico && !vale ? null : r.preco_promocional ?? null,
    promocaoAte: publico && !vale ? null : dia(r.promocao_ate),
    descricao: r.descricao || "", fotos: json(r.fotos, []), estoque: r.estoque, ativo: !!r.ativo,
    criadoEm: iso(r.criado_em), atualizadoEm: iso(r.atualizado_em),
    // vitrine: "armacao" mostra a capa no cartão de sempre; "pose" mostra a foto escolhida (foto = url) num cartão maior
    vitrine: { modo: r.vitrine_modo || "armacao", foto: r.vitrine_modo === "pose" ? r.vitrine_foto || null : null },
  };
  const giro = json(r.giro, null);
  if (giro && giro.length) p.giro = giro;
  return p;
}

export const COLS_PEDIDO = `id, numero::text as numero, usuario_id, status, cliente, entrega, itens, subtotal, frete, total,
  pagamento, historico, problema, criado_em`;

/* `interno` (só painel) acrescenta o problema marcado pela loja e os eventos dele no histórico (FARLO-233).
   O padrão é a visão do cliente, que não sabe de nada disso. */
export function pedido(r, { interno = false } = {}) {
  if (!r) return null;
  const o = {
    id: r.id, numero: String(r.numero), criadoEm: iso(r.criado_em), status: r.status,
    cliente: json(r.cliente, {}), entrega: json(r.entrega, {}), itens: json(r.itens, []),
    subtotal: r.subtotal, frete: r.frete ?? null, total: r.total,
    pagamento: json(r.pagamento, {}), historico: json(r.historico, []), problema: json(r.problema, null),
  };
  return interno ? o : pedidoDoCliente(o);
}

/* Eventos de entrega têm `status`; os de problema têm `evento`. */
export function pedidoDoCliente({ problema, ...o }) {
  return { ...o, historico: o.historico.filter((h) => h.status) };
}

export function notificacao(r) {
  return { id: r.id, tipo: r.tipo, titulo: r.titulo, texto: r.texto, pedidoId: r.pedido_id, criadaEm: iso(r.criada_em), lida: !!r.lida };
}

/* Cores do mesmo modelo (FARLO-206). `cores` sai sempre como lista, na ordem do painel; a primeira é a padrão.
   Na loja (`publico`) só saem as cores ativas, e o produto sem foto própria mostra as fotos da cor padrão. */
export function cor(r) {
  return { id: r.id, nome: r.nome, hex: r.hex || null, fotos: json(r.fotos, []), estoque: r.estoque ?? null, ativo: !!r.ativo };
}

export async function comCores(db, lista, { publico = false } = {}) {
  const ids = lista.map((p) => p.id);
  const porProduto = new Map(ids.map((id) => [id, []]));
  if (ids.length) {
    const { rows } = await db.query(
      `select id, produto_id, nome, hex, ativo, estoque, fotos from produto_cores
       where produto_id = any($1) ${publico ? "and ativo" : ""} order by ordem, criado_em, id`, [ids]);
    for (const r of rows) porProduto.get(r.produto_id).push(cor(r));
  }
  for (const p of lista) {
    p.cores = porProduto.get(p.id);
    if (publico && !p.fotos.length && p.cores[0]) p.fotos = p.cores[0].fotos;
  }
  return lista;
}

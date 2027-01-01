// Loja pública (contrato §5) e as fotos enviadas pelo painel.
import { COLS_PRODUTO, MARCA_PROPRIA, produto as mapProduto, comCores } from "../modelos.js";
import { falha, fretePara, digitos, semAcento, paginar } from "../util.js";

const SEM_ACENTO = (c) => `translate(lower(${c}), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')`;

/* Marca como sai na loja (modelos.js): linha própria sem marca é Aero */
const MARCA = `coalesce(nullif(marca, ''), case when linha = 'propria' then '${MARCA_PROPRIA}' end, '')`;

/* Palavras da busca (o api.js tem a mesma regra no modo demo): separa por espaço e pontuação e tira as que não dizem nada,
   porque toda peça é óculos ou armação ("óculos preto" = "preto"). Só palavra dessas = busca vazia. */
const NEUTRAS = new Set(["oculos", "oculo", "armacao", "armacoes", "de", "da", "do", "das", "dos", "com", "e", "em", "para", "cor"]);
const TIPO = new Map([["sol", "sol"], ["solar", "sol"], ["solares", "sol"], ["grau", "armacoes"]]);
export function palavrasBusca(busca) {
  const b = semAcento(busca).trim();
  const l = b.split(/[\s,.;:/()+-]+/).filter(Boolean);
  return l.length ? l.filter((p) => !NEUTRAS.has(p)) : b ? [b] : [];
}
/* A palavra e as formas que valem o mesmo: singular (azuis, marrons, retangulares, pretos) e masculino/feminino (preto, preta) */
export function formas(p) {
  const l = [p];
  if (/[aeou]is$/.test(p) && p.length > 4) l.push(p.slice(0, -2) + "l");
  else if (/ns$/.test(p) && p.length > 4) l.push(p.slice(0, -2) + "m");
  else if (/res$/.test(p) && p.length > 4) l.push(p.slice(0, -2));
  else if (/s$/.test(p) && p.length > 4) l.push(p.slice(0, -1));
  const s = l.at(-1);
  if (s.length > 3 && /[ao]$/.test(s)) l.push(s.slice(0, -1) + (s.endsWith("a") ? "o" : "a"));
  return l;
}

/* Filtro de busca da vitrine e do painel: todas as palavras precisam aparecer, cada uma no nome, na marca, no nome de uma cor
   à venda ou no tipo (sol, grau), sem acento/maiúscula. Só número ("81", "081", "nº 81", "a081") acha a peça a081 e também o
   produto que ficou quando a a081 foi juntada a ele (FARLO-227). */
export function filtroBusca(busca, vals, { comMarca = true } = {}) {
  const palavras = palavrasBusca(busca);
  if (!palavras.length) return null;
  const val = (v) => `$${vals.push(v)}`;
  const peloNumero = (t) => {
    const n = val(Math.min(Number(digitos(t)), 2 ** 31)); // o id tem até 9 números; maior que isso não existe (e estourava o banco)
    const num = (c) => `case when ${c} ~ '^a\\d{1,9}$' then substring(${c} from 2)::bigint end = ${n}`;
    return `(${num("id")} or id in (select produto_id from produto_redirecionamentos where ${num("id_antigo")}))`;
  };
  if (/^(a|n[º°o]?\s*)?\d+$/.test(palavras.join(" "))) return peloNumero(palavras.join(""));
  const campo = SEM_ACENTO(comMarca ? `nome || ' ' || ${MARCA}` : "nome");
  return "(" + palavras.map((p) => {
    const n = val(formas(p).map((x) => `%${x.replace(/[\\%_]/g, "\\$&")}%`)); // % e _ digitados valem como letra
    const onde = [`${campo} like any(${n}::text[])`,
      `exists (select 1 from produto_cores c where c.produto_id = produtos.id and c.ativo and ${SEM_ACENTO("c.nome")} like any(${n}::text[]))`];
    if (TIPO.has(p)) onde.push(`categoria = '${TIPO.get(p)}'`);
    if (/^\d+$/.test(p)) onde.push(peloNumero(p));
    return `(${onde.join(" or ")})`;
  }).join(" and ") + ")";
}

/* Registro desativado na junção (FARLO-227) -> produto que ficou e a cor daquele registro. */
export async function redirecionamento(q, id) {
  const { rows } = await q.query(
    `select r.produto_id, r.cor_id from produto_redirecionamentos r join produtos a on a.id = r.id_antigo
     where r.id_antigo = $1 and not a.ativo`, [id]);
  return rows[0] || null;
}

export async function rotasLoja(api) {
  const { db } = api;

  api.get("/produtos", async (req) => {
    const f = req.query || {};
    const onde = ["ativo"];
    const vals = [];
    if (f.categoria) { vals.push(String(f.categoria)); onde.push(`categoria = $${vals.length}`); }
    if (f.linha) { vals.push(String(f.linha)); onde.push(`linha = $${vals.length}`); }
    if (f.marca) {
      vals.push(semAcento(f.marca));
      onde.push(`${SEM_ACENTO(MARCA)} = $${vals.length}`);
    }
    const b = filtroBusca(f.busca, vals);
    if (b) onde.push(b);
    const where = onde.join(" and ");
    if (!f.pagina) {
      const { rows } = await db.query(`select ${COLS_PRODUTO} from produtos where ${where} order by ordem, id`, vals);
      // lista inteira (carrinho e checkout): o id de um registro juntado aponta para o produto e a cor que ficaram (FARLO-227)
      const { rows: ant } = await db.query(
        `select r.id_antigo, r.produto_id, r.cor_id from produto_redirecionamentos r
         join produtos a on a.id = r.id_antigo join produtos p on p.id = r.produto_id where not a.ativo and p.ativo`);
      const antigos = Object.fromEntries(ant.map((r) => [r.id_antigo, { id: r.produto_id, cor: r.cor_id }]));
      return { itens: await comCores(db, rows.map((r) => mapProduto(r, { publico: true })), { publico: true }), antigos };
    }
    const pg = paginar(f, 12);
    const [lista, total] = await Promise.all([
      db.query(`select ${COLS_PRODUTO} from produtos where ${where} order by ordem, id limit ${pg.porPagina} offset ${pg.offset}`, vals),
      db.query(`select count(*)::int as n from produtos where ${where}`, vals),
    ]);
    return { itens: await comCores(db, lista.rows.map((r) => mapProduto(r, { publico: true })), { publico: true }), total: total.rows[0].n, pagina: pg.pagina, porPagina: pg.porPagina };
  });

  api.get("/produtos/:id", async (req) => {
    let cor = req.query?.cor;
    let { rows } = await db.query(`select ${COLS_PRODUTO} from produtos where id = $1 and ativo`, [req.params.id]);
    // link antigo de um registro juntado (FARLO-227): abre o produto que ficou, na cor daquele registro
    const r = !rows[0] && await redirecionamento(db, req.params.id);
    if (r) {
      ({ rows } = await db.query(`select ${COLS_PRODUTO} from produtos where id = $1 and ativo`, [r.produto_id]));
      cor = r.cor_id;
    }
    if (!rows[0]) throw falha(404, "nao_encontrado", "Produto não encontrado.");
    const [p] = await comCores(db, [mapProduto(rows[0], { publico: true })], { publico: true });
    // ?cor=<id> abre na cor pedida; cor inexistente ou desativada cai na padrão (a primeira). Sem cores: null.
    const pedida = p.cores.find((c) => c.id === cor);
    p.corSelecionada = (pedida || p.cores[0])?.id ?? null;
    return p;
  });

  api.get("/frete", async (req) => fretePara(req.query?.cep, process.env, req.query?.quantidade));

  api.get("/fotos/:arquivo", async (req, reply) => {
    const id = String(req.params.arquivo).replace(/\.webp$/, "");
    const { rows } = await db.query("select tipo, dados from fotos where id = $1", [id]);
    if (!rows[0]) return reply.status(404).send({ erro: { codigo: "nao_encontrado", mensagem: "Foto não encontrada." } });
    const dados = Buffer.isBuffer(rows[0].dados) ? rows[0].dados : Buffer.from(rows[0].dados);
    return reply.type(rows[0].tipo).header("Cache-Control", "public, max-age=31536000, immutable").send(dados);
  });
}

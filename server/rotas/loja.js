// Loja pública (contrato §5) e as fotos enviadas pelo painel.
import { COLS_PRODUTO, produto as mapProduto, comCores } from "../modelos.js";
import { falha, fretePara, digitos, semAcento, paginar } from "../util.js";

/* Filtro de busca da vitrine: nome e marca sem acento/maiúscula; só número ("81", "081", "nº 81") acha a peça a081. */
export function filtroBusca(busca, vals, { comMarca = true } = {}) {
  const b = String(busca || "").trim();
  if (!b) return null;
  const soNumero = /^(n[º°o]?\.?\s*)?\d+$/i.test(b);
  if (soNumero) {
    vals.push(Number(digitos(b)));
    return `(case when id ~ '^a\\d{1,9}$' then substring(id from 2)::bigint end = $${vals.length})`;
  }
  vals.push(`%${semAcento(b)}%`);
  const n = vals.length;
  const campo = comMarca ? "nome || ' ' || coalesce(marca, '')" : "nome";
  return `(translate(lower(${campo}), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') like $${n})`;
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
      onde.push(`translate(lower(coalesce(marca, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') = $${vals.length}`);
    }
    const b = filtroBusca(f.busca, vals);
    if (b) onde.push(b);
    const where = onde.join(" and ");
    if (!f.pagina) {
      const { rows } = await db.query(`select ${COLS_PRODUTO} from produtos where ${where} order by ordem, id`, vals);
      return { itens: await comCores(db, rows.map((r) => mapProduto(r, { publico: true })), { publico: true }) };
    }
    const pg = paginar(f, 12);
    const [lista, total] = await Promise.all([
      db.query(`select ${COLS_PRODUTO} from produtos where ${where} order by ordem, id limit ${pg.porPagina} offset ${pg.offset}`, vals),
      db.query(`select count(*)::int as n from produtos where ${where}`, vals),
    ]);
    return { itens: await comCores(db, lista.rows.map((r) => mapProduto(r, { publico: true })), { publico: true }), total: total.rows[0].n, pagina: pg.pagina, porPagina: pg.porPagina };
  });

  api.get("/produtos/:id", async (req) => {
    const { rows } = await db.query(`select ${COLS_PRODUTO} from produtos where id = $1 and ativo`, [req.params.id]);
    if (!rows[0]) throw falha(404, "nao_encontrado", "Produto não encontrado.");
    const [p] = await comCores(db, [mapProduto(rows[0], { publico: true })], { publico: true });
    // ?cor=<id> abre na cor pedida; cor inexistente ou desativada cai na padrão (a primeira). Sem cores: null.
    const pedida = p.cores.find((c) => c.id === req.query?.cor);
    p.corSelecionada = (pedida || p.cores[0])?.id ?? null;
    return p;
  });

  api.get("/frete", async (req) => fretePara(req.query?.cep));

  api.get("/fotos/:arquivo", async (req, reply) => {
    const id = String(req.params.arquivo).replace(/\.webp$/, "");
    const { rows } = await db.query("select tipo, dados from fotos where id = $1", [id]);
    if (!rows[0]) return reply.status(404).send({ erro: { codigo: "nao_encontrado", mensagem: "Foto não encontrada." } });
    const dados = Buffer.isBuffer(rows[0].dados) ? rows[0].dados : Buffer.from(rows[0].dados);
    return reply.type(rows[0].tipo).header("Cache-Control", "public, max-age=31536000, immutable").send(dados);
  });
}

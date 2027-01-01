// Painel da loja: /admin (contrato §7). Toda rota exige sessão de admin (401 sem sessão, 403 com conta de cliente).
import { z } from "zod";
import sharp from "sharp";
import { COLS_PRODUTO, COLS_PEDIDO, COLS_USUARIO, produto as mapProduto, comCores, pedido as mapPedido, usuario as mapUsuario, notificacao as mapNotif } from "../modelos.js";
import { exigeAdmin } from "../sessao.js";
import { analisar, falha, validacao, naoEncontrado, idNovo, digitosTelefone, paginar, regiaoLocal, semAcento } from "../util.js";
import { filtroBusca } from "./loja.js";
import { totalPelasCores, avisarAcabando } from "../pedidos.js";
import { campoEmail } from "./auth.js";

const PAGOS = ["pago", "separado", "enviado"];
const pedidoInterno = (r) => mapPedido(r, { interno: true });
const problemaAbrir = z.object({
  motivo: z.enum(["atraso", "nao_chegou", "pedido_errado", "defeito", "outro"], { error: "Escolha o motivo." }),
  nota: z.string().trim().max(500, "Use até 500 caracteres.").default(""),
});
const problemaResolver = z.object({
  resolucao: z.string({ error: "Conte o que foi feito." }).trim().min(1, "Conte o que foi feito.").max(500, "Use até 500 caracteres."),
});
const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const centavos = z.coerce.number().int("Use centavos (número inteiro).").positive("Informe o preço.").max(9_999_999, "O preço máximo é R$ 99.999,99.");

const camposProduto = {
  nome: z.string().trim().min(1, "Informe o nome.").max(160),
  categoria: z.enum(["armacoes", "sol"], { error: "Escolha o tipo." }),
  linha: z.enum(["propria", "grife"], { error: "Escolha a linha." }),
  marca: z.string().trim().max(80).nullable().optional().transform((s) => s || null),
  preco: centavos,
  precoPromocional: z.preprocess((v) => (v === "" ? null : v), centavos.nullable()).optional(),
  promocaoAte: z.union([dataISO, z.null(), z.literal("").transform(() => null)]).optional(),
  descricao: z.string().max(4000).optional(),
  estoque: z.coerce.number().int().min(0, "Estoque não pode ser negativo.").max(100000).optional(),
  estoqueBase: z.number().int().min(0).nullable().optional(),
  ativo: z.boolean().optional(),
  vitrine: z.object({
    modo: z.enum(["armacao", "pose"], { error: "Escolha como a peça aparece na vitrine." }),
    foto: z.string().max(500).nullable().optional(),
  }).optional(),
};
const produtoNovo = z.object(camposProduto);
const produtoPatch = z.object(Object.fromEntries(Object.entries(camposProduto).map(([k, v]) => [k, v.optional()])));

/* O painel manda o estoque digitado e o que a tela mostrava: entra só a diferença, para não desfazer uma venda feita enquanto isso.
   Sem o que a tela mostrava, ou quando passa a ter (ou deixa de ter) número, vale o digitado. */
const estoqueNovo = (atual, digitado, mostrava) =>
  (atual == null || digitado == null || mostrava == null ? digitado : Math.max(0, atual + digitado - mostrava));

/* Internet que cai antes da resposta: o painel repete o pedido com o mesmo número (Idempotency-Key). Se ele já foi gravado,
   devolve o que a operação criou ("" se nada), e quem chamou não grava de novo; senão anota o número e devolve null. */
async function jaFeita(q, req, alvo = "") {
  const op = String(req.headers["idempotency-key"] || "").slice(0, 80);
  if (!op) return null;
  const nova = await q.query("insert into operacoes_painel (id, alvo) values ($1, $2) on conflict (id) do nothing returning id", [op, alvo]);
  if (nova.rows.length) return null;
  return (await q.query("select alvo from operacoes_painel where id = $1", [op])).rows[0].alvo;
}

async function produtoDoBanco(db, id, q = db) {
  const { rows } = await q.query(`select ${COLS_PRODUTO} from produtos where id = $1`, [id]);
  if (!rows[0]) throw naoEncontrado("Produto não encontrado.");
  return rows[0];
}

/* Produto do painel com todas as cores (inclusive as desativadas). */
async function produtoCompleto(db, id) {
  return (await comCores(db, [mapProduto(await produtoDoBanco(db, id))]))[0];
}

const camposCor = {
  nome: z.string().trim().min(1, "Informe o nome da cor.").max(60),
  hex: z.union([z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use o formato #RRGGBB."), z.null(), z.literal("").transform(() => null)]).optional(),
  // null e "" antes do número: o coerce transforma null e "" em 0 (cor esgotada em vez de usar o total)
  estoque: z.union([z.null(), z.literal("").transform(() => null), z.coerce.number().int().min(0, "Estoque não pode ser negativo.").max(100000)]).optional(),
  estoqueBase: z.number().int().min(0).nullable().optional(),
  ativo: z.boolean().optional(),
};
const corNova = z.object(camposCor);
const corPatch = z.object({ ...camposCor, nome: camposCor.nome.optional() });
const jsonb = (v) => (typeof v === "string" ? JSON.parse(v) : v);
const idDaFoto = (url) => /^\/api\/fotos\/(.+)\.webp$/.exec(url || "")?.[1];

const fotosMudaram = () => falha(409, "fotos_mudaram", "As fotos deste produto mudaram em outro aparelho.");

/* Onde ficam as fotos: ?cor=<id> são as fotos daquela cor; sem ?cor, as do produto (as de antes das cores).
   travar: quem vai regravar a lista espera a outra gravação terminar, para uma não passar por cima da outra. */
async function alvoFotos(q, produtoId, corId, { travar = false } = {}) {
  if (travar) await q.query(`select 1 from ${corId ? "produto_cores" : "produtos"} where id = $1 for update`, [corId || produtoId]);
  if (!corId) {
    const p = await produtoDoBanco(null, produtoId, q);
    return { tabela: "produtos", id: produtoId, fotos: jsonb(p.fotos), alt: p.nome };
  }
  const { rows } = await q.query(
    "select c.fotos, c.nome, p.nome as produto from produto_cores c join produtos p on p.id = c.produto_id where c.id = $1 and c.produto_id = $2",
    [corId, produtoId]);
  if (!rows[0]) throw naoEncontrado("Cor não encontrada.");
  return { tabela: "produto_cores", id: corId, fotos: jsonb(rows[0].fotos), alt: `${rows[0].produto} ${rows[0].nome}` };
}

/* Produto ativo precisa de foto: a dele ou a de alguma cor ativa. Sem nenhuma, sai da loja (contrato §2). */
async function temFoto(q, id) {
  const { rows } = await q.query(
    `select jsonb_array_length(fotos) > 0
            or exists (select 1 from produto_cores where produto_id = $1 and ativo and jsonb_array_length(fotos) > 0) as ok
     from produtos where id = $1`, [id]);
  return !!rows[0]?.ok;
}
async function desativarSemFoto(q, id) {
  if (!(await temFoto(q, id))) await q.query("update produtos set ativo = false where id = $1", [id]);
  await q.query("update produtos set atualizado_em = now() where id = $1", [id]);
}

/* Foto de pose da vitrine: tem que ser uma das fotos do produto ou de uma cor dele. */
async function fotoDoProduto(q, id, url) {
  const { rows } = await q.query(
    `select exists (select 1 from produtos p, jsonb_array_elements(p.fotos) f where p.id = $1 and f->>'url' = $2)
         or exists (select 1 from produto_cores c, jsonb_array_elements(c.fotos) f where c.produto_id = $1 and f->>'url' = $2) as ok`, [id, url]);
  return !!rows[0]?.ok;
}
/* Foto de pose que saiu do produto (apagada, ou a cor dela foi apagada): a vitrine volta para a foto da armação. */
async function conferirVitrine(q, id) {
  const { rows } = await q.query("select vitrine_modo, vitrine_foto from produtos where id = $1", [id]);
  const v = rows[0];
  if (v?.vitrine_modo === "pose" && !(v.vitrine_foto && await fotoDoProduto(q, id, v.vitrine_foto))) {
    await q.query("update produtos set vitrine_modo = 'armacao', vitrine_foto = null where id = $1", [id]);
  }
}

/* Foto da armação nos itens do pedido (só no painel): a primeira foto da cor do item, senão a do produto, ou null quando ele
   não tem foto ou não existe mais. O pedido guarda só produtoId e nome, então a foto vem do cadastro atual.
   Nunca lança erro: no PATCH o pedido já foi gravado (e talvez estornado) antes daqui, então uma falha na
   consulta das fotos não pode virar erro na tela. Se falhar, todos os itens saem com foto null. */
export async function comFotos(db, lista) {
  const ids = [...new Set(lista.flatMap((o) => o.itens.map((i) => i.produtoId)).filter(Boolean))];
  const corIds = [...new Set(lista.flatMap((o) => o.itens.map((i) => i.corId)).filter(Boolean))];
  const fotos = new Map();
  if (ids.length) {
    try {
      const { rows } = await db.query("select id, fotos->0->>'url' as url from produtos where id = any($1)", [ids]);
      for (const r of rows) if (r.url) fotos.set(r.id, r.url);
      // item com cor: a primeira foto da cor; cor sem foto (ou apagada) cai na foto do produto
      if (corIds.length) {
        const cs = await db.query("select id, fotos->0->>'url' as url from produto_cores where id = any($1)", [corIds]);
        for (const r of cs.rows) if (r.url) fotos.set(`cor:${r.id}`, r.url);
      }
    } catch (e) {
      fotos.clear();
      console.error("[painel] fotos dos itens do pedido:", e.message);
    }
  }
  for (const o of lista) o.itens = o.itens.map((i) => ({ ...i, foto: (i.corId && fotos.get(`cor:${i.corId}`)) || fotos.get(i.produtoId) || null }));
  return lista;
}

export async function rotasAdmin(api) {
  const { db, pedidos } = api;
  // repetição só acontece minutos depois: os números antigos saem quando o servidor sobe
  await db.query("delete from operacoes_painel where criado_em < now() - interval '7 days'").catch((e) => console.error("[painel] operações antigas:", e.message));
  // Confere pelo padrão da rota (routeOptions.url), não pelo req.url: o roteador decodifica %xx,
  // então "/api/%61dmin/..." cai na rota do painel com um req.url que não começa com "/api/admin/".
  api.addHook("onRequest", async (req) => {
    if (String(req.routeOptions?.url || "").startsWith("/api/admin/")) await exigeAdmin(req);
  });

  /* ---------- Pedidos ---------- */
  api.get("/admin/pedidos", async (req) => {
    await pedidos.processarSimulacoes();
    const f = req.query || {};
    const onde = ["true"];
    const vals = [];
    if (f.status) { vals.push(String(f.status)); onde.push(`status = $${vals.length}`); }
    if (f.de) { vals.push(String(f.de)); onde.push(`(criado_em at time zone 'America/Sao_Paulo')::date >= $${vals.length}::date`); }
    if (f.ate) { vals.push(String(f.ate)); onde.push(`(criado_em at time zone 'America/Sao_Paulo')::date <= $${vals.length}::date`); }
    const b = String(f.busca || "").trim();
    if (b) {
      vals.push(`%${semAcento(b)}%`);
      const cond = [`translate(lower(cliente->>'nome'), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') like $${vals.length}`, `numero::text like $${vals.length}`];
      const d = digitosTelefone(b);
      if (d) { vals.push(`%${d}%`); cond.push(`(cliente->>'telefone') like $${vals.length}`); }
      onde.push(`(${cond.join(" or ")})`);
    }
    const pg = paginar(f);
    const where = onde.join(" and ");
    const [lista, total] = await Promise.all([
      db.query(`select ${COLS_PEDIDO} from pedidos where ${where} order by criado_em desc limit ${pg.porPagina} offset ${pg.offset}`, vals),
      db.query(`select count(*)::int as n from pedidos where ${where}`, vals),
    ]);
    return { itens: await comFotos(db, lista.rows.map(pedidoInterno)), total: total.rows[0].n, pagina: pg.pagina, porPagina: pg.porPagina };
  });

  api.get("/admin/pedidos/:id", async (req) => {
    await pedidos.processarSimulacoes();
    const { rows } = await db.query(`select ${COLS_PEDIDO} from pedidos where id = $1`, [req.params.id]);
    if (!rows[0]) throw naoEncontrado("Pedido não encontrado.");
    return (await comFotos(db, [pedidoInterno(rows[0])]))[0];
  });

  api.patch("/admin/pedidos/:id", async (req) => {
    const d = req.body || {};
    if (d.status !== undefined && !["pago", "separado", "enviado", "cancelado"].includes(d.status)) {
      throw falha(409, "transicao_invalida", "Status inválido.");
    }
    const problema = d.problema === undefined ? undefined
      : analisar(d.problema?.resolucao !== undefined ? problemaResolver : problemaAbrir, d.problema);
    const o = await pedidos.atualizarPeloPainel(req._usuario.id, req.params.id, { status: d.status, rastreio: d.rastreio, problema });
    return (await comFotos(db, [o]))[0];
  });

  /* ---------- Produtos ---------- */
  api.get("/admin/produtos", async (req) => {
    const f = req.query || {};
    const onde = ["true"];
    const vals = [];
    if (f.ativo === "true") onde.push("ativo");
    if (f.ativo === "false") onde.push("not ativo");
    const b = filtroBusca(f.busca, vals);
    if (b) onde.push(b);
    const { rows } = await db.query(`select ${COLS_PRODUTO} from produtos where ${onde.join(" and ")} order by ordem, id`, vals);
    return { itens: await comCores(db, rows.map((r) => mapProduto(r))) };
  });

  // o painel abre a edição com o que está gravado agora, e não com a lista que já estava na tela
  api.get("/admin/produtos/:id", async (req) => produtoCompleto(db, req.params.id));

  function conferirPromocao(preco, promo, campos) {
    if (promo != null && !(promo > 0 && promo < preco)) campos.precoPromocional = "O preço promocional precisa ser maior que zero e menor que o preço normal.";
  }

  api.post("/admin/produtos", async (req, reply) => {
    const d = analisar(produtoNovo, req.body);
    const campos = {};
    conferirPromocao(d.preco, d.precoPromocional ?? null, campos);
    if (d.ativo === true) campos.fotos = "Adicione pelo menos uma foto.";
    if (Object.keys(campos).length) throw validacao(campos);
    const novo = idNovo("p_");
    const id = await db.tx(async (q) => {
      const feita = await jaFeita(q, req, novo);
      if (feita) return feita;
      await q.query(
        `insert into produtos (id, nome, categoria, linha, marca, preco, preco_promocional, promocao_ate, descricao, estoque, ativo)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false)`,
        [novo, d.nome, d.categoria, d.linha, d.marca, d.preco, d.precoPromocional ?? null, d.promocaoAte ?? null, d.descricao || "", d.estoque || 0],
      );
      if (d.estoque) await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo, usuario_id) values ($1, $2, 'cadastro do produto', $3)", [novo, d.estoque, req._usuario.id]);
      return novo;
    });
    return reply.status(201).send(await produtoCompleto(db, id));
  });

  api.patch("/admin/produtos/:id", async (req) => {
    const d = analisar(produtoPatch, req.body);
    const id = req.params.id;
    await db.tx(async (q) => {
      if (await jaFeita(q, req) !== null) return;
      const { rows } = await q.query(`select ${COLS_PRODUTO} from produtos where id = $1 for update`, [id]);
      const atual = rows[0];
      if (!atual) throw naoEncontrado("Produto não encontrado.");
      const campos = {};
      const preco = d.preco ?? atual.preco;
      const promo = d.precoPromocional !== undefined ? d.precoPromocional : atual.preco_promocional;
      conferirPromocao(preco, promo, campos);
      if (d.ativo === true && !(await temFoto(q, id))) campos.fotos = "Adicione pelo menos uma foto.";
      if (d.vitrine?.modo === "pose" && !(d.vitrine.foto && await fotoDoProduto(q, id, d.vitrine.foto))) campos.vitrine = "Escolha uma das fotos deste produto.";
      if (Object.keys(campos).length) throw validacao(campos);
      const sets = ["atualizado_em = now()"];
      const vals = [id];
      const por = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
      if (d.nome !== undefined) por("nome", d.nome);
      if (d.categoria !== undefined) por("categoria", d.categoria);
      if (d.linha !== undefined) por("linha", d.linha);
      if (d.marca !== undefined) por("marca", d.marca);
      if (d.preco !== undefined) por("preco", d.preco);
      if (d.precoPromocional !== undefined) por("preco_promocional", d.precoPromocional);
      if (d.promocaoAte !== undefined) por("promocao_ate", d.promocaoAte);
      if (d.descricao !== undefined) por("descricao", d.descricao);
      if (d.ativo !== undefined) por("ativo", d.ativo);
      if (d.vitrine !== undefined) { por("vitrine_modo", d.vitrine.modo); por("vitrine_foto", d.vitrine.modo === "pose" ? d.vitrine.foto : null); }
      const estoque = estoqueNovo(atual.estoque, d.estoque, d.estoqueBase);
      if (estoque !== undefined && estoque !== atual.estoque) {
        por("estoque", estoque);
        await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo, usuario_id) values ($1, $2, 'correção pelo cadastro', $3)", [id, estoque - atual.estoque, req._usuario.id]);
      }
      await q.query(`update produtos set ${sets.join(", ")} where id = $1`, vals);
    });
    return produtoCompleto(db, id);
  });

  api.delete("/admin/produtos/:id", async (req, reply) => {
    const id = req.params.id;
    await db.tx(async (q) => {
      // trava as cores e o produto (na ordem da compra) antes de olhar os pedidos: uma compra no mesmo instante aparece aqui
      // ou, depois, já não acha o produto. Sem isso ficava pedido de peça que não existe.
      await q.query("select id from produto_cores where produto_id = $1 order by id for update", [id]);
      const { rows } = await q.query("select id from produtos where id = $1 for update", [id]);
      if (!rows[0]) throw naoEncontrado("Produto não encontrado.");
      // já vendeu, ou foi juntado a outro (o link antigo e o desfazer da junção dependem dele): só esconde
      const { rows: [fica] } = await q.query(
        `select exists (select 1 from pedidos where itens @> $2::jsonb)
             or exists (select 1 from produto_redirecionamentos where $1 in (id_antigo, produto_id))
             or exists (select 1 from juncao_backup where produto_id = $1 or antes @> $3::jsonb) as sim`,
        [id, JSON.stringify([{ produtoId: id }]), JSON.stringify({ registros: [{ id }] })]);
      if (fica.sim) {
        await q.query("update produtos set ativo = false, atualizado_em = now() where id = $1", [id]);
      } else {
        await q.query("delete from fotos where produto_id = $1", [id]);
        await q.query("delete from produtos where id = $1", [id]);
      }
    });
    return reply.status(204).send();
  });

  /* ---------- Fotos ---------- */
  api.post("/admin/produtos/:id/fotos", async (req) => {
    const id = req.params.id;
    const corId = req.query?.cor ? String(req.query.cor) : null;
    await alvoFotos(db, id, corId);
    const arq = await req.file();
    if (!arq || arq.fieldname !== "foto") throw validacao({ foto: "Envie a foto no campo \"foto\"." }, "Envie uma foto.");
    if (!/^image\/(jpeg|png|webp)$/.test(arq.mimetype)) throw validacao({ foto: "Use JPG, PNG ou WebP." }, "Use JPG, PNG ou WebP.");
    const bruto = await arq.toBuffer();
    if (arq.file.truncated) throw validacao({ foto: "A foto passa de 5 MB." }, "A foto passa de 5 MB.");
    let webp, medida;
    try {
      ({ data: webp, info: medida } = await sharp(bruto, { limitInputPixels: 60_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true }));
    } catch {
      throw validacao({ foto: "Não deu para ler esta imagem." }, "Não deu para ler esta imagem.");
    }
    const fotoId = idNovo("f_");
    const url = `/api/fotos/${fotoId}.webp`;
    const limite = corId ? "Cada cor aceita até 8 fotos." : "Cada produto aceita até 8 fotos.";
    const fotoNova = await db.tx(async (q) => {
      const feita = await jaFeita(q, req, url);
      if (feita) return feita;
      const alvo = await alvoFotos(q, id, corId, { travar: true });
      if (alvo.fotos.length >= 8) throw validacao({ fotos: limite }, limite);
      await q.query("insert into fotos (id, produto_id, tipo, dados) values ($1, $2, 'image/webp', $3)", [fotoId, id, webp]);
      await q.query(`update ${alvo.tabela} set fotos = fotos || $2::jsonb where id = $1`, [alvo.id, JSON.stringify([{ url, alt: alvo.alt, w: medida.width, h: medida.height }])]);
      await q.query("update produtos set atualizado_em = now() where id = $1", [id]);
      return url;
    });
    return { ...(await produtoCompleto(db, id)), fotoNova };
  });

  // pela url, e não pela posição: com a tela aberta em dois aparelhos, a posição apagava a foto errada
  api.delete("/admin/produtos/:id/fotos", async (req) => {
    const id = req.params.id;
    const corId = req.query?.cor ? String(req.query.cor) : null;
    await db.tx(async (q) => {
      if (await jaFeita(q, req) !== null) return;
      const { tabela, id: alvoId, fotos } = await alvoFotos(q, id, corId, { travar: true });
      const i = fotos.findIndex((f) => f.url === String(req.query?.url || ""));
      if (i < 0) throw fotosMudaram();
      const [tirada] = fotos.splice(i, 1);
      const fotoId = idDaFoto(tirada.url);
      if (fotoId) await q.query("delete from fotos where id = $1", [fotoId]);
      await q.query(`update ${tabela} set fotos = $2 where id = $1`, [alvoId, JSON.stringify(fotos)]);
      await desativarSemFoto(q, id);
      await conferirVitrine(q, id);
    });
    return produtoCompleto(db, id);
  });

  // ordem = as urls de todas as fotos, na ordem nova
  api.put("/admin/produtos/:id/fotos/ordem", async (req) => {
    const id = req.params.id;
    const ordem = req.body?.ordem;
    const corId = req.query?.cor ? String(req.query.cor) : null;
    if (!Array.isArray(ordem)) throw validacao({ ordem: "Mande a url de todas as fotos." }, "Ordem das fotos inválida.");
    await db.tx(async (q) => {
      const { tabela, id: alvoId, fotos } = await alvoFotos(q, id, corId, { travar: true });
      const nova = ordem.map((url) => {
        const k = fotos.findIndex((f) => f.url === url);
        return k < 0 ? null : fotos.splice(k, 1)[0];
      });
      if (fotos.length || nova.includes(null)) throw fotosMudaram();
      await q.query(`update ${tabela} set fotos = $2 where id = $1`, [alvoId, JSON.stringify(nova)]);
      await q.query("update produtos set atualizado_em = now() where id = $1", [id]);
    });
    return produtoCompleto(db, id);
  });

  /* ---------- Cores (FARLO-206). Fotos da cor: as rotas de fotos acima com ?cor=<id>. ---------- */
  api.post("/admin/produtos/:id/cores", async (req, reply) => {
    const id = req.params.id;
    const d = analisar(corNova, req.body);
    await produtoDoBanco(db, id);
    const nova = idNovo("c_");
    const criada = await db.tx(async (q) => {
      const feita = await jaFeita(q, req, nova);
      if (feita) return feita;
      const { rows } = await q.query("select count(*)::int as n, coalesce(max(ordem), -1) + 1 as prox from produto_cores where produto_id = $1", [id]);
      if (rows[0].n >= 30) throw validacao({ cores: "Cada produto aceita até 30 cores." }, "Cada produto aceita até 30 cores.");
      await q.query("insert into produto_cores (id, produto_id, nome, hex, ordem, ativo, estoque) values ($1, $2, $3, $4, $5, $6, $7)",
        [nova, id, d.nome, d.hex ?? null, rows[0].prox, d.ativo ?? true, d.estoque ?? null]);
      await q.query("update produtos set atualizado_em = now() where id = $1", [id]);
      await totalPelasCores(q, id, req._usuario.id);
      return nova;
    });
    return reply.status(201).send({ ...(await produtoCompleto(db, id)), corNova: criada });
  });

  api.patch("/admin/produtos/:id/cores/:corId", async (req) => {
    const { id, corId } = req.params;
    const d = analisar(corPatch, req.body);
    await db.tx(async (q) => {
      if (await jaFeita(q, req) !== null) return;
      const { rows } = await q.query("select id, estoque from produto_cores where id = $1 and produto_id = $2 for update", [corId, id]);
      if (!rows[0]) throw naoEncontrado("Cor não encontrada.");
      const sets = [];
      const vals = [corId];
      const por = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
      if (d.nome !== undefined) por("nome", d.nome);
      if (d.hex !== undefined) por("hex", d.hex);
      if (d.estoque !== undefined) por("estoque", estoqueNovo(rows[0].estoque, d.estoque, d.estoqueBase));
      if (d.ativo !== undefined) por("ativo", d.ativo);
      if (sets.length) await q.query(`update produto_cores set ${sets.join(", ")} where id = $1`, vals);
      await desativarSemFoto(q, id);
      await totalPelasCores(q, id, req._usuario.id);
    });
    return produtoCompleto(db, id);
  });

  /* Pedido que ainda pode ser cancelado (ou expirar) devolve a peça para a cor dele. Sem a cor, o total vira a soma das
     outras e a peça sumia calada: não deixa apagar. Conta também o pedido de um registro que a junção transformou nesta cor. */
  async function conferirPedidosDaCor(q, corId, nome) {
    const { rows } = await q.query(
      `select numero::text as numero from pedidos where status = any($1) and exists (
         select 1 from jsonb_array_elements(itens) i left join produto_redirecionamentos r on r.id_antigo = i->>'produtoId'
         where i->>'corId' = $2 or r.cor_id = $2) order by numero`, [["aguardando_pagamento", "pago", "separado"], corId]);
    if (!rows.length) return;
    const varios = rows.length > 1;
    throw falha(409, "cor_com_pedido", `A cor ${nome} está ${varios ? "nos pedidos" : "no pedido"} nº ${rows.map((r) => r.numero).join(", ")}, ` +
      `que ainda não ${varios ? "foram enviados" : "foi enviado"}. Remova a cor depois do envio. Para tirar da loja agora, desmarque "Mostrar esta cor na loja".`);
  }

  // Pedidos antigos guardam corId e corNome, então continuam mostrando a cor; a foto do item volta a ser a do produto.
  api.delete("/admin/produtos/:id/cores/:corId", async (req) => {
    const { id, corId } = req.params;
    await db.tx(async (q) => {
      if (await jaFeita(q, req) !== null) return;
      const { rows } = await q.query("select nome, fotos from produto_cores where id = $1 and produto_id = $2 for update", [corId, id]);
      if (!rows[0]) throw naoEncontrado("Cor não encontrada.");
      await conferirPedidosDaCor(q, corId, rows[0].nome);
      await q.query("delete from produto_cores where id = $1", [corId]);
      const fotoIds = jsonb(rows[0].fotos).map((f) => idDaFoto(f.url)).filter(Boolean);
      if (fotoIds.length) await q.query("delete from fotos where id = any($1)", [fotoIds]);
      await desativarSemFoto(q, id);
      await conferirVitrine(q, id);
      await totalPelasCores(q, id, req._usuario.id);
    });
    return produtoCompleto(db, id);
  });

  api.put("/admin/produtos/:id/cores/ordem", async (req) => {
    const id = req.params.id;
    const ordem = req.body?.ordem;
    if (!Array.isArray(ordem) || new Set(ordem).size !== ordem.length) throw validacao({ ordem: "Mande os ids de todas as cores, sem repetir." }, "Ordem das cores inválida.");
    await db.tx(async (q) => {
      await produtoDoBanco(db, id, q);
      const { rows } = await q.query("select id from produto_cores where produto_id = $1", [id]);
      const atuais = rows.map((r) => r.id).sort();
      const ok = ordem.length === atuais.length && [...ordem].map(String).sort().every((v, k) => v === atuais[k]);
      if (!ok) throw falha(409, "cores_mudaram", "As cores deste produto mudaram em outro aparelho.");
      for (const [k, c] of ordem.entries()) await q.query("update produto_cores set ordem = $2 where id = $1", [String(c), k]);
      await q.query("update produtos set atualizado_em = now() where id = $1", [id]);
    });
    return produtoCompleto(db, id);
  });

  /* ---------- Estoque ---------- */
  api.post("/admin/produtos/:id/estoque", async (req) => {
    const id = req.params.id;
    const ajuste = Math.trunc(Number(req.body?.ajuste));
    if (!Number.isFinite(ajuste) || ajuste === 0 || Math.abs(ajuste) > 100000) throw validacao({ ajuste: "Informe quantas peças entram ou saem." });
    let motivo = String(req.body?.motivo || "ajuste").slice(0, 80);
    const corId = req.body?.corId ? String(req.body.corId) : null;
    await db.tx(async (q) => {
      if (await jaFeita(q, req) !== null) return;
      // trava a cor antes do produto, na mesma ordem da compra e do PATCH da cor (evita deadlock)
      let cor = null;
      if (corId) {
        cor = (await q.query("select nome, estoque from produto_cores where id = $1 and produto_id = $2 for update", [corId, id])).rows[0];
      }
      const { rows } = await q.query("select nome, estoque from produtos where id = $1 for update", [id]);
      if (!rows[0]) throw naoEncontrado("Produto não encontrado.");
      if (corId && !cor) throw naoEncontrado("Cor não encontrada.");
      if (cor) motivo = `${motivo} (cor ${cor.nome})`.slice(0, 120);
      // a cor com estoque próprio manda no tanto que muda; nenhum fica negativo
      let delta = ajuste;
      // nada para tirar (ex.: a última peça saiu pelo site): avisa, em vez de registrar uma saída de 0
      if (ajuste < 0 && (cor?.estoque ?? rows[0].estoque) === 0) {
        throw falha(409, "sem_estoque", "Já está sem estoque: nada foi tirado. Confira se a peça não foi vendida pelo site.");
      }
      if (cor?.estoque != null) {
        delta = Math.max(ajuste, -cor.estoque);
        await q.query("update produto_cores set estoque = estoque + $2 where id = $1", [corId, delta]);
      }
      const novo = Math.max(0, rows[0].estoque + delta);
      await q.query("update produtos set estoque = $2, atualizado_em = now() where id = $1", [id, novo]);
      await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo, usuario_id) values ($1, $2, $3, $4)", [id, novo - rows[0].estoque, motivo, req._usuario.id]);
      // cor desativada não entra na soma: o total volta a ser a soma das cores ativas
      if (cor) await totalPelasCores(q, id, req._usuario.id);
      if (cor?.estoque != null) await avisarAcabando(q, rows[0].nome, cor.nome, cor.estoque, cor.estoque + delta);
      else await avisarAcabando(q, rows[0].nome, null, rows[0].estoque, novo);
    });
    return produtoCompleto(db, id);
  });

  /* ---------- Clientes (dados pessoais: só admin; sem CPF, §7) ---------- */
  const SQL_CLIENTES = `
    select u.id, u.nome, u.email, u.telefone, u.endereco, u.etiquetas, u.aceita_novidades, u.criado_em,
           count(p.id)::int as pedidos, coalesce(sum(p.total), 0)::int as total_gasto, max(p.criado_em) as ultimo_pedido_em
    from usuarios u left join pedidos p on p.usuario_id = u.id and p.status = any($1)
    where u.papel = 'cliente' and u.anonimizado_em is null
    group by u.id`;

  function linhaCliente(r) {
    const end = typeof r.endereco === "string" ? JSON.parse(r.endereco) : r.endereco;
    return {
      id: r.id, nome: r.nome, email: r.email, telefone: r.telefone || "", cidade: end?.cidade || null,
      regiao: end ? (regiaoLocal(end.cep) ? "local" : "fora") : null, pedidos: r.pedidos, totalGasto: r.total_gasto,
      ultimoPedidoEm: r.ultimo_pedido_em ? new Date(r.ultimo_pedido_em).toISOString() : null,
      etiquetas: r.etiquetas || [], aceitaNovidades: !!r.aceita_novidades, criadoEm: new Date(r.criado_em).toISOString(),
    };
  }

  api.get("/admin/clientes", async (req) => {
    const f = req.query || {};
    const { rows } = await db.query(SQL_CLIENTES, [PAGOS]);
    const b = semAcento(f.busca || "").trim();
    const tel = digitosTelefone(f.busca);
    const hoje = Date.now();
    let l = rows.map(linhaCliente).filter((c) => {
      if (b && !(semAcento(c.nome).includes(b) || semAcento(c.email).includes(b) || (tel && c.telefone.includes(tel)))) return false;
      if (f.regiao && c.regiao !== f.regiao) return false;
      if (f.etiqueta && !c.etiquetas.includes(f.etiqueta)) return false;
      if (f.comprouEmDias && !(c.ultimoPedidoEm && hoje - Date.parse(c.ultimoPedidoEm) <= Number(f.comprouEmDias) * 864e5)) return false;
      if (f.semComprarDias && !(c.ultimoPedidoEm && hoje - Date.parse(c.ultimoPedidoEm) > Number(f.semComprarDias) * 864e5)) return false; // quem nunca comprou não entra
      return true;
    });
    const ord = f.ordem || "ultimo";
    l.sort((x, y) => {
      if (ord === "nome") return x.nome.localeCompare(y.nome, "pt-BR");
      if (ord === "gasto") return y.totalGasto - x.totalGasto;
      return String(y.ultimoPedidoEm || "").localeCompare(String(x.ultimoPedidoEm || ""));
    });
    const pg = paginar(f);
    return { itens: l.slice(pg.offset, pg.offset + pg.porPagina), total: l.length, pagina: pg.pagina, porPagina: pg.porPagina };
  });

  api.get("/admin/clientes/resumo", async () => {
    const { rows } = await db.query(
      `select count(*)::int as total,
              count(*) filter (where date_trunc('month', criado_em at time zone 'America/Sao_Paulo') = date_trunc('month', now() at time zone 'America/Sao_Paulo'))::int as novos,
              count(*) filter (where n > 1)::int as recorrentes
       from (select u.id, u.criado_em, count(p.id) as n from usuarios u
             left join pedidos p on p.usuario_id = u.id and p.status = any($1)
             where u.papel = 'cliente' and u.anonimizado_em is null group by u.id) t`,
      [PAGOS],
    );
    return { total: rows[0].total, novosNoMes: rows[0].novos, recorrentes: rows[0].recorrentes };
  });

  api.get("/admin/clientes/etiquetas", async () => {
    const { rows } = await db.query("select distinct unnest(etiquetas) as e from usuarios order by 1");
    return { itens: rows.map((r) => r.e) };
  });

  async function fichaCliente(id) {
    const { rows } = await db.query(`select ${COLS_USUARIO} from usuarios where id = $1 and papel = 'cliente' and anonimizado_em is null`, [id]);
    if (!rows[0]) throw naoEncontrado("Cliente não encontrado.");
    const ps = await db.query(`select ${COLS_PEDIDO} from pedidos where usuario_id = $1 order by criado_em desc`, [id]);
    return { cliente: mapUsuario(rows[0], { interno: true, semCpf: true }), pedidos: await comFotos(db, ps.rows.map(pedidoInterno)) };
  }

  api.get("/admin/clientes/:id", async (req) => fichaCliente(req.params.id));

  /* E-mail digitado errado no cadastro: sem confirmar, a 2ª compra trava e o cliente não recupera a senha. Só a loja troca,
     falando com ele, então o novo já fica confirmado. Os links que foram para o endereço antigo deixam de valer. */
  async function trocarEmail(id, email) {
    const emUso = () => falha(422, "email_em_uso", "Outra conta já usa este e-mail.", { email: "Outra conta já usa este e-mail." });
    await db.tx(async (q) => {
      const { rows } = await q.query(
        `update usuarios set email = $2, email_confirmado = true, asaas_cliente_id = null
         where id = $1 and not exists (select 1 from usuarios where email = $2) returning id`, [id, email]);
      if (!rows.length) throw emUso();
      await q.query("delete from tokens where usuario_id = $1", [id]);
    }).catch((e) => { throw e.code === "23505" ? emUso() : e; });
  }

  api.patch("/admin/clientes/:id", async (req) => {
    const d = req.body || {};
    const { cliente } = await fichaCliente(req.params.id);
    if (d.email !== undefined) {
      const { email } = analisar(z.object({ email: campoEmail }), { email: d.email });
      if (email !== cliente.email) await trocarEmail(cliente.id, email);
    }
    if (d.emailConfirmado === true) await db.query("update usuarios set email_confirmado = true where id = $1", [cliente.id]);
    if (d.observacoes !== undefined) await db.query("update usuarios set observacoes = $2 where id = $1", [req.params.id, String(d.observacoes || "").slice(0, 4000)]);
    if (d.etiquetas !== undefined) {
      if (!Array.isArray(d.etiquetas)) throw validacao({ etiquetas: "Mande uma lista de etiquetas." });
      const et = [...new Set(d.etiquetas.map((e) => String(e).trim().slice(0, 40)).filter(Boolean))].slice(0, 20);
      await db.query("update usuarios set etiquetas = $2 where id = $1", [req.params.id, et]);
    }
    return fichaCliente(req.params.id);
  });

  /* Apagar os dados a pedido do cliente (LGPD): some o que identifica a pessoa, na conta e nos pedidos. Ficam os pedidos,
     as peças, os valores, a cidade e o rastreio. Não tem volta. */
  const APAGADO = "Cliente removido";
  api.delete("/admin/clientes/:id", async (req, reply) => {
    const id = req.params.id;
    await db.tx(async (q) => {
      const { rows } = await q.query("select id from usuarios where id = $1 and papel = 'cliente' and anonimizado_em is null for update", [id]);
      if (!rows[0]) throw naoEncontrado("Cliente não encontrado.");
      const { rows: ps } = await q.query(`select ${COLS_PEDIDO} from pedidos where usuario_id = $1 order by criado_em for update`, [id]);
      const abertos = ps.filter((p) => ["aguardando_pagamento", "pago", "separado"].includes(p.status));
      if (abertos.length) {
        throw falha(409, "pedido_em_aberto", `Este cliente tem pedido em aberto (nº ${abertos.map((p) => p.numero).join(", ")}). Envie ou cancele o pedido antes de apagar os dados.`);
      }
      for (const p of ps) {
        const semTexto = (x) => ({ ...x, ...(x.nota ? { nota: "" } : {}), ...(x.resolucao ? { resolucao: "Texto apagado." } : {}) });
        const problema = jsonb(p.problema);
        await q.query("update pedidos set cliente = $2, entrega = $3, historico = $4, problema = $5 where id = $1", [
          p.id,
          JSON.stringify({ id, nome: APAGADO, email: "", telefone: "", nascimento: null, apagado: true }),
          JSON.stringify({ ...jsonb(p.entrega), cep: "", rua: "", numero: "", complemento: "", bairro: "" }),
          JSON.stringify(jsonb(p.historico).map(semTexto)), // as notas do problema podem citar a pessoa
          problema && JSON.stringify(semTexto(problema)),
        ]);
        await q.query("update notificacoes set texto = replace(texto, $2, $3) where pedido_id = $1", [p.id, jsonb(p.cliente).nome || APAGADO, APAGADO]);
      }
      await q.query("delete from sessoes where usuario_id = $1", [id]);
      await q.query("delete from tokens where usuario_id = $1", [id]);
      await q.query(
        `update usuarios set nome = $2, email = 'removido-' || id || '@removido.invalid', senha_hash = 'removida', telefone = null, nascimento = null,
           cpf = null, endereco = null, email_confirmado = false, aceita_novidades = false, observacoes = '', etiquetas = '{}',
           asaas_cliente_id = null, anonimizado_em = now() where id = $1`, [id, APAGADO]);
    });
    return reply.status(204).send();
  });

  /* ---------- Notificações ---------- */
  api.get("/admin/notificacoes", async (req) => {
    await pedidos.processarSimulacoes();
    const f = req.query || {};
    const where = f.naoLidas === "true" ? "where not lida" : "";
    const pg = paginar(f);
    const [lista, total] = await Promise.all([
      db.query(`select * from notificacoes ${where} order by criada_em desc limit ${pg.porPagina} offset ${pg.offset}`),
      db.query(`select count(*)::int as n from notificacoes ${where}`),
    ]);
    return { itens: lista.rows.map(mapNotif), total: total.rows[0].n, pagina: pg.pagina, porPagina: pg.porPagina };
  });

  api.get("/admin/notificacoes/resumo", async () => {
    await pedidos.processarSimulacoes();
    // ultimaEm: o painel usa para saber que chegou aviso novo e recarregar as listas
    const { rows } = await db.query("select count(*) filter (where not lida)::int as n, max(criada_em) as ultima from notificacoes");
    return { naoLidas: rows[0].n, ultimaEm: rows[0].ultima ? new Date(rows[0].ultima).toISOString() : null };
  });

  api.post("/admin/notificacoes/:id/lida", async (req, reply) => {
    await db.query("update notificacoes set lida = true where id = $1", [req.params.id]);
    return reply.status(204).send();
  });

  api.post("/admin/notificacoes/lidas", async (req, reply) => {
    await db.query("update notificacoes set lida = true where not lida");
    return reply.status(204).send();
  });
}

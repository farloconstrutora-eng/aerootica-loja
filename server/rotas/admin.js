// Painel da loja: /admin (contrato §7). Toda rota exige sessão de admin (401 sem sessão, 403 com conta de cliente).
import { z } from "zod";
import sharp from "sharp";
import { COLS_PRODUTO, COLS_PEDIDO, COLS_USUARIO, produto as mapProduto, pedido as mapPedido, usuario as mapUsuario, notificacao as mapNotif } from "../modelos.js";
import { exigeAdmin } from "../sessao.js";
import { analisar, falha, validacao, naoEncontrado, idNovo, digitos, paginar, regiaoLocal, semAcento } from "../util.js";
import { filtroBusca } from "./loja.js";

const PAGOS = ["pago", "separado", "enviado"];
const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const centavos = z.coerce.number().int("Use centavos (número inteiro).").positive("Informe o preço.");

const camposProduto = {
  nome: z.string().trim().min(1, "Informe o nome.").max(160),
  categoria: z.enum(["armacoes", "sol"], { error: "Escolha a categoria." }),
  linha: z.enum(["propria", "grife"], { error: "Escolha a linha." }),
  marca: z.string().trim().max(80).nullable().optional().transform((s) => s || null),
  preco: centavos,
  precoPromocional: z.union([centavos, z.null(), z.literal("").transform(() => null)]).optional(),
  promocaoAte: z.union([dataISO, z.null(), z.literal("").transform(() => null)]).optional(),
  descricao: z.string().max(4000).optional(),
  estoque: z.coerce.number().int().min(0, "Estoque não pode ser negativo.").max(100000).optional(),
  ativo: z.boolean().optional(),
};
const produtoNovo = z.object(camposProduto);
const produtoPatch = z.object(Object.fromEntries(Object.entries(camposProduto).map(([k, v]) => [k, v.optional()])));

async function produtoDoBanco(db, id, q = db) {
  const { rows } = await q.query(`select ${COLS_PRODUTO} from produtos where id = $1`, [id]);
  if (!rows[0]) throw naoEncontrado("Produto não encontrado.");
  return rows[0];
}

/* Foto da armação nos itens do pedido (só no painel): a primeira foto do produto, ou null quando ele
   não tem foto ou não existe mais. O pedido guarda só produtoId e nome, então a foto vem do cadastro atual.
   Nunca lança erro: no PATCH o pedido já foi gravado (e talvez estornado) antes daqui, então uma falha na
   consulta das fotos não pode virar erro na tela. Se falhar, todos os itens saem com foto null. */
export async function comFotos(db, lista) {
  const ids = [...new Set(lista.flatMap((o) => o.itens.map((i) => i.produtoId)).filter(Boolean))];
  const fotos = new Map();
  if (ids.length) {
    try {
      const { rows } = await db.query("select id, fotos->0->>'url' as url from produtos where id = any($1)", [ids]);
      for (const r of rows) if (r.url) fotos.set(r.id, r.url);
    } catch (e) {
      fotos.clear();
      console.error("[painel] fotos dos itens do pedido:", e.message);
    }
  }
  for (const o of lista) o.itens = o.itens.map((i) => ({ ...i, foto: fotos.get(i.produtoId) || null }));
  return lista;
}

export async function rotasAdmin(api) {
  const { db, pedidos } = api;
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
      const d = digitos(b);
      if (d) { vals.push(`%${d}%`); cond.push(`(cliente->>'telefone') like $${vals.length}`); }
      onde.push(`(${cond.join(" or ")})`);
    }
    const pg = paginar(f);
    const where = onde.join(" and ");
    const [lista, total] = await Promise.all([
      db.query(`select ${COLS_PEDIDO} from pedidos where ${where} order by criado_em desc limit ${pg.porPagina} offset ${pg.offset}`, vals),
      db.query(`select count(*)::int as n from pedidos where ${where}`, vals),
    ]);
    return { itens: await comFotos(db, lista.rows.map(mapPedido)), total: total.rows[0].n, pagina: pg.pagina, porPagina: pg.porPagina };
  });

  api.get("/admin/pedidos/:id", async (req) => {
    await pedidos.processarSimulacoes();
    const { rows } = await db.query(`select ${COLS_PEDIDO} from pedidos where id = $1`, [req.params.id]);
    if (!rows[0]) throw naoEncontrado("Pedido não encontrado.");
    return (await comFotos(db, [mapPedido(rows[0])]))[0];
  });

  api.patch("/admin/pedidos/:id", async (req) => {
    const d = req.body || {};
    if (d.status !== undefined && !["pago", "separado", "enviado", "cancelado"].includes(d.status)) {
      throw falha(409, "transicao_invalida", "Status inválido.");
    }
    const o = await pedidos.atualizarPeloPainel(req._usuario.id, req.params.id, { status: d.status, rastreio: d.rastreio });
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
    return { itens: rows.map((r) => mapProduto(r)) };
  });

  function conferirPromocao(preco, promo, campos) {
    if (promo != null && !(promo > 0 && promo < preco)) campos.precoPromocional = "O preço promocional precisa ser maior que zero e menor que o preço normal.";
  }

  api.post("/admin/produtos", async (req, reply) => {
    const d = analisar(produtoNovo, req.body);
    const campos = {};
    conferirPromocao(d.preco, d.precoPromocional ?? null, campos);
    if (d.ativo === true) campos.fotos = "Adicione pelo menos uma foto.";
    if (Object.keys(campos).length) throw validacao(campos);
    const id = idNovo("p_");
    await db.tx(async (q) => {
      await q.query(
        `insert into produtos (id, nome, categoria, linha, marca, preco, preco_promocional, promocao_ate, descricao, estoque, ativo)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false)`,
        [id, d.nome, d.categoria, d.linha, d.marca, d.preco, d.precoPromocional ?? null, d.promocaoAte ?? null, d.descricao || "", d.estoque || 0],
      );
      if (d.estoque) await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo, usuario_id) values ($1, $2, 'cadastro do produto', $3)", [id, d.estoque, req._usuario.id]);
    });
    return reply.status(201).send(mapProduto(await produtoDoBanco(db, id)));
  });

  api.patch("/admin/produtos/:id", async (req) => {
    const d = analisar(produtoPatch, req.body);
    const id = req.params.id;
    await db.tx(async (q) => {
      const { rows } = await q.query(`select ${COLS_PRODUTO} from produtos where id = $1 for update`, [id]);
      const atual = rows[0];
      if (!atual) throw naoEncontrado("Produto não encontrado.");
      const campos = {};
      const preco = d.preco ?? atual.preco;
      const promo = d.precoPromocional !== undefined ? d.precoPromocional : atual.preco_promocional;
      conferirPromocao(preco, promo, campos);
      const fotos = typeof atual.fotos === "string" ? JSON.parse(atual.fotos) : atual.fotos;
      if (d.ativo === true && !fotos.length) campos.fotos = "Adicione pelo menos uma foto.";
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
      if (d.estoque !== undefined && d.estoque !== atual.estoque) {
        por("estoque", d.estoque);
        await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo, usuario_id) values ($1, $2, 'correção pelo cadastro', $3)", [id, d.estoque - atual.estoque, req._usuario.id]);
      }
      await q.query(`update produtos set ${sets.join(", ")} where id = $1`, vals);
    });
    return mapProduto(await produtoDoBanco(db, id));
  });

  api.delete("/admin/produtos/:id", async (req, reply) => {
    const id = req.params.id;
    await produtoDoBanco(db, id);
    const usado = await db.query("select 1 from pedidos where itens @> $1::jsonb limit 1", [JSON.stringify([{ produtoId: id }])]);
    if (usado.rows.length) {
      // já vendeu: só esconde, para os pedidos antigos continuarem certos
      await db.query("update produtos set ativo = false, atualizado_em = now() where id = $1", [id]);
    } else {
      await db.query("delete from fotos where produto_id = $1", [id]);
      await db.query("delete from produtos where id = $1", [id]);
    }
    return reply.status(204).send();
  });

  /* ---------- Fotos ---------- */
  api.post("/admin/produtos/:id/fotos", async (req) => {
    const id = req.params.id;
    const p = await produtoDoBanco(db, id);
    const arq = await req.file();
    if (!arq || arq.fieldname !== "foto") throw validacao({ foto: "Envie a foto no campo \"foto\"." }, "Envie uma foto.");
    if (!/^image\/(jpeg|png|webp)$/.test(arq.mimetype)) throw validacao({ foto: "Use JPG, PNG ou WebP." }, "Use JPG, PNG ou WebP.");
    const bruto = await arq.toBuffer();
    if (arq.file.truncated) throw validacao({ foto: "A foto passa de 5 MB." }, "A foto passa de 5 MB.");
    let webp;
    try {
      webp = await sharp(bruto, { limitInputPixels: 60_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    } catch {
      throw validacao({ foto: "Não deu para ler esta imagem." }, "Não deu para ler esta imagem.");
    }
    const fotoId = idNovo("f_");
    const fotos = typeof p.fotos === "string" ? JSON.parse(p.fotos) : p.fotos;
    if (fotos.length >= 8) throw validacao({ fotos: "Cada produto aceita até 8 fotos." }, "Cada produto aceita até 8 fotos.");
    await db.tx(async (q) => {
      await q.query("insert into fotos (id, produto_id, tipo, dados) values ($1, $2, 'image/webp', $3)", [fotoId, id, webp]);
      await q.query("update produtos set fotos = fotos || $2::jsonb, atualizado_em = now() where id = $1", [id, JSON.stringify([{ url: `/api/fotos/${fotoId}.webp`, alt: p.nome }])]);
    });
    return mapProduto(await produtoDoBanco(db, id));
  });

  api.delete("/admin/produtos/:id/fotos/:indice", async (req) => {
    const id = req.params.id;
    const i = Number(req.params.indice);
    await db.tx(async (q) => {
      const p = await produtoDoBanco(db, id, q);
      const fotos = typeof p.fotos === "string" ? JSON.parse(p.fotos) : p.fotos;
      if (!Number.isInteger(i) || i < 0 || i >= fotos.length) throw naoEncontrado("Foto não encontrada.");
      const [tirada] = fotos.splice(i, 1);
      const m = /^\/api\/fotos\/(.+)\.webp$/.exec(tirada.url || "");
      if (m) await q.query("delete from fotos where id = $1", [m[1]]);
      // sem foto nenhuma, o produto sai da loja (contrato §2)
      await q.query(`update produtos set fotos = $2, ativo = case when $3 then false else ativo end, atualizado_em = now() where id = $1`, [id, JSON.stringify(fotos), fotos.length === 0]);
    });
    return mapProduto(await produtoDoBanco(db, id));
  });

  api.put("/admin/produtos/:id/fotos/ordem", async (req) => {
    const id = req.params.id;
    const ordem = req.body?.ordem;
    await db.tx(async (q) => {
      const p = await produtoDoBanco(db, id, q);
      const fotos = typeof p.fotos === "string" ? JSON.parse(p.fotos) : p.fotos;
      const ok = Array.isArray(ordem) && ordem.length === fotos.length && [...ordem].map(Number).sort((a, b) => a - b).every((v, k) => v === k);
      if (!ok) throw validacao({ ordem: "Mande todos os índices atuais, sem repetir." }, "Ordem das fotos inválida.");
      await q.query("update produtos set fotos = $2, atualizado_em = now() where id = $1", [id, JSON.stringify(ordem.map((k) => fotos[Number(k)]))]);
    });
    return mapProduto(await produtoDoBanco(db, id));
  });

  /* ---------- Estoque ---------- */
  api.post("/admin/produtos/:id/estoque", async (req) => {
    const id = req.params.id;
    const ajuste = Math.trunc(Number(req.body?.ajuste));
    if (!Number.isFinite(ajuste) || ajuste === 0 || Math.abs(ajuste) > 100000) throw validacao({ ajuste: "Informe quantas peças entram ou saem." });
    const motivo = String(req.body?.motivo || "ajuste").slice(0, 80);
    await db.tx(async (q) => {
      const { rows } = await q.query("select estoque from produtos where id = $1 for update", [id]);
      if (!rows[0]) throw naoEncontrado("Produto não encontrado.");
      const novo = Math.max(0, rows[0].estoque + ajuste);
      await q.query("update produtos set estoque = $2, atualizado_em = now() where id = $1", [id, novo]);
      await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo, usuario_id) values ($1, $2, $3, $4)", [id, novo - rows[0].estoque, motivo, req._usuario.id]);
    });
    return mapProduto(await produtoDoBanco(db, id));
  });

  /* ---------- Clientes (dados pessoais: só admin; sem CPF, §7) ---------- */
  const SQL_CLIENTES = `
    select u.id, u.nome, u.email, u.telefone, u.endereco, u.etiquetas, u.aceita_novidades, u.criado_em,
           count(p.id)::int as pedidos, coalesce(sum(p.total), 0)::int as total_gasto, max(p.criado_em) as ultimo_pedido_em
    from usuarios u left join pedidos p on p.usuario_id = u.id and p.status = any($1)
    where u.papel = 'cliente'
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
    const tel = digitos(f.busca);
    const hoje = Date.now();
    let l = rows.map(linhaCliente).filter((c) => {
      if (b && !(semAcento(c.nome).includes(b) || semAcento(c.email).includes(b) || (tel && c.telefone.includes(tel)))) return false;
      if (f.regiao && c.regiao !== f.regiao) return false;
      if (f.etiqueta && !c.etiquetas.includes(f.etiqueta)) return false;
      if (f.comprouEmDias && !(c.ultimoPedidoEm && hoje - Date.parse(c.ultimoPedidoEm) <= Number(f.comprouEmDias) * 864e5)) return false;
      if (f.semComprarDias && c.ultimoPedidoEm && hoje - Date.parse(c.ultimoPedidoEm) <= Number(f.semComprarDias) * 864e5) return false;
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
             where u.papel = 'cliente' group by u.id) t`,
      [PAGOS],
    );
    return { total: rows[0].total, novosNoMes: rows[0].novos, recorrentes: rows[0].recorrentes };
  });

  api.get("/admin/clientes/etiquetas", async () => {
    const { rows } = await db.query("select distinct unnest(etiquetas) as e from usuarios order by 1");
    return { itens: rows.map((r) => r.e) };
  });

  async function fichaCliente(id) {
    const { rows } = await db.query(`select ${COLS_USUARIO} from usuarios where id = $1 and papel = 'cliente'`, [id]);
    if (!rows[0]) throw naoEncontrado("Cliente não encontrado.");
    const ps = await db.query(`select ${COLS_PEDIDO} from pedidos where usuario_id = $1 order by criado_em desc`, [id]);
    return { cliente: mapUsuario(rows[0], { interno: true, semCpf: true }), pedidos: await comFotos(db, ps.rows.map(mapPedido)) };
  }

  api.get("/admin/clientes/:id", async (req) => fichaCliente(req.params.id));

  api.patch("/admin/clientes/:id", async (req) => {
    const d = req.body || {};
    await fichaCliente(req.params.id);
    if (d.observacoes !== undefined) await db.query("update usuarios set observacoes = $2 where id = $1", [req.params.id, String(d.observacoes || "").slice(0, 4000)]);
    if (d.etiquetas !== undefined) {
      if (!Array.isArray(d.etiquetas)) throw validacao({ etiquetas: "Mande uma lista de etiquetas." });
      const et = [...new Set(d.etiquetas.map((e) => String(e).trim().slice(0, 40)).filter(Boolean))].slice(0, 20);
      await db.query("update usuarios set etiquetas = $2 where id = $1", [req.params.id, et]);
    }
    return fichaCliente(req.params.id);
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
    const { rows } = await db.query("select count(*)::int as n from notificacoes where not lida");
    return { naoLidas: rows[0].n };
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

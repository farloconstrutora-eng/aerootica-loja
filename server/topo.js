// Fotos do topo da página inicial (aba Página inicial do painel): a imagem de cada uma e o botão, que leva a um produto.
// Fica em configuracoes, uma linha por foto (topo_foto_1 a topo_foto_5). Sem nada salvo: a foto que vem no site
// (entrega/modelo-800/index.html, data-foto="1" a "5") e o botão ligado, indo para a vitrine.
// Foto trocada pelo painel: guardada na tabela fotos em dois tamanhos e trocada no HTML pelo servidor (sem piscar).
import { z } from "zod";
import sharp from "sharp";
import { analisar, naoEncontrado, validacao, idNovo } from "./util.js";
import { redirecionamento } from "./rotas/loja.js";

export const FOTOS_TOPO = 5;
export const TEXTO_PADRAO = "Ver óculos";
const PADRAO = { ativo: true, texto: "", produtoId: null, corId: null, imagem: null };
const chave = (n) => `topo_foto_${n}`;
const urlFoto = (id) => `/api/fotos/${id}.webp`;
const TAMANHOS = [[900, 1200], [480, 640]]; // em pé, 3:4, como a caixa das fotos do topo

const idOuNulo = z.union([z.string().trim().max(60), z.null()]).optional().transform((s) => s || null);
const botao = z.object({
  ativo: z.boolean({ error: "Diga se o botão aparece." }),
  texto: z.string().trim().max(24, "Use até 24 letras.").optional().default(""),
  produtoId: idOuNulo,
  corId: idOuNulo,
});

/* Para onde o botão leva hoje, ou null (sem produto, apagado ou fora da loja). Registro juntado a outro leva ao que ficou. */
async function destino(q, { produtoId, corId }) {
  if (!produtoId) return null;
  const busca = async (id) => (await q.query("select id, nome, fotos->0->>'url' as foto from produtos where id = $1 and ativo", [id])).rows[0];
  let p = await busca(produtoId);
  if (!p) {
    const r = await redirecionamento(q, produtoId);
    p = r && await busca(r.produto_id);
    corId = r?.cor_id;
  }
  if (!p) return null;
  const { rows } = await q.query(
    "select id, nome, fotos->0->>'url' as foto from produto_cores where produto_id = $1 and ativo order by ordem, criado_em, id", [p.id]);
  const cor = rows.find((c) => c.id === corId) || null;
  return { id: p.id, nome: p.nome, foto: (cor || rows[0])?.foto || p.foto || null, cor: cor && { id: cor.id, nome: cor.nome } };
}

async function salvo(db, n) {
  const { rows } = await db.query("select valor from configuracoes where chave = $1", [chave(n)]);
  return { ...PADRAO, ...(rows[0] ? JSON.parse(rows[0].valor) : {}) };
}
async function gravar(db, n, v) {
  await db.query("insert into configuracoes (chave, valor) values ($1, $2) on conflict (chave) do update set valor = excluded.valor", [chave(n), JSON.stringify(v)]);
}
const imagemDe = (b) => (b.imagem ? { url: urlFoto(b.imagem[0]), url480: urlFoto(b.imagem[1]) } : null);

async function item(db, n, b) {
  const { imagem, ...resto } = b;
  return { foto: n, ...resto, imagem: imagemDe(b), produto: await destino(db, b) };
}
async function lerTopo(db) {
  return Promise.all(Array.from({ length: FOTOS_TOPO }, async (_, i) => item(db, i + 1, await salvo(db, i + 1))));
}
function numero(p) {
  const n = Number(p);
  if (!Number.isInteger(n) || n < 1 || n > FOTOS_TOPO) throw naoEncontrado("Foto não encontrada.");
  return n;
}
const descricao = (f) => (f.produto ? `Foto com ${f.produto.nome}.` : "Foto com óculos da Aero Ótica.");

/* Troca no HTML da página inicial as fotos do topo que o painel mudou: quem abre o site já recebe a foto nova. */
export async function topoNoHtml(db, html) {
  for (const f of await lerTopo(db)) {
    if (!f.imagem) continue;
    const re = new RegExp(`(<li class="fila__foto" data-foto="${f.foto}"[^>]*>\\s*<img )([^>]*)>`);
    html = html.replace(re, (_, ini, attrs) => ini + attrs
      .replace(/\bsrc="[^"]*"/, `src="${f.imagem.url}"`)
      .replace(/\bsrcset="[^"]*"/, `srcset="${f.imagem.url480} 480w, ${f.imagem.url} 900w"`)
      .replace(/\balt="[^"]*"/, () => `alt="${descricao(f).replace(/"/g, "&quot;")}"`) + ">"); // função: "$" no nome não vira código
  }
  return html;
}

export async function rotasTopo(api) {
  const { db } = api;

  api.get("/topo", async () => ({
    fotos: (await lerTopo(db)).map(({ foto, ativo, texto, produto, imagem }) => ({
      foto, ativo, texto: texto || TEXTO_PADRAO, imagem,
      produto: produto && { id: produto.id, nome: produto.nome, cor: produto.cor?.id || null },
    })),
  }));

  // /api/admin/*: a sessão de admin é exigida pelo gancho de rotas/admin.js
  api.get("/admin/topo", async () => ({ fotos: await lerTopo(db) }));

  api.put("/admin/topo/:foto", async (req) => {
    const n = numero(req.params.foto);
    const d = analisar(botao, req.body);
    if (!d.produtoId) d.corId = null;
    const produto = await destino(db, d);
    if (d.produtoId && !produto) throw validacao({ produtoId: "Este produto não está na loja. Escolha outro." });
    if (d.corId && !produto.cor) throw validacao({ corId: "Esta cor não está na loja. Escolha outra." });
    const v = { ...(await salvo(db, n)), ...d }; // a imagem trocada continua
    await gravar(db, n, v);
    return item(db, n, v);
  });

  /* imagem da foto: corta em pé (3:4) puxando para o que chama atenção (o rosto) e guarda em dois tamanhos */
  api.post("/admin/topo/:foto/imagem", async (req) => {
    const n = numero(req.params.foto);
    const arq = await req.file();
    if (!arq || arq.fieldname !== "foto") throw validacao({ foto: "Envie a foto no campo \"foto\"." }, "Envie uma foto.");
    if (!/^image\/(jpeg|png|webp)$/.test(arq.mimetype)) throw validacao({ foto: "Use JPG, PNG ou WebP." }, "Use JPG, PNG ou WebP.");
    const bruto = await arq.toBuffer();
    if (arq.file.truncated) throw validacao({ foto: "A foto passa de 5 MB." }, "A foto passa de 5 MB.");
    let webps;
    try {
      webps = await Promise.all(TAMANHOS.map(([w, h]) => sharp(bruto, { limitInputPixels: 60_000_000 }).rotate()
        .resize({ width: w, height: h, fit: "cover", position: sharp.strategy.attention }).webp({ quality: 84 }).toBuffer()));
    } catch {
      throw validacao({ foto: "Não deu para ler esta imagem." }, "Não deu para ler esta imagem.");
    }
    const ids = webps.map(() => idNovo("ft_"));
    const v = await salvo(db, n);
    await db.tx(async (q) => {
      for (const [i, id] of ids.entries()) await q.query("insert into fotos (id, produto_id, tipo, dados) values ($1, null, 'image/webp', $2)", [id, webps[i]]);
      if (v.imagem) await q.query("delete from fotos where id = any($1)", [v.imagem]);
      await q.query("insert into configuracoes (chave, valor) values ($1, $2) on conflict (chave) do update set valor = excluded.valor", [chave(n), JSON.stringify({ ...v, imagem: ids })]);
    });
    return item(db, n, { ...v, imagem: ids });
  });

  /* volta para a foto que vem no site */
  api.delete("/admin/topo/:foto/imagem", async (req) => {
    const n = numero(req.params.foto);
    const v = await salvo(db, n);
    if (v.imagem) await db.query("delete from fotos where id = any($1)", [v.imagem]);
    await gravar(db, n, { ...v, imagem: null });
    return item(db, n, { ...v, imagem: null });
  });
}

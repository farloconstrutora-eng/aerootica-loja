// Link de um produto compartilhado (WhatsApp, Instagram): quem monta a prévia lê só o HTML, sem rodar o JavaScript da página.
// O servidor preenche nome, descrição, foto e endereço da peça em produto.html. Sem peça (apagada, id errado), a página sai como é.
import { COLS_PRODUTO, produto as mapProduto, comCores } from "./modelos.js";
import { redirecionamento } from "./rotas/loja.js";

const PASTA = "/entrega/modelo-800/";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/* A foto da prévia precisa do endereço inteiro: com "../assets/..." ela não aparece. */
export const fotoInteira = (html, base) =>
  html.replace(/(<meta property="og:image" content=")(\.\.\/[^"]*)/, (_, ini, url) => ini + esc(new URL(url, base + PASTA)));

export async function produtoNoHtml(db, html, { id, cor, base }) {
  const busca = async (x) => (await db.query(`select ${COLS_PRODUTO} from produtos where id = $1 and ativo`, [x])).rows[0];
  let linha = await busca(id);
  if (!linha) {
    // peça juntada a outra: a prévia é a da que ficou, na cor daquela
    const r = await redirecionamento(db, id);
    linha = r && await busca(r.produto_id);
    cor = r?.cor_id;
  }
  if (!linha) return html;
  const [p] = await comCores(db, [mapProduto(linha, { publico: true })], { publico: true });
  const foto = (p.cores.find((c) => c.id === cor) || p.cores[0])?.fotos[0] || p.fotos[0];
  const titulo = esc(`${p.nome} | Aero Ótica`);
  const texto = p.descricao.replace(/\s+/g, " ").trim().slice(0, 200);
  const endereco = esc(`${base}${PASTA}produto.html?id=${encodeURIComponent(p.id)}`);
  const meta = (h, chave, valor) => h.replace(new RegExp(`(<meta ${chave} content=")[^"]*`), (_, ini) => ini + esc(valor));

  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${titulo}</title>\n  <link rel="canonical" href="${endereco}">\n  <meta property="og:url" content="${endereco}">`)
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, ini) => ini + titulo);
  if (texto) html = meta(meta(html, 'name="description"', texto), 'property="og:description"', texto);
  if (foto) {
    // as medidas que estão na página são da imagem padrão
    html = meta(html, 'property="og:image"', new URL(foto.url, base + PASTA)).replace(/\s*<meta property="og:image:(width|height)"[^>]*>/g, "");
  }
  return html;
}

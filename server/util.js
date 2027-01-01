// Utilidades do servidor: erros no formato do contrato (§1 e §9), senhas, tokens, datas e dinheiro.
import crypto from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(crypto.scrypt);

export class ErroApi extends Error {
  constructor(status, codigo, mensagem, campos, extra) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    this.campos = campos || null;
    this.extra = extra || null;
  }
}
export const falha = (status, codigo, mensagem, campos, extra) => new ErroApi(status, codigo, mensagem, campos, extra);
export const naoEncontrado = (msg = "Não encontrado.") => falha(404, "nao_encontrado", msg);
export const validacao = (campos, msg = "Confira os campos marcados.") => falha(422, "validacao", msg, campos);

export const digitos = (s) => String(s ?? "").replace(/\D/g, "");
export const semAcento = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/* Busca do painel: só vira número de telefone quando o texto tem cara de telefone ("joana1@..." não tem). O +55 sai:
   o telefone é guardado sem ele. */
export function digitosTelefone(s) {
  const t = String(s ?? "").trim();
  if (!/^\+?[\d\s().-]+$/.test(t)) return "";
  const d = digitos(t);
  return t.startsWith("+55") || /^55\d{10,11}$/.test(d) ? d.slice(2) : d;
}

export function idNovo(prefixo) {
  return prefixo + Date.now().toString(36) + crypto.randomBytes(4).toString("hex");
}
export const tokenAleatorio = () => crypto.randomBytes(32).toString("base64url");
export const hashToken = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");

export async function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const chave = await scrypt(String(senha), sal, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${sal.toString("hex")}$${chave.toString("hex")}`;
}
export async function conferirSenha(senha, guardado) {
  const [alg, salHex, chaveHex] = String(guardado || "").split("$");
  if (alg !== "scrypt" || !salHex || !chaveHex) return false;
  const chave = await scrypt(String(senha), Buffer.from(salHex, "hex"), 64, { N: 16384, r: 8, p: 1 });
  const esperada = Buffer.from(chaveHex, "hex");
  return esperada.length === chave.length && crypto.timingSafeEqual(esperada, chave);
}

/* Datas no horário de Brasília (a promoção vale até 23:59 do dia, contrato §2) */
const FMT_DIA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
export const hojeBrasilia = (d = new Date()) => FMT_DIA.format(d);
/* Feriados nacionais: os de data fixa e os que andam com a Páscoa (Carnaval, Sexta-feira Santa e Corpus Christi). */
const FERIADOS = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"];
const DA_PASCOA = [-48, -47, -2, 60];
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return Date.UTC(ano, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1, 15);
}
function feriado(d) {
  return FERIADOS.includes(d.toISOString().slice(5, 10)) || DA_PASCOA.includes(Math.round((d - pascoa(d.getUTCFullYear())) / 864e5));
}
export function diasUteisAPartirDeHoje(n, hoje = hojeBrasilia()) {
  const d = new Date(`${hoje}T12:00:00-03:00`);
  while (n > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dia = d.getUTCDay();
    if (dia !== 0 && dia !== 6 && !feriado(d)) n--;
  }
  return hojeBrasilia(d);
}

export function reais(centavos) {
  return "R$ " + (centavos / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/* Preço que vale agora (contrato §2): promocional se preenchido, menor que o normal e dentro de promocaoAte (inclusive). */
export function promocaoValendo(p) {
  const pp = Number(p.preco_promocional ?? p.precoPromocional);
  const ate = p.promocao_ate ?? p.promocaoAte;
  return pp > 0 && pp < p.preco && (!ate || String(ate).slice(0, 10) >= hojeBrasilia());
}
export const precoVigente = (p) => (promocaoValendo(p) ? Number(p.preco_promocional ?? p.precoPromocional) : p.preco);

/* Entrega grátis da loja (cliente, 30/12): só Goiânia e Aparecida de Goiânia.
   Faixas de CEP: Goiânia 74000-001 a 74899-999, Aparecida 74900-001 a 74999-999.
   A região do Senador Canedo (dentro de Goiânia) leva 1 dia ou mais: o aviso vai junto de toda entrega local. */
const ZONAS = [
  { de: 74000, ate: 74899, cidade: "Goiânia" },
  { de: 74900, ate: 74999, cidade: "Aparecida de Goiânia" },
];
export function zonaLocal(cep) {
  const n = Number(digitos(cep).slice(0, 5));
  return ZONAS.find((z) => n >= z.de && n <= z.ate) || null;
}
export function regiaoLocal(cep) { return !!zonaLocal(cep); }
/* CEP de entrega grátis com outra cidade ou estado: devolve os campos com erro (o frete sai pelo CEP). */
export function cidadeForaDoCep(cep, cidade, uf) {
  const z = zonaLocal(cep);
  if (!z) return {};
  const nome = (s) => semAcento(s).replace(/[^a-z]+/g, " ").trim().replace(/ go$/, "");
  const c = {};
  if (nome(cidade) !== nome(z.cidade)) c.cidade = `Este CEP é de ${z.cidade}. Confira o CEP ou a cidade.`;
  if (String(uf).trim().toUpperCase() !== "GO") c.uf = "Este CEP é de Goiás. Confira o estado.";
  return c;
}
/* Frete. Goiânia e Aparecida de Goiânia: grátis. Fora: Correios (PAC ou SEDEX, o mais barato) cotado no Melhor Envio.
   Sem MELHOR_ENVIO_TOKEN/CEP_ORIGEM, ou se a cotação falhar, volta ao "a combinar" (valor null). */
const PACOTE = { height: 8, width: 12, length: 18, weight: 0.3 }; // caixa de 1 armação (cm, kg)
const MANUSEIO_DIAS = 1; // dia útil para separar e postar
/* Várias armações num volume só, somando peso e volume: pilhas de até 10 caixas, lado a lado (cabe nos limites dos Correios). */
function pacoteDe(qtd) {
  return { height: PACOTE.height * Math.min(qtd, 10), width: PACOTE.width * Math.ceil(qtd / 10), length: PACOTE.length, weight: Math.round(PACOTE.weight * qtd * 10) / 10 };
}
/* Cotações dos últimos 30 min (CEP + quantidade): o preço que a tela mostrou vale no pedido, mesmo se a API cair no meio. */
const COTACAO_MS = 30 * 60000;
const cotacoes = new Map();

export async function fretePara(cep, env = process.env, qtd = 1) {
  const d = digitos(cep);
  if (d.length !== 8) throw validacao({ cep: "Informe os 8 números do CEP." }, "CEP inválido.");
  const z = zonaLocal(d);
  if (z) return { tipo: "local", valor: 0, prazoDias: 2, cidade: z.cidade, uf: "GO", aviso: "Para a região do Senador Canedo, a entrega leva 1 dia ou mais." };
  const combinar = { tipo: "correio", valor: null, prazoDias: 7, cidade: null, uf: null };
  if (!env.MELHOR_ENVIO_TOKEN || !env.CEP_ORIGEM) return combinar;
  const n = Math.min(1000, Math.max(1, Math.floor(Number(qtd) || 1)));
  const chave = `${d}:${n}`;
  const guardada = cotacoes.get(chave);
  if (guardada && Date.now() - guardada.em < COTACAO_MS) return { ...guardada.frete };
  try {
    const r = await fetch(`${env.MELHOR_ENVIO_URL || "https://melhorenvio.com.br"}/api/v2/me/shipment/calculate`, {
      method: "POST",
      signal: AbortSignal.timeout(8000),
      headers: {
        Accept: "application/json", "Content-Type": "application/json",
        Authorization: `Bearer ${env.MELHOR_ENVIO_TOKEN}`,
        "User-Agent": `Aero Otica (${env.SMTP_USER || "contato"})`,
      },
      body: JSON.stringify({ from: { postal_code: digitos(env.CEP_ORIGEM) }, to: { postal_code: d }, package: pacoteDe(n), services: "1,2" }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const ok = (await r.json()).filter((s) => !s.error && Number(s.custom_price ?? s.price) > 0);
    if (!ok.length) throw new Error("nenhum serviço disponível");
    const s = ok.sort((a, b) => Number(a.custom_price ?? a.price) - Number(b.custom_price ?? b.price))[0];
    const dias = Number(s.custom_delivery_time ?? s.delivery_time);
    const frete = {
      tipo: "correio", valor: Math.round(Number(s.custom_price ?? s.price) * 100),
      prazoDias: dias > 0 ? dias + MANUSEIO_DIAS : combinar.prazoDias, servico: s.name, cidade: null, uf: null,
    };
    if (cotacoes.size > 2000) cotacoes.clear();
    cotacoes.set(chave, { em: Date.now(), frete });
    return { ...frete };
  } catch (e) {
    console.error(`[frete] cotação falhou, frete a combinar: ${e.message}`);
    return combinar;
  }
}

export function validarCpf(cpf) {
  const c = digitos(cpf);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (base) => {
    let s = 0;
    for (let i = 0; i < base.length; i++) s += Number(base[i]) * (base.length + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(c.slice(0, 9)) === Number(c[9]) && dv(c.slice(0, 10)) === Number(c[10]);
}

/* Zod → erro 422 com campos no formato do contrato */
export function analisar(schema, dados, msg) {
  const r = schema.safeParse(dados ?? {});
  if (r.success) return r.data;
  const campos = {};
  for (const i of r.error.issues) {
    const k = i.path.join(".") || "_";
    if (!campos[k]) campos[k] = i.message;
  }
  throw validacao(campos, msg);
}

export function paginar(f, padrao = 20) {
  const pagina = Math.min(1_000_000, Math.max(1, Math.floor(Number(f?.pagina) || 1))); // teto: número gigante no endereço estourava o offset
  const porPagina = Math.min(100, Math.max(1, Math.floor(Number(f?.porPagina) || padrao)));
  return { pagina, porPagina, offset: (pagina - 1) * porPagina };
}

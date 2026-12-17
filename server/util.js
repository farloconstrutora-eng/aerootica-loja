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
export function diasUteisAPartirDeHoje(n) {
  const d = new Date(`${hojeBrasilia()}T12:00:00-03:00`);
  while (n > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dia = d.getUTCDay();
    if (dia !== 0 && dia !== 6) n--;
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

/* "Goiânia e região" = CEP 74000-000 a 76799-999 (GO). PROVISÓRIO: a região real vem da cliente. */
export function regiaoLocal(cep) {
  const n = Number(digitos(cep).slice(0, 5));
  return n >= 74000 && n <= 76799;
}
export function fretePara(cep) {
  const d = digitos(cep);
  if (d.length !== 8) throw validacao({ cep: "Informe os 8 números do CEP." }, "CEP inválido.");
  const local = regiaoLocal(d);
  return { tipo: local ? "local" : "correio", valor: local ? 0 : null, prazoDias: local ? 2 : 7, cidade: local ? "Goiânia" : null, uf: local ? "GO" : null };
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
  const pagina = Math.max(1, Math.floor(Number(f?.pagina) || 1));
  const porPagina = Math.min(100, Math.max(1, Math.floor(Number(f?.porPagina) || padrao)));
  return { pagina, porPagina, offset: (pagina - 1) * porPagina };
}

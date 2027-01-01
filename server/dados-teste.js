// DADOS DE TESTE (só até o lançamento): cria pedidos fictícios na conta de um comprador para o painel ter o que mostrar.
// Roda no boot quando db/dados-teste.json existe e a `versao` dele ainda não foi aplicada (fica gravada em configuracoes).
// Passa pelas mesmas regras da loja (reserva de estoque, confirmação, notificação, avanço no painel, expiração, estorno)
// e depois só recua as datas, para os pedidos ficarem espalhados nas últimas semanas.
// Com LOJA_LANCADA=true nada é criado. No lançamento: apagar db/dados-teste.json e limpar o banco (ver .dev/handoff.md).
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { COLS_USUARIO } from "./modelos.js";
import { criarServicoPedidos } from "./pedidos.js";

const ARQUIVO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "dados-teste.json");

/* Pagador que não fala com ninguém: os pedidos de teste nunca criam cobrança no Asaas, nem no modo Asaas. */
const pagadorDeTeste = {
  modo: "teste",
  cobrarPix: async () => { throw new Error("pedidos de teste não geram cobrança"); },
  cobrarCartao: async () => { throw new Error("pedidos de teste não geram cobrança"); },
  cancelarCobranca: async () => {},
  estornar: async () => {},
};

const ENDERECO_GO = { cep: "74000000", rua: "Rua Exemplo", numero: "100", complemento: "Sala 1", bairro: "Setor Exemplo", cidade: "Goiânia", uf: "GO" };
const ENDERECO_SP = { cep: "01001000", rua: "Praça Exemplo", numero: "20", complemento: "", bairro: "Centro", cidade: "São Paulo", uf: "SP" };

/* Um pedido de cada situação que o painel mostra. dias = quantos dias atrás o pedido foi feito. */
export const CENARIOS = [
  { dias: 0, horas: 1, pecas: 1, metodo: "pix", fim: "pago" },
  { dias: 0, horas: 3, pecas: 2, metodo: "cartao", parcelas: 3, fim: "pago" },
  { dias: 1, pecas: 1, metodo: "pix", fim: "separado" },
  { dias: 2, pecas: 1, metodo: "cartao", parcelas: 1, fim: "separado" },
  { dias: 4, pecas: 1, metodo: "pix", fim: "enviado", correio: true },
  { dias: 6, pecas: 2, metodo: "cartao", parcelas: 2, fim: "enviado" },
  { dias: 9, pecas: 1, metodo: "pix", fim: "enviado" },
  { dias: 12, pecas: 1, metodo: "cartao", parcelas: 4, fim: "cancelado_estornado" },
  { dias: 3, pecas: 1, metodo: "pix", fim: "expirado" },
  { dias: 0, horas: 0.3, pecas: 1, metodo: "cartao", parcelas: 1, fim: "recusado" },
  { dias: 0, horas: 0.1, pecas: 1, metodo: "pix", fim: "aguardando" },
];

export async function lerConfigTeste() {
  try {
    return JSON.parse(await readFile(ARQUIVO, "utf8"));
  } catch {
    return null;
  }
}

export async function semearPedidosTeste(db, cfg, { log = console.log, conf } = {}) {
  if (cfg?.lojaLancada) return { feito: false, motivo: "loja lançada" };
  conf = conf ?? (await lerConfigTeste());
  if (!conf?.email || !conf?.versao) return { feito: false, motivo: "sem arquivo" };
  const chave = "dados_teste_versao";
  const ja = await db.query("select valor from configuracoes where chave = $1", [chave]);
  if (ja.rows[0]?.valor === String(conf.versao)) return { feito: false, motivo: "já aplicado" };

  const email = String(conf.email).trim().toLowerCase();
  const { rows: us } = await db.query(`select ${COLS_USUARIO} from usuarios where email = $1`, [email]);
  const u = us[0];
  if (!u) {
    log(`[dados-teste] a conta ${email} não existe; nada foi criado`);
    return { feito: false, motivo: "conta não encontrada" };
  }

  const servico = criarServicoPedidos(db, pagadorDeTeste, { ...cfg, emailAtivo: false });
  const precisa = CENARIOS.reduce((s, c) => s + c.pecas, 0);
  const { rows: livres } = await db.query("select id from produtos where ativo and estoque > 0 order by ordem, id limit $1", [precisa]);
  if (livres.length < precisa) {
    log(`[dados-teste] só ${livres.length} peças com estoque; preciso de ${precisa}. Nada foi criado`);
    return { feito: false, motivo: "estoque insuficiente" };
  }
  const endereco = (u.endereco && typeof u.endereco === "object" ? u.endereco : null) || ENDERECO_GO;

  const criados = [];
  let k = 0;
  for (const c of CENARIOS) {
    const itens = livres.slice(k, k + c.pecas).map((p) => ({ produtoId: p.id, quantidade: 1 }));
    k += c.pecas;
    const o = await servico.criar(u, { itens, entrega: c.correio ? ENDERECO_SP : endereco }, { semLimite: true });
    await db.query(
      `update pedidos set pagamento = pagamento || $2::jsonb, asaas_cobranca_id = $3, pagamento_expira_em = now() + interval '3 days' where id = $1`,
      [o.id, JSON.stringify({ metodo: c.metodo, parcelas: c.parcelas || 1 }), `teste_${o.id}`],
    );
    if (["pago", "separado", "enviado", "cancelado_estornado"].includes(c.fim)) await servico.confirmarPagamento(o.id);
    if (["separado", "enviado"].includes(c.fim)) await servico.atualizarPeloPainel(null, o.id, { status: "separado" });
    if (c.fim === "enviado") {
      await servico.atualizarPeloPainel(null, o.id, { status: "enviado", rastreio: c.correio ? "AA123456789BR" : undefined });
    }
    if (c.fim === "cancelado_estornado") {
      await servico.atualizarPeloPainel(null, o.id, { status: "cancelado" });
      await servico.concluirEstorno(o.id);
    }
    if (c.fim === "recusado") await servico.recusarPagamento(o.id);
    if (c.fim === "expirado") {
      await db.query("update pedidos set pagamento_expira_em = now() - interval '1 minute' where id = $1", [o.id]);
      await servico.expirarVencidos();
    }
    criados.push({ id: o.id, c });
  }

  // recua as datas: cada pedido vai para "dias/horas atrás" e cada passo do histórico fica algumas horas depois do anterior
  for (const { id, c } of criados) {
    const base = new Date(Date.now() - (c.dias * 24 + (c.horas ?? 10)) * 3600e3);
    const { rows } = await db.query("select historico, pagamento, entrega from pedidos where id = $1", [id]);
    const passo = (i) => new Date(base.getTime() + [0, 0.2, 20, 44, 30][Math.min(i, 4)] * 3600e3).toISOString();
    const historico = rows[0].historico.map((h, i) => ({ ...h, em: passo(i) }));
    const pg = rows[0].pagamento;
    if (pg.pagoEm) pg.pagoEm = passo(1);
    if (pg.estornadoEm) pg.estornadoEm = new Date(base.getTime() + 50 * 3600e3).toISOString();
    const ent = rows[0].entrega;
    const prazo = new Date(base.getTime() + (ent.tipo === "local" ? 2 : 7) * 864e5);
    ent.prazo = prazo.toISOString().slice(0, 10);
    await db.query(
      `update pedidos set criado_em = $2, historico = $3, pagamento = $4, entrega = $5,
         pagamento_expira_em = case when status = 'aguardando_pagamento' then now() + interval '2 days' else null end
       where id = $1`,
      [id, base.toISOString(), JSON.stringify(historico), JSON.stringify(pg), JSON.stringify(ent)],
    );
    await db.query("update notificacoes set criada_em = $2, lida = $3 where pedido_id = $1", [id, passo(1), c.dias > 1]);
    await db.query("update movimentos_estoque set criado_em = $2 where pedido_id = $1", [id, base.toISOString()]);
  }

  await db.query(
    `insert into configuracoes (chave, valor) values ($1, $2) on conflict (chave) do update set valor = excluded.valor`,
    [chave, String(conf.versao)],
  );
  log(`[dados-teste] ${criados.length} pedidos de teste criados para ${email} (versão ${conf.versao})`);
  return { feito: true, pedidos: criados.length };
}

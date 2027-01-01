// Pagadores: Asaas (sandbox ou produção, com ASAAS_API_KEY) ou simulado (sem chave: o servidor faz o papel do Asaas).
// Os dois têm a mesma interface, usada por pedidos.js:
//   cobrarPix({ pedido, usuario, expiraEm })    → { cobrancaId, pix: { qrCodeImagem, copiaECola, expiraEm } }
//   pixAtual({ cobrancaId, pedido })            → { qrCodeImagem, copiaECola } da cobrança que já existe
//   cobrarCartao({ pedido, usuario, parcelas }) → { cobrancaId, parcelamentoId, url }
//   situacao({ cobrancaId })                    → { estado: aberta | analise | paga | cancelada | estornada, valorCentavos }, ou null sem resposta
//   cancelarCobranca({ cobrancaId, parcelamentoId })   → true se não pode mais ser paga (não lança)
//   estornar({ cobrancaId, parcelamentoId })           (lança se o Asaas recusar)
// `usuario.cpfAvulso`: CPF que a pessoa não quis salvar na conta; serve só para esta cobrança.
import QRCode from "qrcode";
import { falha, hojeBrasilia, digitos } from "./util.js";

export function criarPagador(db, cfg) {
  return cfg.asaasChave ? pagadorAsaas(db, cfg) : pagadorSimulado(db, cfg);
}

/* Eventos que o servidor trata (rotas/pagamento.js e pedidos.js, aplicarEvento). */
const EVENTOS = ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED", "PAYMENT_REPROVED_BY_RISK_ANALYSIS",
  "PAYMENT_REFUNDED", "PAYMENT_PARTIALLY_REFUNDED", "PAYMENT_REFUND_DENIED",
  "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE", "PAYMENT_AWAITING_CHARGEBACK_REVERSAL"];

/* ---------------- Asaas ---------------- */
function pagadorAsaas(db, cfg) {
  const base = cfg.asaasUrl.replace(/\/$/, "");

  async function chamar(metodo, rota, corpo) {
    let r;
    try {
      r = await fetch(base + rota, {
        method: metodo,
        headers: { "Content-Type": "application/json", "User-Agent": "aerootica-farlo", access_token: cfg.asaasChave },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(20000),
      });
    } catch (e) {
      throw falha(502, "erro_interno", "Não conseguimos falar com o sistema de pagamento. Tente de novo em instantes.", null, { causa: e.message });
    }
    const texto = await r.text();
    let j = null;
    try { j = texto ? JSON.parse(texto) : null; } catch { /* resposta não-JSON */ }
    if (!r.ok) {
      const desc = j?.errors?.map((e) => `${e.code}: ${e.description}`).join("; ") || texto.slice(0, 300);
      const e = falha(502, "erro_interno", "O sistema de pagamento recusou o pedido. Tente de novo ou escolha outra forma.", null, { asaas: desc, status: r.status });
      e.asaasErros = j?.errors || [];
      throw e;
    }
    return j;
  }

  async function clienteAsaas(usuario) {
    if (usuario.asaas_cliente_id && !usuario.cpfAvulso) return usuario.asaas_cliente_id;
    const cpf = usuario.cpfAvulso || usuario.cpf;
    if (!cpf) throw falha(422, "validacao", "Informe o CPF para pagar.", { cpf: "O CPF é pedido pelo sistema de pagamento." });
    const c = await chamar("POST", "/customers", {
      name: usuario.nome, cpfCnpj: digitos(cpf), email: usuario.email,
      mobilePhone: digitos(usuario.telefone) || undefined, externalReference: usuario.id, notificationDisabled: true,
    });
    if (usuario.cpfAvulso) return c.id; // não fica ligado à conta
    await db.query("update usuarios set asaas_cliente_id = $2 where id = $1", [usuario.id, c.id]);
    usuario.asaas_cliente_id = c.id;
    return c.id;
  }
  /* O id guardado pode ser de outra conta do Asaas (sandbox → produção) ou ter sido apagado lá: cria o cliente de novo, uma vez. */
  async function comCliente(usuario, cobrar) {
    const guardado = usuario.asaas_cliente_id && !usuario.cpfAvulso;
    try {
      return await cobrar(await clienteAsaas(usuario));
    } catch (e) {
      if (!guardado || !(e.asaasErros || []).some((x) => /customer|cliente/i.test(`${x.code} ${x.description}`))) throw e;
      usuario.asaas_cliente_id = null;
      return cobrar(await clienteAsaas(usuario));
    }
  }

  const descricao = (pedido) => `Aero Ótica · pedido nº ${pedido.numero}`;

  return {
    modo: "asaas",
    async cobrarPix({ pedido, usuario, expiraEm }) {
      const cob = await comCliente(usuario, (customer) => chamar("POST", "/payments", {
        customer, billingType: "PIX", value: pedido.total / 100, dueDate: hojeBrasilia(),
        description: descricao(pedido), externalReference: pedido.id,
      }));
      try {
        const qr = await this.pixAtual({ cobrancaId: cob.id });
        return { cobrancaId: cob.id, pix: { ...qr, expiraEm: expiraEm || new Date(Date.now() + cfg.pixPrazoMin * 60000).toISOString() } };
      } catch (e) {
        await this.cancelarCobranca({ cobrancaId: cob.id }); // sem o código ninguém paga: não deixa a cobrança solta no Asaas
        throw e;
      }
    },
    async pixAtual({ cobrancaId }) {
      const qr = await chamar("GET", `/payments/${cobrancaId}/pixQrCode`);
      return { qrCodeImagem: qr.encodedImage || null, copiaECola: qr.payload || "" };
    },
    async cobrarCartao({ pedido, usuario, parcelas }) {
      const corpo = {
        billingType: "CREDIT_CARD", dueDate: hojeBrasilia(), description: descricao(pedido), externalReference: pedido.id,
        ...(parcelas > 1 ? { installmentCount: parcelas, totalValue: pedido.total / 100 } : { value: pedido.total / 100 }),
      };
      if (cfg.urlPublica) {
        corpo.callback = { successUrl: `${cfg.urlPublica}/entrega/modelo-800/pedido.html?id=${encodeURIComponent(pedido.id)}&retorno=asaas`, autoRedirect: true };
      }
      let cob;
      try {
        cob = await comCliente(usuario, (customer) => chamar("POST", "/payments", { customer, ...corpo }));
      } catch (e) {
        // O Asaas só aceita successUrl do domínio cadastrado na conta. Sem isso, cria a cobrança sem a volta automática.
        if (!corpo.callback || !(e.asaasErros || []).some((x) => /callback|successurl|dom[ií]nio/i.test(`${x.code} ${x.description}`))) throw e;
        console.warn("[asaas] successUrl recusada; cobrança criada sem volta automática:", e.extra?.asaas);
        delete corpo.callback;
        cob = await comCliente(usuario, (customer) => chamar("POST", "/payments", { customer, ...corpo }));
      }
      return { cobrancaId: cob.id, parcelamentoId: cob.installment || null, url: cob.invoiceUrl };
    },
    async situacao({ cobrancaId }) {
      try {
        const p = await chamar("GET", `/payments/${cobrancaId}`);
        if (["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH"].includes(p.status)) return { estado: "paga", valorCentavos: p.installment ? null : Math.round(Number(p.value) * 100) };
        if (/REFUND|CHARGEBACK/.test(p.status)) return { estado: "estornada" };
        if (p.deleted) return { estado: "cancelada" };
        return { estado: ["AWAITING_RISK_ANALYSIS", "AUTHORIZED"].includes(p.status) ? "analise" : "aberta" };
      } catch (e) {
        if (e.extra?.status === 404) return { estado: "cancelada" }; // não existe nesta conta: ninguém consegue pagar
        console.warn("[asaas] não deu para consultar a cobrança", cobrancaId, e.extra?.asaas || e.extra?.causa || e.message);
        return null;
      }
    },
    async cancelarCobranca({ cobrancaId, parcelamentoId }) {
      try {
        if (parcelamentoId) await chamar("DELETE", `/installments/${parcelamentoId}`);
        else if (cobrancaId) await chamar("DELETE", `/payments/${cobrancaId}`);
        return true;
      } catch (e) {
        if (e.extra?.status === 404) return true;
        console.warn("[asaas] não deu para cancelar a cobrança", cobrancaId || parcelamentoId, e.extra?.asaas || e.message);
        return false;
      }
    },
    async estornar({ cobrancaId, parcelamentoId }) {
      if (parcelamentoId) await chamar("POST", `/installments/${parcelamentoId}/refund`, {});
      else await chamar("POST", `/payments/${cobrancaId}/refund`, {});
    },
    /* Cadastra o webhook no Asaas (URL pública + token) ou acerta o que já existe: com o banco zerado o token muda, e o
       Asaas pode ter interrompido a fila. Melhor esforço, no boot. */
    async garantirWebhook() {
      if (!cfg.urlPublica || !cfg.asaasWebhookToken) return;
      const url = `${cfg.urlPublica}/api/webhooks/asaas`;
      try {
        const lista = await chamar("GET", "/webhooks?limit=100");
        const ja = (lista?.data || []).find((w) => w.url === url);
        if (ja) {
          await chamar("PUT", `/webhooks/${ja.id}`, { authToken: cfg.asaasWebhookToken, events: EVENTOS, enabled: true, interrupted: false });
          console.log("[asaas] webhook conferido em", url);
          return;
        }
        if (!cfg.asaasWebhookEmail) console.warn("[asaas] falta ASAAS_WEBHOOK_EMAIL: o Asaas exige um e-mail para cadastrar o webhook. Sem webhook, os pagamentos demoram a ser confirmados.");
        await chamar("POST", "/webhooks", {
          name: "Aero Ótica (FARLO)", url, email: cfg.asaasWebhookEmail || undefined, enabled: true, interrupted: false,
          apiVersion: 3, authToken: cfg.asaasWebhookToken, sendType: "SEQUENTIALLY", events: EVENTOS,
        });
        console.log("[asaas] webhook cadastrado em", url);
      } catch (e) {
        console.warn("[asaas] não deu para cadastrar ou acertar o webhook sozinho; confira no painel do Asaas:", url, e.extra?.asaas || e.message);
      }
    },
  };
}

/* ---------------- Simulado (sem chave do Asaas) ----------------
   Pix: confirma sozinho 8 s depois. Cartão: página simples em /api/simulador/cartao/:id (aprovar, recusar ou voltar).
   Estorno: confirma 5 s depois. Os resultados ficam na tabela `simulacoes` e são aplicados pela rotina (rotinas.js). */
function pagadorSimulado(db, cfg) {
  const agendar = (pedidoId, acao, segundos) => db.query(
    `insert into simulacoes (pedido_id, acao, executar_em) values ($1, $2, now() + make_interval(secs => $3))
     on conflict (pedido_id) do update set acao = excluded.acao, executar_em = excluded.executar_em`,
    [pedidoId, acao, segundos],
  );
  return {
    modo: "simulado",
    agendar,
    async cobrarPix({ pedido, expiraEm }) {
      await agendar(pedido.id, "confirmar", 8);
      return {
        cobrancaId: `sim_pix_${pedido.id}_${Date.now().toString(36)}`,
        pix: { ...(await this.pixAtual({ pedido })), expiraEm: expiraEm || new Date(Date.now() + cfg.pixPrazoMin * 60000).toISOString() },
      };
    },
    async pixAtual({ pedido }) {
      const copiaECola = `00020126SIMULADO-AERO-OTICA-PEDIDO-${pedido.numero}5204000053039865802BR6304TESTE`;
      return { qrCodeImagem: await QRCode.toDataURL(copiaECola, { margin: 1, width: 280 }), copiaECola };
    },
    async situacao() { return { estado: "aberta" }; },
    async cobrarCartao({ pedido }) {
      await db.query("delete from simulacoes where pedido_id = $1", [pedido.id]);
      return { cobrancaId: `sim_cartao_${pedido.id}_${Date.now().toString(36)}`, parcelamentoId: null, url: `/api/simulador/cartao/${encodeURIComponent(pedido.id)}` };
    },
    // cobrança cancelada não confirma mais (o Pix simulado se confirmaria sozinho depois de o pedido ser cancelado)
    async cancelarCobranca({ pedidoId }) {
      await db.query("delete from simulacoes where pedido_id = $1", [pedidoId]);
      return true;
    },
    async estornar({ pedidoId }) {
      await agendar(pedidoId, "estornar", 5);
    },
    async garantirWebhook() {},
  };
}

// Pagadores: Asaas (sandbox ou produção, com ASAAS_API_KEY) ou simulado (sem chave: o servidor faz o papel do Asaas).
// Os dois têm a mesma interface, usada por pedidos.js:
//   cobrarPix({ pedido, usuario })              → { cobrancaId, pix: { qrCodeImagem, copiaECola, expiraEm } }
//   cobrarCartao({ pedido, usuario, parcelas }) → { cobrancaId, parcelamentoId, url }
//   cancelarCobranca({ cobrancaId, parcelamentoId })   (melhor esforço; não lança)
//   estornar({ cobrancaId, parcelamentoId })           (lança se o Asaas recusar)
import QRCode from "qrcode";
import { falha, hojeBrasilia, digitos } from "./util.js";

export function criarPagador(db, cfg) {
  return cfg.asaasChave ? pagadorAsaas(db, cfg) : pagadorSimulado(db, cfg);
}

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
    if (usuario.asaas_cliente_id) return usuario.asaas_cliente_id;
    if (!usuario.cpf) throw falha(422, "validacao", "Informe o CPF para pagar.", { cpf: "O CPF é pedido pelo sistema de pagamento." });
    const c = await chamar("POST", "/customers", {
      name: usuario.nome, cpfCnpj: digitos(usuario.cpf), email: usuario.email,
      mobilePhone: digitos(usuario.telefone) || undefined, externalReference: usuario.id, notificationDisabled: true,
    });
    await db.query("update usuarios set asaas_cliente_id = $2 where id = $1", [usuario.id, c.id]);
    usuario.asaas_cliente_id = c.id;
    return c.id;
  }

  const descricao = (pedido) => `Aero Ótica · pedido nº ${pedido.numero}`;

  return {
    modo: "asaas",
    async cobrarPix({ pedido, usuario }) {
      const customer = await clienteAsaas(usuario);
      const cob = await chamar("POST", "/payments", {
        customer, billingType: "PIX", value: pedido.total / 100, dueDate: hojeBrasilia(),
        description: descricao(pedido), externalReference: pedido.id,
      });
      const qr = await chamar("GET", `/payments/${cob.id}/pixQrCode`);
      return {
        cobrancaId: cob.id,
        pix: { qrCodeImagem: qr.encodedImage || null, copiaECola: qr.payload || "", expiraEm: new Date(Date.now() + cfg.pixPrazoMin * 60000).toISOString() },
      };
    },
    async cobrarCartao({ pedido, usuario, parcelas }) {
      const customer = await clienteAsaas(usuario);
      const corpo = {
        customer, billingType: "CREDIT_CARD", dueDate: hojeBrasilia(), description: descricao(pedido), externalReference: pedido.id,
        ...(parcelas > 1 ? { installmentCount: parcelas, totalValue: pedido.total / 100 } : { value: pedido.total / 100 }),
      };
      if (cfg.urlPublica) {
        corpo.callback = { successUrl: `${cfg.urlPublica}/entrega/modelo-800/pedido.html?id=${encodeURIComponent(pedido.id)}&retorno=asaas`, autoRedirect: true };
      }
      let cob;
      try {
        cob = await chamar("POST", "/payments", corpo);
      } catch (e) {
        // O Asaas só aceita successUrl do domínio cadastrado na conta. Sem isso, cria a cobrança sem a volta automática.
        if (!corpo.callback || !(e.asaasErros || []).some((x) => /callback|successurl|dom[ií]nio/i.test(`${x.code} ${x.description}`))) throw e;
        console.warn("[asaas] successUrl recusada; cobrança criada sem volta automática:", e.extra?.asaas);
        delete corpo.callback;
        cob = await chamar("POST", "/payments", corpo);
      }
      return { cobrancaId: cob.id, parcelamentoId: cob.installment || null, url: cob.invoiceUrl };
    },
    async cancelarCobranca({ cobrancaId, parcelamentoId }) {
      try {
        if (parcelamentoId) await chamar("DELETE", `/installments/${parcelamentoId}`);
        else if (cobrancaId) await chamar("DELETE", `/payments/${cobrancaId}`);
      } catch (e) {
        console.warn("[asaas] não deu para cancelar a cobrança", cobrancaId || parcelamentoId, e.extra?.asaas || e.message);
      }
    },
    async estornar({ cobrancaId, parcelamentoId }) {
      if (parcelamentoId) await chamar("POST", `/installments/${parcelamentoId}/refund`, {});
      else await chamar("POST", `/payments/${cobrancaId}/refund`, {});
    },
    /* Cadastra o webhook no Asaas se ainda não existir (URL pública + token). Melhor esforço, no boot. */
    async garantirWebhook() {
      if (!cfg.urlPublica || !cfg.asaasWebhookToken) return;
      const url = `${cfg.urlPublica}/api/webhooks/asaas`;
      try {
        const lista = await chamar("GET", "/webhooks?limit=100");
        if ((lista?.data || []).some((w) => w.url === url)) return;
        await chamar("POST", "/webhooks", {
          name: "Aero Ótica (FARLO)", url, email: cfg.asaasWebhookEmail || undefined, enabled: true, interrupted: false,
          apiVersion: 3, authToken: cfg.asaasWebhookToken, sendType: "SEQUENTIALLY",
          events: ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED", "PAYMENT_REPROVED_BY_RISK_ANALYSIS",
            "PAYMENT_REFUNDED", "PAYMENT_REFUND_DENIED"],
        });
        console.log("[asaas] webhook cadastrado em", url);
      } catch (e) {
        console.warn("[asaas] não deu para cadastrar o webhook sozinho; cadastre no painel do Asaas:", url, e.extra?.asaas || e.message);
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
    async cobrarPix({ pedido }) {
      const copiaECola = `00020126SIMULADO-AERO-OTICA-PEDIDO-${pedido.numero}5204000053039865802BR6304TESTE`;
      await agendar(pedido.id, "confirmar", 8);
      return {
        cobrancaId: `sim_pix_${pedido.id}_${Date.now().toString(36)}`,
        pix: {
          qrCodeImagem: await QRCode.toDataURL(copiaECola, { margin: 1, width: 280 }),
          copiaECola,
          expiraEm: new Date(Date.now() + cfg.pixPrazoMin * 60000).toISOString(),
        },
      };
    },
    async cobrarCartao({ pedido }) {
      await db.query("delete from simulacoes where pedido_id = $1", [pedido.id]);
      return { cobrancaId: `sim_cartao_${pedido.id}_${Date.now().toString(36)}`, parcelamentoId: null, url: `/api/simulador/cartao/${encodeURIComponent(pedido.id)}` };
    },
    // cobrança cancelada não confirma mais (o Pix simulado se confirmaria sozinho depois de o pedido ser cancelado)
    async cancelarCobranca({ pedidoId }) {
      await db.query("delete from simulacoes where pedido_id = $1", [pedidoId]);
    },
    async estornar({ pedidoId }) {
      await agendar(pedidoId, "estornar", 5);
    },
    async garantirWebhook() {},
  };
}

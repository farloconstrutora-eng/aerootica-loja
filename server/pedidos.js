// Regras de pedido, estoque e pagamento (contrato §6, §6.1 e §7). Toda mudança de status passa por aqui.
// Estoque: reservado ao criar o pedido; volta quando o pedido expira ou é cancelado. Cada mudança vira um movimento_estoque.
import { COLS_PEDIDO, COLS_USUARIO, pedido, pedidoDoCliente } from "./modelos.js";
import { falha, naoEncontrado, validacao, idNovo, digitos, reais, precoVigente, fretePara, diasUteisAPartirDeHoje, validarCpf } from "./util.js";

const RESERVADO = ["aguardando_pagamento", "pago", "separado"];
const ORDEM = ["pago", "separado", "enviado"];
const agora = () => new Date().toISOString();
// aqui o pedido é sempre lido inteiro: gravarPedido regrava o histórico, e a visão do cliente perderia os eventos de problema
const mapPedido = (r) => pedido(r, { interno: true });

async function travarPedido(q, id) {
  const { rows } = await q.query(`select ${COLS_PEDIDO}, asaas_cobranca_id, asaas_parcelamento_id from pedidos where id = $1 for update`, [id]);
  return rows[0] || null;
}

async function gravarPedido(q, o, extra = {}) {
  const sets = ["status = $2", "pagamento = $3", "historico = $4", "entrega = $5"];
  const vals = [o.id, o.status, JSON.stringify(o.pagamento), JSON.stringify(o.historico), JSON.stringify(o.entrega)];
  for (const [k, v] of Object.entries(extra)) {
    vals.push(v);
    sets.push(`${k} = $${vals.length}`);
  }
  await q.query(`update pedidos set ${sets.join(", ")} where id = $1`, vals);
}

/* Estoque por cor (FARLO-211): quando todas as cores ativas têm estoque próprio, o total do produto é a soma delas.
   Chamado depois de criar, editar ou apagar uma cor, do ajuste com cor e da devolução do pedido. Com alguma cor ativa sem estoque (null), o total fica como está. */
export async function totalPelasCores(q, id, usuarioId = null) {
  const { rows } = await q.query(
    `select count(*)::int as n, count(estoque)::int as com, coalesce(sum(estoque), 0)::int as soma
     from produto_cores where produto_id = $1 and ativo`, [id]);
  const { n, com, soma } = rows[0];
  if (!n || com < n) return;
  const p = (await q.query("select estoque from produtos where id = $1 for update", [id])).rows[0];
  if (p.estoque === soma) return;
  await q.query("update produtos set estoque = $2, atualizado_em = now() where id = $1", [id, soma]);
  await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo, usuario_id) values ($1, $2, 'soma do estoque das cores', $3)", [id, soma - p.estoque, usuarioId]);
}

// trava a cor antes do produto, na mesma ordem da reserva (evita deadlock)
// item de um registro desativado na junção das cores (FARLO-227): a peça volta para o produto e a cor que ficaram
async function devolverEstoque(q, o, motivo) {
  for (let i of o.itens) {
    const r = (await q.query(`select r.produto_id, r.cor_id from produto_redirecionamentos r join produtos a on a.id = r.id_antigo
      where r.id_antigo = $1 and not a.ativo`, [i.produtoId])).rows[0];
    if (r) i = { ...i, produtoId: r.produto_id, corId: r.cor_id };
    if (i.corId) await q.query("update produto_cores set estoque = estoque + $2 where id = $1 and estoque is not null", [i.corId, i.quantidade]);
    await q.query("update produtos set estoque = estoque + $2, atualizado_em = now() where id = $1", [i.produtoId, i.quantidade]);
    await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo, pedido_id) values ($1, $2, $3, $4)", [i.produtoId, i.quantidade, motivo, o.id]);
    if (i.corId) await totalPelasCores(q, i.produtoId);
  }
}

/* Reserva todos os itens ou nenhum. Devolve a lista do que falta (vazia = reservou).
   Cor com estoque próprio: confere e desconta a cor antes do produto (o produto continua sendo o total).
   Em falta, volta ao savepoint: quem chamou segue na mesma transação (ex.: grava o estorno) sem a cor descontada.
   novo (pedido sendo criado): o produto foi lido antes, sem trava. Se nesse meio tempo ele saiu da loja ou ganhou cores
   (junção das cores, FARLO-227), não reserva: o cliente vê o aviso de estoque e refaz com o produto e a cor atuais. */
export async function reservarEstoque(q, o, motivo, { novo = false } = {}) {
  await q.query("savepoint reserva");
  const falta = [];
  for (const i of o.itens) {
    if (!i.corId) continue;
    const { rows } = await q.query("select estoque from produto_cores where id = $1 for update", [i.corId]);
    if (novo && !rows.length) { falta.push({ produtoId: i.produtoId, corId: i.corId, disponivel: 0 }); continue; } // cor apagada (volta da junção)
    const est = rows[0]?.estoque;
    if (est != null && est < i.quantidade) falta.push({ produtoId: i.produtoId, corId: i.corId, disponivel: est });
  }
  if (falta.length) { await q.query("rollback to savepoint reserva"); return falta; }
  const saiu = []; // de onde saiu cada item: a cor com estoque próprio, senão o produto
  for (const i of o.itens) {
    const r = i.corId ? await q.query("update produto_cores set estoque = estoque - $2 where id = $1 and estoque is not null returning nome, estoque", [i.corId, i.quantidade]) : null;
    saiu.push({ cor: r?.rows[0], quantidade: i.quantidade });
  }
  for (const [n, i] of o.itens.entries()) {
    const r = await q.query(`update produtos set estoque = estoque - $2, atualizado_em = now() where id = $1 and estoque >= $2
      ${novo ? "and ativo" : ""} returning nome, estoque`, [i.produtoId, i.quantidade]);
    saiu[n].produto = r.rows[0];
    // consulta separada (e depois do update, que espera a trava da junção): enxerga as cores que acabaram de ser criadas
    const ganhouCor = novo && r.rows.length && !i.corId &&
      (await q.query("select 1 from produto_cores where produto_id = $1 and ativo limit 1", [i.produtoId])).rows.length;
    if (ganhouCor) falta.push({ produtoId: i.produtoId, disponivel: 0 });
    else if (!r.rows.length) {
      const d = await q.query("select estoque from produtos where id = $1", [i.produtoId]);
      falta.push({ produtoId: i.produtoId, disponivel: d.rows[0]?.estoque ?? 0 });
    }
  }
  if (falta.length) { await q.query("rollback to savepoint reserva"); return falta; }
  for (const i of o.itens) {
    await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo, pedido_id) values ($1, $2, $3, $4)", [i.produtoId, -i.quantidade, motivo, o.id]);
  }
  for (const { produto, cor, quantidade } of saiu) {
    const { estoque } = cor || produto;
    await avisarAcabando(q, produto.nome, cor?.nome, estoque + quantidade, estoque);
  }
  return [];
}

/* Aviso no painel quando a saída leva o estoque de 3 ou mais para 2 ou menos ("Acabando" da tela de Produtos).
   Não repete enquanto o último aviso da mesma peça não for lido (ex.: Pix que expira e a peça volta). */
const ACABANDO = 2;
export async function avisarAcabando(q, nome, cor, antes, depois) {
  if (antes <= ACABANDO || depois > ACABANDO) return;
  const titulo = `Acabando: ${nome}${cor ? ` (cor ${cor})` : ""}`;
  const texto = depois === 0 ? "Acabou o estoque." : depois === 1 ? "Resta 1 peça no estoque." : `Restam ${depois} peças no estoque.`;
  await q.query(`insert into notificacoes (id, tipo, titulo, texto) select $1, 'estoque_baixo', $2, $3
    where not exists (select 1 from notificacoes where tipo = 'estoque_baixo' and titulo = $2 and not lida)`, [idNovo("n_"), titulo, texto]);
}

const metodoTxt = (o) => (o.pagamento.metodo === "pix" ? "Pix" : "Cartão");
async function notificar(q, tipo, o, titulo, texto) {
  await q.query("insert into notificacoes (id, tipo, titulo, texto, pedido_id) values ($1, $2, $3, $4, $5)", [idNovo("n_"), tipo, titulo, texto, o.id]);
}
const quem = (o) => `${o.cliente.nome} · ${reais(o.total)}${o.frete === null ? " + frete" : ""} · ${metodoTxt(o)}`;

export function criarServicoPedidos(db, pagador, cfg) {
  /* ---------- Comprador ---------- */
  async function criar(usuario, d) {
    if (!Array.isArray(d.itens) || !d.itens.length) throw validacao({ itens: "O carrinho está vazio." }, "O carrinho está vazio.");
    if (d.itens.length > 50) throw validacao({ itens: "Itens demais no carrinho." });
    const e = d.entrega || {};
    const c = {};
    for (const k of ["cep", "rua", "numero", "bairro", "cidade", "uf"]) if (!String(e[k] ?? "").trim()) c[`entrega.${k}`] = "Campo obrigatório.";
    if (e.uf && !/^[A-Za-z]{2}$/.test(String(e.uf).trim())) c["entrega.uf"] = "Use a sigla do estado (ex.: GO).";
    if (d.cpf && !validarCpf(d.cpf)) c.cpf = "CPF inválido.";
    if (Object.keys(c).length) throw validacao(c, "Confira o endereço.");
    const fr = await fretePara(e.cep);

    // junta itens repetidos do mesmo produto na mesma cor (cores diferentes viram itens separados)
    const qtd = new Map();
    for (const i of d.itens) {
      const id = String(i.produtoId || "");
      const corId = i.corId ? String(i.corId) : "";
      const n = Math.max(1, Math.min(20, Math.floor(Number(i.quantidade) || 1)));
      const k = `${id}\u0000${corId}`;
      qtd.set(k, { id, corId, n: (qtd.get(k)?.n || 0) + n });
    }

    return db.tx(async (q) => {
      if (cfg.emailAtivo && !usuario.email_confirmado) {
        const ja = await q.query("select 1 from pedidos where usuario_id = $1 and status = any($2) limit 1", [usuario.id, ORDEM]);
        if (ja.rows.length) throw falha(403, "email_nao_confirmado", "Confirme seu e-mail para continuar.");
      }
      // carrinho salvo antes da junção das cores (FARLO-227): o id do registro desativado vira o produto e a cor que ficaram
      const { rows: ant } = await q.query(
        `select r.id_antigo, r.produto_id, r.cor_id from produto_redirecionamentos r join produtos a on a.id = r.id_antigo
         where r.id_antigo = any($1) and not a.ativo`, [[...qtd.values()].map((x) => x.id)]);
      for (const x of qtd.values()) {
        const r = ant.find((a) => a.id_antigo === x.id);
        if (r) { x.id = r.produto_id; x.corId = x.corId || r.cor_id || ""; }
      }
      const ids = [...new Set([...qtd.values()].map((x) => x.id))];
      const { rows: prods } = await q.query("select id, nome, preco, preco_promocional, promocao_ate::text as promocao_ate, ativo, estoque from produtos where id = any($1)", [ids]);
      const porId = new Map(prods.map((p) => [p.id, p]));
      const { rows: cs } = await q.query("select id, produto_id, nome, estoque from produto_cores where produto_id = any($1) and ativo order by ordem, criado_em, id", [ids]);
      const coresDe = (pid) => cs.filter((c) => c.produto_id === pid);
      // produto com cores: sem corId vai a cor padrão (a primeira); junta de novo depois disso, para "sem corId" e
      // "corId da cor padrão" virarem um item só (senão a cor era conferida item a item e passava do estoque: 500)
      const resolvidos = new Map();
      for (const { id, corId, n } of qtd.values()) {
        const c = corId ? coresDe(id).find((x) => x.id === corId) : coresDe(id)[0];
        const k = `${id}\u0000${c?.id ?? corId}`;
        resolvidos.set(k, { id, corId, c, n: (resolvidos.get(k)?.n || 0) + n });
      }
      // o produto inteiro (todas as cores) não pode passar do estoque do produto
      const totalPorProduto = new Map();
      for (const { id, n } of resolvidos.values()) totalPorProduto.set(id, (totalPorProduto.get(id) || 0) + n);
      const itens = [];
      const falta = [];
      for (const { id, corId, c, n } of resolvidos.values()) {
        const p = porId.get(id);
        // corId de cor apagada/desativada não vende
        const semCor = corId && !c;
        const disp = !p || !p.ativo || semCor ? 0 : Math.min(p.estoque, c?.estoque ?? Infinity);
        if (!p || !p.ativo || semCor || p.estoque < totalPorProduto.get(id) || disp < n) {
          falta.push({ produtoId: id, ...(corId || c ? { corId: c?.id ?? corId } : {}), disponivel: disp });
        } else {
          itens.push({ produtoId: p.id, corId: c?.id ?? null, corNome: c?.nome ?? null, nome: p.nome, quantidade: n, precoUnit: precoVigente(p) });
        }
      }
      if (falta.length) throw falha(409, "estoque_insuficiente", "Alguns itens não têm estoque suficiente.", null, { itens: falta });

      if (d.cpf) await q.query("update usuarios set cpf = $2 where id = $1", [usuario.id, digitos(d.cpf)]);
      const subtotal = itens.reduce((s, i) => s + i.quantidade * i.precoUnit, 0);
      const id = idNovo("o_");
      const o = {
        id, status: "aguardando_pagamento",
        cliente: { id: usuario.id, nome: usuario.nome, email: usuario.email, telefone: usuario.telefone || "", nascimento: usuario.nascimento || null },
        entrega: {
          cep: digitos(e.cep), rua: String(e.rua).trim(), numero: String(e.numero).trim(), complemento: String(e.complemento || "").trim(),
          bairro: String(e.bairro).trim(), cidade: String(e.cidade).trim(), uf: String(e.uf).trim().toUpperCase(),
          tipo: fr.tipo, prazo: diasUteisAPartirDeHoje(fr.prazoDias), rastreio: null,
          servico: fr.servico || null, // PAC ou SEDEX: o serviço que foi cotado (e cobrado); a loja posta por ele
        },
        itens, subtotal, frete: fr.valor, total: subtotal + (fr.valor || 0),
        pagamento: { metodo: null, parcelas: 1, status: "pendente", pagoEm: null },
        historico: [{ status: "aguardando_pagamento", em: agora() }],
      };
      // pedido sem pagamento iniciado também expira (devolve a reserva), no mesmo prazo do cartão
      await q.query(
        `insert into pedidos (id, usuario_id, status, cliente, entrega, itens, subtotal, frete, total, pagamento, historico, pagamento_expira_em)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now() + make_interval(mins => $12))`,
        [id, usuario.id, o.status, JSON.stringify(o.cliente), JSON.stringify(o.entrega), JSON.stringify(itens), subtotal, o.frete, o.total,
          JSON.stringify(o.pagamento), JSON.stringify(o.historico), cfg.cartaoPrazoMin],
      );
      const falta2 = await reservarEstoque(q, o, "reserva do pedido", { novo: true });
      if (falta2.length) throw falha(409, "estoque_insuficiente", "Alguns itens não têm estoque suficiente.", null, { itens: falta2 });
      const { rows } = await q.query(`select ${COLS_PEDIDO} from pedidos where id = $1`, [id]);
      return pedidoDoCliente(mapPedido(rows[0]));
    });
  }

  async function pagar(usuario, id, d) {
    const metodo = d?.metodo;
    if (metodo !== "pix" && metodo !== "cartao") throw validacao({ metodo: "Escolha Pix ou cartão." }, "Escolha Pix ou cartão.");
    const parcelas = metodo === "cartao" ? Math.min(cfg.parcelasMax, Math.max(1, Math.floor(Number(d.parcelas) || 1))) : 1;

    const { rows } = await db.query(`select ${COLS_PEDIDO}, asaas_cobranca_id, asaas_parcelamento_id from pedidos where id = $1 and usuario_id = $2`, [id, usuario.id]);
    const atual = rows[0];
    if (!atual) throw naoEncontrado("Pedido não encontrado.");
    if (atual.status !== "aguardando_pagamento") throw falha(409, "transicao_invalida", "Este pedido não está aguardando pagamento.");
    const o = mapPedido(atual);

    const { rows: us } = await db.query(`select ${COLS_USUARIO}, asaas_cliente_id from usuarios where id = $1`, [usuario.id]);
    const u = us[0];

    // cobrança anterior (Pix antigo, cartão abandonado) sai antes de criar a nova
    if (atual.asaas_cobranca_id || atual.asaas_parcelamento_id) {
      await pagador.cancelarCobranca({ cobrancaId: atual.asaas_cobranca_id, parcelamentoId: atual.asaas_parcelamento_id, pedidoId: id });
    }

    let resposta;
    let cobranca;
    let prazoMin;
    if (metodo === "pix") {
      cobranca = await pagador.cobrarPix({ pedido: o, usuario: u });
      resposta = { pix: cobranca.pix };
      prazoMin = cfg.pixPrazoMin;
    } else {
      cobranca = await pagador.cobrarCartao({ pedido: o, usuario: u, parcelas });
      resposta = { redirecionarPara: cobranca.url };
      prazoMin = cfg.cartaoPrazoMin;
    }

    const final = await db.tx(async (q) => {
      const r = await travarPedido(q, id);
      if (!r || r.status !== "aguardando_pagamento") throw falha(409, "transicao_invalida", "Este pedido não está aguardando pagamento.");
      const p = mapPedido(r);
      p.pagamento = { ...p.pagamento, metodo, parcelas, status: "pendente", pagoEm: null };
      await gravarPedido(q, p, {
        asaas_cobranca_id: cobranca.cobrancaId,
        asaas_parcelamento_id: cobranca.parcelamentoId || null,
        pagamento_expira_em: metodo === "pix" ? cobranca.pix.expiraEm : new Date(Date.now() + prazoMin * 60000).toISOString(),
      });
      return p;
    });
    return { pedido: pedidoDoCliente(final), ...resposta };
  }

  /* ---------- Confirmações (webhook do Asaas ou simulação) ---------- */
  async function confirmarPagamento(id, { valorCentavos = null } = {}) {
    const acoes = [];
    const r = await db.tx(async (q) => {
      const linha = await travarPedido(q, id);
      if (!linha) return "pedido_nao_encontrado";
      const o = mapPedido(linha);
      if (valorCentavos != null && !linha.asaas_parcelamento_id && valorCentavos !== o.total) return `valor_diferente(${valorCentavos}≠${o.total})`;
      if (o.status === "aguardando_pagamento") {
        o.status = "pago";
        o.pagamento = { ...o.pagamento, status: "confirmado", pagoEm: agora() };
        o.historico.push({ status: "pago", em: agora() });
        await gravarPedido(q, o, { pagamento_expira_em: null });
        await notificar(q, "pedido_pago", o, `Pedido nº ${o.numero} pago`, quem(o));
        return "pago";
      }
      // estorno já pedido ou recusado: o Asaas ainda manda RECEIVED (e um aviso por parcela), que não reabre o pedido
      if (o.status === "expirado" && !["estornado", "estorno_falhou"].includes(o.pagamento.status)) {
        // pagou segundos antes de expirar (§6.1): tenta reservar de novo; sem estoque, estorna
        const falta = await reservarEstoque(q, o, "reserva de pedido pago depois de expirar");
        if (!falta.length) {
          o.status = "pago";
          o.pagamento = { ...o.pagamento, status: "confirmado", pagoEm: agora() };
          o.historico.push({ status: "pago", em: agora() });
          await gravarPedido(q, o);
          await notificar(q, "pedido_pago", o, `Pedido nº ${o.numero} pago`, quem(o));
          return "pago_depois_de_expirar";
        }
        o.pagamento = { ...o.pagamento, status: "estornado", pagoEm: agora(), estornadoEm: agora() };
        await gravarPedido(q, o);
        await notificar(q, "pagamento_estornado", o, `Pagamento do pedido nº ${o.numero} devolvido`,
          `${quem(o)}. O pagamento chegou depois do prazo e a peça já não tinha estoque. Avise o cliente.`);
        acoes.push({ estornar: { cobrancaId: linha.asaas_cobranca_id, parcelamentoId: linha.asaas_parcelamento_id, pedidoId: id } });
        return "estornado_sem_estoque";
      }
      if (o.status === "cancelado" && ["pendente", "recusado"].includes(o.pagamento.status)) {
        // o cliente pagou enquanto a loja cancelava: devolve, senão o dinheiro fica retido sem ninguém saber
        o.pagamento = { ...o.pagamento, status: "estorno_pendente", pagoEm: agora() };
        await gravarPedido(q, o);
        acoes.push({ estornar: { cobrancaId: linha.asaas_cobranca_id, parcelamentoId: linha.asaas_parcelamento_id, pedidoId: id } });
        return "estorno_de_cancelado";
      }
      return `ignorado(${o.status})`;
    });
    for (const a of acoes) {
      try {
        await pagador.estornar(a.estornar);
      } catch (e) {
        console.error("[pagamento] estorno de pagamento tardio falhou", id, e.extra || e.message);
        await falhaEstorno(id);
      }
    }
    return r;
  }

  /* Cartão recusado: o pedido continua aguardando (dá para tentar de novo no mesmo pedido, §6.1 v1.6) */
  async function recusarPagamento(id) {
    return db.tx(async (q) => {
      const linha = await travarPedido(q, id);
      if (!linha || linha.status !== "aguardando_pagamento") return "ignorado";
      const o = mapPedido(linha);
      o.pagamento = { ...o.pagamento, status: "recusado" };
      await gravarPedido(q, o);
      return "recusado";
    });
  }

  async function concluirEstorno(id) {
    return db.tx(async (q) => {
      const linha = await travarPedido(q, id);
      if (!linha) return "pedido_nao_encontrado";
      const o = mapPedido(linha);
      // depois de falhar, a loja faz o estorno pelo app do Asaas e a confirmação chega por aqui
      if (!["estorno_pendente", "estorno_falhou"].includes(o.pagamento.status)) return "ignorado";
      o.pagamento = { ...o.pagamento, status: "estornado", estornadoEm: agora() };
      await gravarPedido(q, o);
      await notificar(q, "pedido_estornado", o, `Pedido nº ${o.numero} estornado`, quem(o));
      return "estornado";
    });
  }

  async function falhaEstorno(id) {
    return db.tx(async (q) => {
      const linha = await travarPedido(q, id);
      if (!linha) return "pedido_nao_encontrado";
      const o = mapPedido(linha);
      // expirado + estornado = pagamento que chegou tarde: é marcado como devolvido antes de o Asaas aceitar (§6.1)
      const tardio = o.status === "expirado" && o.pagamento.status === "estornado";
      if (o.pagamento.status !== "estorno_pendente" && !tardio) return "ignorado";
      o.pagamento = { ...o.pagamento, status: "estorno_falhou", estornadoEm: undefined };
      await gravarPedido(q, o);
      await notificar(q, "estorno_falhou", o, `Estorno do pedido nº ${o.numero} não foi feito`, `${quem(o)}. Faça o estorno pelo app do Asaas.`);
      return "estorno_falhou";
    });
  }

  /* ---------- Painel ---------- */
  /* Problema do pedido (FARLO-233): marca à parte do status, um aberto por vez. `resolucao` resolve; sem ela, abre. */
  function marcarProblema(o, { motivo, nota, resolucao }, por) {
    const aberto = !!o.problema && !o.problema.resolvidoEm;
    const em = agora();
    if (resolucao) {
      if (!aberto) throw falha(409, "problema_nao_aberto", "Este pedido não tem problema aberto.");
      o.problema = { ...o.problema, resolvidoEm: em, resolvidoPor: por, resolucao };
      o.historico.push({ evento: "problema_resolvido", em, por, motivo: o.problema.motivo, resolucao });
    } else {
      if (aberto) throw falha(409, "problema_ja_aberto", "Este pedido já tem um problema aberto.");
      o.problema = { motivo, nota, abertoEm: em, abertoPor: por, resolvidoEm: null, resolvidoPor: null, resolucao: null };
      o.historico.push({ evento: "problema_aberto", em, por, motivo, nota });
    }
  }

  async function atualizarPeloPainel(adminId, id, d) {
    let estornar = null;
    let cancelarCobranca = null;
    const o = await db.tx(async (q) => {
      const linha = await travarPedido(q, id);
      if (!linha) throw naoEncontrado("Pedido não encontrado.");
      const o = mapPedido(linha);
      const extra = {};
      if (d.rastreio !== undefined) {
        const r = String(d.rastreio || "").toUpperCase().replace(/\s/g, "");
        if (r && !/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(r)) throw validacao({ rastreio: "Formato: AA123456789BR." }, "Código de rastreio inválido.");
        o.entrega = { ...o.entrega, rastreio: r || null };
      }
      if (d.status && d.status !== o.status) {
        const de = ORDEM.indexOf(o.status);
        const para = ORDEM.indexOf(d.status);
        const avancar = para >= 0 && de >= 0 && para === de + 1;
        const cancelar = d.status === "cancelado" && !["enviado", "cancelado"].includes(o.status);
        if (!avancar && !cancelar) throw falha(409, "transicao_invalida", `Não dá para mudar de "${o.status}" para "${d.status}".`);
        if (cancelar) {
          if (RESERVADO.includes(o.status)) await devolverEstoque(q, o, "pedido cancelado");
          if (o.pagamento.status === "confirmado") {
            o.pagamento = { ...o.pagamento, status: "estorno_pendente" };
            estornar = { cobrancaId: linha.asaas_cobranca_id, parcelamentoId: linha.asaas_parcelamento_id, pedidoId: id };
          } else if (o.status === "aguardando_pagamento" && (linha.asaas_cobranca_id || linha.asaas_parcelamento_id)) {
            cancelarCobranca = { cobrancaId: linha.asaas_cobranca_id, parcelamentoId: linha.asaas_parcelamento_id, pedidoId: id };
          }
        }
        o.status = d.status;
        o.historico.push({ status: d.status, em: agora() });
        extra.pagamento_expira_em = null;
      }
      if (d.problema) {
        marcarProblema(o, d.problema, adminId);
        extra.problema = JSON.stringify(o.problema);
      }
      await gravarPedido(q, o, extra);
      return o;
    });
    if (cancelarCobranca) await pagador.cancelarCobranca(cancelarCobranca);
    if (estornar) {
      try {
        await pagador.estornar(estornar);
      } catch (e) {
        console.error("[pagamento] estorno recusado", id, e.extra || e.message);
        await falhaEstorno(id);
      }
      const { rows } = await db.query(`select ${COLS_PEDIDO} from pedidos where id = $1`, [id]);
      return mapPedido(rows[0]);
    }
    return o;
  }

  /* ---------- Rotina: expira pedidos vencidos (§6.1). Idempotente: só expira se ainda estiver aguardando. ---------- */
  async function expirarVencidos() {
    const { rows } = await db.query(
      `select id, asaas_cobranca_id, asaas_parcelamento_id from pedidos
       where status = 'aguardando_pagamento' and pagamento_expira_em < now() order by pagamento_expira_em limit 50`,
    );
    let n = 0;
    for (const r of rows) {
      if (r.asaas_cobranca_id || r.asaas_parcelamento_id) {
        await pagador.cancelarCobranca({ cobrancaId: r.asaas_cobranca_id, parcelamentoId: r.asaas_parcelamento_id, pedidoId: r.id });
      }
      const feito = await db.tx(async (q) => {
        const linha = await travarPedido(q, r.id);
        if (!linha || linha.status !== "aguardando_pagamento") return false;
        const o = mapPedido(linha);
        o.status = "expirado";
        o.pagamento = { ...o.pagamento, status: o.pagamento.status === "recusado" ? "recusado" : "expirado" };
        o.historico.push({ status: "expirado", em: agora() });
        await devolverEstoque(q, o, "pedido expirado");
        await gravarPedido(q, o, { pagamento_expira_em: null });
        await q.query("delete from simulacoes where pedido_id = $1", [o.id]);
        return true;
      });
      if (feito) n++;
    }
    return n;
  }

  /* Modo simulado: aplica os resultados agendados que já venceram */
  async function processarSimulacoes() {
    if (pagador.modo !== "simulado") return 0;
    const { rows } = await db.query("delete from simulacoes where executar_em <= now() returning pedido_id, acao");
    for (const s of rows) {
      if (s.acao === "confirmar") await confirmarPagamento(s.pedido_id);
      else if (s.acao === "recusar") await recusarPagamento(s.pedido_id);
      else if (s.acao === "estornar") await concluirEstorno(s.pedido_id);
    }
    return rows.length;
  }

  return { criar, pagar, confirmarPagamento, recusarPagamento, concluirEstorno, falhaEstorno, atualizarPeloPainel, expirarVencidos, processarSimulacoes };
}

// Regras de pedido, estoque e pagamento (contrato §6, §6.1 e §7). Toda mudança de status passa por aqui.
// Estoque: reservado ao criar o pedido; volta quando o pedido expira ou é cancelado. Cada mudança vira um movimento_estoque.
import { COLS_PEDIDO, COLS_USUARIO, pedido, pedidoDoCliente } from "./modelos.js";
import { falha, naoEncontrado, validacao, idNovo, digitos, reais, precoVigente, fretePara, cidadeForaDoCep, diasUteisAPartirDeHoje, validarCpf } from "./util.js";

const RESERVADO = ["aguardando_pagamento", "pago", "separado"];
const ORDEM = ["pago", "separado", "enviado"];
const agora = () => new Date().toISOString();
const MAX_ABERTOS = 2; // pedidos esperando pagamento por cliente: cada um segura as peças
const MAX_UNIDADES = 20; // de cada peça por pedido
const TENTATIVAS_EVENTO = 8; // o Asaas para a fila inteira com 15 erros seguidos: desiste (e avisa a loja) antes disso
const ESPERA_ASAAS = "2 hours"; // sem resposta do Asaas, quanto tempo depois do prazo o pedido ainda segura a peça
/* pagamento devolvido ou contestado direto no Asaas: por que a peça não pode sair */
const NAO_ENVIAR = {
  estornado: "O pagamento deste pedido foi devolvido ao cliente. Não envie: cancele o pedido para a peça voltar ao estoque.",
  em_disputa: "O cliente contestou este pagamento no cartão. Não envie até o Asaas dar a resposta.",
  estornado_parcial: "Parte do pagamento foi devolvida ao cliente. Combine com ele e use \"Resolver problema\" para liberar o envio.",
};
/* texto digitado: sem caracteres de controle (o Postgres recusa o \u0000) e com tamanho máximo */
const texto = (v, max = 160) => String(v ?? "").replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim().slice(0, max);
/* sempre a mesma ordem para travar as peças: dois pedidos com as mesmas peças não se cruzam (deadlock) */
const emOrdem = (itens) => [...itens].sort((a, b) => (a.produtoId < b.produtoId ? -1 : a.produtoId > b.produtoId ? 1 : String(a.corId || "") < String(b.corId || "") ? -1 : 1));
// aqui o pedido é sempre lido inteiro: gravarPedido regrava o histórico, e a visão do cliente perderia os eventos de problema
const mapPedido = (r) => pedido(r, { interno: true });

async function travarPedido(q, id) {
  const { rows } = await q.query(`select ${COLS_PEDIDO}, asaas_cobranca_id, asaas_parcelamento_id, pagamento_expira_em < now() as venceu,
    pagamento_expira_em < now() - interval '${ESPERA_ASAAS}' as venceu_muito from pedidos where id = $1 for update`, [id]);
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

// trava as cores antes dos produtos, na mesma ordem da reserva (evita deadlock)
// item de um registro desativado na junção das cores (FARLO-227): a peça volta para o produto e a cor que ficaram
async function devolverEstoque(q, o, motivo) {
  const itens = [];
  for (const i of o.itens) {
    const r = (await q.query(`select r.produto_id, r.cor_id from produto_redirecionamentos r join produtos a on a.id = r.id_antigo
      where r.id_antigo = $1 and not a.ativo`, [i.produtoId])).rows[0];
    itens.push(r ? { ...i, produtoId: r.produto_id, corId: r.cor_id } : i);
  }
  const lista = emOrdem(itens);
  const sumiu = new Set(); // peça ou cor apagada do cadastro: não tem para onde voltar sozinha
  for (const i of lista) {
    if (!i.corId) continue;
    const { rows } = await q.query("update produto_cores set estoque = estoque + $2 where id = $1 returning id", [i.corId, i.quantidade]);
    if (!rows.length) sumiu.add(i);
  }
  for (const i of lista) {
    const { rows } = await q.query("update produtos set estoque = estoque + $2, atualizado_em = now() where id = $1 returning id", [i.produtoId, i.quantidade]);
    if (!rows.length) { sumiu.add(i); continue; }
    await q.query("insert into movimentos_estoque (produto_id, ajuste, motivo, pedido_id) values ($1, $2, $3, $4)", [i.produtoId, i.quantidade, motivo, o.id]);
  }
  for (const id of new Set(lista.filter((i) => i.corId).map((i) => i.produtoId))) await totalPelasCores(q, id);
  if (sumiu.size) {
    await notificar(q, "estoque_conferir", o, `Confira o estoque: pedido nº ${o.numero}`,
      `${[...sumiu].map((i) => `${i.quantidade}x ${i.nome}${i.corNome ? ` (cor ${i.corNome})` : ""}`).join(", ")}: a peça ou a cor não existe mais no cadastro e pode não ter voltado ao estoque.`);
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
  const itens = emOrdem(o.itens);
  for (const i of itens) {
    if (!i.corId) continue;
    const { rows } = await q.query("select estoque from produto_cores where id = $1 for update", [i.corId]);
    if (novo && !rows.length) { falta.push({ produtoId: i.produtoId, corId: i.corId, disponivel: 0 }); continue; } // cor apagada (volta da junção)
    const est = rows[0]?.estoque;
    if (est != null && est < i.quantidade) falta.push({ produtoId: i.produtoId, corId: i.corId, disponivel: est });
  }
  // a lista volta na ordem do pedido (a trava é que tem ordem própria)
  const posicao = (f) => o.itens.findIndex((i) => i.produtoId === f.produtoId && (!f.corId || i.corId === f.corId));
  const semReserva = async () => { await q.query("rollback to savepoint reserva"); return falta.sort((a, b) => posicao(a) - posicao(b)); };
  if (falta.length) return semReserva();
  const saiu = []; // de onde saiu cada item: a cor com estoque próprio, senão o produto
  for (const i of itens) {
    const r = i.corId ? await q.query("update produto_cores set estoque = estoque - $2 where id = $1 and estoque is not null returning nome, estoque", [i.corId, i.quantidade]) : null;
    saiu.push({ cor: r?.rows[0], quantidade: i.quantidade });
  }
  for (const [n, i] of itens.entries()) {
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
  if (falta.length) return semReserva();
  for (const i of itens) {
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
  // deadlock (40P01): o Postgres desfaz uma das duas transações; ela roda de novo, uma vez
  async function tx(fn) {
    try { return await db.tx(fn); } catch (e) { if (e.code !== "40P01") throw e; return db.tx(fn); }
  }
  /* Uma ação de pagamento por vez em cada pedido (duas abas, clique duplo, rotina de expirar): a segunda espera a primeira.
     Em memória: a loja roda em 1 instância, e o status é sempre conferido de novo com o pedido travado no banco. */
  const filas = new Map();
  function emFila(id, fn) {
    const r = (filas.get(id) || Promise.resolve()).then(fn, fn);
    const fim = r.catch(() => {});
    filas.set(id, fim);
    fim.then(() => { if (filas.get(id) === fim) filas.delete(id); });
    return r;
  }

  /* ---------- Cobranças do pedido (tabela cobrancas) ---------- */
  const vivas = async (id) => (await db.query("select * from cobrancas where pedido_id = $1 and situacao = 'aberta' order by criada_em", [id])).rows;
  const marcar = (q, c, situacao) => q.query("update cobrancas set situacao = $2 where id = $1", [c.id, situacao]);
  const alvoDe = (c) => ({ cobrancaId: c.id, parcelamentoId: c.parcelamento_id, pedidoId: c.pedido_id });
  const ehDoPedido = (c, linha) => c.id === linha.asaas_cobranca_id || (!!c.parcelamento_id && c.parcelamento_id === linha.asaas_parcelamento_id);
  /* A cobrança de que o Asaas falou (pay do webhook) ou a atual do pedido. Uma que não está na tabela entra agora. */
  async function acharCobranca(q, linha, pay) {
    const id = pay?.id || linha.asaas_cobranca_id;
    if (!id) return null;
    const parc = pay ? pay.installment || null : linha.asaas_parcelamento_id;
    const { rows } = await q.query("select * from cobrancas where pedido_id = $1 and (id = $2 or parcelamento_id = $3) limit 1", [linha.id, id, parc]);
    if (rows[0]) return rows[0];
    const pg = linha.pagamento || {};
    const metodo = { PIX: "pix", CREDIT_CARD: "cartao" }[pay?.billingType] || pg.metodo || null;
    return (await q.query("insert into cobrancas (id, pedido_id, parcelamento_id, metodo, parcelas) values ($1, $2, $3, $4, $5) returning *",
      [id, linha.id, parc, metodo, pg.parcelas || 1])).rows[0];
  }
  /* Tira de circulação as cobranças do pedido que ainda podem ser pagas (menos `manter`). Devolve:
     "paga"  = uma delas já estava paga e foi registrada; "presa" = alguma continua valendo (em análise ou recusou o cancelamento);
     "fora"  = o Asaas não respondeu; "livre" = nenhuma pode mais ser paga. */
  async function soltarCobrancas(id, { manter = null } = {}) {
    let r = "livre";
    for (const c of await vivas(id)) {
      let s = await pagador.situacao(alvoDe(c));
      if (s?.estado === "aberta") {
        if (c.id === manter) continue;
        if (await pagador.cancelarCobranca(alvoDe(c))) s = { estado: "cancelada" };
        else s = await pagador.situacao(alvoDe(c)); // recusou: pode ter sido paga neste instante
      }
      if (s?.estado === "paga") {
        const feito = await confirmar(id, { valorCentavos: s.valorCentavos, pay: { id: c.id, installment: c.parcelamento_id } });
        if (!feito.startsWith("valor_diferente")) return "paga";
      } else if (!s) r = "fora";
      else if (s.estado === "cancelada" || s.estado === "estornada") await marcar(db, c, s.estado);
      else if (r === "livre") r = "presa";
    }
    return r;
  }

  /* ---------- Comprador ---------- */
  /* semLimite: só para os pedidos de teste do painel (dados-teste.js) */
  async function criar(usuario, d, { semLimite = false } = {}) {
    if (!Array.isArray(d.itens) || !d.itens.length) throw validacao({ itens: "O carrinho está vazio." }, "O carrinho está vazio.");
    if (d.itens.length > 50) throw validacao({ itens: "Itens demais no carrinho." });
    if (d.itens.some((i) => !i || typeof i !== "object")) throw validacao({ itens: "Item inválido no carrinho." }, "Confira o carrinho.");
    const e = {};
    for (const [k, max] of [["cep", 20], ["rua"], ["numero", 30], ["complemento"], ["bairro"], ["cidade"], ["uf", 20]]) e[k] = texto(d.entrega?.[k], max);
    const c = {};
    for (const k of ["cep", "rua", "numero", "bairro", "cidade", "uf"]) if (!e[k]) c[`entrega.${k}`] = "Campo obrigatório.";
    if (e.uf && !/^[A-Za-z]{2}$/.test(e.uf)) c["entrega.uf"] = "Use a sigla do estado (ex.: GO).";
    if (e.cep && digitos(e.cep).length !== 8) c["entrega.cep"] = "Informe os 8 números do CEP.";
    if (e.cidade && e.uf) for (const [k, msg] of Object.entries(cidadeForaDoCep(e.cep, e.cidade, e.uf))) c[`entrega.${k}`] ||= msg;
    if (Object.keys(c).length) throw validacao(c, "Confira o endereço.");
    if (d.cpf && !validarCpf(d.cpf)) throw validacao({ cpf: "CPF inválido." }, "Confira o CPF.");

    // junta itens repetidos do mesmo produto na mesma cor (cores diferentes viram itens separados)
    const qtd = new Map();
    for (const i of d.itens) {
      const id = texto(i.produtoId);
      const corId = texto(i.corId);
      const n = Math.max(1, Math.floor(Number(i.quantidade) || 1));
      const k = `${id}\u0000${corId}`;
      qtd.set(k, { id, corId, n: (qtd.get(k)?.n || 0) + n });
    }
    if ([...qtd.values()].some((x) => x.n > MAX_UNIDADES)) throw validacao({ itens: "Quantidade demais." }, `O máximo é ${MAX_UNIDADES} unidades de cada peça por pedido.`);
    const fr = await fretePara(e.cep, process.env, [...qtd.values()].reduce((s, x) => s + x.n, 0));
    const chave = texto(d.chave, 80) || null;

    return tx(async (q) => {
      // um pedido por vez por cliente: o limite de pedidos em aberto e a chave valem mesmo com dois envios juntos
      await q.query("select 1 from usuarios where id = $1 for update", [usuario.id]);
      if (chave) {
        const { rows } = await q.query(`select ${COLS_PEDIDO} from pedidos where usuario_id = $1 and chave_cliente = $2`, [usuario.id, chave]);
        if (rows[0]) return pedidoDoCliente(mapPedido(rows[0])); // a resposta da 1ª vez se perdeu: é o mesmo pedido
      }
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

      // os pedidos de teste do painel (cobrança teste_...) ficam dias em aberto e não contam
      const { rows: abertos } = semLimite ? { rows: [] } : await q.query(
        `select id, numero::text as numero from pedidos where usuario_id = $1 and status = 'aguardando_pagamento' and pagamento_expira_em > now()
         and coalesce(asaas_cobranca_id, '') not like 'teste\\_%' order by criado_em desc`, [usuario.id]);
      if (abertos.length >= MAX_ABERTOS) {
        throw falha(409, "pedidos_em_aberto", `Você já tem ${abertos.length} pedidos esperando pagamento. Pague ou cancele um deles para fazer outro.`, null, { pedido: abertos[0] });
      }
      const subtotal = itens.reduce((s, i) => s + i.quantidade * i.precoUnit, 0);
      const total = subtotal + (fr.valor || 0);
      // preço ou frete mudou desde o que a tela mostrou: a pessoa vê o valor novo antes de pagar
      if (d.totalVisto != null && Number(d.totalVisto) !== total) {
        throw falha(409, "valores_mudaram", "O valor do pedido mudou. Confira o novo total e continue.", null,
          { valores: { subtotal, frete: fr.valor, total, prazoDias: fr.prazoDias } });
      }
      if (d.cpf && d.salvarCpf === true) await guardarCpf(q, usuario.id, digitos(d.cpf));
      const id = idNovo("o_");
      const o = {
        id, status: "aguardando_pagamento",
        cliente: { id: usuario.id, nome: usuario.nome, email: usuario.email, telefone: usuario.telefone || "", nascimento: usuario.nascimento || null },
        entrega: {
          cep: digitos(e.cep), rua: e.rua, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: e.cidade, uf: e.uf.toUpperCase(),
          tipo: fr.tipo, prazo: diasUteisAPartirDeHoje(fr.prazoDias), rastreio: null,
          servico: fr.servico || null, // PAC ou SEDEX: o serviço que foi cotado (e cobrado); a loja posta por ele
        },
        itens, subtotal, frete: fr.valor, total,
        pagamento: { metodo: null, parcelas: 1, status: "pendente", pagoEm: null },
        historico: [{ status: "aguardando_pagamento", em: agora() }],
      };
      // pedido sem pagamento iniciado também expira (devolve a reserva), no mesmo prazo do cartão
      await q.query(
        `insert into pedidos (id, usuario_id, status, cliente, entrega, itens, subtotal, frete, total, pagamento, historico, pagamento_expira_em, chave_cliente)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now() + make_interval(mins => $12), $13)`,
        [id, usuario.id, o.status, JSON.stringify(o.cliente), JSON.stringify(o.entrega), JSON.stringify(itens), subtotal, o.frete, o.total,
          JSON.stringify(o.pagamento), JSON.stringify(o.historico), cfg.cartaoPrazoMin, chave],
      );
      const falta2 = await reservarEstoque(q, o, "reserva do pedido", { novo: true });
      if (falta2.length) throw falha(409, "estoque_insuficiente", "Alguns itens não têm estoque suficiente.", null, { itens: falta2 });
      const { rows } = await q.query(`select ${COLS_PEDIDO} from pedidos where id = $1`, [id]);
      return pedidoDoCliente(mapPedido(rows[0]));
    });
  }

  /* CPF novo na conta: cliente novo no Asaas (como no PATCH /conta) */
  const guardarCpf = (q, usuarioId, cpf) => q.query(
    "update usuarios set cpf = $2, asaas_cliente_id = case when cpf is distinct from $2 then null else asaas_cliente_id end where id = $1", [usuarioId, cpf]);

  const pagar = (usuario, id, d) => emFila(id, () => cobrar(usuario, id, d || {}));
  async function cobrar(usuario, id, d) {
    const metodo = d.metodo;
    if (metodo !== "pix" && metodo !== "cartao") throw validacao({ metodo: "Escolha Pix ou cartão." }, "Escolha Pix ou cartão.");
    const parcelas = metodo === "cartao" ? Math.min(cfg.parcelasMax, Math.max(1, Math.floor(Number(d.parcelas) || 1))) : 1;
    if (d.cpf && !validarCpf(d.cpf)) throw validacao({ cpf: "CPF inválido." }, "Confira o CPF.");

    const { rows } = await db.query(`select ${COLS_PEDIDO}, asaas_cobranca_id, pagamento_expira_em from pedidos where id = $1 and usuario_id = $2`, [id, usuario.id]);
    const atual = rows[0];
    if (!atual) throw naoEncontrado("Pedido não encontrado.");
    if (atual.status !== "aguardando_pagamento") throw falha(409, "transicao_invalida", "Este pedido não está aguardando pagamento.");
    const o = mapPedido(atual);

    // cada cobrança nova renova o prazo, mas só até um total contado da criação do pedido (senão uma pessoa segura a peça para sempre)
    const prazoAtual = new Date(atual.pagamento_expira_em || 0).getTime();
    const limite = Math.max(Date.parse(o.criadoEm) + cfg.pedidoPrazoMaxMin * 60000, prazoAtual);
    if (limite < Date.now()) {
      await expirar(id);
      throw falha(409, "transicao_invalida", "O tempo para pagar este pedido acabou.");
    }
    const expiraEm = new Date(Math.min(limite, Date.now() + (metodo === "pix" ? cfg.pixPrazoMin : cfg.cartaoPrazoMin) * 60000)).toISOString();

    // a mesma cobrança, ainda valendo (página recarregada, outra aba): volta a mesma, em vez de criar outra
    const abertas = await vivas(id);
    const igual = o.pagamento.status === "pendente" && prazoAtual > Date.now() + 60000 &&
      abertas.find((c) => c.id === atual.asaas_cobranca_id && c.metodo === metodo && c.parcelas === parcelas && (metodo === "pix" || c.url));
    // as outras (Pix antigo, cartão abandonado) saem antes: só uma cobrança do pedido pode ser paga
    const solto = await soltarCobrancas(id, { manter: igual?.id });
    if (solto === "paga") throw falha(409, "transicao_invalida", "Este pedido já foi pago.");
    if (solto === "presa") throw falha(409, "pagamento_em_analise", "O pagamento anterior ainda está em análise. Espere alguns minutos e tente de novo.");
    if (solto === "fora") throw falha(502, "erro_interno", "Não conseguimos falar com o sistema de pagamento. Tente de novo em instantes.");
    if (igual) {
      const pix = metodo === "pix" && { ...(await pagador.pixAtual({ ...alvoDe(igual), pedido: o })), expiraEm: new Date(prazoAtual).toISOString() };
      return { pedido: pedidoDoCliente(o), ...(pix ? { pix } : { redirecionarPara: igual.url }) };
    }

    if (d.cpf && d.salvarCpf === true) await guardarCpf(db, usuario.id, digitos(d.cpf));
    const { rows: us } = await db.query(`select ${COLS_USUARIO}, asaas_cliente_id from usuarios where id = $1`, [usuario.id]);
    const u = us[0];
    if (d.cpf && digitos(d.cpf) !== u.cpf) u.cpfAvulso = digitos(d.cpf); // não quis salvar: serve só para esta cobrança

    const nova = metodo === "pix"
      ? await pagador.cobrarPix({ pedido: o, usuario: u, expiraEm })
      : await pagador.cobrarCartao({ pedido: o, usuario: u, parcelas });
    await db.query("insert into cobrancas (id, pedido_id, parcelamento_id, metodo, parcelas, url) values ($1, $2, $3, $4, $5, $6)",
      [nova.cobrancaId, id, nova.parcelamentoId || null, metodo, parcelas, nova.url || null]);

    const final = await tx(async (q) => {
      const r = await travarPedido(q, id);
      if (!r || r.status !== "aguardando_pagamento") return null;
      const p = mapPedido(r);
      p.pagamento = { ...p.pagamento, metodo, parcelas, status: "pendente", pagoEm: null };
      await gravarPedido(q, p, { asaas_cobranca_id: nova.cobrancaId, asaas_parcelamento_id: nova.parcelamentoId || null, pagamento_expira_em: expiraEm });
      return p;
    });
    if (!final) {
      await soltarCobrancas(id); // o pedido mudou enquanto a cobrança nascia: ela não pode ficar solta no Asaas
      throw falha(409, "transicao_invalida", "Este pedido não está aguardando pagamento.");
    }
    return { pedido: pedidoDoCliente(final), ...(metodo === "pix" ? { pix: nova.pix } : { redirecionarPara: nova.url }) };
  }

  /* O cliente desiste de um pedido que ainda não pagou: as peças voltam na hora e a cobrança deixa de valer. */
  const cancelarPeloCliente = (usuario, id) => emFila(id, async () => {
    const { rows } = await db.query("select status from pedidos where id = $1 and usuario_id = $2", [id, usuario.id]);
    if (!rows[0]) throw naoEncontrado("Pedido não encontrado.");
    // sem resposta do Asaas cancela assim mesmo: se a pessoa pagar depois, o dinheiro volta sozinho (confirmar)
    const paga = rows[0].status === "aguardando_pagamento" && (await soltarCobrancas(id)) === "paga";
    return tx(async (q) => {
      const o = mapPedido(await travarPedido(q, id));
      if (paga || o.status !== "aguardando_pagamento") {
        throw falha(409, "transicao_invalida", ORDEM.includes(o.status) ? "Este pedido já foi pago. Para cancelar, fale com a loja." : "Este pedido não está mais aguardando pagamento.");
      }
      o.status = "cancelado";
      o.historico.push({ status: "cancelado", em: agora() });
      await devolverEstoque(q, o, "pedido cancelado pelo cliente");
      await gravarPedido(q, o, { pagamento_expira_em: null });
      await q.query("delete from simulacoes where pedido_id = $1", [id]);
      return pedidoDoCliente(o);
    });
  });

  /* ---------- Confirmações (webhook do Asaas, consulta da cobrança ou simulação) ---------- */
  const confirmarPagamento = (id, op) => emFila(id, () => confirmar(id, op));
  /* pay = a cobrança paga, como o Asaas manda ({ id, installment, billingType }); sem ela (simulado), vale a atual do pedido. */
  async function confirmar(id, { valorCentavos = null, pay = null } = {}) {
    const { r, soltar, devolver, extra } = await tx(async (q) => {
      const linha = await travarPedido(q, id);
      if (!linha) return { r: "pedido_nao_encontrado" };
      const o = mapPedido(linha);
      const c = await acharCobranca(q, linha, pay);
      const st = o.pagamento.status;
      const alvo = c || { id: null, parcelamento_id: null, pedido_id: id };
      if (c?.situacao === "devolver") return { r: "devolucao_repetida", devolver: c, extra: !ehDoPedido(c, linha) }; // parou no meio da outra vez
      if (st === "em_disputa" && c?.situacao === "paga") {
        // a contestação acabou a favor da loja: o Asaas confirma o pagamento de novo
        o.pagamento = { ...o.pagamento, status: o.status === "cancelado" ? "estorno_pendente" : "confirmado" };
        await gravarPedido(q, o);
        await notificar(q, "disputa_encerrada", o, `Pedido nº ${o.numero}: contestação encerrada`, `${quem(o)}. O pagamento continua valendo.`);
        if (o.status !== "cancelado") return { r: "disputa_encerrada" };
        await marcar(q, c, "devolver");
        return { r: "disputa_encerrada", devolver: c };
      }
      // um aviso por parcela e o RECEIVED depois do CONFIRMED não mudam nada
      if (c && ["paga", "estornada", "estorno_falhou"].includes(c.situacao)) return { r: `ignorado(${o.status})` };
      if (valorCentavos != null && !c?.parcelamento_id && valorCentavos !== o.total) {
        if (c && c.situacao !== "valor_diferente") {
          await marcar(q, c, "valor_diferente");
          await notificar(q, "pagamento_conferir", o, `Pagamento do pedido nº ${o.numero} com valor diferente`,
            `${quem(o)}. O Asaas recebeu ${reais(valorCentavos)}. O pedido não foi marcado como pago: confira no app do Asaas.`);
        }
        return { r: `valor_diferente(${valorCentavos}≠${o.total})` };
      }
      // daqui em diante, a cobrança do pedido é a que foi paga de verdade (é nela que um estorno vai)
      const gravar = async (pagamento, situacao) => {
        o.pagamento = { ...o.pagamento, ...(c?.metodo ? { metodo: c.metodo, parcelas: c.parcelas } : {}), pagoEm: agora(), ...pagamento };
        await gravarPedido(q, o, { pagamento_expira_em: null, ...(c ? { asaas_cobranca_id: c.id, asaas_parcelamento_id: c.parcelamento_id } : {}) });
        if (c) await marcar(q, c, situacao);
      };
      const pago = async (r) => {
        o.status = "pago";
        o.historico.push({ status: "pago", em: agora() });
        await gravar({ status: "confirmado" }, "paga");
        await notificar(q, "pedido_pago", o, `Pedido nº ${o.numero} pago`, quem(o));
        return { r, soltar: true };
      };
      if (o.status === "aguardando_pagamento") return pago("pago");
      const jaPago = !["pendente", "recusado", "expirado"].includes(st);
      if (o.status === "expirado" && !jaPago) {
        // pagou segundos antes de expirar (§6.1): tenta reservar de novo; sem estoque, estorna
        const falta = await reservarEstoque(q, o, "reserva de pedido pago depois de expirar");
        if (!falta.length) return pago("pago_depois_de_expirar");
        await gravar({ status: "estornado", estornadoEm: agora() }, "devolver");
        await notificar(q, "pagamento_estornado", o, `Pagamento do pedido nº ${o.numero} devolvido`,
          `${quem(o)}. O pagamento chegou depois do prazo e a peça já não tinha estoque. Avise o cliente.`);
        return { r: "estornado_sem_estoque", devolver: alvo, soltar: true };
      }
      if (o.status === "cancelado" && !jaPago) {
        // o cliente pagou enquanto o pedido era cancelado: devolve, senão o dinheiro fica retido sem ninguém saber
        await gravar({ status: "estorno_pendente" }, "devolver");
        return { r: "estorno_de_cancelado", devolver: alvo, soltar: true };
      }
      // outra cobrança do mesmo pedido, que já estava pago: o cliente pagou duas vezes
      if (!c || ehDoPedido(c, linha)) {
        if (c) await marcar(q, c, "paga");
        return { r: `ignorado(${o.status})` };
      }
      await marcar(q, c, "devolver");
      return { r: "pagamento_em_dobro", devolver: c, extra: true };
    });
    if (devolver) await devolverPagamento(id, devolver, extra);
    if (soltar) await soltarCobrancas(id); // as outras cobranças do pedido não podem mais ser pagas
    return r;
  }

  /* Pede ao Asaas a devolução de uma cobrança que não pode ficar com a loja. extra = pagamento em dobro: o pedido não muda. */
  async function devolverPagamento(id, c, extra) {
    let ok = true;
    try {
      await pagador.estornar(alvoDe(c));
    } catch (e) {
      ok = false;
      console.error("[pagamento] a devolução falhou", id, c.id, e.extra || e.message);
    }
    if (!extra) {
      if (ok) await marcar(db, c, "estornada");
      else await falhou(id);
      return;
    }
    await tx(async (q) => {
      const o = mapPedido(await travarPedido(q, id));
      await marcar(q, c, ok ? "estornada" : "estorno_falhou");
      await notificar(q, ok ? "pagamento_em_dobro" : "estorno_falhou", o, `Pedido nº ${o.numero} foi pago duas vezes`,
        ok ? `${quem(o)}. O segundo pagamento foi devolvido ao cliente. O pedido continua valendo.`
          : `${quem(o)}. A devolução do segundo pagamento não foi feita: devolva pelo app do Asaas (cobrança ${c.id}). O pedido continua valendo.`);
    });
  }

  /* Cartão recusado: o pedido continua aguardando (dá para tentar de novo no mesmo pedido, §6.1 v1.6) */
  const recusarPagamento = (id) => emFila(id, () => tx(async (q) => {
    const linha = await travarPedido(q, id);
    if (!linha || linha.status !== "aguardando_pagamento") return "ignorado";
    const o = mapPedido(linha);
    o.pagamento = { ...o.pagamento, status: "recusado" };
    await gravarPedido(q, o);
    return "recusado";
  }));

  /* Estorno confirmado: o que a loja pediu pelo painel, o de um pagamento em dobro ou um feito direto no app do Asaas.
     parcial = só uma parte voltou para o cliente. */
  const concluirEstorno = (id, { pay = null, parcial = false } = {}) => emFila(id, () => tx(async (q) => {
    const linha = await travarPedido(q, id);
    if (!linha) return "pedido_nao_encontrado";
    const o = mapPedido(linha);
    const c = await acharCobranca(q, linha, pay);
    if (c && !ehDoPedido(c, linha)) { await marcar(q, c, "estornada"); return "estorno_de_outra_cobranca"; }
    const st = o.pagamento.status;
    // depois de falhar, a loja faz o estorno pelo app do Asaas e a confirmação chega por aqui
    if (["estorno_pendente", "estorno_falhou"].includes(st)) {
      if (parcial) return "ignorado";
      o.pagamento = { ...o.pagamento, status: "estornado", estornadoEm: agora() };
      await gravarPedido(q, o);
      if (c) await marcar(q, c, "estornada");
      await notificar(q, "pedido_estornado", o, `Pedido nº ${o.numero} estornado`, quem(o));
      return "estornado";
    }
    if (!["confirmado", "estornado_parcial", "em_disputa"].includes(st)) return "ignorado";
    // feito direto no Asaas. No parcelado, o Asaas avisa parcela por parcela: só é total quando voltaram todas
    if (!parcial && c?.parcelamento_id) {
      const { rows } = await q.query(`select count(distinct payload->'payment'->>'id')::int as n from webhook_eventos
        where evento = 'PAYMENT_REFUNDED' and payload->'payment'->>'installment' = $1`, [c.parcelamento_id]);
      parcial = rows[0].n < c.parcelas;
    }
    if (parcial && st === "estornado_parcial") return "ignorado";
    o.pagamento = { ...o.pagamento, status: parcial ? "estornado_parcial" : "estornado", estornadoEm: agora() };
    const extra = {};
    if (parcial && !(o.problema && !o.problema.resolvidoEm)) {
      marcarProblema(o, { motivo: "outro", nota: "Parte do pagamento foi devolvida pelo Asaas." }, null);
      extra.problema = JSON.stringify(o.problema);
    }
    await gravarPedido(q, o, extra);
    if (c && !parcial) await marcar(q, c, "estornada");
    await notificar(q, "pedido_estornado", o, `Pedido nº ${o.numero}: ${parcial ? "estorno parcial" : "estorno"} feito no Asaas`,
      `${quem(o)}. ${o.status === "enviado" ? "O pedido já tinha sido enviado." : NAO_ENVIAR[o.pagamento.status]}`);
    return parcial ? "estornado_parcial" : "estornado_no_asaas";
  }));

  /* O cliente contestou a compra no cartão (chargeback): o dinheiro está bloqueado e a peça não pode sair. */
  const contestar = (id, { pay }) => emFila(id, () => tx(async (q) => {
    const linha = await travarPedido(q, id);
    const o = mapPedido(linha);
    const c = await acharCobranca(q, linha, pay);
    if ((c && !ehDoPedido(c, linha)) || !["confirmado", "estornado_parcial"].includes(o.pagamento.status)) return "ignorado";
    o.pagamento = { ...o.pagamento, status: "em_disputa" };
    await gravarPedido(q, o);
    await notificar(q, "pagamento_contestado", o, `Pagamento do pedido nº ${o.numero} contestado`,
      `${quem(o)}. ${o.status === "enviado" ? "O pedido já tinha sido enviado: responda a contestação no app do Asaas." : NAO_ENVIAR.em_disputa}`);
    return "em_disputa";
  }));

  const falhaEstorno = (id, op) => emFila(id, () => falhou(id, op));
  async function falhou(id, { pay = null } = {}) {
    return tx(async (q) => {
      const linha = await travarPedido(q, id);
      if (!linha) return "pedido_nao_encontrado";
      const o = mapPedido(linha);
      const c = await acharCobranca(q, linha, pay);
      if (c && !ehDoPedido(c, linha)) {
        if (!["devolver", "estornada"].includes(c.situacao)) return "ignorado";
        await marcar(q, c, "estorno_falhou");
        await notificar(q, "estorno_falhou", o, `Pedido nº ${o.numero} foi pago duas vezes`,
          `${quem(o)}. A devolução do segundo pagamento não foi feita: devolva pelo app do Asaas (cobrança ${c.id}). O pedido continua valendo.`);
        return "estorno_falhou";
      }
      // expirado + estornado = pagamento que chegou tarde: é marcado como devolvido antes de o Asaas aceitar (§6.1)
      const tardio = o.status === "expirado" && o.pagamento.status === "estornado";
      if (o.pagamento.status !== "estorno_pendente" && !tardio) return "ignorado";
      o.pagamento = { ...o.pagamento, status: "estorno_falhou", estornadoEm: undefined };
      await gravarPedido(q, o);
      if (c) await marcar(q, c, "estorno_falhou");
      await notificar(q, "estorno_falhou", o, `Estorno do pedido nº ${o.numero} não foi feito`, `${quem(o)}. Faça o estorno pelo app do Asaas.`);
      return "estorno_falhou";
    });
  }

  /* ---------- Eventos do Asaas (webhook, §6) ---------- */
  /* Aplica o evento no pedido e devolve o que aconteceu (vai para o log). */
  async function aplicarEvento(ev) {
    const pay = ev.payment || {};
    const { rows } = pay.externalReference
      ? await db.query("select id, asaas_cobranca_id, asaas_parcelamento_id from pedidos where id = $1", [String(pay.externalReference)])
      : { rows: [] };
    const p = rows[0];
    if (!p) return "pedido_nao_encontrado";
    switch (ev.event) {
      case "PAYMENT_CONFIRMED":
      case "PAYMENT_RECEIVED":
        return confirmarPagamento(p.id, { pay, valorCentavos: pay.installment ? null : Math.round(Number(pay.value) * 100) });
      case "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED":
      case "PAYMENT_REPROVED_BY_RISK_ANALYSIS":
        return ehDoPedido({ id: pay.id, parcelamento_id: pay.installment }, p) ? recusarPagamento(p.id) : "cobranca_antiga";
      case "PAYMENT_REFUNDED": return concluirEstorno(p.id, { pay });
      case "PAYMENT_PARTIALLY_REFUNDED": return concluirEstorno(p.id, { pay, parcial: true });
      case "PAYMENT_REFUND_DENIED": return falhaEstorno(p.id, { pay });
      case "PAYMENT_CHARGEBACK_REQUESTED":
      case "PAYMENT_CHARGEBACK_DISPUTE":
      case "PAYMENT_AWAITING_CHARGEBACK_REVERSAL": return contestar(p.id, { pay });
      default: return "ignorado";
    }
  }

  /* Só conta como processado o que deu certo. Com erro, o evento fica para o Asaas reenviar e para a rotina de 1 min
     (reprocessarEventos); depois de TENTATIVAS_EVENTO, avisa a loja e para. */
  async function processarEvento(id, ev) {
    try {
      const resultado = await aplicarEvento(ev);
      await db.query("update webhook_eventos set processado_em = now(), erro = $2 where id = $1", [id, resultado.startsWith("valor_diferente") ? resultado : null]);
      return { ok: true, resultado };
    } catch (e) {
      console.error("[asaas] evento não processado", id, ev.event, e.extra || e.message);
      const { rows } = await db.query("update webhook_eventos set erro = $2, tentativas = tentativas + 1 where id = $1 returning tentativas", [id, String(e.message).slice(0, 500)]);
      const desistiu = rows[0]?.tentativas >= TENTATIVAS_EVENTO;
      if (rows[0]?.tentativas === TENTATIVAS_EVENTO) {
        await db.query(`insert into notificacoes (id, tipo, titulo, texto, pedido_id)
          select $1, 'pagamento_conferir', $2, $3, (select id from pedidos where id = $4)`,
        [idNovo("n_"), "Confira um pagamento no Asaas", `Um aviso do Asaas (${ev.event}, cobrança ${ev.payment?.id || "?"}) não pôde ser registrado. Confira o pedido no app do Asaas.`, String(ev.payment?.externalReference || "")]);
      }
      return { ok: desistiu, resultado: "erro" };
    }
  }

  /* Guarda o evento e aplica. { ok: false } = responder com erro, para o Asaas mandar de novo. */
  async function receberEvento(ev) {
    const pay = ev.payment || {};
    const id = String(ev.id || `${ev.event}:${pay.id}:${pay.status}`);
    await db.query("insert into webhook_eventos (id, evento, payload) values ($1, $2, $3) on conflict (id) do nothing", [id, String(ev.event || ""), JSON.stringify(ev)]);
    const { rows } = await db.query("select processado_em, tentativas from webhook_eventos where id = $1", [id]);
    if (rows[0].processado_em || rows[0].tentativas >= TENTATIVAS_EVENTO) return { ok: true, repetido: true, resultado: "repetido" };
    return processarEvento(id, ev);
  }

  /* Rotina de 1 min: eventos que chegaram e não foram aplicados (erro, ou o servidor caiu no meio). */
  async function reprocessarEventos() {
    const { rows } = await db.query(
      `select id, payload from webhook_eventos where processado_em is null and tentativas < $1 and recebido_em < now() - interval '1 minute'
       order by recebido_em limit 50`, [TENTATIVAS_EVENTO]);
    for (const r of rows) await processarEvento(r.id, typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload);
    return rows.length;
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

  const atualizarPeloPainel = (adminId, id, d) => emFila(id, () => mudarPeloPainel(adminId, id, d));
  async function mudarPeloPainel(adminId, id, d) {
    const { o, estornar, soltar } = await tx(async (q) => {
      let estornar = null;
      let soltar = false;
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
        const cancelar = d.status === "cancelado" && !["enviado", "cancelado", "expirado"].includes(o.status);
        if (d.status === "cancelado" && o.status === "expirado") throw falha(409, "transicao_invalida", "Este pedido já expirou e as peças já voltaram ao estoque.");
        if (!avancar && !cancelar) throw falha(409, "transicao_invalida", `Não dá para mudar de "${o.status}" para "${d.status}".`);
        // no estorno parcial, o envio volta a valer depois que a loja resolve o problema que o estorno abriu
        const pg = o.pagamento, liberado = pg.status === "estornado_parcial" && o.problema?.resolvidoEm > pg.estornadoEm;
        if (avancar && NAO_ENVIAR[pg.status] && !liberado) throw falha(409, "pagamento_devolvido", NAO_ENVIAR[pg.status]);
        if (cancelar) {
          if (RESERVADO.includes(o.status)) await devolverEstoque(q, o, "pedido cancelado");
          if (["confirmado", "estornado_parcial"].includes(o.pagamento.status)) {
            o.pagamento = { ...o.pagamento, status: "estorno_pendente" };
            estornar = { cobrancaId: linha.asaas_cobranca_id, parcelamentoId: linha.asaas_parcelamento_id, pedidoId: id };
          } else if (o.status === "aguardando_pagamento") soltar = true;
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
      return { o, estornar, soltar };
    });
    if (soltar) await soltarCobrancas(id); // se já estava paga, devolve o dinheiro (confirmar)
    if (estornar) {
      try {
        await pagador.estornar(estornar);
      } catch (e) {
        console.error("[pagamento] estorno recusado", id, e.extra || e.message);
        await falhou(id);
      }
    }
    if (estornar || soltar) {
      const { rows } = await db.query(`select ${COLS_PEDIDO} from pedidos where id = $1`, [id]);
      return mapPedido(rows[0]);
    }
    return o;
  }

  /* ---------- Rotina: expira pedidos vencidos (§6.1). Idempotente: só expira se ainda estiver aguardando e vencido. ---------- */
  /* Antes de devolver a peça, pergunta ao Asaas se a cobrança foi paga (o aviso pode ter se perdido). Sem resposta, ou com o
     cartão em análise, espera a próxima volta, até ESPERA_ASAAS. Devolve "expirou", "fora" (Asaas sem resposta) ou "nao". */
  async function expirar(id, { fora = false } = {}) {
    const { rows } = await db.query(`select pagamento_expira_em < now() - interval '${ESPERA_ASAAS}' as muito from pedidos
      where id = $1 and status = 'aguardando_pagamento' and pagamento_expira_em < now()`, [id]);
    if (!rows[0]) return "nao";
    const solto = !fora ? await soltarCobrancas(id) : (await vivas(id)).length ? "fora" : "livre";
    if (solto === "paga") return "nao";
    if (solto !== "livre" && !rows[0].muito) return solto === "fora" ? "fora" : "nao";
    return tx(async (q) => {
      const linha = await travarPedido(q, id);
      if (!linha || linha.status !== "aguardando_pagamento" || !linha.venceu) return "nao";
      const o = mapPedido(linha);
      o.status = "expirado";
      o.pagamento = { ...o.pagamento, status: o.pagamento.status === "recusado" ? "recusado" : "expirado" };
      o.historico.push({ status: "expirado", em: agora() });
      await devolverEstoque(q, o, "pedido expirado");
      await gravarPedido(q, o, { pagamento_expira_em: null });
      await q.query("delete from simulacoes where pedido_id = $1", [o.id]);
      return "expirou";
    });
  }
  async function expirarVencidos() {
    const { rows } = await db.query(
      "select id from pedidos where status = 'aguardando_pagamento' and pagamento_expira_em < now() order by pagamento_expira_em limit 50");
    let n = 0;
    let fora = false; // Asaas sem resposta: não espera o tempo limite de novo a cada pedido
    for (const { id } of rows) {
      try {
        const r = await emFila(id, () => expirar(id, { fora }));
        if (r === "expirou") n++;
        if (r === "fora") fora = true;
      } catch (e) {
        console.error("[expirar] pedido", id, e.message); // um pedido com erro não impede os outros
      }
    }
    // cobrança que não pôde ser cancelada na hora e ficou valendo em pedido que não espera mais pagamento
    if (pagador.modo === "asaas" && !fora) {
      const soltas = await db.query(`select distinct c.pedido_id as id from cobrancas c join pedidos p on p.id = c.pedido_id
        where c.situacao = 'aberta' and p.status <> 'aguardando_pagamento' and c.criada_em > now() - interval '7 days' limit 20`);
      for (const { id } of soltas.rows) await emFila(id, () => soltarCobrancas(id)).catch((e) => console.error("[cobranças]", id, e.message));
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

  return {
    criar, pagar, cancelarPeloCliente, confirmarPagamento, recusarPagamento, concluirEstorno, falhaEstorno, atualizarPeloPainel,
    expirarVencidos, processarSimulacoes, receberEvento, reprocessarEventos,
  };
}

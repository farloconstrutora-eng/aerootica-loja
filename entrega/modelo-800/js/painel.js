/* Aero Ótica — painel da loja (etapa 6, FARLO-55). Spec: .site-build/spec-entrega.md §3 (Painel). Contrato: docs/contrato-api.md §7.
   Tudo pelo AeroAPI.admin (assets/js/api.js); nenhum dado de negócio fora dele. Textos: .site-build/copy/textos-entrega.md §3.
   - Porta de entrada: verificando → sem login (401) / sem permissão (403) / erro de rede. Sessão que cai no meio do uso → "Sua sessão acabou".
   - Abas: Entregas e Histórico (demo v5, agrupados por prazo e por dia da compra), Produtos (js/produtos.js), Clientes (js/clientes.js)
     e Notificações (número de não lidas na aba e no título, consulta a cada 30 s).
   - Ciclo do pedido: pago → separado → enviado (o servidor só deixa avançar). Cancelar antes de enviado. Rastreio obrigatório para enviar
     pelo correio. Não existe "entregue". */
(function () {
  "use strict";
  var A = window.AERO, API = window.AeroAPI;
  if (!A || !API) return;

  var TITULO = "Painel | Aero Ótica";
  var REDE = "Sem conexão. Confira a internet e tente de novo.";   /* textos do painel compacto: Nami, FARLO-243 */
  var URL_RASTREIO = "https://rastreamento.correios.com.br/app/index.php?objeto=";
  var STATUS_TXT = { aguardando_pagamento: "Aguardando pagamento", pago: "Pago", separado: "Separado", enviado: "Enviado",
    cancelado: "Cancelado", pagamento_recusado: "Pagamento recusado", expirado: "Expirado" };
  var ENTREGA = ["pago", "separado", "enviado"];   /* o que entra na aba Entregas e nos números do topo */
  /* Entregas (FARLO-88): o dia já está nas colunas do quadro; o filtro só escolhe o que entra nele */
  var SITUACOES = [
    { id: "aberto", nome: "A enviar" },
    { id: "pago", nome: "Pago" },
    { id: "separado", nome: "Separado" },
    { id: "enviado", nome: "Enviados" },
    { id: "problema", nome: "Com problema" },
    { id: "", nome: "Todos" }
  ];
  /* Problema do pedido (FARLO-233): marca da loja por cima do status, um aberto por vez. O cliente não vê. */
  var MOTIVOS = { atraso: "Atrasou", nao_chegou: "Não chegou", pedido_errado: "Pedido errado", defeito: "Veio com defeito", outro: "Outro" };
  var MOTIVO_SELO = { defeito: "Defeito" };   /* no selo cabe menos; na lista do formulário fica o nome inteiro */
  var VISTAS = [{ id: "quadro", nome: "Quadro" }, { id: "lista", nome: "Lista" }];
  var SEM_CURTA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  var ST_ENTREGAS = ["pago", "separado", "enviado"];
  var ST_HISTORICO = ["aguardando_pagamento", "pago", "separado", "enviado", "cancelado", "pagamento_recusado", "expirado"];
  var ABAS = ["inicio", "historico", "produtos", "clientes", "notificacoes"];
  var POLL = 30000;
  /* Histórico (FARLO-88): período da compra em chips ("Personalizado" abre De/Até), ordem pelo cabeçalho, 50 por vez */
  var LIM = 50;
  var PERIODOS = [{ id: "", nome: "Tudo" }, { id: "hoje", nome: "Hoje" }, { id: "7", nome: "7 dias" }, { id: "30", nome: "30 dias" }, { id: "mes", nome: "Este mês" }, { id: "custom", nome: "Escolher datas" }];
  /* chips de status do Histórico: nome curto (no selo do pedido fica o nome inteiro) */
  var ST_CURTO = { aguardando_pagamento: "Aguardando", pagamento_recusado: "Recusado" };
  var ORDENS = { data: "Data", cliente: "Cliente", total: "Total", status: "Status" };
  var ST_ORDEM = { aguardando_pagamento: 0, pago: 1, separado: 2, enviado: 3, pagamento_recusado: 4, expirado: 5, cancelado: 6 };

  var aba = "inicio";
  var vista = lerVista();
  var buscaTimer = null;
  var F = { inicio: filtroInicial("inicio"), historico: filtroInicial("historico") };
  var P = { estado: "inicio", lista: [] };            /* pedidos */
  var N = { estado: "inicio", lista: [], soNaoLidas: false, naoLidas: 0 };   /* notificações */
  var aberto = null;                                  /* pedido aberto no modal */
  var vezPedido = 0;                                  /* só a resposta do último pedido clicado desenha o modal */
  var tituloTela = "";                                /* título da aba do navegador enquanto a tela do produto está aberta */
  var NAO_ATUALIZOU = "Não deu para atualizar a lista. ";
  var usuario = null, timer = null, fechado = true;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return A.esc(s == null ? "" : s); }
  function money(c) { return API.centavos(c || 0); }
  function msg(e) { return (e && e.mensagem) || REDE; }
  function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function sem(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function lerVista() { try { return localStorage.getItem("aero-painel-vista") === "lista" ? "lista" : "quadro"; } catch (e) { return "quadro"; } }

  /* ---------- busca (FARLO-88): nome do cliente, nº, telefone, produto e rastreio, sem acento e sem maiúscula ---------- */
  function buscaDe(txt) {
    var t = String(txt || "").trim(), d = /^\+?[\d\s().-]+$/.test(t) ? A.digits(t) : "";
    /* d = telefone, só quando o texto tem cara de telefone; o +55 sai (o telefone é guardado sem ele) */
    if (t.indexOf("+55") === 0 || /^55\d{10,11}$/.test(d)) d = d.slice(2);
    return { txt: t, q: sem(t), d: d };
  }
  function bate(o, b) {
    if (!b.q) return true;
    var alvo = sem([o.cliente.nome, o.numero, itensTxt(o), o.entrega && o.entrega.rastreio].join(" \u0001 "));
    if (alvo.indexOf(b.q) >= 0) return true;
    return b.d.length >= 3 && A.digits(o.cliente.telefone).indexOf(b.d) >= 0;
  }
  /* destaca o trecho achado: compara sem acento, mas devolve o texto original */
  function hl(txt, b) {
    txt = String(txt == null ? "" : txt);
    if (!b || !b.q) return esc(txt);
    var norm = "", mapa = [];
    for (var i = 0; i < txt.length; i++) { var c = sem(txt[i]); for (var j = 0; j < c.length; j++) { norm += c[j]; mapa.push(i); } }
    var ini = norm.indexOf(b.q), fim;
    if (ini >= 0) fim = mapa[ini + b.q.length - 1] + 1;
    else if (b.d.length >= 3) {
      var dig = "", dm = [];
      for (var k = 0; k < txt.length; k++) if (/\d/.test(txt[k])) { dig += txt[k]; dm.push(k); }
      var di = dig.indexOf(b.d);
      if (di < 0) return esc(txt);
      ini = dm[di]; fim = dm[di + b.d.length - 1] + 1;
      return esc(txt.slice(0, ini)) + "<mark>" + esc(txt.slice(ini, fim)) + "</mark>" + esc(txt.slice(fim));
    } else return esc(txt);
    ini = mapa[ini];
    return esc(txt.slice(0, ini)) + "<mark>" + esc(txt.slice(ini, fim)) + "</mark>" + esc(txt.slice(fim));
  }
  /* o que achou a busca e não aparece no card (telefone, rastreio) vira uma linha extra */
  function extraBusca(o, b) {
    if (!b.q) return "";
    var vis = sem([o.cliente.nome, o.numero, itensTxt(o)].join(" "));
    if (vis.indexOf(b.q) >= 0) return "";
    if (o.entrega && o.entrega.rastreio && sem(o.entrega.rastreio).indexOf(b.q) >= 0) return "Rastreio " + hl(o.entrega.rastreio, b);
    if (b.d.length >= 3) return "Tel. " + hl(telTxt(o.cliente.telefone), b);
    return "";
  }

  /* ---------- porta de entrada ---------- */
  function gate(tipo, extra) {
    fechado = true;
    pararPoll();
    $$(".drawer, .modal").forEach(function (m) { m.hidden = true; });
    document.body.classList.remove("is-locked");
    $("[data-dash]").hidden = true;
    $("[data-logout]").hidden = true;
    $("[data-gate]").hidden = false;
    tituloTela = ""; document.title = TITULO;
    var t = $("[data-gate-title]"), x = $("[data-gate-txt]"), b = $("[data-gate-acts]");
    var entrar = '<a class="btn btn--block" href="entrar.html?volta=painel.html">';
    var C = {
      verificando: ["", "Verificando o seu acesso…", ""],
      semlogin: ["Entre para abrir o painel", "Entre com a conta da loja para ver pedidos, produtos e clientes.", entrar + "Entrar</a>"],
      semacesso: ["Esta conta não tem acesso ao painel", "O painel é só para a conta da loja. Você está logado com " + esc(extra || "outra conta") + ".",
        '<a class="btn btn--block" href="index.html">Voltar para a loja</a><button class="btn btn--block btn--light" type="button" data-gate-sair>Sair desta conta</button>'],
      expirou: ["Sua sessão acabou", "Entre de novo para continuar. O que estava sem salvar não foi enviado.", entrar + "Entrar de novo</a>"],
      erro: ["Não deu para abrir o painel", "Confira a conexão e tente de novo.", '<button class="btn btn--block" type="button" data-gate-retry>Tentar de novo</button>'],
      saiu: ["", "Você saiu do painel.", ""]
    }[tipo];
    t.textContent = C[0]; t.hidden = !C[0];
    x.innerHTML = C[1];
    b.innerHTML = C[2];
    if (C[0]) t.focus();
  }
  /* Toda chamada ao painel passa aqui: 401 = sessão acabou, 403 = conta sem permissão. O erro segue para quem chamou. */
  function chamar(p) {
    return p.catch(function (e) {
      if (!fechado && e && e.status === 401) gate("expirou");
      else if (!fechado && e && e.status === 403) gate("semacesso", usuario && usuario.email);
      throw e;
    });
  }
  function verificar() {
    gate("verificando");
    API.auth.me().then(function (u) {
      usuario = u;
      if (u.papel !== "admin") { gate("semacesso", u.email); return; }
      abrirPainel();
    }, function (e) {
      if (e && e.status === 401) gate("semlogin");
      else gate("erro");
    });
  }
  function sair(depois) {
    var b = $("[data-logout]"); if (b) b.disabled = true;
    API.auth.logout().then(null, function () { /* mesmo sem resposta, sai da tela */ }).then(function () {
      if (b) b.disabled = false;
      depois();
    });
  }

  function abrirPainel() {
    fechado = false;
    $("[data-gate]").hidden = true;
    $("[data-dash]").hidden = false;
    $("[data-logout]").hidden = false;
    $("[data-demo-note]").hidden = !API.modoDemo;
    var h = location.hash.replace("#", "");
    if (ABAS.indexOf(h) >= 0) aba = h;
    render();
    carregarPedidos();
    if (aba === "produtos") A.produtosUI.mostrar();
    if (aba === "clientes") A.clientesUI.mostrar();
    if (aba === "notificacoes") carregarNotificacoes();
    resumo();
    iniciarPoll();
    $("#dash-title").focus({ preventScroll: true });   /* título só para leitor de tela (FARLO-244) */
  }

  /* ---------- datas ---------- */
  function hoje0() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  /* "2026-12-08" (prazo do contrato) vira data local; ISO com hora fica como está */
  function D(s) { s = String(s || ""); return new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + "T12:00:00" : s); }
  function dia0(s) { var d = D(s); d.setHours(0, 0, 0, 0); return d; }
  function ddmm(s) { var d = D(s); return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2); }
  function ymd(s) { var d = D(s); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function hora(s) { var d = D(s); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  var SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
  function quando(s) {
    var dif = Math.round((dia0(s) - hoje0()) / 86400000);
    if (dif === 0) return "hoje";
    if (dif === 1) return "amanhã";
    if (dif === -1) return "ontem";
    return SEMANA[D(s).getDay()];
  }
  function compraTxt(s) {
    var dif = Math.round((hoje0() - dia0(s)) / 86400000);
    return (dif === 0 ? "Hoje, " : dif === 1 ? "Ontem, " : "") + ddmm(s) + (dif > 1 ? "/" + D(s).getFullYear() : "");
  }

  /* ---------- pedido do contrato → o que a tela usa ---------- */
  function sit(o) {
    if (o.status === "enviado") return "enviado";
    if (ENTREGA.indexOf(o.status) < 0) return "fora";
    return dia0(o.entrega.prazo) < hoje0() ? "atrasado" : "noprazo";
  }
  function local(o) { return o.entrega && o.entrega.tipo === "local"; }
  function totalTxt(o) { return money(o.total) + (o.frete === null ? " + frete" : ""); }
  function freteTxt(o) { return o.frete === null ? "A combinar (correio)" : o.frete === 0 ? "Grátis" : money(o.frete); }
  function itensTxt(o) { return o.itens.map(function (i) { return i.quantidade + "x " + A.nomeItem(i); }).join(", "); }
  /* FARLO-199: miniatura da armação (1ª foto do produto, que o servidor manda em item.foto). Sem foto, ou produto
     apagado, fica um espaço neutro do mesmo tamanho; foto que não carrega vira esse espaço (ver o "error" no init). */
  /* grande = pedido aberto: o nome está escrito ao lado, então a foto é decorativa (alt vazio, espaço vazio fora do leitor) */
  function mini(i, grande) {
    var c = "mini" + (grande ? " mini--g" : "");
    return i.foto
      ? '<img class="' + c + '" src="' + esc(i.foto) + '" width="' + (grande ? 88 : 48) + '" height="' + (grande ? 41 : 22) + '" alt="' + (grande ? "" : esc(A.nomeItem(i))) + '" loading="lazy" decoding="async">'
      : grande ? '<span class="' + c + ' mini--vazio" aria-hidden="true"></span>'
      : '<span class="' + c + ' mini--vazio" role="img" aria-label="' + esc(A.nomeItem(i)) + ', sem foto"></span>';
  }
  /* nas listas: até `max` miniaturas (3; 1 no Histórico, de coluna estreita) e "+N" */
  function minis(o, max) {
    var l = o.itens || [];
    max = max || 3;
    var resto = l.length - max;
    if (!l.length) return "";
    return '<span class="minis" aria-hidden="true">' + l.slice(0, max).map(function (i) { return mini(i); }).join("") +
      (resto > 0 ? '<span class="minis__mais">+' + resto + "</span>" : "") + "</span>";
  }
  function endereco(o) {
    var e = o.entrega || {};
    return e.rua + ", " + e.numero + (e.complemento ? " " + e.complemento : "") + " · " + e.bairro + ", " + e.cidade + " - " + e.uf + ", CEP " + String(e.cep || "").replace(/^(\d{5})(\d{3})$/, "$1-$2");
  }
  function telTxt(t) {
    var d = A.digits(t);
    if (/^55\d{10,11}$/.test(d)) d = d.slice(2);
    return d.length === 11 ? "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7) : d.length === 10 ? "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6) : t || "";
  }
  /* WhatsApp: só põe o 55 quando o número não vem com ele (FARLO-50) */
  function waNumero(t) {
    var d = A.digits(t);
    return /^55\d{10,11}$/.test(d) ? d : "55" + d;
  }
  function pagTxt(o) {
    var p = o.pagamento || {};
    if (!p.metodo) return "Ainda não escolhido";
    return p.metodo === "pix" ? "Pix" : "Cartão de crédito" + (p.parcelas > 1 ? " em " + p.parcelas + "x" : " à vista");
  }
  function chip(st) { return '<span class="st st--' + esc(st) + '">' + esc(STATUS_TXT[st] || st) + "</span>"; }
  /* Estorno automático ao cancelar pedido pago (contrato v1.5 §7): etiqueta ao lado do status.
     Cores do FARLO-71: grafite = estornado, âmbar = em andamento, vermelho = falhou (a loja faz pelo app do Asaas). */
  var ESTORNO = { estornado: ["ok", "Estornado"], estorno_pendente: ["pend", "Estornando"], estorno_falhou: ["falhou", "Estorno falhou"] };
  function estorno(o) { return (o && o.pagamento && ESTORNO[o.pagamento.status]) || null; }
  function estTag(o) { var e = estorno(o); return e ? '<span class="est est--' + e[0] + '">' + e[1] + "</span>" : ""; }
  function probAberto(o) { return !!(o.problema && !o.problema.resolvidoEm); }
  function motivoTxt(m) { return MOTIVOS[m] || "Outro"; }
  function probTag(o) {
    return probAberto(o) ? '<span class="est est--falhou">' + esc(MOTIVO_SELO[o.problema.motivo] || motivoTxt(o.problema.motivo)) + "</span>"
      : o.problema ? '<span class="est est--ok">Resolvido</span>' : "";
  }
  function foiPago(o) { return ENTREGA.indexOf(o.status) >= 0 || (o.pagamento && o.pagamento.status === "confirmado"); }
  /* Cores do painel (FARLO-71): vermelho = atrasado, âmbar = vence hoje. O selo sempre leva o texto. */
  function venceHoje(o) { return o.sit === "noprazo" && ymd(o.entrega.prazo) === ymd(new Date().toISOString()); }
  function marcaCard(o, base) { return o.sit === "atrasado" ? " " + base + "--late" : venceHoje(o) ? " " + base + "--hoje" : ""; }
  function primeiroNome(n) { return String(n || "").trim().split(/\s+/)[0] || ""; }

  /* ---------- carregar ---------- */
  /* Busca todas as páginas de uma lista do contrato ({ itens, total, pagina, porPagina }) */
  function todas(fn, f) {
    var acc = [];
    function pg(n) {
      var q = {}; for (var k in f) q[k] = f[k];
      q.pagina = n; q.porPagina = 100;
      return chamar(fn(q)).then(function (r) {
        acc = acc.concat(r.itens || []);
        if (r.total != null && acc.length < r.total && (r.itens || []).length) return pg(n + 1);
        return acc;
      });
    }
    return pg(1);
  }
  function carregarPedidos() {
    if (P.estado !== "ok") { P.estado = "carregando"; if (aba === "inicio" || aba === "historico") render(); }
    return todas(API.admin.pedidos, {}).then(function (l) {
      P.lista = l;
      P.estado = "ok"; P.velho = false; atualizou();
      if (aba === "inicio" || aba === "historico") render();
    }, function (e) {
      if (fechado) return;
      /* já havia lista na tela: ela fica, com o aviso; a próxima consulta tenta de novo */
      if (P.estado === "ok") { P.velho = true; if (aba === "inicio" || aba === "historico") naoAtualizou(e); return; }
      P.estado = "erro"; P.erro = msg(e);
      if (aba === "inicio" || aba === "historico") render();
    });
  }
  function naoAtualizou(e) { $("[data-tab-msg]").textContent = NAO_ATUALIZOU + msg(e); }
  function atualizou() { var m = $("[data-tab-msg]"); if (m.textContent.indexOf(NAO_ATUALIZOU) === 0) m.textContent = ""; }

  /* ---------- filtros ---------- */
  function filtroInicial(a) { return { sit: a === "inicio" ? "aberto" : "", st: "", per: "", de: "", ate: "", q: "", ord: "data", dir: -1, lim: LIM }; }
  function faixa(f) {
    function dia(n) { var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return ymd(d.toISOString()); }
    var y = dia(0);
    if (f.per === "hoje") return [y, y];
    if (f.per === "7") return [dia(6), y];
    if (f.per === "30") return [dia(29), y];
    if (f.per === "mes") return [y.slice(0, 8) + "01", y];
    if (f.per === "custom") return [f.de, f.ate];
    return ["", ""];
  }
  function passaSit(o, sitF) {
    /* em "A enviar", o problema aberto aparece sempre, mesmo de pedido já enviado */
    if (sitF === "aberto") return o.status === "pago" || o.status === "separado" || probAberto(o);
    if (sitF === "problema") return probAberto(o);
    return !sitF || o.status === sitF;
  }
  /* na aba Entregas: pago, separado, enviado, e qualquer pedido com problema aberto (ex.: cancelado) */
  function naEntrega(o) { return ENTREGA.indexOf(o.status) >= 0 || probAberto(o); }
  /* semBusca: aplica só os filtros (usado para contar o que a busca acharia em "Todos") */
  function filtrar(all, semSit) {
    var f = F[aba], ent = aba === "inicio", b = buscaDe(f.q);
    return all.filter(function (o) {
      if (ent && !naEntrega(o)) return false;
      if (ent && !semSit && !passaSit(o, f.sit)) return false;
      if (!ent && f.st && (f.st === "estornados" ? !estorno(o) : f.st === "problema" ? !o.problema : o.status !== f.st)) return false;
      if (!ent) {
        var d = ymd(o.criadoEm), fx = faixa(f);
        if (fx[0] && d < fx[0]) return false;
        if (fx[1] && d > fx[1]) return false;
      }
      return bate(o, b);
    });
  }
  function chips(lista, atual, attr, contar) {
    return lista.map(function (s) {
      var n = contar ? contar(s.id) : null;
      return '<button class="chip" type="button" ' + attr + '="' + esc(s.id) + '" aria-pressed="' + (atual === s.id) + '">' + esc(s.nome) +
        (n != null ? ' <span class="chip__n">' + n + "</span>" : "") + "</button>";
    }).join("");
  }

  /* ---------- telas ---------- */
  /* FARLO-244: o nome da aba já está na barra; o título fica só para leitor de tela e a explicação vai para o ⓘ */
  var TXT = {
    inicio: ["Entregas", "Cada coluna é um dia de compra, do mais novo ao mais antigo. Pedido com problema fica na primeira coluna até ser resolvido. Prazo vencido ganha o selo vermelho. Toque no pedido para abrir."],
    historico: ["Histórico", "Clique no título da coluna para ordenar. Clique na linha para abrir o pedido."],
    produtos: ["Produtos", ""],
    clientes: ["Clientes", ""],
    notificacoes: ["Notificações", ""]
  };
  var FERRAMENTAS = { inicio: "ped", historico: "ped", produtos: "prod", clientes: "cli", notificacoes: "not" };
  function render() {
    var ped = aba === "inicio" || aba === "historico";
    popFechar(false);
    $$("[data-tab]").forEach(function (b) {
      var on = b.getAttribute("data-tab") === aba;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    });
    $$("[data-tools]").forEach(function (t) { t.hidden = t.getAttribute("data-tools") !== FERRAMENTAS[aba]; });
    $("[data-orders-wrap]").hidden = !ped;
    $("[data-orders-wrap]").setAttribute("data-aba", aba);
    $("[data-prod-wrap]").hidden = aba !== "produtos";
    $("[data-cli-wrap]").hidden = aba !== "clientes";
    $("[data-not-wrap]").hidden = aba !== "notificacoes";
    $("[data-not-all]").hidden = aba !== "notificacoes" || !N.naoLidas;
    $("[data-tab-title]").textContent = TXT[aba][0];
    $("[data-tab-help]").textContent = TXT[aba][1];
    $("[data-tab-sum]").textContent = "";
    if (ped) { $("#painel-lista").setAttribute("aria-labelledby", "tab-" + aba); renderPedidos(); }
  }
  function irPara(a, foco) {
    if (a === aba) { if (foco) $('[data-tab="' + a + '"]').focus(); return; }
    clearTimeout(buscaTimer);
    if (a === "historico") F.historico = filtroInicial("historico");
    aba = a;
    $("[data-tab-msg]").textContent = "";
    try { history.replaceState(null, "", a === "inicio" ? location.pathname + location.search : "#" + a); } catch (e) { /* file:// antigo */ }
    render();
    if (a === "produtos") A.produtosUI.mostrar();
    if (a === "clientes") A.clientesUI.mostrar();
    if (a === "notificacoes") carregarNotificacoes();
    if (a === "inicio" || a === "historico") carregarPedidos();
    if (foco) $('[data-tab="' + a + '"]').focus();
  }

  /* número da linha de resumo. filtro = o clique liga esse filtro (aria-pressed); cor = alerta quando > 0 */
  function num(n, rotulo, cor, filtro, ligado) {
    var c = "pnum" + (cor && n > 0 ? " pnum--" + cor : "");
    var dentro = '<strong class="pnum__n">' + n + '</strong> <span class="pnum__l">' + rotulo + "</span>";
    return "<li>" + (filtro ? '<button class="' + c + ' pnum--btn" type="button" ' + filtro + ' aria-pressed="' + !!ligado + '">' + dentro + "</button>" : '<span class="' + c + '">' + dentro + "</span>") + "</li>";
  }
  function periodoTxt(f) {
    if (f.per !== "custom") return (PERIODOS.filter(function (p) { return p.id === f.per; })[0] || {}).nome;
    if (f.de && f.ate) return ddmm(f.de) + " a " + ddmm(f.ate);
    return f.de ? "Desde " + ddmm(f.de) : f.ate ? "Até " + ddmm(f.ate) : "Escolher datas";
  }
  function renderPedidos() {
    var stats = $("[data-stats]"), box = $("[data-orders]"), conta = $("[data-count]");
    var filtros = $("[data-orders-filters]"), ativosEl = $('[data-ativos="ped"]');
    if (P.estado === "erro") {
      stats.innerHTML = ""; $("[data-stats-x]").innerHTML = ""; conta.textContent = ""; ativosEl.innerHTML = ""; filtros.hidden = true;
      box.innerHTML = '<div class="cstate cstate--erro" role="alert"><p class="cstate__t">Não deu para carregar os pedidos.</p><p class="cstate__p">' + esc(P.erro) + '</p><button class="btn btn--sm" type="button" data-orders-retry>Tentar de novo</button></div>';
      return;
    }
    /* carregando: números, filtros e linhas de resumo já ocupam o lugar final (sem salto de layout) */
    var ok = P.estado === "ok";
    /* a situação depende do dia: refeita a cada desenho, para o painel aberto de um dia para o outro não mentir */
    if (ok) { P.dia = ymd(new Date().toISOString()); P.lista.forEach(function (o) { o.sit = sit(o); }); }
    filtros.hidden = false;
    var all = ok ? P.lista : [], ativos = all.filter(function (o) { return ENTREGA.indexOf(o.status) >= 0; });
    var atrasados = ativos.filter(function (o) { return o.sit === "atrasado"; }).length;
    var problemas = all.filter(probAberto).length;
    var f = F[aba], ent = aba === "inicio", busca = $("[data-search]"), b = buscaDe(f.q), sumEl = $("[data-tab-sum]");
    var aEnviar = all.filter(function (o) { return o.status === "pago" || o.status === "separado"; }).length;
    function nn(n) { return ok ? n : "–"; }

    /* Entregas (Chrollo, FARLO-243): à vista só A enviar, Problemas e Atrasados. Pago, Separado, Enviado e Vendido em "Ver números". */
    if (ent) {
      var vendido = money(ativos.reduce(function (s, o) { return s + o.total; }, 0));
      var numsPop = ST_ENTREGAS.map(function (s) {
        return '<span class="pnumx__i"><span>' + STATUS_TXT[s] + "</span><strong>" + nn(ativos.filter(function (o) { return o.status === s; }).length) + "</strong></span>";
      }).join("") + '<span class="pnumx__i"><span>Vendido</span><strong>' + (ok ? vendido : "–") + "</strong></span>";
      stats.innerHTML = num(nn(aEnviar), "a enviar", "", 'data-sit="aberto"', f.sit === "aberto") +
        num(nn(problemas), problemas === 1 ? "problema" : "problemas", "alerta", 'data-sit="problema"', f.sit === "problema") +
        num(nn(atrasados), atrasados === 1 ? "atrasado" : "atrasados", "alerta");
      $("[data-stats-x]").innerHTML = info("Ver números", numsPop, "pp--nums").replace('<span class="sr-only">Ver números</span>', '<span class="pnumx__t">Ver números</span>');
    } else { stats.innerHTML = ""; $("[data-stats-x]").innerHTML = ""; }

    if (!ok) sumEl.innerHTML = ent ? "&nbsp;" : "";
    else if (ent) {
      /* prazo: hoje e depois (o atrasado já está nos números, em vermelho). Zero não aparece. */
      var abertos = ativos.filter(function (o) { return o.sit !== "enviado"; });
      var hj = ymd(new Date().toISOString());
      var nHoje = abertos.filter(function (o) { return o.sit !== "atrasado" && ymd(o.entrega.prazo) === hj; }).length;
      var nDepois = abertos.length - atrasados - nHoje;
      sumEl.innerHTML = [nHoje ? '<span class="soon">' + nHoje + " hoje</span>" : "", nDepois ? nDepois + " depois" : ""].filter(Boolean).join(" · ");
    } else sumEl.textContent = "";

    $("[data-sit-box]").hidden = !ent;
    $("[data-view-box]").hidden = !ent;
    $("[data-st-box]").hidden = ent;
    $("[data-sit-filter]").innerHTML = chips(SITUACOES, f.sit, "data-sit", ok ? function (id) {
      return all.filter(function (o) { return naEntrega(o) && passaSit(o, id) && bate(o, b); }).length;
    } : null);
    /* Quadro × Lista: dois ícones */
    $("[data-view-filter]").innerHTML = VISTAS.map(function (v) {
      return '<button class="pseg__b" type="button" data-vista="' + v.id + '" aria-pressed="' + (vista === v.id) + '" aria-label="Ver como ' + v.nome.toLowerCase() + '" title="' + v.nome + '">' + (v.id === "quadro" ? ICO_QUADRO : ICO_LISTA) + "</button>";
    }).join("");
    $("[data-status-filter]").innerHTML = chips([{ id: "", nome: "Todos" }].concat(ST_HISTORICO.map(function (s) { return { id: s, nome: ST_CURTO[s] || STATUS_TXT[s] }; })).concat([{ id: "estornados", nome: "Estornados" }, { id: "problema", nome: "Com problema" }]), f.st, "data-st");
    $("[data-per-box]").hidden = ent;
    var sel = $("[data-per-sel]");
    if (!sel.options.length) sel.innerHTML = PERIODOS.map(function (p) { return '<option value="' + p.id + '">' + (p.id ? p.nome : "Todo o período") + "</option>"; }).join("");
    sel.value = f.per;
    $("[data-dates-box]").hidden = ent || f.per !== "custom";
    $("[data-date-de]").value = f.de;
    $("[data-date-ate]").value = f.ate;
    if (busca.value !== f.q) busca.value = f.q;
    $("[data-search-clear]").hidden = !f.q;
    /* filtros ativos: chip removível; "Filtros" mostra quantos estão ligados lá dentro */
    var on = [];
    if (ent && f.sit !== "aberto") on.push(ativo("Mostrando: " + SITUACOES.filter(function (s) { return s.id === f.sit; })[0].nome, 'data-sit="aberto"', "Voltar para A enviar"));
    if (!ent && f.st) on.push(ativo("Status: " + (f.st === "estornados" ? "Estornados" : f.st === "problema" ? "Com problema" : ST_CURTO[f.st] || STATUS_TXT[f.st]), 'data-st=""'));
    if (!ent && f.per) on.push(ativo("Período: " + periodoTxt(f), 'data-per=""'));
    ativosEl.innerHTML = on.join("");
    $('[data-fn="ped"]').textContent = (ent ? f.sit !== "aberto" : !!f.st) ? "1" : "";

    if (!ok) {
      conta.innerHTML = "&nbsp;";
      box.innerHTML = '<div class="cstate" role="status"><span class="cspin" aria-hidden="true"></span><p class="cstate__t">Carregando…</p></div>';
      return;
    }
    var l = filtrar(all);
    conta.textContent = b.q ? l.length + " para “" + b.txt + "”" : plural(l.length, "pedido", "pedidos");
    if (!l.length) {
      if (b.q) {
        var fora = ent && f.sit ? filtrar(all, true).length : 0;
        box.innerHTML = '<div class="empty empty--busca" role="status"><p>Nada para “' + esc(b.txt) + "”" +
          (fora ? " em " + esc(SITUACOES.filter(function (s) { return s.id === f.sit; })[0].nome) : "") + ".</p>" +
          '<div class="empty__acts"><button class="btn btn--sm btn--light" type="button" data-search-clear>Limpar busca</button>' +
          (fora ? '<button class="btn btn--sm" type="button" data-sit="">Ver em Todos (' + fora + ")</button>" : "") + "</div></div>";
        return;
      }
      box.innerHTML = '<p class="empty">' + (all.length ? "Nenhum pedido com esses filtros." : "Nenhum pedido ainda. As compras da loja aparecem aqui.") + "</p>";
      return;
    }
    /* lista refeita (ex.: consulta de avisos): o foco volta ao mesmo pedido */
    var fo = document.activeElement && box.contains(document.activeElement) ? document.activeElement.getAttribute("data-open") : null;
    /* com os mesmos filtros, o quadro volta à coluna em que estava */
    var kbAntes = $("[data-kb]", box), visao = [aba, vista, f.sit, f.q].join("|"), x = kbAntes && box.__visao === visao ? kbAntes.scrollLeft : 0;
    if (pop.el && box.contains(pop.el)) popFechar(false);
    box.innerHTML = ent ? quadro(l, b) : historico(l, b, f);
    box.__visao = visao;
    if (x) $("[data-kb]", box).scrollLeft = x;
    if (fo) { var nf = box.querySelector('[data-open="' + fo + '"]'); if (nf) nf.focus({ preventScroll: true }); }
    if (ent) kbNav();
  }
  var ICO_QUADRO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3.5" y="4.5" width="5" height="15" rx="1"/><rect x="9.5" y="4.5" width="5" height="10" rx="1"/><rect x="15.5" y="4.5" width="5" height="12.5" rx="1"/></svg>';
  var ICO_LISTA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 6.5h16M4 12h16M4 17.5h16"/></svg>';

  /* ---------- Entregas: quadro por dia da compra (FARLO-88; Alexandre, 18/12/2026: o dia é o da compra, não o prazo) ----------
     Colunas: Problemas (abertos, de qualquer dia) · Hoje · Ontem · um dia por coluna, do mais recente ao mais antigo · Enviados (quando o filtro mostra).
     Dia sem pedido não vira coluna. Pedido com prazo vencido fica no dia da compra, com o selo vermelho "Venceu".
     FARLO-244: dentro de cada coluna, o que precisa sair primeiro vem em cima (venceu, vence hoje, menor prazo). */
  function urgencia(o) { return o.sit === "atrasado" ? 0 : venceHoje(o) ? 1 : o.status === "enviado" ? 3 : 2; }
  function colunas(l) {
    var hj = hoje0(), cols = {}, ordem = [];
    function col(k, t, cls, sort) { if (!cols[k]) { cols[k] = { k: k, t: t, cls: cls, sort: sort, l: [] }; ordem.push(k); } return cols[k]; }
    l.forEach(function (o) {
      if (probAberto(o)) { col("!prob", "Problemas", "late", "!").l.push(o); return; }
      if (o.status === "enviado") { col("~env", "Enviados", "env", "~").l.push(o); return; }
      var p = ymd(o.criadoEm), dif = Math.round((hj - dia0(o.criadoEm)) / 86400000);
      var t = dif === 0 ? "Hoje" : dif === 1 ? "Ontem" : SEM_CURTA[D(p).getDay()] + ", " + ddmm(p);
      col(p, t, dif === 0 ? "hoje" : "", String(99999999 - Number(p.replace(/-/g, "")))).l.push(o);
    });
    return ordem.map(function (k) { return cols[k]; }).sort(function (a, b) { return a.sort < b.sort ? -1 : 1; }).map(function (c) {
      c.l.sort(function (a, b) {
        var u = urgencia(a) - urgencia(b);
        if (u) return u;
        var pa = a.entrega && a.entrega.prazo || "", pb = b.entrega && b.entrega.prazo || "";
        if (urgencia(a) < 3 && pa !== pb) return pa < pb ? -1 : 1;
        return a.criadoEm < b.criadoEm ? 1 : -1;   /* o mais recente em cima */
      });
      return c;
    });
  }
  function quadro(l, b) {
    var cs = colunas(l);
    var jump = cs.map(function (c, i) {
      return '<button class="kb-go' + (c.cls ? " kb-go--" + c.cls : "") + '" type="button" data-kb-go="' + i + '" aria-label="Ir para ' + esc(c.t) + ", " + plural(c.l.length, "pedido", "pedidos") + '">' +
        esc(c.t) + ' <span class="kb-go__n">' + c.l.length + "</span></button>";
    }).join("");
    return '<div class="kb-wrap kb-wrap--' + vista + '">' +
      '<div class="kb-bar"' + (vista === "lista" ? " hidden" : "") + '>' +
        '<div class="kb-jump" role="group" aria-label="Colunas do quadro">' + jump + "</div>" +
        '<p class="kb-pos" data-kb-pos aria-hidden="true">' + (cs.length > 1 ? "1 de " + cs.length : "") + "</p>" +
        '<div class="kb-arrows"><button class="icon-btn kb-arrow" type="button" data-kb-step="-1" aria-label="Coluna anterior">' + seta(-1) + '</button><button class="icon-btn kb-arrow" type="button" data-kb-step="1" aria-label="Próxima coluna">' + seta(1) + "</button></div>" +
      "</div>" +
      '<div class="kb" data-kb' + (vista === "quadro" ? ' tabindex="0" aria-label="Quadro de entregas, ' + plural(cs.length, "coluna", "colunas") + '. Role para o lado para ver os outros dias."' : "") + ">" +
      cs.map(function (c, i) {
        return '<section class="kb-col' + (c.cls ? " kb-col--" + c.cls : "") + '" data-kb-col="' + i + '" aria-labelledby="kc-' + i + '">' +
          '<header class="kb-col__head"><h3 class="kb-col__t" id="kc-' + i + '">' + esc(c.t) +
            (c.t === "Hoje" || c.t === "Ontem" ? ' <span class="kb-col__d">' + ddmm(c.l[0].criadoEm) + "</span>" : "") + "</h3>" +
            '<span class="kb-col__n" aria-label="' + plural(c.l.length, "pedido", "pedidos") + '">' + c.l.length + "</span></header>" +
          '<ul class="kb-col__list">' + c.l.map(function (o) { return "<li>" + kcard(o, c, b) + "</li>"; }).join("") + "</ul></section>";
      }).join("") + "</div></div>";
  }
  /* o próximo passo do pedido, num botão do cartão (FARLO-244). Correio pede o código: abre a janela no campo. */
  function passo(o) {
    if (probAberto(o)) return { t: "Resolver", a: 'data-acao="resolver"' };
    if (o.status === "pago") return { t: "Separar", a: 'data-rapido="separado"' };
    if (o.status === "separado") return local(o) ? { t: "Enviar", a: 'data-rapido="enviado"' } : { t: "Enviar", a: 'data-acao="enviar"' };
    return null;
  }
  function podeCancelar(o) { return ["aguardando_pagamento", "pago", "separado"].indexOf(o.status) >= 0; }
  function waLink(o) {
    return "https://wa.me/" + waNumero(o.cliente.telefone) + "?text=" + encodeURIComponent("Olá, " + primeiroNome(o.cliente.nome) + "! Aqui é da Aero Ótica, sobre o seu pedido nº " + o.numero + ".");
  }
  function menuPedido(o, naJanela) {
    var nome = primeiroNome(o.cliente.nome);
    return menu("Mais ações do pedido nº " + o.numero, [
      naJanela ? null : { html: "Abrir pedido", attrs: 'data-open="' + esc(o.id) + '"' },
      naJanela ? null : { link: true, html: A.icons.wa + 'WhatsApp<span class="sr-only">: falar com ' + esc(nome) + " (abre em nova aba)</span>", attrs: 'href="' + waLink(o) + '" target="_blank" rel="noopener"' },
      probAberto(o) ? null : { html: "Marcar problema", attrs: (naJanela ? "data-prob" : 'data-acao="problema" data-id="' + esc(o.id) + '"') },
      podeCancelar(o) ? { html: "Cancelar pedido", attrs: (naJanela ? "data-cancelar" : 'data-acao="cancelar" data-id="' + esc(o.id) + '"'), perigo: true }
        : o.status === "enviado" ? { nota: "Pedido enviado não se cancela por aqui." } : null
    ], naJanela ? "pp--cima" : "");
  }
  function kcard(o, c, b) {
    var x = extraBusca(o, b), p = passo(o);
    var venc = o.sit === "atrasado" ? '<span class="kcard__venc">Venceu ' + ddmm(o.entrega.prazo) + "</span>"
      : ENTREGA.indexOf(o.status) >= 0 && o.status !== "enviado" ? '<span class="kcard__d' + (venceHoje(o) ? " kcard__d--hoje" : "") + '">' + (venceHoje(o) ? "Vence hoje" : "Até " + ddmm(o.entrega.prazo)) + "</span>" : "";
    return '<article class="pk' + (o.sit === "atrasado" ? " pk--late" : venceHoje(o) ? " pk--hoje" : "") + '">' +
      '<p class="pk__top"><span class="pk__num">nº ' + hl(o.numero, b) + "</span>" + venc + "</p>" +
      '<h4 class="pk__nome"><button class="pk__open" type="button" data-open="' + esc(o.id) + '">' + hl(o.cliente.nome, b) + '<span class="sr-only">, pedido nº ' + esc(o.numero) + "</span></button></h4>" +
      (probAberto(o) ? '<p class="pk__prob">' + probTag(o) + "</p>" : "") +
      '<p class="pk__itens">' + minis(o, 2) + '<span class="pk__itxt" title="' + esc(itensTxt(o)) + '">' + hl(itensTxt(o), b) + "</span></p>" +
      (x ? '<p class="pk__hit">' + x + "</p>" : "") +
      '<div class="pk__pe">' + chip(o.status) + '<span class="pk__ent">' + (local(o) ? "Local" : "Correios") + "</span>" +
        '<span class="pk__acts">' + (p ? '<button class="btn btn--sm pk__passo" type="button" data-id="' + esc(o.id) + '" ' + p.a + ">" + p.t + '<span class="sr-only"> o pedido nº ' + esc(o.numero) + "</span></button>" : "") +
        menuPedido(o) + "</span></div>" +
    "</article>";
  }
  var ICO_LOCAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>';
  var ICO_CORREIO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/></svg>';
  function seta(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="' + (d < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7") + '"/></svg>'; }
  /* posição no quadro: "2 de 5", coluna atual marcada na barra, setas desligadas nas pontas */
  function kbIdx(kb) {
    var cols = $$("[data-kb-col]", kb), x = kb.getBoundingClientRect().left, best = 0, dmin = Infinity;
    cols.forEach(function (c, i) { var d = Math.abs(c.getBoundingClientRect().left - x); if (d < dmin) { dmin = d; best = i; } });
    return { i: best, n: cols.length, cols: cols };
  }
  function kbNav() {
    var kb = $("[data-kb]"); if (!kb || vista !== "quadro") return;
    var bar = $(".kb-bar");
    var upd = function () {
      var r = kbIdx(kb), fim = kb.scrollLeft + kb.clientWidth >= kb.scrollWidth - 2;
      if (fim && kb.scrollLeft > 2) r.i = r.n - 1;
      var pos = $("[data-kb-pos]"); if (pos) pos.textContent = r.n > 1 ? (r.i + 1) + " de " + r.n : "";
      $$("[data-kb-go]").forEach(function (g, i) { if (i === r.i) g.setAttribute("aria-current", "true"); else g.removeAttribute("aria-current"); });
      bar.querySelector('[data-kb-step="-1"]').disabled = kb.scrollLeft <= 2;
      bar.querySelector('[data-kb-step="1"]').disabled = fim;
    };
    bar.classList.toggle("kb-bar--cabe", kb.scrollWidth <= kb.clientWidth + 2);
    upd();
    /* kbNav roda de novo a cada resize: um ouvinte só por quadro */
    kb.onscroll = function () { clearTimeout(kb.__t); kb.__t = setTimeout(upd, 60); };
  }
  function kbIr(i) {
    var kb = $("[data-kb]"); if (!kb) return;
    var c = $$("[data-kb-col]", kb)[i]; if (!c) return;
    var suave = !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (vista === "lista") { c.scrollIntoView({ behavior: suave ? "smooth" : "auto", block: "start" }); return; }
    kb.scrollTo({ left: kb.scrollLeft + c.getBoundingClientRect().left - kb.getBoundingClientRect().left, behavior: suave ? "smooth" : "auto" });
  }
  /* Separar / Enviar (entrega local) direto do cartão: a mesma chamada da janela do pedido */
  function rapido(id, st, btn) {
    var o = P.lista.filter(function (x) { return x.id === id; })[0]; if (!o) return;
    var txt = btn.innerHTML;
    btn.disabled = true; btn.textContent = "Salvando…";
    chamar(API.admin.atualizarPedido(id, { status: st })).then(function (n) {
      n.sit = sit(n); trocarPedido(n);
      $("[data-tab-msg]").textContent = "Pedido nº " + n.numero + (st === "separado" ? " separado." : " enviado.");
      renderPedidos();
      var f = $('[data-orders] [data-open="' + id + '"]'); if (f) f.focus();
    }, function (e) {
      if (fechado) return;
      btn.disabled = false; btn.innerHTML = txt;
      if (e && e.status === 409) { carregarPedidos(); $("[data-tab-msg]").textContent = "O pedido nº " + o.numero + " mudou enquanto você via. Confira e tente de novo."; return; }
      $("[data-tab-msg]").textContent = "O pedido nº " + o.numero + " não foi atualizado. " + msg(e);
    });
  }
  /* ação do cartão que precisa da janela: abre o pedido e já vai para o lugar certo */
  function abrirCom(id, acao) {
    abrirPedido(id).then(function () {
      if (!aberto || aberto.id !== id) return;
      if (acao === "enviar") { var r = $("#rastreio-cod"); if (r) r.focus(); }
      if (acao === "resolver" || acao === "problema") abrirProblema();
      if (acao === "cancelar" && podeCancelar(aberto)) cancelarPedido();
    });
  }
  /* ---------- Histórico: lista densa, uma linha por pedido (FARLO-88, compacta na FARLO-244) ----------
     Ordena pelo cabeçalho (data, cliente, total, status), mais recente primeiro. Mostra 50 e "Ver mais".
     No celular cada linha vira duas. */
  function ordenar(l, f) {
    var k = f.ord, d = f.dir;
    return l.slice().sort(function (a, b) {
      var va, vb;
      if (k === "cliente") { va = sem(a.cliente.nome); vb = sem(b.cliente.nome); }
      else if (k === "total") { va = a.total; vb = b.total; }
      else if (k === "status") { va = ST_ORDEM[a.status]; vb = ST_ORDEM[b.status]; }
      else { va = a.criadoEm; vb = b.criadoEm; }
      if (va === vb) return a.criadoEm < b.criadoEm ? 1 : -1;
      return (va < vb ? -1 : 1) * d;
    });
  }
  function cab(k, f) {
    var on = f.ord === k, sobe = f.dir > 0;
    var dirTxt = k === "data" ? (sobe ? "mais antiga primeiro" : "mais recente primeiro") : k === "cliente" ? (sobe ? "de A a Z" : "de Z a A") : (sobe ? "do menor para o maior" : "do maior para o menor");
    return '<button class="hsort' + (on ? " is-on" : "") + '" type="button" data-ord="' + k + '" aria-pressed="' + on + '">' + ORDENS[k] +
      '<span class="hsort__i" aria-hidden="true">' + (on ? (sobe ? "↑" : "↓") : "↕") + "</span>" +
      '<span class="sr-only">' + (on ? ", ordenado " + dirTxt + ". Clique para inverter" : ", clique para ordenar") + "</span></button>";
  }
  function entregaCurta(o) {
    var t = local(o) ? "Local" : "Correios";
    return ENTREGA.indexOf(o.status) >= 0 && o.status !== "enviado" ? t + " · até " + ddmm(o.entrega.prazo) : t;
  }
  function historico(l, b, f) {
    var lo = ordenar(l, f), mostra = lo.slice(0, f.lim), resta = lo.length - mostra.length;
    return '<div class="hl">' +
      '<div class="hl__cab"><span>' + cab("data", f) + '</span><span class="hl__k">Nº</span><span>' + cab("cliente", f) + '</span><span class="hl__k">Itens</span><span class="hl__r">' + cab("total", f) +
        '</span><span class="hl__k">Pagamento</span><span>' + cab("status", f) + '</span><span class="hl__k">Entrega</span></div>' +
      '<ul class="hl__l">' + mostra.map(function (o) {
        var x = extraBusca(o, b), pg = o.pagamento && o.pagamento.metodo ? (o.pagamento.metodo === "pix" ? "Pix" : "Cartão") : '<span aria-label="Não escolhido">—</span>';
        return '<li><button class="hl__row' + (o.sit === "atrasado" ? " hl__row--late" : venceHoje(o) ? " hl__row--hoje" : "") + '" type="button" data-open="' + esc(o.id) + '">' +
          '<span class="hl__data">' + ddmm(o.criadoEm) + '<span class="hl__h">, ' + hora(o.criadoEm) + "</span></span>" +
          '<span class="hl__num">nº ' + hl(o.numero, b) + "</span>" +
          '<span class="hl__cli"><span class="hl__nome">' + hl(o.cliente.nome, b) + "</span>" + (x ? '<span class="hl__hit">' + x + "</span>" : "") + "</span>" +
          '<span class="hl__itens">' + minis(o, 1) + '<span class="hl__itxt" title="' + esc(itensTxt(o)) + '">' + hl(itensTxt(o), b) + "</span></span>" +
          '<span class="hl__total">' + totalTxt(o) + "</span>" +
          '<span class="hl__pag">' + pg + "</span>" +
          '<span class="hl__st">' + chip(o.status) + estTag(o) + probTag(o) + "</span>" +
          '<span class="hl__ent">' + entregaCurta(o) + "</span>" +
        "</button></li>";
      }).join("") + "</ul>" +
      (resta > 0 ? '<div class="hmore"><p class="hmore__t">' + mostra.length + " de " + lo.length + '</p><button class="btn btn--sm btn--light" type="button" data-mais>Ver mais ' + Math.min(LIM, resta) + "</button></div>" : "") +
      "</div>";
  }

  /* ---------- modal do pedido ---------- */
  function abrirPedido(id, aviso) {
    var m = $("#order-modal"), body = $("[data-order-body]");
    var ja = !m.hidden, vez = ++vezPedido;
    aberto = null;
    $("#order-title").textContent = "Pedido";
    body.innerHTML = '<div class="cstate" role="status"><span class="cspin" aria-hidden="true"></span><p class="cstate__t">Carregando…</p></div>';
    if (!ja) A.openModal(m);
    return chamar(API.admin.pedido(id)).then(function (o) {
      o.sit = sit(o);
      if (trocarPedido(o) && (aba === "inicio" || aba === "historico")) renderPedidos();
      if (vez !== vezPedido) return;
      aberto = o;
      desenharPedido(o, aviso);
    }, function (e) {
      if (fechado || vez !== vezPedido) return;
      body.innerHTML = '<div class="cstate cstate--erro" role="alert"><p class="cstate__t">' + esc(e && e.status === 404 ? "Não encontramos este pedido." : msg(e)) +
        '</p><button class="btn btn--sm" type="button" data-order-retry="' + esc(id) + '">Tentar de novo</button></div>';
    });
  }
  /* devolve true se a lista estava desatualizada (status, estorno ou problema mudaram) */
  function trocarPedido(o) {
    var achou = false, mudou = false;
    function marca(p) { return JSON.stringify([p.status, p.pagamento, p.problema, p.entrega]); }
    P.lista = P.lista.map(function (x) { if (x.id === o.id) { achou = true; mudou = marca(x) !== marca(o); return o; } return x; });
    if (!achou && P.estado === "ok") { P.lista.unshift(o); mudou = true; }
    return mudou;
  }
  function naTela(id) { return !!aberto && aberto.id === id && !$("#order-modal").hidden; }
  function row(k, v) { return "<dt>" + k + "</dt><dd>" + v + "</dd>"; }
  function desenharPedido(o, aviso) {
    var m = $("#order-modal");
    $("#order-title").textContent = "Pedido nº " + o.numero;
    var ent = ENTREGA.indexOf(o.status) >= 0;
    var sitTxt = o.sit === "atrasado" ? '<span class="late">Atrasado</span>' : venceHoje(o) ? '<span class="soon">Vence hoje</span>' : o.sit === "enviado" ? "Enviado" : o.sit === "noprazo" ? "No prazo" : chip(o.status);
    var acoes = "";
    if (o.status === "pago") acoes = '<button class="btn btn--block" type="button" data-avancar="separado">Marcar como separado</button>';
    if (o.status === "separado") acoes = local(o)
      ? '<p class="help od__local">Entrega em Goiânia e região: não precisa de código.</p><button class="btn btn--block" type="button" data-avancar="enviado">Marcar como enviado</button>'
      : formRastreio(o, "enviar");
    var podeCancelar = ["aguardando_pagamento", "pago", "separado"].indexOf(o.status) >= 0;
    $("[data-order-body]").innerHTML =
      '<p class="od__msg" role="status" data-od-msg>' + esc(aviso || "") + "</p>" +
      '<dl class="od">' +
        row("Status", chip(o.status) + estTag(o) +
          (o.pagamento && o.pagamento.status === "estorno_falhou" ? '<p class="od__est">Faça o estorno pelo app do Asaas.</p>' : "")) +
        probRows(o) +
        row("Compra", compraTxt(o.criadoEm) + ", " + hora(o.criadoEm)) +
        (ent ? row("Prazo de entrega", "<strong>até " + ddmm(o.entrega.prazo) + "</strong> (" + quando(o.entrega.prazo) + ")") + row("Situação", sitTxt) : "") +
        row("Comprador", esc(o.cliente.nome)) +
        row("Telefone", esc(telTxt(o.cliente.telefone))) +
        (o.cliente.email ? row("E-mail", esc(o.cliente.email)) : "") +
        row("Entrega", esc(endereco(o)) + "<br><span class=\"muted\">" + (local(o) ? "Entrega local, feita pela loja" : "Correio") + "</span>") +
        row("Itens", '<ul class="od-itens">' + o.itens.map(function (i) {
          return '<li class="od-item">' + mini(i, true) + '<span class="od-item__t">' + i.quantidade + "x " + esc(i.nome) +
            (i.corNome ? '<span class="item-cor">Cor: ' + esc(i.corNome) + "</span>" : "") +
            '<span class="od-item__p">' + money(i.quantidade * i.precoUnit) + "</span></span></li>";
        }).join("") + "</ul>") +
        row("Frete", esc(freteTxt(o))) +
        row("Total", totalTxt(o)) +
        row("Pagamento", esc(pagTxt(o))) +
        (o.status === "enviado" && !local(o) ? row("Rastreio", envioTxt(o)) : "") +
      "</dl>" +
      (acoes ? '<div class="od__acts">' + acoes + "</div>" : "") +
      '<div class="od__envio" data-envio-form hidden></div>' +
      '<button class="btn btn--block btn--light od__prob" type="button" data-prob>' + (probAberto(o) ? "Resolver problema" : "Marcar problema") + "</button>" +
      '<a class="btn btn--block btn--light od__wa" href="https://wa.me/' + waNumero(o.cliente.telefone) + "?text=" + encodeURIComponent("Olá, " + primeiroNome(o.cliente.nome) + "! Aqui é da Aero Ótica, sobre o seu pedido nº " + o.numero + ".") +
        '" target="_blank" rel="noopener">' + A.icons.wa + "Falar com " + esc(primeiroNome(o.cliente.nome)) + ' no WhatsApp<span class="sr-only"> (abre em nova aba)</span></a>' +
      (podeCancelar ? '<button class="link link--quiet od__cancel" type="button" data-cancelar>Cancelar pedido</button>'
        : o.status === "enviado" ? '<p class="help od__nocancel">Pedido enviado não pode ser cancelado por aqui.</p>' : "");
    var r = $("#rastreio-cod", m);
    if (r) ligarRastreio(r);
  }
  /* o aberto em destaque; os resolvidos vêm do histórico do pedido */
  function probRows(o) {
    var p = o.problema;
    return (probAberto(o) ? row("Problema", probTag(o) + (p.nota ? '<p class="od__nota">' + esc(p.nota) + "</p>" : "") +
        '<p class="help">' + quandoNot(p.abertoEm) + "</p>") : "") +
      (o.historico || []).filter(function (h) { return h.evento === "problema_resolvido"; }).map(function (h) {
        return row("Problema resolvido", esc(motivoTxt(h.motivo)) + '<p class="od__nota">' + esc(h.resolucao) + "</p>" +
          '<p class="help">' + quandoNot(h.em) + "</p>");
      }).join("");
  }
  function formProblema(o) {
    var res = probAberto(o);
    return '<div class="od__envio od__envio--prob">' +
      (res ? "" : '<div class="field"><label for="prob-motivo">Motivo</label><select id="prob-motivo" aria-describedby="prob-motivo-e"><option value="">Escolha</option>' +
        Object.keys(MOTIVOS).map(function (k) { return '<option value="' + k + '">' + MOTIVOS[k] + "</option>"; }).join("") +
        '</select><span class="err" id="prob-motivo-e">Escolha o motivo.</span></div>') +
      '<div class="field"><label for="prob-txt">' + (res ? "O que foi feito" : 'Observação <span class="req">(opcional)</span>') + "</label>" +
        '<textarea id="prob-txt" maxlength="500" rows="3" aria-describedby="prob-txt-h prob-txt-e"></textarea>' +
        '<span class="help" id="prob-txt-h">Só a loja vê. Até 500 caracteres.</span>' +
        '<span class="err" id="prob-txt-e">Conte o que foi feito.</span></div>' +
      '<div class="od__envio-b"><button class="btn btn--sm" type="button" data-prob-ok>' + (res ? "Resolver problema" : "Marcar problema") + "</button>" +
      '<button class="btn btn--sm btn--light" type="button" data-envio-cancel>Voltar</button></div></div>';
  }
  /* "Marcar problema" (⋯) e "Resolver problema": o formulário abre no topo da janela */
  function abrirProblema() {
    var box = $("[data-od-form]"); if (!box || !aberto) return;
    box.innerHTML = formProblema(aberto);
    var cp = $("#prob-motivo, #prob-txt");
    cp.addEventListener("input", function () { A.mark(cp, false); });
    $("[data-order-body]").scrollTop = 0;
    cp.focus();
  }
  function salvarProblema(btn) {
    var res = probAberto(aberto), campo = $(res ? "#prob-txt" : "#prob-motivo"), txt = $("#prob-txt").value.trim();
    var falta = res ? !txt : !campo.value;
    A.mark(campo, falta);
    if (falta) { campo.focus(); return; }
    atualizar({ problema: res ? { resolucao: txt } : { motivo: campo.value, nota: txt } }, btn, res ? "Problema resolvido." : "Problema marcado.");
  }
  function envioTxt(o) {
    if (!o.entrega.rastreio) return 'Sem código <button class="link link--quiet" type="button" data-rastreio-edit>Informar código</button>';
    return '<span class="mono">' + esc(o.entrega.rastreio) + "</span><br>" +
      '<a class="btn btn--sm btn--ghost od__track" href="' + URL_RASTREIO + encodeURIComponent(o.entrega.rastreio) + '" target="_blank" rel="noopener">Rastrear nos Correios<span class="sr-only"> (abre em nova aba)</span></a>' +
      ' <button class="link link--quiet" type="button" data-rastreio-edit>Trocar código</button>';
  }
  function formRastreio(o, modo) {
    var enviar = modo === "enviar";
    return '<div class="od__envio">' +
      '<p class="form-req">Campos com <span class="ast">*</span> são obrigatórios.</p>' +
      '<div class="field"><label for="rastreio-cod">Código de rastreio <span class="ast" aria-hidden="true">*</span></label>' +
        '<input id="rastreio-cod" type="text" required aria-required="true" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="13" placeholder="AA123456789BR" value="' + esc(o.entrega.rastreio || "") + '" aria-describedby="rastreio-h rastreio-e">' +
        '<span class="help" id="rastreio-h">Obrigatório para marcar como enviado. Formato: AA123456789BR.</span>' +
        '<span class="err" id="rastreio-e">Informe o código de rastreio, como AA123456789BR.</span></div>' +
      '<div class="od__envio-b"><button class="btn btn--sm" type="button" data-envio-ok="' + modo + '">' + (enviar ? "Marcar como enviado" : "Salvar código") + "</button>" +
      (enviar ? "" : '<button class="btn btn--sm btn--light" type="button" data-envio-cancel>Voltar</button>') + "</div></div>";
  }
  /* Código dos Correios: 2 letras + 9 números + 2 letras */
  function mascaraRastreio(v) {
    var c = String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), out = "";
    for (var i = 0; i < c.length && out.length < 13; i++) {
      var ch = c[i], pos = out.length, letra = /[A-Z]/.test(ch);
      if ((pos < 2 || pos > 10) ? letra : !letra) out += ch;
    }
    return out;
  }
  function ligarRastreio(inp) {
    inp.addEventListener("input", function () { var v = mascaraRastreio(inp.value); if (v !== inp.value) inp.value = v; A.mark(inp, false); });
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); var b = $("[data-envio-ok]"); if (b) b.click(); } });
  }
  function odMsg(t) { var el = $("[data-od-msg]"); if (el) el.textContent = t; }
  function atualizar(dados, btn, ok) {
    var o = aberto; if (!o) return;
    var txt = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Salvando…"; }
    chamar(API.admin.atualizarPedido(o.id, dados)).then(function (n) {
      n.sit = sit(n); trocarPedido(n);
      if (aba === "inicio" || aba === "historico") renderPedidos();
      if (!naTela(n.id)) return;   /* fechou, ou já está em outro pedido */
      aberto = n;
      desenharPedido(n, ok || "Pedido atualizado.");
      var f = $("[data-order-body] button:not([disabled]), [data-order-body] a[href]");
      $("#order-title").setAttribute("tabindex", "-1");
      (f || $("#order-title")).focus();
      $("[data-order-body]").scrollTop = 0;
    }, function (e) {
      if (fechado) return;
      if (!naTela(o.id)) { $("[data-tab-msg]").textContent = "O pedido nº " + o.numero + " não foi atualizado. " + msg(e); return; }
      if (btn) { btn.disabled = false; btn.textContent = txt; }
      if (e && e.status === 409) {
        abrirPedido(o.id, "Este pedido já mudou" + (dados.problema ? "" : " de status") + ". A tela foi atualizada. Confira e tente de novo.");
        carregarPedidos();
        return;
      }
      if (e && e.campos && e.campos.rastreio) {
        var r = $("#rastreio-cod");
        if (r) { $("#rastreio-e").textContent = e.campos.rastreio; A.mark(r, true); r.focus(); return; }
      }
      odMsg(msg(e));
    });
  }
  function confirmarEnvio(btn) {
    var inp = $("#rastreio-cod"), v = mascaraRastreio(inp.value);
    $("#rastreio-e").textContent = "Informe o código de rastreio, como AA123456789BR.";
    if (!/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(v)) { A.mark(inp, true); inp.focus(); return; }
    if (btn.getAttribute("data-envio-ok") === "enviar") atualizar({ status: "enviado", rastreio: v }, btn);
    else atualizar({ rastreio: v }, btn);
  }

  /* ---------- confirmação (usada também por produtos.js) ---------- */
  var confirmAcao = null, confirmando = false;
  function confirmar(o) {
    var m = $("#confirm-modal");
    $("[data-confirm-title]").textContent = o.titulo;
    $("[data-confirm-txt]").textContent = o.texto;
    $("[data-confirm-err]").textContent = "";
    var y = $("[data-confirm-yes]");
    y.textContent = o.sim; y.disabled = false;
    $("[data-confirm-no].btn").disabled = false;
    confirmAcao = o; confirmando = false;
    A.openModal(m);
    setTimeout(function () { $("[data-confirm-no].btn").focus(); }, 40);
  }
  function fecharConfirm() {
    if (confirmando) return;   /* a ação já foi enviada: "Voltar" agora daria a impressão de que não aconteceu */
    confirmAcao = null;
    A.closeModal($("#confirm-modal"));
  }
  function simConfirm() {
    if (!confirmAcao || confirmando) return;
    var y = $("[data-confirm-yes]"), v = $("[data-confirm-no].btn"), o = confirmAcao, txt = y.textContent;
    confirmando = true;
    y.disabled = v.disabled = true; y.textContent = "Enviando…";
    o.acao().then(function (r) {
      confirmando = false;
      y.textContent = txt;
      if (fechado) return;
      fecharConfirm();
      if (o.depois) o.depois(r);
    }, function (e) {
      confirmando = false;
      y.disabled = v.disabled = false; y.textContent = txt;
      if (fechado) return;
      $("[data-confirm-err]").textContent = (o.erro && o.erro(e)) || msg(e);
    });
  }
  function cancelarPedido() {
    var o = aberto; if (!o) return;
    var pago = foiPago(o);
    confirmar({
      titulo: "Cancelar o pedido nº " + o.numero + "?",
      /* contrato v1.5 §7: pedido pago → o servidor pede o estorno ao Asaas no mesmo PATCH */
      texto: pago ? "O valor de " + money(o.total) + " volta automaticamente para o cliente pelo Asaas, e as peças voltam ao estoque."
        : "As peças voltam ao estoque.",
      sim: "Cancelar pedido",
      acao: function () { return chamar(API.admin.atualizarPedido(o.id, { status: "cancelado" })); },
      depois: function (n) {
        n.sit = sit(n); aberto = n; trocarPedido(n);
        if (aba === "inicio" || aba === "historico") renderPedidos();
        var est = n.pagamento && n.pagamento.status;
        desenharPedido(n, est === "estorno_pendente" ? "Pedido cancelado. O estorno foi pedido ao Asaas." : "Pedido cancelado.");
        $("#order-title").setAttribute("tabindex", "-1"); $("#order-title").focus();
        /* o Asaas confirma o estorno em segundos (webhook): confere de novo para trocar a etiqueta e trazer a notificação */
        if (est === "estorno_pendente") conferirEstorno(n.id, 0);
      },
      erro: function (e) {
        if (e && e.status === 409) { abrirPedido(o.id, "Este pedido já mudou de status. A tela foi atualizada. Confira e tente de novo."); carregarPedidos(); return "Este pedido já mudou de status. A tela foi atualizada."; }
        return null;
      }
    });
  }

  /* Estorno em andamento: confere o pedido a cada 6 s (até 5 vezes) e, quando mudar, atualiza lista, modal aberto e avisos */
  function conferirEstorno(id, n) {
    if (n >= 5) return;
    setTimeout(function () {
      if (fechado) return;
      chamar(API.admin.pedido(id)).then(function (o) {
        if (o.pagamento && o.pagamento.status === "estorno_pendente") { conferirEstorno(id, n + 1); return; }
        o.sit = sit(o); trocarPedido(o);
        if (aba === "inicio" || aba === "historico") renderPedidos();
        if (aberto && aberto.id === id && !$("#order-modal").hidden) {
          aberto = o; desenharPedido(o, o.pagamento.status === "estornado" ? "Estorno confirmado pelo Asaas." : "O estorno não foi feito. Faça pelo app do Asaas.");
        }
        resumo();
      }, function () { conferirEstorno(id, n + 1); });
    }, 6000);
  }

  /* ---------- notificações ---------- */
  function resumo() {
    return chamar(API.admin.resumoNotificacoes()).then(function (r) {
      /* aviso novo = mudou a data do último. Só contar as não lidas perdia o que chega junto com outro sendo lido */
      var n = +r.naoLidas || 0, mudou = N.ultimaEm !== undefined && r.ultimaEm !== N.ultimaEm;
      N.naoLidas = n; N.ultimaEm = r.ultimaEm;
      $("[data-not-tab]").innerHTML = '<span class="ptab__txt">Notificações</span>' + (n ? ' <span class="ncount">' + n + "</span>" : "");
      $("[data-not-tab-sr]").textContent = n ? "Notificações, " + plural(n, "notificação não lida", "notificações não lidas") : "Notificações";
      titulo();
      $("[data-not-all]").hidden = aba !== "notificacoes" || !n;
      notConta();
      /* chegou aviso novo (ex.: Pix pago na loja): atualiza a lista aberta e os pedidos */
      if (mudou && aba === "notificacoes") carregarNotificacoes();
      if (P.estado === "ok" && (mudou || P.velho)) carregarPedidos();
      else if (P.estado === "ok" && P.dia !== ymd(new Date().toISOString()) && (aba === "inicio" || aba === "historico")) renderPedidos();   /* virou o dia */
    }, function () { /* sem conexão: tenta de novo na próxima consulta */ });
  }
  function titulo() { document.title = (N.naoLidas ? "(" + N.naoLidas + ") " : "") + (tituloTela || TITULO); }
  function iniciarPoll() { pararPoll(); timer = setInterval(function () { if (!fechado) resumo(); }, POLL); }
  function pararPoll() { if (timer) clearInterval(timer); timer = null; }

  function carregarNotificacoes() {
    if (N.estado !== "ok") { N.estado = "carregando"; renderNotificacoes(); }
    return todas(API.admin.notificacoes, N.soNaoLidas ? { naoLidas: true } : {}).then(function (l) {
      N.lista = l; N.estado = "ok"; atualizou(); renderNotificacoes();
    }, function (e) {
      if (fechado) return;
      if (N.estado === "ok") { if (aba === "notificacoes") naoAtualizou(e); return; }
      N.estado = "erro"; N.erro = msg(e); renderNotificacoes();
    });
  }
  function quandoNot(s) { return compraTxt(s) + ", " + hora(s); }
  function notConta() {
    $("[data-not-count]").textContent = N.estado === "ok" && N.lista.length ? plural(N.lista.length, "notificação", "notificações") + (N.naoLidas ? " · " + N.naoLidas + (N.naoLidas === 1 ? " não lida" : " não lidas") : "") : "";
  }
  function renderNotificacoes() {
    $("[data-not-filter]").innerHTML = [{ id: "todas", nome: "Todas" }, { id: "nao", nome: "Não lidas" }].map(function (s) {
      return '<button class="pseg__b pseg__b--txt" type="button" data-not-f="' + s.id + '" aria-pressed="' + ((N.soNaoLidas ? "nao" : "todas") === s.id) + '">' + s.nome + "</button>";
    }).join("");
    var box = $("[data-not-list]"), conta = $("[data-not-count]");
    notConta();
    if (N.estado === "carregando" || N.estado === "inicio") { box.innerHTML = '<div class="cstate" role="status"><span class="cspin" aria-hidden="true"></span><p class="cstate__t">Carregando notificações…</p></div>'; return; }
    if (N.estado === "erro") { box.innerHTML = '<div class="cstate cstate--erro" role="alert"><p class="cstate__t">Não deu para carregar as notificações.</p><p class="cstate__p">' + esc(N.erro) + '</p><button class="btn btn--sm" type="button" data-not-retry>Tentar de novo</button></div>'; return; }
    if (!N.lista.length) {
      box.innerHTML = '<div class="cstate"><p class="cstate__t">' + (N.soNaoLidas ? "Tudo lido." : "Nenhuma notificação ainda.") + "</p></div>";
      return;
    }
    /* uma linha por notificação (FARLO-244): selo, título, texto, quando e as ações; a não lida tem fundo e faixa azul */
    box.innerHTML = '<ul class="nlist">' + N.lista.map(function (n) {
      return '<li class="nrow' + (n.lida ? "" : " nrow--new") + '" data-nrow="' + esc(n.id) + '">' +
        '<p class="nrow__t">' + (n.lida ? "" : '<span class="nbadge">Nova</span> ') +
          (n.tipo === "estorno_falhou" ? '<span class="est est--falhou">Estorno falhou</span> ' : n.tipo === "pedido_estornado" ? '<span class="est est--ok">Estornado</span> ' : "") +
          '<span class="nrow__tt">' + esc(n.titulo) + '</span> <span class="nrow__x">' + esc(n.texto) + "</span></p>" +
        '<p class="nrow__d"><time datetime="' + esc(n.criadaEm) + '">' + quandoNot(n.criadaEm) + "</time></p>" +
        '<div class="nrow__b">' +
          (n.pedidoId ? '<button class="btn btn--sm btn--light" type="button" data-not-open="' + esc(n.id) + '">Ver pedido<span class="sr-only">: ' + esc(n.titulo) + "</span></button>" : "") +
          (n.lida ? "" : '<button class="pbtn pbtn--ico" type="button" data-not-read="' + esc(n.id) + '" title="Marcar como lida"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span class="pbtn__t">Lida</span><span class="sr-only">: marcar como lida, ' + esc(n.titulo) + "</span></button>") +
        "</div></li>";
    }).join("") + "</ul>";
  }
  function marcarLida(id, depois, btn) {
    return chamar(API.admin.marcarLida(id)).then(function () {
      $("[data-tab-msg]").textContent = "";
      N.lista.forEach(function (n) { if (n.id === id) n.lida = true; });
      if (N.soNaoLidas) N.lista = N.lista.filter(function (n) { return !n.lida; });
      renderNotificacoes();
      resumo();
      if (depois) depois();
    }, function (e) { if (btn) btn.disabled = false; if (!fechado) $("[data-tab-msg]").textContent = msg(e); });
  }
  function marcarTodas(btn) {
    btn.disabled = true;
    chamar(API.admin.marcarTodasLidas()).then(function () {
      btn.disabled = false;
      $("[data-tab-msg]").textContent = "Todas as notificações foram marcadas como lidas.";
      N.lista.forEach(function (n) { n.lida = true; });
      if (N.soNaoLidas) N.lista = [];
      renderNotificacoes();
      resumo().then(function () { $("[data-tab-title]").setAttribute("tabindex", "-1"); $("[data-tab-title]").focus(); });
    }, function (e) { btn.disabled = false; if (!fechado) $("[data-tab-msg]").textContent = msg(e); });
  }

  /* ---------- ⓘ, "Filtros" e "⋯" (FARLO-244) ----------
     Botão [data-pop] com aria-controls apontando para o [data-popup]. Abre com clique, toque e teclado (Enter/Espaço);
     o ⓘ também abre com o mouse parado em cima. Esc ou clique fora fecha, e o foco volta ao botão.
     Menu (role="menu"): setas, Home/End e Tab. A janela vai para position: fixed, então não é cortada pelo quadro
     nem pela gaveta, que rolam. Rolar a página fecha (a janela não segue o botão). */
  var pop = { btn: null, el: null, hover: false };
  function popItens(el) { return $$('[role="menuitem"]:not([disabled])', el); }
  function popPor(btn, el) {
    var r = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight, m = 8;
    el.style.position = "fixed"; el.style.top = "0px"; el.style.left = "0px"; el.style.right = "auto"; el.style.maxWidth = (vw - 2 * m) + "px";
    var z = el.getBoundingClientRect();   /* desconto de um ancestral com transform (gaveta abrindo) */
    var w = z.width, h = z.height;
    var left = el.hasAttribute("data-popup-esq") || btn.closest(".pp--info") ? r.left : r.right - w;
    left = Math.max(m, Math.min(left, vw - w - m));
    var top = r.bottom + 6;
    if (top + h > vh - m && r.top - 6 - h > m) top = r.top - 6 - h;   /* sem espaço embaixo: abre para cima */
    el.style.top = (top - z.top) + "px"; el.style.left = (left - z.left) + "px";
  }
  function popAbrir(btn, viaHover) {
    var el = document.getElementById(btn.getAttribute("aria-controls"));
    if (!el) return;
    if (pop.btn && pop.btn !== btn) popFechar(false);
    pop.btn = btn; pop.el = el; pop.hover = !!viaHover;
    el.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    popPor(btn, el);
    if (!viaHover && el.getAttribute("role") === "menu") { var it = popItens(el)[0]; if (it) it.focus(); }
  }
  function popFechar(foco) {
    var b = pop.btn, el = pop.el;
    pop.btn = pop.el = null; pop.hover = false;
    if (el) { el.hidden = true; el.style.top = el.style.left = ""; }
    if (b) { b.setAttribute("aria-expanded", "false"); if (foco && document.contains(b)) b.focus(); }
  }
  /* item de menu escolhido: fecha antes de agir, com o foco de volta no "⋯" (a janela que abrir devolve o foco para ele) */
  function popEscolheu() { if (pop.btn) popFechar(true); }
  function popEventos() {
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-pop]");
      if (b) {
        e.preventDefault();
        if (pop.btn === b && !pop.hover) popFechar(true); else popAbrir(b);
        return;
      }
      if (!pop.el) return;
      if (!document.contains(pop.el) || pop.el.hidden) { pop.btn = pop.el = null; return; }
      if (pop.el.contains(e.target)) {
        if (e.target.closest('[role="menuitem"]')) popEscolheu();
        return;
      }
      popFechar(false);
    }, true);
    document.addEventListener("keydown", function (e) {
      if (!pop.el) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); popFechar(true); return; }
      if (pop.el.getAttribute("role") !== "menu" || !pop.el.contains(document.activeElement)) return;
      var it = popItens(pop.el), i = it.indexOf(document.activeElement), n = -1;
      if (e.key === "ArrowDown") n = (i + 1) % it.length;
      else if (e.key === "ArrowUp") n = (i - 1 + it.length) % it.length;
      else if (e.key === "Home") n = 0;
      else if (e.key === "End") n = it.length - 1;
      else if (e.key === "Tab") { popFechar(false); return; }
      if (n < 0) return;
      e.preventDefault(); it[n].focus();
    }, true);
    /* ⓘ com o mouse: abre ao parar em cima, fecha ao sair (se não foi aberto pelo clique) */
    document.addEventListener("mouseover", function (e) {
      var b = e.target.closest && e.target.closest(".pinfo");
      if (b && !pop.btn && window.matchMedia("(hover: hover)").matches) popAbrir(b, true);
    });
    document.addEventListener("mouseout", function (e) {
      if (!pop.hover || !pop.btn) return;
      var para = e.relatedTarget;
      if (para && (pop.btn.contains(para) || pop.el.contains(para))) return;
      if (e.target.closest && (e.target.closest(".pinfo") === pop.btn || pop.el.contains(e.target))) popFechar(false);
    });
    /* rolou (a página, a gaveta ou o quadro): a janelinha acompanha o botão; se o botão sair da tela, fecha */
    var raf = 0;
    window.addEventListener("scroll", function (e) {
      if (!pop.el || (e.target !== document && pop.el.contains(e.target))) return;   /* rolar dentro da própria janela não mexe */
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        if (!pop.el || !document.contains(pop.btn)) { popFechar(false); return; }
        var r = pop.btn.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight || !r.width) popFechar(false); else popPor(pop.btn, pop.el);
      });
    }, true);
    window.addEventListener("resize", function () { if (pop.el) popFechar(false); });
  }
  /* pedaços de HTML usados pelas abas */
  var ICO_MAIS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg>';
  var ICO_INFO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.4"/></svg>';
  var ICO_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
  var popSeq = 0;
  /* menu "⋯": itens = [{ html, attrs, link, perigo }] */
  function menu(rotulo, itens, cls) {
    var id = "pm-" + (++popSeq);
    return '<span class="pp' + (cls ? " " + cls : "") + '"><button class="pmais" type="button" data-pop aria-haspopup="menu" aria-expanded="false" aria-controls="' + id + '" aria-label="' + esc(rotulo) + '">' + ICO_MAIS + "</button>" +
      '<span class="pmenu" id="' + id + '" role="menu" aria-label="' + esc(rotulo) + '" data-popup hidden>' + itens.filter(Boolean).map(function (it) {
        if (it.nota) return '<span class="pmenu__nota" role="none">' + it.nota + "</span>";
        return it.link
          ? '<a class="pmenu__it" role="menuitem" tabindex="-1" ' + it.attrs + ">" + it.html + "</a>"
          : '<button class="pmenu__it' + (it.perigo ? " pmenu__it--perigo" : "") + '" type="button" role="menuitem" tabindex="-1" ' + it.attrs + ">" + it.html + "</button>";
      }).join("") + "</span></span>";
  }
  function info(rotulo, txt, cls) {
    var id = "pi-" + (++popSeq);
    return '<span class="pp pp--info' + (cls ? " " + cls : "") + '"><button class="pinfo" type="button" data-pop aria-expanded="false" aria-controls="' + id + '">' + ICO_INFO + '<span class="sr-only">' + esc(rotulo) + "</span></button>" +
      '<span class="ppop" id="' + id + '" data-popup hidden>' + txt + "</span></span>";
  }
  /* filtro ativo: chip com ×. attrs = o que o clique faz (o painel e as abas tratam) */
  function ativo(txt, attrs, rotulo) {
    return '<button class="pchip-on" type="button" ' + attrs + ' aria-label="' + esc(rotulo || "Tirar o filtro " + txt) + '"><span>' + esc(txt) + "</span>" + ICO_X + "</button>";
  }

  /* ---------- eventos ---------- */
  A.ready(function () {
    if (!$("[data-gate]")) return;
    popEventos();
    verificar();
    document.addEventListener("click", function (e) {
      var t = e.target, b;
      if (t.closest("[data-gate-retry]")) { verificar(); return; }
      if (t.closest("[data-gate-sair]")) { sair(function () { usuario = null; gate("semlogin"); }); return; }
      if (t.closest("[data-logout]")) { sair(function () { gate("saiu"); setTimeout(function () { location.href = "index.html"; }, 900); }); return; }
      if (t.closest("[data-confirm-yes]")) { simConfirm(); return; }
      if (t.closest("[data-confirm-no]")) { fecharConfirm(); return; }
      if (fechado) return;
      if ((b = t.closest("[data-tab]"))) { irPara(b.getAttribute("data-tab"), true); return; }
      if (t.closest("[data-orders-retry]")) { P.estado = "inicio"; carregarPedidos(); return; }
      if ((b = t.closest("[data-sit]"))) { F[aba].sit = b.getAttribute("data-sit"); renderPedidos(); focar("[data-sit]", b); return; }
      if ((b = t.closest("[data-vista]"))) {
        vista = b.getAttribute("data-vista");
        try { localStorage.setItem("aero-painel-vista", vista); } catch (er) { /* sem armazenamento: vale só nesta visita */ }
        renderPedidos(); focar("[data-vista]", b); return;
      }
      if (t.closest("[data-search-clear]")) { clearTimeout(buscaTimer); F[aba].q = ""; renderPedidos(); $("[data-search]").focus(); return; }
      if ((b = t.closest("[data-kb-go]"))) { kbIr(+b.getAttribute("data-kb-go")); return; }
      if ((b = t.closest("[data-kb-step]"))) { var kb = $("[data-kb]"); if (kb) { var r = kbIdx(kb); kbIr(Math.max(0, Math.min(r.n - 1, r.i + +b.getAttribute("data-kb-step")))); } return; }
      if ((b = t.closest("[data-st]"))) { F[aba].st = b.getAttribute("data-st"); F[aba].lim = LIM; renderPedidos(); focar("[data-st]", b); return; }
      if ((b = t.closest("[data-per]"))) { F[aba].per = b.getAttribute("data-per"); F[aba].lim = LIM; renderPedidos(); $("[data-per-sel]").focus(); return; }
      if ((b = t.closest("[data-ord]"))) {
        var k = b.getAttribute("data-ord"), fh = F[aba];
        if (fh.ord === k) fh.dir = -fh.dir; else { fh.ord = k; fh.dir = k === "cliente" ? 1 : -1; }
        renderPedidos(); focar("[data-ord]", b); return;
      }
      if (t.closest("[data-mais]")) {
        var antes = $$(".hl__row").length; F[aba].lim += LIM; renderPedidos();
        var nx = $$(".hl__row")[antes]; if (nx) nx.focus(); return;
      }
      if (t.closest("[data-clear-filters]")) { F[aba] = filtroInicial(aba); renderPedidos(); return; }
      if ((b = t.closest("[data-rapido]"))) { rapido(b.getAttribute("data-id"), b.getAttribute("data-rapido"), b); return; }
      if ((b = t.closest("[data-acao]"))) { abrirCom(b.getAttribute("data-id"), b.getAttribute("data-acao")); return; }
      if ((b = t.closest("[data-open]"))) { abrirPedido(b.getAttribute("data-open")); return; }
      if ((b = t.closest("[data-order-retry]"))) { abrirPedido(b.getAttribute("data-order-retry")); return; }
      if ((b = t.closest("[data-avancar]"))) { var st = b.getAttribute("data-avancar"); atualizar({ status: st }, b, st === "enviado" ? "Pedido atualizado." : null); return; }
      if (t.closest("[data-rastreio-edit]")) {
        var bx = $("[data-envio-form]");
        if (!bx) { $("#rastreio-cod").focus(); return; }   /* o campo já está aberto */
        bx.hidden = false; bx.outerHTML = formRastreio(aberto, "trocar");
        var r = $("#rastreio-cod"); ligarRastreio(r); r.focus(); return;
      }
      if ((b = t.closest("[data-envio-ok]"))) { confirmarEnvio(b); return; }
      if (t.closest("[data-envio-cancel]")) { desenharPedido(aberto); return; }
      if ((b = t.closest("[data-prob]"))) {
        b.outerHTML = formProblema(aberto);
        var cp = $("#prob-motivo, #prob-txt");
        cp.addEventListener("input", function () { A.mark(cp, false); });
        cp.focus(); return;
      }
      if ((b = t.closest("[data-prob-ok]"))) { salvarProblema(b); return; }
      if (t.closest("[data-cancelar]")) { cancelarPedido(); return; }
      if ((b = t.closest("[data-not-f]"))) { N.soNaoLidas = b.getAttribute("data-not-f") === "nao"; N.estado = "inicio"; carregarNotificacoes(); focar("[data-not-f]", b); return; }
      if (t.closest("[data-not-retry]")) { carregarNotificacoes(); return; }
      if ((b = t.closest("[data-not-read]"))) { b.disabled = true; marcarLida(b.getAttribute("data-not-read"), function () { var f = $("[data-not-read], [data-not-open]"); if (f) f.focus(); }, b); return; }
      if ((b = t.closest("[data-not-open]"))) {
        var nid = b.getAttribute("data-not-open");
        var n = N.lista.filter(function (x) { return x.id === nid; })[0];
        if (!n) return;
        /* marca como lida antes de abrir: a lista é refeita, e o foco precisa estar no botão novo para voltar a ele ao fechar */
        if (n.lida) { abrirPedido(n.pedidoId); return; }
        b.disabled = true;
        marcarLida(n.id, function () { var nb = $('[data-not-open="' + nid + '"]'); if (nb) nb.focus(); abrirPedido(n.pedidoId); }, b);
        return;
      }
      if ((b = t.closest("[data-not-all]"))) { marcarTodas(b); return; }
    });
    /* confirmação aberta por cima de um painel lateral: Esc e Tab ficam nela (o aero.js pegaria o painel de baixo) */
    document.addEventListener("keydown", function (e) {
      var m = $("#confirm-modal");
      if (m.hidden || (e.key !== "Escape" && e.key !== "Tab")) return;
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); fecharConfirm(); return; }
      var it = Array.prototype.slice.call(m.querySelectorAll("button:not([disabled])"));
      if (!it.length) return;
      var i = it.indexOf(document.activeElement);
      e.preventDefault();
      it[(i + (e.shiftKey ? it.length - 1 : 1) + (i < 0 ? 1 : 0)) % it.length].focus();
    }, true);
    /* chips refeitos no render: devolve o foco ao chip escolhido */
    function focar(sel, b) { var v = b.getAttribute(sel.slice(1, -1)); var n = $(sel.slice(0, -1) + '="' + v + '"]'); if (n) n.focus(); }
    /* Histórico: período à vista num seletor; "Escolher datas" abre De/Até logo abaixo */
    $("[data-per-sel]").addEventListener("change", function (e) {
      F[aba].per = e.target.value; F[aba].lim = LIM; renderPedidos();
      if (F[aba].per === "custom") $("[data-date-de]").focus();
    });
    $("[data-date-de]").addEventListener("change", function (e) { F[aba].de = e.target.value; renderPedidos(); });
    $("[data-date-ate]").addEventListener("change", function (e) { F[aba].ate = e.target.value; renderPedidos(); });
    /* busca enquanto digita, com um pequeno atraso; o foco fica no campo */
    $("[data-search]").addEventListener("input", function (e) {
      var f = F[aba];
      f.q = e.target.value; f.lim = LIM;
      $("[data-search-clear]").hidden = !f.q;
      clearTimeout(buscaTimer);
      buscaTimer = setTimeout(renderPedidos, 220);   /* trocar de aba cancela */
    });
    $("[data-search]").addEventListener("keydown", function (e) { if (e.key === "Escape" && e.target.value) { e.preventDefault(); e.stopPropagation(); F[aba].q = ""; clearTimeout(buscaTimer); renderPedidos(); } });
    /* abas: setas e Home/End (padrão de tablist) */
    $(".ptabs").addEventListener("keydown", function (e) {
      var tb = e.target.closest("[data-tab]"); if (!tb) return;
      var ix = ABAS.indexOf(tb.getAttribute("data-tab")), nx = -1;
      if (e.key === "ArrowRight") nx = (ix + 1) % ABAS.length;
      else if (e.key === "ArrowLeft") nx = (ix + ABAS.length - 1) % ABAS.length;
      else if (e.key === "Home") nx = 0;
      else if (e.key === "End") nx = ABAS.length - 1;
      if (nx < 0) return;
      e.preventDefault();
      irPara(ABAS[nx], true);
    });
    var rt;
    window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { if (aba === "inicio" && !fechado) kbNav(); }, 150); });
    /* voltou para a aba do navegador: confere os avisos na hora */
    document.addEventListener("visibilitychange", function () { if (!document.hidden && !fechado) resumo(); });
    /* miniatura que não carregou (foto apagada no servidor): troca pelo espaço neutro, sem ícone de imagem quebrada */
    document.addEventListener("error", function (e) {
      var im = e.target;
      if (!im || im.tagName !== "IMG" || !im.classList.contains("mini")) return;
      var s = document.createElement("span");
      s.className = im.className + " mini--vazio";
      if (im.getAttribute("alt")) { s.setAttribute("role", "img"); s.setAttribute("aria-label", im.getAttribute("alt") + ", sem foto"); }
      else s.setAttribute("aria-hidden", "true");
      im.replaceWith(s);
    }, true);
  });

  /* usado por clientes.js e produtos.js */
  A.painel = {
    menu: menu,
    info: info,
    ativo: ativo,
    fecharPop: function () { popFechar(false); },
    chamar: chamar,
    todas: todas,
    confirmar: confirmar,
    abrirPedido: function (id) { abrirPedido(id); },
    status: STATUS_TXT,
    estTag: estTag,
    minis: minis,
    telTxt: telTxt,
    waNumero: waNumero,
    dataBR: function (s) { var d = D(s); return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear(); },
    msg: msg,
    naoAtualizou: naoAtualizou,
    atualizou: atualizou,
    titulo: function (t) { tituloTela = t; titulo(); }
  };
})();

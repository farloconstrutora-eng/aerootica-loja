/* Aero Ótica — aba Clientes do painel (tela).
   Os dados vêm SÓ de AERO.clientesAPI (js/clientes-dados.js); este arquivo não sabe de onde eles saem.
   Fora do escopo por decisão do Pedro (04/12): aniversariantes, mensagens de aniversário e filtro ou contagem
   por data de nascimento. A data de nascimento aparece só como dado na ficha.
   LGPD: sem exportar planilha, sem CPF e sem dados de cartão. */
(function () {
  "use strict";
  var A = window.AERO;
  var MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  var STATUS = { pago: "Pago", separado: "Separado", enviado: "Enviado" };
  var MAX_TAGS = 8, MAX_TAG = 24, MAX_OBS = 1000;
  var REGIOES = [{ id: "", nome: "Todas" }, { id: "goiania", nome: "Goiânia e região" }, { id: "fora", nome: "Fora da região" }];
  var COMPRAS = [{ id: "", nome: "Qualquer data" }, { id: "30", nome: "Últimos 30 dias" }, { id: "90", nome: "Últimos 90 dias" }, { id: "parado", nome: "Sem comprar há mais de 6 meses" }];
  var ORDENS = [{ id: "ultimo", nome: "Último pedido" }, { id: "total", nome: "Total gasto" }, { id: "nome", nome: "Nome" }];

  var S = { estado: "inicio", lista: [], q: "", reg: "", comp: "", tag: "", ord: "ultimo", aberto: null };
  var $ = function (s, r) { return (r || document).querySelector(s); };

  /* ---------- contas ---------- */
  function dia0(iso) { var d = new Date(iso); d.setHours(0, 0, 0, 0); return d; }
  function diasDesde(iso) { var h = new Date(); h.setHours(0, 0, 0, 0); return Math.round((h - dia0(iso)) / 86400000); }
  function data(iso) { var d = new Date(iso); return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear(); }
  function ultimo(c) { return c.pedidos.length ? c.pedidos[0].data : ""; }
  function gasto(c) { return c.pedidos.reduce(function (s, p) { return s + p.total; }, 0); }
  function algumFrete(c) { return c.pedidos.some(function (p) { return p.freteCalcular; }); }
  function sem(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
  function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function tagsDe(lista) {
    var vistos = {}, out = [];
    lista.forEach(function (c) { c.etiquetas.forEach(function (t) { var k = sem(t); if (!vistos[k]) { vistos[k] = 1; out.push(t); } }); });
    return out.sort(function (a, b) { return a.localeCompare(b, "pt-BR"); });
  }

  function filtrar() {
    var q = sem(S.q.trim()), qd = A.digits(S.q);
    return S.lista.filter(function (c) {
      if (q) {
        var porNome = sem(c.nome).indexOf(q) >= 0;
        var porTel = qd.length >= 3 && A.digits(c.telefone).indexOf(qd) >= 0;
        if (!porNome && !porTel) return false;
      }
      if (S.reg === "goiania" && !c.regiaoGoiania) return false;
      if (S.reg === "fora" && c.regiaoGoiania) return false;
      if (S.comp) {
        if (!c.pedidos.length) return false;
        var d = diasDesde(ultimo(c));
        if (S.comp === "30" && d > 30) return false;
        if (S.comp === "90" && d > 90) return false;
        if (S.comp === "parado" && d <= 182) return false;
      }
      if (S.tag && !c.etiquetas.some(function (t) { return sem(t) === sem(S.tag); })) return false;
      return true;
    }).sort(function (a, b) {
      if (S.ord === "nome") return a.nome.localeCompare(b.nome, "pt-BR");
      if (S.ord === "total") return gasto(b) - gasto(a) || a.nome.localeCompare(b.nome, "pt-BR");
      var ua = ultimo(a), ub = ultimo(b);
      return ua < ub ? 1 : ua > ub ? -1 : a.nome.localeCompare(b.nome, "pt-BR");
    });
  }

  /* ---------- pedaços de HTML ---------- */
  function etiquetas(c) { return c.etiquetas.map(function (t) { return '<span class="ctag">' + A.esc(t) + "</span>"; }).join(""); }
  function seloMsg(c) {
    return c.aceitaNovidades
      ? '<span class="cbadge cbadge--sim">Aceita novidades</span>'
      : '<span class="cbadge cbadge--nao">Não recebe mensagens</span>';
  }
  function chips(lista, atual, attr) {
    return lista.map(function (s) {
      return '<button class="chip" type="button" ' + attr + '="' + A.esc(s.id) + '" aria-pressed="' + (atual === s.id) + '">' + A.esc(s.nome) + "</button>";
    }).join("");
  }
  function linha(c) {
    var u = ultimo(c);
    return '<li><button class="crow" type="button" data-cli-open="' + A.esc(c.id) + '">' +
      '<span class="crow__who"><span class="crow__name">' + A.esc(c.nome) + "</span>" +
        (c.novoDaLoja ? '<span class="tag-demo">Novo</span>' : "") + etiquetas(c) + "</span>" +
      '<span class="crow__c crow__tel"><span class="crow__k">Telefone </span>' + A.esc(c.telefone) + "</span>" +
      '<span class="crow__c crow__city"><span class="crow__k">Cidade </span>' + A.esc(c.cidade) + "</span>" +
      '<span class="crow__c crow__n"><span class="crow__k">Pedidos </span>' + c.pedidos.length + "</span>" +
      '<span class="crow__c crow__total"><span class="crow__k">Total gasto </span>' + A.fmt(gasto(c)) + (algumFrete(c) ? '<span class="crow__frete"> + frete</span>' : "") + "</span>" +
      '<span class="crow__c crow__last"><span class="crow__k">Último pedido </span>' + (u ? data(u) : "Ainda não comprou") + "</span>" +
    "</button></li>";
  }
  function estado(tipo) {
    if (tipo === "carregando") {
      return '<div class="cstate" role="status"><span class="cspin" aria-hidden="true"></span><p class="cstate__t">Carregando clientes…</p></div>' +
        '<ul class="clist clist--sk" aria-hidden="true">' + [1, 2, 3, 4].map(function () { return '<li><span class="crow crow--sk"><span></span><span></span><span></span></span></li>'; }).join("") + "</ul>";
    }
    if (tipo === "vazio") {
      return '<div class="cstate"><p class="cstate__t">Nenhum cliente ainda</p><p class="cstate__p">Quando alguém criar conta ou comprar na loja, aparece aqui.</p></div>';
    }
    if (tipo === "nada") {
      return '<div class="cstate"><p class="cstate__t">Nenhum cliente encontrado</p><p class="cstate__p">' +
        (S.q.trim() ? "Nada com “" + A.esc(S.q.trim()) + "”. Confira o nome ou o telefone, ou limpe os filtros." : "Nenhum cliente com esses filtros.") +
        '</p><button class="btn btn--sm btn--ghost" type="button" data-cli-clear>Limpar busca e filtros</button></div>';
    }
    return '<div class="cstate cstate--erro" role="alert"><p class="cstate__t">Não deu para carregar os clientes</p><p class="cstate__p">Confira a internet e tente de novo. Se continuar, avise o suporte.</p>' +
      '<button class="btn btn--sm" type="button" data-cli-retry>Tentar de novo</button></div>';
  }

  /* ---------- tela ---------- */
  function render() {
    var box = $("[data-cli-wrap]");
    if (!box) return;
    var temDados = S.estado === "ok" && S.lista.length > 0;
    var stats = $("[data-cli-stats]");
    var mes = new Date().getMonth(), ano = new Date().getFullYear();
    var n = function (v) { return S.estado === "ok" ? v : "–"; };
    var novos = S.lista.filter(function (c) { var d = new Date(c.cadastro); return d.getMonth() === mes && d.getFullYear() === ano; }).length;
    var voltaram = S.lista.filter(function (c) { return c.pedidos.length > 1; }).length;
    stats.innerHTML =
      '<li class="stat"><span class="stat__n">' + n(S.lista.length) + '</span><span class="stat__l">Clientes</span></li>' +
      '<li class="stat"><span class="stat__n">' + n(novos) + '</span><span class="stat__l">Novos em ' + MESES[mes] + "</span></li>" +
      '<li class="stat"><span class="stat__n">' + n(voltaram) + '</span><span class="stat__l">Compraram mais de uma vez</span></li>';

    $("[data-cli-filters]").hidden = !temDados;
    $("[data-cli-head]").hidden = !temDados;
    if (temDados) {
      $("[data-cli-reg]").innerHTML = chips(REGIOES, S.reg, "data-cli-reg-v");
      $("[data-cli-comp]").innerHTML = chips(COMPRAS, S.comp, "data-cli-comp-v");
      var tags = tagsDe(S.lista);
      if (S.tag && !tags.some(function (t) { return sem(t) === sem(S.tag); })) S.tag = "";
      $("[data-cli-tagbox]").hidden = !tags.length;
      $("[data-cli-tag]").innerHTML = chips([{ id: "", nome: "Todas" }].concat(tags.map(function (t) { return { id: t, nome: t }; })), S.tag, "data-cli-tag-v");
      var sel = $("[data-cli-ord]");
      if (sel.value !== S.ord) sel.value = S.ord;
      var busca = $("[data-cli-search]");
      if (busca.value !== S.q) busca.value = S.q;
    }

    var lista = $("[data-cli-list]");
    var conta = $("[data-cli-count]");
    if (S.estado === "carregando" || S.estado === "inicio") { conta.textContent = ""; lista.innerHTML = estado("carregando"); return; }
    if (S.estado === "erro") { conta.textContent = ""; lista.innerHTML = estado("erro"); return; }
    if (!S.lista.length) { conta.textContent = ""; lista.innerHTML = estado("vazio"); return; }
    var l = filtrar();
    conta.textContent = l.length === S.lista.length ? plural(l.length, "cliente", "clientes") : l.length + " de " + plural(S.lista.length, "cliente", "clientes");
    lista.innerHTML = l.length ? '<ul class="clist">' + l.map(linha).join("") + "</ul>" : estado("nada");
  }

  function carregar() {
    if (S.estado !== "ok") { S.estado = "carregando"; render(); }
    A.clientesAPI.listar().then(function (l) {
      S.lista = l; S.estado = "ok"; render();
      if (S.aberto) { var c = acha(S.aberto); if (c && !$("#client-modal").hidden) ficha(c, true); }
    }, function () {
      S.estado = "erro"; render();
    });
  }
  function acha(id) { return S.lista.filter(function (c) { return c.id === id; })[0]; }
  function trocar(c) { S.lista = S.lista.map(function (x) { return x.id === c.id ? c : x; }); }

  /* ---------- ficha do cliente ---------- */
  function linhaPedido(p) {
    var tem = A.painel && A.painel.temPedido(p.id);
    var onde = p.status === "enviado" ? "Histórico" : "Entregas";
    return '<li class="cped">' +
      '<div class="cped__a"><span class="cped__n">Pedido nº ' + A.esc(p.id) + '</span><span class="cped__d">' + data(p.data) + "</span></div>" +
      '<p class="cped__i">' + A.esc(p.itens.map(function (i) { return i.q + "x " + i.nome; }).join(", ")) + "</p>" +
      '<div class="cped__b"><span class="cped__t">' + A.fmt(p.total) + (p.freteCalcular ? " + frete" : "") + '</span><span class="st st--' + A.esc(p.status) + '">' + (STATUS[p.status] || A.esc(p.status)) + "</span>" +
        (tem
          ? '<button class="btn btn--sm btn--light cped__go" type="button" data-cli-pedido="' + A.esc(p.id) + '">Ver em ' + onde + '<span class="sr-only">: pedido nº ' + A.esc(p.id) + "</span></button>"
          : '<span class="cped__old">Pedido antigo de exemplo: abre na versão final</span>') +
      "</div></li>";
  }
  function endTxt(e) {
    return A.esc(e.rua + ", " + e.numero + (e.complemento ? " " + e.complemento : "")) + "<br>" + A.esc(e.bairro + ", " + e.cidade + ", CEP " + e.cep);
  }
  function blocoTags(c) {
    return '<ul class="cf__tags" aria-label="Etiquetas de ' + A.esc(c.nome) + '">' +
      (c.etiquetas.length ? c.etiquetas.map(function (t, i) {
        return '<li class="ctag ctag--edit">' + A.esc(t) + '<button type="button" class="ctag__x" data-cli-tag-rm="' + i + '" aria-label="Tirar a etiqueta ' + A.esc(t) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></li>';
      }).join("") : '<li class="cf__none">Sem etiquetas.</li>') + "</ul>";
  }
  function ficha(c, manterFoco) {
    S.aberto = c.id;
    var m = $("#client-modal");
    $("#client-title").textContent = c.nome;
    var dig = A.digits(c.telefone);
    var todas = tagsDe(S.lista);
    var tot = gasto(c);
    var row = function (k, v) { return "<dt>" + k + "</dt><dd>" + v + "</dd>"; };
    $("[data-client-body]").innerHTML =
      '<p class="demo-note">' + (c.novoDaLoja ? "Cliente criado pelo pedido que você acabou de fazer na loja de demonstração." : "Cliente de exemplo, com dados fictícios.") + "</p>" +
      '<div class="cf__top">' + seloMsg(c) + '<span class="cf__since">Cliente desde ' + data(c.cadastro) + "</span></div>" +
      (c.aceitaNovidades ? "" : '<p class="cf__hint">Pode falar sobre os pedidos. Não mande novidades nem promoções.</p>') +

      '<section class="cf__sec" aria-labelledby="cf-contato"><h3 class="cf__h" id="cf-contato">Contato</h3><dl class="od cf__dl">' +
        row("Telefone", '<span class="cf__tel">' + A.esc(c.telefone) + '</span> <a class="btn btn--sm btn--light cf__wa" href="https://wa.me/55' + dig + '" target="_blank" rel="noopener">' + A.icons.wa + 'WhatsApp<span class="sr-only"> de ' + A.esc(c.nome) + " (abre em nova aba)</span></a>") +
        (c.email ? row("E-mail", A.esc(c.email)) : "") +
        row("Nascimento", c.nascimento ? A.esc(c.nascimento) : '<span class="muted">Não informou</span>') +
      "</dl></section>" +

      '<section class="cf__sec" aria-labelledby="cf-end"><h3 class="cf__h" id="cf-end">' + (c.enderecos.length === 1 ? "Endereço" : "Endereços") + '</h3><ul class="cf__ends">' +
        c.enderecos.map(function (e, i) { return '<li><span class="cf__lbl">' + A.esc(e.rotulo || "Endereço") + (i === 0 && c.enderecos.length > 1 ? " · principal" : "") + "</span>" + endTxt(e) + "</li>"; }).join("") +
      "</ul></section>" +

      '<section class="cf__sec" aria-labelledby="cf-ped"><h3 class="cf__h" id="cf-ped">Pedidos</h3>' +
        '<p class="cf__sum">' + plural(c.pedidos.length, "pedido", "pedidos") + (c.pedidos.length ? " · " + A.fmt(tot) + (algumFrete(c) ? " + frete" : "") + " no total" : "") + "</p>" +
        (c.pedidos.length ? '<ul class="cf__peds">' + c.pedidos.map(linhaPedido).join("") + "</ul>" : '<p class="cf__none">Ainda não fez pedido. Tem conta na loja.</p>') +
      "</section>" +

      '<section class="cf__sec" aria-labelledby="cf-tags"><h3 class="cf__h" id="cf-tags">Etiquetas</h3>' +
        '<div data-cli-tags>' + blocoTags(c) + "</div>" +
        '<div class="cf__add"><label class="sr-only" for="cf-tag-in">Nova etiqueta</label>' +
          '<input id="cf-tag-in" type="text" maxlength="' + MAX_TAG + '" autocomplete="off" list="cf-tag-sug" placeholder="Ex.: VIP, atacado" data-cli-tag-in aria-describedby="cf-tag-msg">' +
          '<datalist id="cf-tag-sug">' + todas.map(function (t) { return '<option value="' + A.esc(t) + '">'; }).join("") + "</datalist>" +
          '<button class="btn btn--sm" type="button" data-cli-tag-add>Adicionar</button></div>' +
        '<p class="cf__msg" id="cf-tag-msg" role="status"></p>' +
      "</section>" +

      '<section class="cf__sec" aria-labelledby="cf-obs"><h3 class="cf__h" id="cf-obs">Observações internas</h3>' +
        '<p class="cf__note">Só a loja vê. O cliente nunca vê este campo.</p>' +
        '<p class="cf__warn" id="cf-obs-warn">Não anote dados de saúde, como receita de grau.</p>' +
        '<label class="sr-only" for="cf-obs-in">Observações internas sobre ' + A.esc(c.nome) + "</label>" +
        '<textarea id="cf-obs-in" class="cf__ta" rows="4" maxlength="' + MAX_OBS + '" data-cli-obs aria-describedby="cf-obs-warn cf-obs-cnt">' + A.esc(c.observacoes) + "</textarea>" +
        '<div class="cf__obsb"><span class="cf__cnt" id="cf-obs-cnt" data-cli-obs-cnt>' + c.observacoes.length + " de " + MAX_OBS + " caracteres</span>" +
          '<button class="btn btn--sm" type="button" data-cli-obs-save>Salvar observações</button></div>' +
        '<p class="cf__msg" role="status" data-cli-obs-msg></p>' +
      "</section>";
    if (!manterFoco) A.openModal(m);
  }

  function msgTag(t) { $("#cf-tag-msg").textContent = t; }
  function salvarTags(c, novas, msg) {
    var btn = $("[data-cli-tag-add]"), inp = $("[data-cli-tag-in]");
    btn.disabled = true;
    return A.clientesAPI.salvarEtiquetas(c.id, novas).then(function (nc) {
      trocar(nc);
      $("[data-cli-tags]").innerHTML = blocoTags(nc);
      btn.disabled = false;
      msgTag(msg);
      render();
      inp.focus();
    }, function () {
      btn.disabled = false;
      msgTag("Não deu para salvar a etiqueta. Tente de novo.");
    });
  }
  function addTag() {
    var c = acha(S.aberto); if (!c) return;
    var inp = $("[data-cli-tag-in]");
    var t = inp.value.replace(/\s+/g, " ").trim();
    if (!t) { msgTag("Escreva a etiqueta antes de adicionar."); inp.focus(); return; }
    if (c.etiquetas.some(function (x) { return sem(x) === sem(t); })) { msgTag("“" + t + "” já está nesta ficha."); inp.focus(); return; }
    if (c.etiquetas.length >= MAX_TAGS) { msgTag("Até " + MAX_TAGS + " etiquetas por cliente. Tire uma para pôr outra."); inp.focus(); return; }
    /* usa a grafia de uma etiqueta que já existe em outro cliente (VIP e vip viram uma só) */
    var igual = tagsDe(S.lista).filter(function (x) { return sem(x) === sem(t); })[0];
    t = igual || t.charAt(0).toUpperCase() + t.slice(1);
    salvarTags(c, c.etiquetas.concat([t]), "Etiqueta “" + t + "” adicionada.").then(function () { var i = $("[data-cli-tag-in]"); if (i) i.value = ""; });
  }
  function rmTag(i) {
    var c = acha(S.aberto); if (!c) return;
    var t = c.etiquetas[i];
    salvarTags(c, c.etiquetas.filter(function (_, k) { return k !== i; }), "Etiqueta “" + t + "” tirada.");
  }
  function salvarObs() {
    var c = acha(S.aberto); if (!c) return;
    var ta = $("[data-cli-obs]"), btn = $("[data-cli-obs-save]"), msg = $("[data-cli-obs-msg]");
    btn.disabled = true; btn.textContent = "Salvando…"; msg.textContent = "";
    A.clientesAPI.salvarObservacoes(c.id, ta.value).then(function (nc) {
      trocar(nc);
      btn.disabled = false; btn.textContent = "Salvar observações";
      msg.textContent = "Observações salvas.";
    }, function () {
      btn.disabled = false; btn.textContent = "Salvar observações";
      msg.textContent = "Não deu para salvar. Tente de novo.";
    });
  }

  function limpar() { S.q = ""; S.reg = ""; S.comp = ""; S.tag = ""; render(); }

  function eventos() {
    var box = $("[data-cli-wrap]");
    box.addEventListener("click", function (e) {
      var t = e.target;
      var b;
      if ((b = t.closest("[data-cli-reg-v]"))) { S.reg = b.getAttribute("data-cli-reg-v"); render(); return; }
      if ((b = t.closest("[data-cli-comp-v]"))) { S.comp = b.getAttribute("data-cli-comp-v"); render(); return; }
      if ((b = t.closest("[data-cli-tag-v]"))) { S.tag = b.getAttribute("data-cli-tag-v"); render(); return; }
      if (t.closest("[data-cli-clear]") || t.closest("[data-cli-clear-top]")) { limpar(); var s = $("[data-cli-search]"); if (s && !s.closest("[hidden]")) s.focus(); return; }
      if (t.closest("[data-cli-retry]")) { carregar(); return; }
      if ((b = t.closest("[data-cli-open]"))) { var c = acha(b.getAttribute("data-cli-open")); if (c) ficha(c); }
    });
    $("[data-cli-search]").addEventListener("input", function (e) { S.q = e.target.value; render(); });
    $("[data-cli-ord]").addEventListener("change", function (e) { S.ord = e.target.value; render(); });

    var m = $("#client-modal");
    m.addEventListener("click", function (e) {
      var t = e.target, b;
      if (t.closest("[data-cli-tag-add]")) { addTag(); return; }
      if ((b = t.closest("[data-cli-tag-rm]"))) { rmTag(+b.getAttribute("data-cli-tag-rm")); return; }
      if (t.closest("[data-cli-obs-save]")) { salvarObs(); return; }
      if ((b = t.closest("[data-cli-pedido]"))) {
        m.hidden = true;
        if (!document.querySelector(".modal:not([hidden]), .drawer:not([hidden])")) document.body.classList.remove("is-locked");
        A.painel.abrirPedido(b.getAttribute("data-cli-pedido"));
      }
    });
    m.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.matches("[data-cli-tag-in]")) { e.preventDefault(); addTag(); }
    });
    m.addEventListener("input", function (e) {
      if (e.target.matches("[data-cli-obs]")) {
        $("[data-cli-obs-cnt]").textContent = e.target.value.length + " de " + MAX_OBS + " caracteres";
        $("[data-cli-obs-msg]").textContent = "";
      }
      if (e.target.matches("[data-cli-tag-in]")) msgTag("");
    });
  }

  A.clientesUI = {
    /* chamada pelo painel toda vez que a aba Clientes abre */
    mostrar: function () { carregar(); },
    iniciar: function () {
      if (!$("[data-cli-wrap]")) return;
      $("[data-cli-ord]").innerHTML = ORDENS.map(function (o) { return '<option value="' + o.id + '">' + o.nome + "</option>"; }).join("");
      eventos();
    }
  };
})();

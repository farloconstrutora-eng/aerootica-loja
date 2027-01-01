/* Aero Ótica — aba Página inicial do painel: a imagem de cada foto do topo, o botão e o produto para onde ele leva.
   Um cartão por foto; clicou, abre a janela com a prévia. Dados: AeroAPI.admin.topo e salvarTopo (server/topo.js).
   Usa A.painel (js/painel.js) para 401/403. Visual do botão: css/topo.css. Visual desta aba: css/topo-painel.css. */
(function () {
  "use strict";
  var A = window.AERO, API = window.AeroAPI;
  if (!A || !API) return;

  var PADRAO = "Ver óculos", MOSTRAR = 24;   /* MOSTRAR = produtos na lista antes de pedir para refinar a busca */
  var S = { estado: "inicio", fotos: [], erro: "" };
  var prods = null;       /* produtos da loja, buscados na primeira janela aberta */
  var E = null;           /* foto aberta: { foto, ativo, texto, p (produto), corId, sumiu, arquivo (foto nova a enviar), original (voltar à do site), url (prévia local) } */

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return A.esc(s == null ? "" : s); }
  function sem(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function fotoSite(n) { return "../assets/img/site/topo-" + n + "-480.webp?v=2"; }
  function fotoTopo(f) { return f.imagem ? f.imagem.url480 : fotoSite(f.foto); }
  function fotoProd(p, cor) { var f = A.foto(A.cor(p, cor), 0) || A.foto(p, 0); return f && f.url; }
  function mini(url) { return url ? '<img src="' + esc(url) + '" alt="" loading="lazy" decoding="async">' : '<span class="tsem" aria-hidden="true"></span>'; }
  function ajuda(id, oque, txt) {
    return '<span class="tajuda"><button type="button" data-tajuda aria-expanded="false" aria-controls="' + id + '" aria-label="Ajuda: ' + esc(oque) + '">i</button>' +
      '<span class="tajuda__txt" id="' + id + '" role="note" hidden>' + txt + "</span></span>";
  }

  /* ---------- cartões ---------- */
  function carregar() {
    if (S.estado !== "ok") { S.estado = "carregando"; render(); }
    return A.painel.chamar(API.admin.topo()).then(function (r) {
      S.fotos = r.fotos; S.estado = "ok"; A.painel.atualizou(); render();
    }, function (e) {
      if (S.estado === "ok") { A.painel.naoAtualizou(e); return; }
      S.estado = "erro"; S.erro = A.painel.msg(e); render();
    });
  }
  function selo(f) {
    if (!f.ativo) return '<span class="psit psit--inativo">Sem botão</span>';
    if (f.produtoId && !f.produto) return '<span class="psit psit--esgotado">Produto fora da loja</span>';
    if (!f.produto) return '<span class="psit psit--acabando">Falta o produto</span>';
    return '<span class="psit">Ligado</span>';
  }
  function resumo(f) {
    if (!f.produto) return f.ativo ? "Leva para a vitrine" : "";
    return esc(f.produto.nome) + (f.produto.cor ? " · " + esc(f.produto.cor.nome) : "");
  }
  function render() {
    var box = $("[data-topo-list]");
    if (!box) return;
    if (S.estado === "erro") {
      box.innerHTML = '<div class="cstate cstate--erro" role="alert"><p class="cstate__t">Não deu para carregar as fotos do topo.</p><p class="cstate__p">' + esc(S.erro) + '</p><button class="btn btn--sm" type="button" data-topo-retry>Tentar de novo</button></div>';
      return;
    }
    if (S.estado !== "ok") { box.innerHTML = '<div class="cstate" role="status"><span class="cspin" aria-hidden="true"></span><p class="cstate__t">Carregando…</p></div>'; return; }
    box.innerHTML = '<h3 class="ttit">Fotos do topo ' +
      ajuda("ta-topo", "fotos do topo", "São as 5 fotos que passam no topo da loja. Em cada uma dá para trocar a imagem e escolher para qual produto o botão leva. Sem produto, ou se o produto sair da loja, o botão leva para a vitrine. A foto nova é cortada em pé, no formato 3 por 4, puxando para o rosto.") + "</h3>" +
      '<ul class="tlist">' + S.fotos.map(function (f) {
        return '<li><button class="tcard" type="button" data-topo-edit="' + f.foto + '">' +
          '<span class="tcard__foto"><img src="' + esc(fotoTopo(f)) + '" alt="" width="480" height="640" decoding="async"></span>' +
          '<span class="tcard__txt"><span class="tcard__nome">Foto ' + f.foto + "</span>" + selo(f) +
          '<span class="tcard__res">' + resumo(f) + '</span><span class="tcard__ed" aria-hidden="true">Editar</span></span></button></li>';
      }).join("") + "</ul>";
  }

  /* ---------- janela ---------- */
  function buscarProds() {
    if (prods) return Promise.resolve(prods);
    return A.painel.chamar(API.admin.produtos({ ativo: true })).then(function (r) { return (prods = r.itens); });
  }
  function abrir(n) {
    var f = S.fotos.filter(function (x) { return x.foto === n; })[0];
    if (!f) return;
    soltarUrl();
    E = { foto: n, f: f, ativo: f.ativo, texto: f.texto, p: null, corId: f.corId, sumiu: !!(f.produtoId && !f.produto), carregando: true, arquivo: null, original: false, url: null };
    $("[data-topo-titulo]").textContent = "Foto " + n;
    $("#topo-arquivo").value = "";
    $("[data-topo-err]").textContent = "";
    $("[data-topo-ok]").textContent = "Salvar";   /* a foto anterior pode ainda estar sendo enviada */
    $("#topo-ativo").checked = E.ativo;
    $("#topo-texto").value = E.texto;
    prods = null;   /* o cadastro pode ter mudado desde a última vez */
    desenhar();
    A.openModal($("#topo-modal"));
    buscarProds().then(function (l) {
      if (!E || E.foto !== n) return;
      E.carregando = false;
      if (f.produto) {
        E.p = l.filter(function (p) { return p.id === f.produto.id; })[0] || null;
        E.corId = f.produto.cor ? f.produto.cor.id : null;
      }
      desenhar();
    }, function (e) {
      if (!E || E.foto !== n) return;
      E.carregando = false; E.falhou = true;
      $("[data-topo-err]").textContent = A.painel.msg(e);
      desenhar();
    });
  }
  function desenhar() {
    previa();
    imagem();
    $("[data-topo-campos]").hidden = !E.ativo;
    $("[data-topo-ok]").disabled = E.carregando || E.falhou;
    var box = $("[data-topo-prod]"), cores = E.p ? A.cores(E.p) : [];
    if (E.carregando) { box.innerHTML = '<p class="tvazio" role="status">Carregando os produtos…</p>'; return; }
    if (E.falhou) { box.innerHTML = '<button class="btn btn--sm btn--light" type="button" data-topo-prods>Tentar de novo</button>'; return; }
    if (E.p) {
      box.innerHTML = '<div class="tesc">' + mini(fotoProd(E.p, E.corId)) + '<span class="tesc__n">' + esc(E.p.nome) + "<small>" + API.centavos(precoDe(E.p)) + "</small></span>" +
        '<button class="btn btn--sm btn--light" type="button" data-topo-trocar>Trocar</button></div>' +
        (cores.length ? '<div class="field"><label for="topo-cor">Cor</label><select id="topo-cor"><option value="">A primeira cor</option>' + cores.map(function (c) {
          return '<option value="' + esc(c.id) + '"' + (c.id === E.corId ? " selected" : "") + ">" + esc(c.nome) + "</option>";
        }).join("") + "</select></div>" : "");
      return;
    }
    box.innerHTML = (E.sumiu ? '<p class="talerta">O produto escolhido antes saiu da loja. Escolha outro.</p>' : "") +
      '<label class="sr-only" for="topo-busca">Buscar produto</label>' +
      '<input class="tbusca" id="topo-busca" type="search" placeholder="Nome, marca, cor ou nº" autocomplete="off" spellcheck="false">' +
      '<div class="tres" data-topo-res></div>';
    resultados("");
  }
  function precoDe(p) { var o = A.promo(p); return o ? o.por : p.preco; }
  function resultados(q) {
    var b = sem(q).trim(), num = /^(a|n[º°o]?\.?\s*)?(\d+)$/.exec(b);
    var l = prods.filter(function (p) {
      if (!b) return true;
      if (num) return +p.id.slice(1) === +num[2];
      return sem([p.nome, p.marca].concat(A.cores(p).map(function (c) { return c.nome; })).join(" ")).indexOf(b) >= 0;
    });
    $("[data-topo-res]").innerHTML = l.length
      ? '<ul class="tres__l">' + l.slice(0, MOSTRAR).map(function (p) {
          return '<li><button type="button" class="tres__b" data-topo-usar="' + esc(p.id) + '">' + mini(fotoProd(p)) + "<span>" + esc(p.nome) + "<small>" + API.centavos(precoDe(p)) + (p.estoque ? "" : " · esgotado") + "</small></span></button></li>";
        }).join("") + "</ul>" + (l.length > MOSTRAR ? '<p class="tvazio">Mais ' + (l.length - MOSTRAR) + ". Use a busca para achar.</p>" : "")
      : '<p class="tvazio" role="status">Nenhum produto com esse nome.</p>';
  }
  /* a imagem na prévia: a nova escolhida (ainda não salva), a original do site, ou a que está no ar */
  function imagem() {
    $("[data-topo-foto]").src = E.url || (E.original ? fotoSite(E.foto) : fotoTopo(E.f));
    $("[data-topo-original]").hidden = !(E.arquivo || (E.f.imagem && !E.original));
  }
  function soltarUrl(x) { x = x || E; if (x && x.url) { URL.revokeObjectURL(x.url); x.url = null; } }
  function escolheu(arq) {
    $("[data-topo-err]").textContent = "";
    if (!arq) return;
    if (!/^image\/(jpeg|png|webp)$/.test(arq.type)) { $("[data-topo-err]").textContent = "Use uma foto JPG, PNG ou WebP."; return; }
    soltarUrl();
    E.arquivo = arq; E.original = false; E.url = URL.createObjectURL(arq);
    imagem();
  }
  function previa() {
    var b = $("[data-topo-previa]");
    b.hidden = !E.ativo;
    $("span", b).textContent = E.texto.trim() || PADRAO;
  }
  function guardar(n, f) { S.fotos = S.fotos.map(function (x) { return x.foto === n ? f : x; }); if (E && E.foto === n) E.f = f; }
  function salvar(btn) {
    var n = E.foto, aqui = E;
    btn.disabled = true; btn.textContent = "Salvando…";
    $("[data-topo-err]").textContent = "";
    /* primeiro a imagem (se mudou), depois o botão; se o botão falhar, a imagem já enviada fica valendo */
    /* foto de celular passa fácil do limite do servidor (5 MB): reduzida aqui, como na aba Produtos */
    var foto = aqui.arquivo ? A.caber(aqui.arquivo).then(function (a) { return A.painel.chamar(API.admin.enviarFotoTopo(n, a)); })
      : aqui.original ? A.painel.chamar(API.admin.apagarFotoTopo(n)) : null;
    Promise.resolve(foto && foto.then(function (f) {
      guardar(n, f); soltarUrl(aqui); aqui.arquivo = null; aqui.original = false; render();
    })).then(function () {
      return A.painel.chamar(API.admin.salvarTopo(n, { ativo: aqui.ativo, texto: aqui.texto.trim(), produtoId: aqui.p ? aqui.p.id : null, corId: aqui.p ? aqui.corId : null }));
    }).then(function (f) {
      guardar(n, f);
      render();
      if (E !== aqui || $("#topo-modal").hidden) return;   /* fechou, ou já abriu outra, enquanto salvava */
      A.closeModal($("#topo-modal"));
      $("[data-tab-msg]").textContent = "Foto " + n + " salva.";
      var c = $('[data-topo-edit="' + n + '"]'); if (c) c.focus();
    }, function (e) {
      if (E !== aqui || $("#topo-modal").hidden) { $("[data-tab-msg]").textContent = "A foto " + n + " não foi salva. " + A.painel.msg(e); return; }
      btn.disabled = false; btn.textContent = "Salvar";
      imagem();
      $("[data-topo-err]").textContent = (e && e.campos && Object.keys(e.campos).map(function (k) { return e.campos[k]; })[0]) || A.painel.msg(e);
    });
  }

  function fecharAjudas(menos) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-tajuda][aria-expanded="true"]'), function (b) {
      if (b === menos) return;
      b.setAttribute("aria-expanded", "false"); b.nextElementSibling.hidden = true;
    });
  }
  function eventos() {
    document.addEventListener("click", function (e) {
      var t = e.target, b = t.closest("[data-tajuda]");
      fecharAjudas(b);
      if (b) { var abre = b.getAttribute("aria-expanded") !== "true"; b.setAttribute("aria-expanded", abre); b.nextElementSibling.hidden = !abre; return; }
      if (t.closest("[data-topo-retry]")) { S.estado = "inicio"; carregar(); return; }
      if ((b = t.closest("[data-topo-edit]"))) { abrir(+b.getAttribute("data-topo-edit")); return; }
      if (!E) return;
      if (t.closest("[data-topo-prods]")) { abrir(E.foto); return; }
      if (t.closest("[data-topo-original]")) { soltarUrl(); E.arquivo = null; E.original = !!E.f.imagem; $("#topo-arquivo").value = ""; imagem(); $("#topo-arquivo").focus(); return; }
      if (t.closest("[data-topo-trocar]")) { E.p = null; E.corId = null; E.sumiu = false; desenhar(); $("#topo-busca").focus(); return; }
      if ((b = t.closest("[data-topo-usar]"))) {
        E.p = prods.filter(function (p) { return p.id === b.getAttribute("data-topo-usar"); })[0];
        E.corId = null; desenhar(); $("[data-topo-trocar]").focus(); return;
      }
      if ((b = t.closest("[data-topo-ok]"))) salvar(b);
    });
    $("#topo-modal").addEventListener("input", function (e) {
      if (!E) return;
      if (e.target.id === "topo-ativo") { E.ativo = e.target.checked; desenhar(); }
      if (e.target.id === "topo-texto") { E.texto = e.target.value; previa(); }
      if (e.target.id === "topo-busca") resultados(e.target.value);
      if (e.target.id === "topo-arquivo") escolheu(e.target.files && e.target.files[0]);
      if (e.target.id === "topo-cor") { E.corId = e.target.value || null; $(".tesc img, .tesc .tsem").outerHTML = mini(fotoProd(E.p, E.corId)); }
    });
    /* Esc fecha primeiro a ajuda aberta, e só depois a janela */
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !document.querySelector('[data-tajuda][aria-expanded="true"]')) return;
      e.stopPropagation(); fecharAjudas();
    }, true);
  }

  /* mexeu na janela e ainda não salvou? (para a sessão que cai não jogar fora) */
  function editando() {
    if (!E || $("#topo-modal").hidden || E.carregando) return false;
    var f = E.f;
    return !!(E.arquivo || E.original) || E.ativo !== f.ativo || E.texto !== f.texto || (E.p ? E.p.id : null) !== (f.produto ? f.produto.id : null) || (E.corId || null) !== (f.produto && f.produto.cor ? f.produto.cor.id : null);
  }

  A.topoUI = { mostrar: function () { carregar(); }, editando: editando };
  A.ready(function () { if ($("[data-topo-wrap]")) eventos(); });
})();

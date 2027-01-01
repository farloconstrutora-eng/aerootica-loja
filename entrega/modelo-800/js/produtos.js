/* Aero Ótica — aba Produtos do painel (etapa 6, FARLO-55). Substitui a aba Estoque da demo v5.
   FARLO-70: foto obrigatória (capa e ordem), preço promocional e tela própria Criar/Editar produto com prévia da loja.
   Dados só pelo AeroAPI.admin: produtos, criarProduto, salvarProduto, apagarProduto, enviarFoto, apagarFoto, ordenarFotos, ajustarEstoque
   e, para as cores (FARLO-208), criarCor, salvarCor, apagarCor e ordenarCores (as fotos da cor usam as mesmas chamadas de foto, com a cor no fim).
   Preço em centavos (contrato §1). Textos: .site-build/copy/textos-entrega.md §3.4. Usa A.painel (js/painel.js) para 401/403 e confirmação. */
(function () {
  "use strict";
  var A = window.AERO, API = window.AeroAPI;
  if (!A || !API) return;

  var ACABANDO = 2;   /* provisório (Nami §3.4): "Acabando" = 1 ou 2 no estoque */
  /* Tipo da peça (FARLO-198, Pedro 22/12): o campo "categoria" volta para a tela como "Tipo", obrigatório.
     armacoes = Óculos de grau, sol = Óculos de sol (rótulos em A.TIPOS, aero.js). */
  var TIPOS = A.TIPOS;
  var LINHAS = { propria: "Marca própria", grife: "Grife" };
  var FILTROS = [{ id: "", nome: "Todos" }, { id: "ativos", nome: "Ativos" }, { id: "inativos", nome: "Inativos" }, { id: "esgotados", nome: "Esgotados" }, { id: "acabando", nome: "Acabando" }];
  var S = { estado: "inicio", lista: [], q: "", f: "", erro: "", entrada: null, venda: null, /* entrada e venda = id do produto com aquele quadro aberto */
    carga: 0, novos: {}, velha: false, abrindo: 0 };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return A.esc(s == null ? "" : s); }
  function money(c) { return API.centavos(c || 0); }
  function P() { return A.painel; }
  function sem(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
  function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function acha(id) { return S.lista.filter(function (p) { return p.id === id; })[0]; }
  function trocar(p) {
    var achou = false;
    S.novos[p.id] = p;
    S.lista = S.lista.map(function (x) { if (x.id === p.id) { achou = true; return p; } return x; });
    if (!achou) S.lista.unshift(p);
  }
  function situacao(p) { return !p.ativo ? "inativo" : p.estoque === 0 ? "esgotado" : p.estoque <= ACABANDO ? "acabando" : "ativo"; }
  var SIT_TXT = { ativo: "Ativo", inativo: "Inativo", esgotado: "Esgotado", acabando: "Acabando" };
  /* Aviso por cor (FARLO-223): cores à venda com estoque próprio em 0 ("esgotado") ou até ACABANDO ("acabando").
     Fica de fora o produto escondido e o que já esgotou inteiro: nesses vale só o total, como sempre. */
  function coresEm(p, sit) {
    if (!p.ativo || p.estoque === 0) return [];
    return A.cores(p).filter(function (c) {
      if (c.estoque == null) return false;
      var n = A.estoqueCor(p, c);
      return sit === "esgotado" ? n === 0 : n > 0 && n <= ACABANDO;
    });
  }
  /* a mesma regra vale para os números do topo e para os filtros */
  function temEsgotado(p) { return p.estoque === 0 || coresEm(p, "esgotado").length > 0; }
  function temAcabando(p) { return (p.estoque > 0 && p.estoque <= ACABANDO) || coresEm(p, "acabando").length > 0; }
  function selosCor(p) {
    return ["esgotado", "acabando"].map(function (sit) {
      return coresEm(p, sit).map(function (c) { return ' <span class="psit psit--cor psit--' + sit + '">' + esc(c.nome) + " " + sit + "</span>"; }).join("");
    }).join("");
  }
  function seloSit(p) { var s = situacao(p); return '<span class="psit psit--' + s + '">' + SIT_TXT[s] + "</span>"; }
  /* lista: com promoção valendo, selo "Promoção" e o preço promocional embaixo do normal riscado */
  function seloPromo(p) { return A.promo(p) ? ' <span class="psit psit--promo">Promoção</span>' : ""; }
  function seloPose(p) { return p.vitrine && p.vitrine.modo === "pose" ? ' <span class="psit psit--pose">Com pose</span>' : ""; }
  function precoLinha(p) {
    var o = A.promo(p);
    return o ? '<s class="prow__old"><span class="sr-only">De </span>' + money(o.de) + '</s> <span class="prow__promo"><span class="sr-only">por </span>' + money(o.por) + "</span>" : money(p.preco);
  }
  /* espaço de imagem do painel (Nami §5): "Sem foto ainda", na proporção das fotos da loja (paisagem, FARLO-152) */
  function semFoto() {
    return '<span class="ph-img" style="--ph-ratio: 1100 / 512" role="img" aria-label="Espaço para imagem: este produto ainda não tem foto, paisagem"><span class="ph-img__txt">Espaço para imagem<br><small>Sem foto ainda · paisagem</small></span></span>';
  }
  function miniatura(p) {
    var f = A.foto(p, 0) || A.foto(A.cor(p), 0);
    return f && f.url ? '<img src="' + esc(f.url) + '" width="176" height="82" alt="" loading="lazy" decoding="async">' : semFoto();
  }

  /* ---------- lista ---------- */
  function filtrar() {
    var q = sem(S.q.trim());
    return S.lista.filter(function (p) {
      if (S.f === "ativos" && !p.ativo) return false;
      if (S.f === "inativos" && p.ativo) return false;
      if (S.f === "esgotados" && !temEsgotado(p)) return false;
      if (S.f === "acabando" && !temAcabando(p)) return false;
      if (q && sem([p.nome, p.marca].concat((p.cores || []).map(function (c) { return c.nome; })).join(" \u0001 ")).indexOf(q) < 0) return false;
      return true;
    });
  }
  /* Produto com cores (FARLO-212): "Vendi na loja" e "Entrada de estoque" perguntam a cor. Só as cores à venda;
     o estoque de uma cor escondida se muda no cadastro. */
  function corEstoque(p, c) {
    if (A.estoqueCor(p, c) === 0) return "esgotada";
    return c.estoque == null ? "usa o estoque total" : c.estoque + " em estoque";
  }
  function corAmostra(c) { var h = A.hex(c.hex); return h ? '<i class="pcesc__am" style="background:' + h + '" aria-hidden="true"></i>' : ""; }
  function corTxt(p, c) { return corAmostra(c) + "<span>" + esc(c.nome) + "<small>" + corEstoque(p, c) + "</small></span>"; }
  function vendaCores(p, cores, aberta) {
    var id = esc(p.id);
    return '<div class="prow__in" id="pv-' + id + '" role="group" aria-labelledby="pv-t-' + id + '"' + (aberta ? "" : " hidden") + ">" +
      '<p class="pcesc__t" id="pv-t-' + id + '">Qual cor você vendeu?</p><div class="pcesc">' + cores.map(function (c) {
        return '<button class="pcesc__op" type="button" data-p-vendi-cor="' + esc(c.id) + '" data-id="' + id + '"' + (A.estoqueCor(p, c) === 0 ? " disabled" : "") + ">" + corTxt(p, c) + "</button>";
      }).join("") + "</div></div>";
  }
  function entradaCores(p, cores) {
    var id = esc(p.id);
    return '<fieldset class="pcesc__fs field"><legend class="pcesc__t">Qual cor chegou?</legend><div class="pcesc">' + cores.map(function (c, i) {
      return '<label class="pcesc__op"><input type="radio" name="pe-c-' + id + '" value="' + esc(c.id) + '" data-p-entrada-cor' + (i ? "" : ' id="pe-c-' + id + '"') + ' aria-describedby="pe-ce-' + id + '">' + corTxt(p, c) + "</label>";
    }).join("") + '</div><span class="err" id="pe-ce-' + id + '">Escolha a cor que chegou.</span></fieldset>';
  }
  /* embaixo do total: "Preto 4 · Vermelho 5" (FARLO-223) */
  function estoqueCores(p, cores) {
    return '<ul class="prow__cores" aria-label="Estoque por cor">' + cores.map(function (c) {
      return "<li>" + esc(c.nome) + " " + (c.estoque == null ? "usa o estoque total" : "<strong>" + A.estoqueCor(p, c) + "</strong>") + "</li>";
    }).join("") + "</ul>";
  }
  function linha(p) {
    var s = situacao(p), aberta = S.entrada === p.id, cores = A.cores(p), venda = S.venda === p.id;
    var borda = s === "ativo" && (temEsgotado(p) || temAcabando(p)) ? "acabando" : s;
    return '<li class="prow prow--' + borda + '" data-prow="' + esc(p.id) + '">' +
      '<span class="prow__img">' + miniatura(p) + "</span>" +
      '<div class="prow__info"><p class="prow__name">' + esc(p.nome) + " " + seloSit(p) + selosCor(p) + seloPromo(p) + seloPose(p) + "</p>" +
        '<p class="prow__meta">' + (TIPOS[p.categoria] ? esc(TIPOS[p.categoria]) + " · " : "") + esc(LINHAS[p.linha] || p.linha) + (p.marca ? " · " + esc(p.marca) : "") +
        ((p.cores || []).length ? " · " + plural(p.cores.length, "cor", "cores") : "") + "</p></div>" +
      '<p class="prow__price"><span class="prow__k">Preço </span>' + precoLinha(p) + "</p>" +
      '<p class="prow__qty"><span class="prow__k">Estoque </span><strong>' + p.estoque + "</strong></p>" +
      (cores.length ? estoqueCores(p, cores) : "") +
      '<div class="prow__acts">' +
        '<button class="btn btn--sm" type="button" data-p-vendi="' + esc(p.id) + '" aria-describedby="pv-h-' + esc(p.id) + '"' + (p.estoque === 0 ? ' aria-disabled="true"' : "") + (cores.length ? ' aria-expanded="' + venda + '" aria-controls="pv-' + esc(p.id) + '"' : "") + ">Vendi na loja</button>" +
        '<button class="btn btn--sm btn--light" type="button" data-p-entrada="' + esc(p.id) + '" aria-expanded="' + aberta + '" aria-controls="pe-' + esc(p.id) + '">Entrada de estoque</button>' +
        '<button class="btn btn--sm btn--light" type="button" data-p-edit="' + esc(p.id) + '">Editar<span class="sr-only"> ' + esc(p.nome) + "</span></button>" +
      "</div>" +
      '<p class="sr-only" id="pv-h-' + esc(p.id) + '">' + (cores.length ? "Abre as cores. Escolha a cor vendida para tirar 1 do estoque." : "Tira 1 do estoque. Use quando vender uma peça no balcão.") + "</p>" +
      (cores.length ? vendaCores(p, cores, venda) : "") +
      '<div class="prow__in" id="pe-' + esc(p.id) + '"' + (aberta ? "" : " hidden") + ">" + (cores.length ? entradaCores(p, cores) : "") +
        '<div class="field"><label for="pe-q-' + esc(p.id) + '">Quantas peças chegaram?</label>' +
          '<div class="prow__inbox"><input id="pe-q-' + esc(p.id) + '" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" data-p-entrada-q="' + esc(p.id) + '" aria-describedby="pe-e-' + esc(p.id) + '">' +
          '<button class="btn btn--sm" type="button" data-p-entrada-ok="' + esc(p.id) + '">Registrar entrada</button></div>' +
          '<span class="err" id="pe-e-' + esc(p.id) + '">Informe um número inteiro maior que zero.</span></div>' +
      "</div>" +
      '<p class="prow__msg" role="status" data-p-msg="' + esc(p.id) + '"></p>' +
    "</li>";
  }
  function render() {
    var box = $("[data-prod-wrap]");
    if (!box) return;
    var ok = S.estado === "ok", tem = ok && S.lista.length > 0;
    var n = function (v) { return ok ? v : "–"; };
    var c = { ativos: 0, acabando: 0, esgotados: 0 };
    S.lista.forEach(function (p) { if (p.ativo) c.ativos++; if (temEsgotado(p)) c.esgotados++; if (temAcabando(p)) c.acabando++; });
    $("[data-prod-stats]").innerHTML =
      '<li class="stat"><span class="stat__n">' + n(S.lista.length) + '</span><span class="stat__l">Produtos</span></li>' +
      '<li class="stat"><span class="stat__n">' + n(c.ativos) + '</span><span class="stat__l">Ativos</span></li>' +
      '<li class="stat' + (ok && c.acabando ? " stat--warn" : "") + '"><span class="stat__n">' + n(c.acabando) + '</span><span class="stat__l">Acabando</span></li>' +
      '<li class="stat' + (ok && c.esgotados ? " stat--alert" : "") + '"><span class="stat__n">' + n(c.esgotados) + '</span><span class="stat__l">Esgotados</span></li>';
    $("[data-prod-filters]").hidden = !tem;
    $("[data-prod-filter]").innerHTML = FILTROS.map(function (f) {
      return '<button class="chip" type="button" data-p-f="' + f.id + '" aria-pressed="' + (S.f === f.id) + '">' + f.nome + "</button>";
    }).join("");
    var busca = $("[data-prod-search]");
    if (busca.value !== S.q) busca.value = S.q;
    var lista = $("[data-prod-list]"), conta = $("[data-prod-count]");
    if (S.estado === "erro") { conta.textContent = ""; lista.innerHTML = '<div class="cstate cstate--erro" role="alert"><p class="cstate__t">Não deu para carregar os produtos.</p><p class="cstate__p">' + esc(S.erro) + '</p><button class="btn btn--sm" type="button" data-p-retry>Tentar de novo</button></div>'; return; }
    if (!ok) { conta.textContent = ""; lista.innerHTML = '<div class="cstate" role="status"><span class="cspin" aria-hidden="true"></span><p class="cstate__t">Carregando produtos…</p></div>'; return; }
    if (!S.lista.length) { conta.textContent = ""; lista.innerHTML = '<div class="cstate"><p class="cstate__t">Nenhum produto ainda. Clique em "Novo produto" para cadastrar o primeiro.</p></div>'; return; }
    var l = filtrar();
    conta.textContent = l.length === S.lista.length ? plural(l.length, "produto", "produtos") : l.length + " de " + plural(S.lista.length, "produto", "produtos");
    lista.innerHTML = l.length ? '<ul class="plist">' + l.map(linha).join("") + "</ul>" : '<div class="cstate"><p class="cstate__t">Nenhum produto com esses filtros. Tente outra busca.</p></div>';
  }
  /* sozinha = ninguém pediu (a aba voltou, chegou uma venda): não passa por cima de um quadro aberto na lista */
  function carregar(sozinha) {
    var n = ++S.carga;
    S.novos = {}; S.velha = false;
    if (S.estado !== "ok") { S.estado = "carregando"; render(); }
    return P().chamar(API.admin.produtos({})).then(function (r) {
      if (n !== S.carga) return;   /* já saiu um pedido mais novo */
      if (sozinha && ocupada()) { S.velha = true; return; }
      /* o que mudou aqui enquanto a lista vinha vale mais do que ela */
      S.lista = (r.itens || []).map(function (p) { return S.novos[p.id] || p; });
      S.estado = "ok"; if (!sozinha) vezes = {}; P().atualizou();
      var volta = sozinha && guardar();
      render();
      if (volta) volta();
    }, function (e) {
      if (n !== S.carga || (e && (e.status === 401 || e.status === 403))) return;
      if (S.estado === "ok") { S.velha = true; if (!sozinha) P().naoAtualizou(e); return; }   /* a lista que já estava na tela fica */
      S.estado = "erro"; S.erro = P().msg(e); render();
    });
  }
  function ocupada() { return E.aberta || !!S.entrada || !!S.venda; }
  /* a aba do navegador voltou ou uma peça foi vendida: a lista pode ser de horas atrás. Com a edição aberta, fica para quando ela fechar */
  function atualizar() {
    if (S.estado === "carregando") return;
    if (ocupada()) S.velha = true; else carregar(true);
  }
  /* mensagens das linhas e foco, para a lista que se refaz sozinha não apagar nada */
  function guardar() {
    var ms = $$("[data-p-msg]").filter(function (m) { return m.textContent; }).map(function (m) { return [m.getAttribute("data-p-msg"), m.textContent]; });
    var a = document.activeElement, sel = null;
    ["data-p-vendi", "data-p-entrada", "data-p-edit"].forEach(function (k) { if (a && a.hasAttribute(k)) sel = "[" + k + '="' + a.getAttribute(k) + '"]'; });
    return function () {
      ms.forEach(function (m) { var el = $('[data-p-msg="' + m[0] + '"]'); if (el) el.textContent = m[1]; });
      var el = sel && $(sel); if (el) el.focus({ preventScroll: true });
    };
  }
  /* ---------- queda de rede ----------
     Sem resposta, o servidor pode ter gravado ou não. O mesmo pedido vai de novo com o mesmo número: se já gravou, ele não repete. */
  function semResposta(e) { return !e || !e.status || (e.status >= 502 && e.status <= 504); }
  function numeroNovo() { return "op-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8); }
  /* venda ou entrada que ficou sem resposta -> o número dela. Vale por 2 minutos: depois disso, a mesma venda é outra venda */
  var vezes = {}, VALE = 120000;
  function ajustar(id, n, motivo, corId) {
    var k = [id, n, motivo, corId].join("|"), v = vezes[k];
    if (!v || Date.now() - v.em > VALE) v = vezes[k] = { vez: numeroNovo(), em: Date.now() };
    return P().chamar(API.admin.ajustarEstoque(id, n, motivo, corId, v.vez)).then(function (p) { delete vezes[k]; return p; },
      function (e) { if (!semResposta(e)) delete vezes[k]; throw e; });
  }
  /* redesenha uma linha só, mantendo o foco e a mensagem */
  function linhaNova(id, foco, txt) {
    render();
    var li = $('[data-prow="' + id + '"]');
    /* saiu do filtro escolhido (ex.: a última peça em "Acabando"): o aviso vai para o topo da aba */
    $("[data-tab-msg]").textContent = li ? "" : txt || "";
    if (!li) { $('[data-p-f="' + S.f + '"]').focus(); return; }
    if (txt) li.querySelector("[data-p-msg]").textContent = txt;
    var el = foco && li.querySelector(foco);
    if (el) el.focus();
  }

  /* "Estoque de X: 3." ou, com cor, "Estoque de X na cor Azul: 1. Total do produto: 3." */
  function estoqueTxt(p, corId) {
    var c = corId && A.corExata(p, corId);
    if (!c) return "Estoque de " + p.nome + ": " + p.estoque + ".";
    if (c.estoque == null) return "A cor " + c.nome + " usa o estoque total do produto: " + p.estoque + ".";
    return "Estoque de " + p.nome + " na cor " + c.nome + ": " + c.estoque + ". Total do produto: " + p.estoque + ".";
  }
  /* corId: a cor escolhida no quadro. Em produto com cores, o botão da linha só abre ou fecha o quadro */
  function vendi(id, corId) {
    var p = acha(id); if (!p) return;
    if (p.estoque === 0) { linhaNova(id, "[data-p-vendi]", "Este produto já está sem estoque."); return; }
    if (A.cores(p).length && !corId) {
      S.venda = S.venda === id ? null : id; S.entrada = null;
      linhaNova(id, S.venda ? "[data-p-vendi-cor]:not([disabled])" : "[data-p-vendi]");
      return;
    }
    var li = $('[data-prow="' + id + '"]'), bs = $$(corId ? "[data-p-vendi-cor]:not([disabled])" : "[data-p-vendi]", li);
    bs.forEach(function (b) { b.disabled = true; });
    ajustar(id, -1, "venda na loja", corId).then(function (np) {
      trocar(np); S.venda = null; linhaNova(id, "[data-p-vendi]", (corId ? "Venda registrada. " : "") + estoqueTxt(np, corId));
    }, function (e) {
      if (e && (e.status === 401 || e.status === 403)) return;
      /* a peça já tinha saído (ex.: vendida pelo site): traz o estoque certo e explica */
      if (e && e.status === 409) { S.venda = null; carregar().then(function () { linhaNova(id, "[data-p-vendi]", P().msg(e)); }); return; }
      bs.forEach(function (b) { b.disabled = false; }); $('[data-p-msg="' + id + '"]').textContent = P().msg(e);
    });
  }
  function entrada(id) {
    var inp = $('[data-p-entrada-q="' + id + '"]'), q = +A.digits(inp.value), p = acha(id);
    var li = $('[data-prow="' + id + '"]'), r1 = $("[data-p-entrada-cor]", li), r = $("[data-p-entrada-cor]:checked", li);
    var semCor = !!(p && A.cores(p).length && !r), semQ = !(q > 0);
    if (r1) A.mark(r1, semCor);
    A.mark(inp, semQ);
    if (semCor || semQ) { (semCor ? r1 : inp).focus(); return; }
    var corId = r ? r.value : undefined;
    var b = $('[data-p-entrada-ok="' + id + '"]'); b.disabled = true; b.textContent = "Salvando…";
    ajustar(id, q, "entrada", corId).then(function (np) {
      trocar(np); S.entrada = null;
      linhaNova(id, "[data-p-entrada]", "Entrada registrada. " + estoqueTxt(np, corId));
    }, function (e) {
      if (e && (e.status === 401 || e.status === 403)) return;
      b.disabled = false; b.textContent = "Registrar entrada"; $('[data-p-msg="' + id + '"]').textContent = P().msg(e);
    });
  }

  /* ---------- tela Criar produto / Editar produto, com prévia ao vivo (FARLO-70) ----------
     A tela troca a lista dentro do painel. Fotos, campos e promoção ficam só na tela até "Salvar produto";
     a prévia usa as mesmas peças da loja (aero.js: A.card, A.galeria, A.pdpCabeca, A.preco) e o mesmo CSS. */
  var MAX_FOTOS = 8, MAX_CORES = 30; /* limites do servidor */
  var T = { /* textos novos: .site-build/copy/textos-entrega.md §3.4 (tela do produto) */
    fotoFalta: "Adicione pelo menos uma foto.",
    precoForma: "Escreva o preço assim: 1299,90.",
    promoErro: "O preço promocional precisa ser maior que zero e menor que o preço normal.",
    dataSemPromo: "Preencha o preço promocional ou apague a data.",
    dataPassou: "Escolha hoje ou uma data depois de hoje.",
    apagado: "Produto apagado.",
    apagadoComPedido: "Este produto tem pedido ou foi juntado a outro, então continua guardado como Inativo. Ele saiu da loja.",
    apagadoFora: "Este produto foi apagado em outro aparelho.",
    mudouFora: " A tela foi atualizada: confira e toque em Salvar produto.",
    corNome: "Dê um nome para a cor.", /* textos das cores: Nami, FARLO-213 */
    corRepetida: "Já existe uma cor com este nome.",
    estAjuda: "Quantas peças tem agora.", /* estoque por cor (FARLO-212) */
    estSoma: "Soma do estoque das cores. Para mudar, edite o estoque de cada cor.",
    salvoNaLoja: "Produto salvo. Já está na loja.",
    salvoEscondido: "Produto salvo e escondido da loja."
  };
  /* E = a tela aberta (uma nova a cada abertura, ver abrirTela). O salvamento segura a tela que o começou. */
  var E = { aberta: false }, seq = 0;

  function reais(c) { return c ? (c / 100).toFixed(2).replace(".", ",") : ""; }
  function centavos(v) {
    var s = String(v || "").replace(/\s|R\$/g, "");
    if (/,/.test(s) || /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); /* "1.299" = mil duzentos e noventa e nove */
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
    return Math.round(parseFloat(s) * 100);
  }
  function dataBR(d) { var p = String(d || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : ""; }
  /* * vermelho = obrigatório (o campo leva required/aria-required); "(opcional)" em cinza = opcional (FARLO-71) */
  var AST = ' <span class="ast" aria-hidden="true">*</span>', OPC = ' <span class="opc">(opcional)</span>';
  function campo(id, rotulo, ajuda, erro, input) {
    return '<div class="field"><label for="' + id + '">' + rotulo + "</label>" + input +
      (ajuda ? '<span class="help" id="' + id + '-h">' + ajuda + "</span>" : "") +
      (erro ? '<span class="err" id="' + id + '-e">' + erro + "</span>" : "") + "</div>";
  }
  function desc(id, ajuda, erro) { return ' aria-describedby="' + [ajuda ? id + "-h" : "", erro ? id + "-e" : ""].join(" ").trim() + '"'; }

  function tela(p) {
    var novo = !p;
    p = p || { nome: "", categoria: "", linha: "", marca: "", preco: 0, precoPromocional: null, promocaoAte: null, descricao: "", estoque: 0, ativo: true, fotos: [] };
    var opt = function (m, v) { return '<option value="">Escolha</option>' + Object.keys(m).map(function (k) { return '<option value="' + k + '"' + (v === k ? " selected" : "") + ">" + m[k] + "</option>"; }).join(""); };
    var venceu = p.promocaoAte && p.promocaoAte < A.hoje();
    return '<div class="ped__top">' +
        '<button class="link link--quiet ped__back" type="button" data-ped-back><span aria-hidden="true">← </span>Voltar para Produtos</button>' +
        '<h1 class="title ped__title" id="ped-title" tabindex="-1">' + (novo ? "Criar produto" : "Editar produto") + "</h1>" +
        '<p class="ped__sub">' + (novo ? "Preencha os dados da peça. A prévia mostra como ela vai aparecer na loja." : "Mude o que precisar. A prévia mostra como a peça aparece na loja.") + "</p>" +
      "</div>" +
      '<div class="ped__grid">' +
        '<form class="form pform ped__form" data-pform novalidate>' +
          '<p class="form-req">Campos com <span class="ast">*</span> são obrigatórios.</p>' +
          '<p class="alert" role="alert" data-pf-alert hidden></p>' +
          '<section class="ped__sec" aria-labelledby="pf-fotos-t">' +
            '<h2 class="ped__h" id="pf-fotos-t">Fotos' + AST + '</h2>' +
            '<div class="field pfotos-field" data-pf-fotos-field>' +
              '<p class="help" id="pf-fotos-h">Pelo menos 1 foto, até ' + MAX_FOTOS + '. JPG, PNG ou WebP. A primeira é a capa, a que aparece na vitrine.</p>' +
              '<div data-pf-fotos></div>' +
              '<label class="btn btn--sm btn--ghost pfotos__up"><input class="sr-only" id="pf-fotos" type="file" multiple accept="image/jpeg,image/png,image/webp" data-pf-foto aria-required="true" aria-describedby="pf-fotos-h pf-fotos-e"><span data-pf-up-txt>Adicionar fotos</span></label>' +
              '<span class="err" id="pf-fotos-e">' + T.fotoFalta + "</span>" +
              '<p class="cf__msg" role="status" data-pf-foto-msg></p>' +
            "</div>" +
          "</section>" +
          '<section class="ped__sec" aria-labelledby="pf-cores-t">' +
            '<div class="pcores__cab"><h2 class="ped__h" id="pf-cores-t">Cores' + OPC + "</h2>" +
              '<p class="help">Use quando o mesmo modelo vem em mais de uma cor. Na loja, as fotos trocam quando o cliente escolhe a cor. A primeira cor mostrada na loja é a padrão e aparece na vitrine.</p></div>' +
            '<ol class="pcores" data-pc-lista></ol>' +
            '<button class="btn btn--sm btn--ghost pcores__add" type="button" data-pc-add>Adicionar cor</button>' +
            '<p class="cf__msg pcores__msg" role="status" data-pc-msg></p>' +
          "</section>" +
          '<section class="ped__sec" aria-labelledby="pf-vit-t">' +
            '<h2 class="ped__h pvit__t" id="pf-vit-t">Na vitrine <span class="tajuda"><button type="button" data-tajuda aria-expanded="false" aria-controls="pf-vit-ajuda" aria-label="Ajuda: na vitrine">i</button><span class="tajuda__txt" id="pf-vit-ajuda" role="note" hidden>Foto da armação: o cartão de sempre, com a capa. Foto com pose: um cartão maior, com a foto de alguém usando a peça. Ela pode ser de qualquer cor do produto.</span></span></h2>' +
            '<div class="field pvit" id="pf-vit" tabindex="-1" data-pf-vit-box>' +
              '<div class="tabs pvit__modo" role="group" aria-labelledby="pf-vit-t">' +
                '<button class="chip" type="button" data-pf-vit="armacao">Foto da armação</button>' +
                '<button class="chip" type="button" data-pf-vit="pose">Foto com pose</button>' +
              "</div>" +
              '<div class="pvit__fotos" role="group" aria-label="Escolha a foto com pose" data-pf-vit-fotos hidden></div>' +
              '<span class="err" id="pf-vit-e">Escolha a foto com pose.</span>' +
            "</div>" +
          "</section>" +
          '<section class="ped__sec" aria-labelledby="pf-dados-t">' +
            '<h2 class="ped__h" id="pf-dados-t">Sobre a peça</h2>' +
            campo("pf-nome", "Nome" + AST, "Como aparece no site.", "Informe o nome do produto.", '<input id="pf-nome" name="nome" type="text" maxlength="120" autocomplete="off" required aria-required="true" value="' + esc(p.nome) + '"' + desc("pf-nome", 1, 1) + ">") +
            campo("pf-tipo", "Tipo" + AST, "Óculos de grau ou Óculos de sol. Define em qual filtro da loja a peça aparece.", "Escolha o tipo.", '<select id="pf-tipo" name="categoria" required aria-required="true"' + desc("pf-tipo", 1, 1) + ">" + opt(TIPOS, p.categoria) + "</select>") +
            campo("pf-linha", "Linha" + AST, "Marca própria ou Grife.", "Escolha a linha.", '<select id="pf-linha" name="linha" required aria-required="true"' + desc("pf-linha", 1, 1) + ">" + opt(LINHAS, p.linha) + "</select>") +
            '<div data-pf-marca' + (p.linha === "grife" ? "" : " hidden") + ">" +
              campo("pf-marca", "Marca" + AST, "Só para a linha Grife.", "Informe a marca da grife.", '<input id="pf-marca" name="marca" type="text" maxlength="60" autocomplete="off" required aria-required="true" value="' + esc(p.marca || "") + '"' + desc("pf-marca", 1, 1) + ">") +
            "</div>" +
            campo("pf-desc", "Descrição" + OPC, "Texto curto sobre a peça.", "", '<textarea id="pf-desc" name="descricao" rows="3" maxlength="600"' + desc("pf-desc", 1, 0) + ">" + esc(p.descricao || "") + "</textarea>") +
          "</section>" +
          '<section class="ped__sec" aria-labelledby="pf-preco-t">' +
            '<h2 class="ped__h" id="pf-preco-t">Preço</h2>' +
            campo("pf-preco", "Preço (R$)" + AST, "Valor de venda, em reais.", "Informe um preço maior que zero.", '<input id="pf-preco" name="preco" type="text" inputmode="decimal" maxlength="10" autocomplete="off" placeholder="189,90" required aria-required="true" value="' + reais(p.preco) + '"' + desc("pf-preco", 1, 1) + ">") +
            '<div class="pform__2">' +
              campo("pf-promo", "Preço promocional (R$)" + OPC, "Na loja, o preço normal aparece riscado.", T.promoErro, '<input id="pf-promo" name="precoPromocional" type="text" inputmode="decimal" maxlength="10" autocomplete="off" placeholder="149,90" value="' + reais(p.precoPromocional) + '"' + desc("pf-promo", 1, 1) + ">") +
              campo("pf-ate", "Promoção até" + OPC, venceu ? "A promoção venceu em " + dataBR(p.promocaoAte) + " e a loja já mostra o preço normal. Para fazer outra, troque a data." : "No dia seguinte volta o preço normal.", T.dataPassou, '<input id="pf-ate" name="promocaoAte" type="date" min="' + A.hoje() + '" value="' + esc(p.promocaoAte || "") + '"' + desc("pf-ate", 1, 1) + ">") +
            "</div>" +
          "</section>" +
          '<section class="ped__sec" aria-labelledby="pf-site-t">' +
            '<h2 class="ped__h" id="pf-site-t">Estoque e loja</h2>' +
            campo("pf-est", "Estoque" + AST, T.estAjuda, "Informe um número inteiro, de 0 para cima.", '<input id="pf-est" name="estoque" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" required aria-required="true" value="' + (p.estoque || 0) + '"' + desc("pf-est", 1, 1) + ">") +
            '<div class="check-wrap"><label class="check"><input type="checkbox" name="ativo"' + (p.ativo ? " checked" : "") + ' aria-describedby="pf-ativo-h"><span>Mostrar no site</span></label>' +
              '<p class="help pform__h" id="pf-ativo-h">Desmarque para esconder a peça sem apagar.</p></div>' +
          "</section>" +
          '<div class="pform__b ped__b"><button class="btn" type="submit">Salvar produto</button><button class="btn btn--light" type="button" data-pf-cancel>Cancelar</button></div>' +
          (novo ? "" : '<section class="pform__sec pform__del" aria-labelledby="pf-del-t"><h2 class="ped__h" id="pf-del-t">Apagar</h2><button class="btn btn--danger btn--sm" type="button" data-pf-del>Apagar produto</button></section>') +
        "</form>" +
        '<aside class="pprev" data-pprev aria-labelledby="pprev-t">' +
          '<div class="pprev__head">' +
            '<h2 class="ped__h pprev__t" id="pprev-t">Prévia na loja</h2>' +
            '<button class="btn btn--sm btn--light pprev__close" type="button" data-pprev-close>Voltar ao formulário</button>' +
          "</div>" +
          '<div class="tabs pprev__tabs" role="tablist" aria-label="Onde ver a prévia">' +
            '<button class="chip" type="button" role="tab" id="pprev-tab-vitrine" aria-controls="pprev-stage" data-pprev-aba="vitrine">Na vitrine</button>' +
            '<button class="chip" type="button" role="tab" id="pprev-tab-pdp" aria-controls="pprev-stage" data-pprev-aba="pdp">Na página do produto</button>' +
          "</div>" +
          '<p class="pprev__hid" data-pprev-hid hidden>Escondido da loja</p>' +
          '<div class="pprev__stage" id="pprev-stage" role="tabpanel" data-pprev-stage inert></div>' +
          '<p class="pprev__note">A prévia se atualiza enquanto você digita. Nada vai para a loja antes de salvar.</p>' +
        "</aside>" +
      "</div>" +
      '<div class="ped__bar"><button class="btn btn--block" type="button" data-pprev-open aria-controls="pprev-stage">Ver prévia</button></div>';
  }

  /* ----- fotos da tela: { k, url, alt, srv, file? }. srv = a url no servidor (vazia enquanto a foto nova não foi enviada).
     E.servidor = as urls que o servidor tem, na ordem dele ----- */
  function chave() { return "f" + (++seq); }
  /* As fotos do produto e as de cada cor usam a mesma lista e os mesmos botões. "Dono" = quem guarda a lista:
     { fotos, servidor, box }, com box = o pedaço da tela dele. */
  function donoDe(el) {
    var li = el.closest("[data-pc]"), c = li && corK(li.getAttribute("data-pc"));
    return c ? { fotos: c.fotos, servidor: c.servidor, box: li, cor: c } : { fotos: E.fotos, servidor: E.servidor, box: $("[data-pf-fotos-field]"), cor: null };
  }
  function fotosHTML(l, cor) {
    if (!l.length && cor) return "";
    if (!l.length) return '<div class="pfotos__ph">' + semFoto() + '<p class="help">A loja mostra o espaço da imagem até a peça ter foto. Para salvar, adicione pelo menos uma foto aqui ou em uma das cores.</p></div>';
    return '<ul class="pfotos pfotos--ed">' + l.map(function (f, i) {
      var n = i + 1;
      return '<li class="pfoto' + (i ? "" : " pfoto--capa") + '">' +
        '<span class="pfoto__img"><img src="' + esc(f.url) + '" width="1100" height="512" alt="Foto ' + n + (i ? "" : cor ? ", principal" : ", capa") + '">' +
          (i ? "" : '<span class="pfoto__capa" aria-hidden="true">' + (cor ? "Principal" : "Capa") + "</span>") + "</span>" +
        '<span class="pfoto__b">' +
          '<button class="icon-btn pfoto__mv" type="button" data-pf-mv="-1" data-i="' + i + '" aria-label="Mover foto ' + n + ' para a esquerda"' + (i ? "" : " disabled") + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>' +
          '<button class="icon-btn pfoto__mv" type="button" data-pf-mv="1" data-i="' + i + '" aria-label="Mover foto ' + n + ' para a direita"' + (i < l.length - 1 ? "" : " disabled") + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>' +
        "</span>" +
        (i ? '<button class="link link--quiet pfoto__l" type="button" data-pf-capa="' + i + '">' + (cor ? "Usar como principal" : "Usar como capa") + '<span class="sr-only"> (foto ' + n + ")</span></button>" : '<span class="pfoto__l pfoto__l--on">' + (cor ? "Principal da cor" : "Capa da vitrine") + "</span>") +
        '<button class="link link--quiet pfoto__l" type="button" data-pf-rm="' + i + '">Remover<span class="sr-only"> foto ' + n + "</span></button>" +
      "</li>";
    }).join("") + "</ul>";
  }
  function pintarFotos(d, foco) {
    var n = d.fotos.length;
    $("[data-pf-fotos]", d.box).innerHTML = fotosHTML(d.fotos, d.cor);
    var up = $("[data-pf-foto]", d.box);
    up.disabled = n >= MAX_FOTOS;
    $("[data-pf-up-txt]", d.box).textContent = n >= MAX_FOTOS ? "Limite de " + MAX_FOTOS + " fotos" : n ? "Adicionar mais fotos" : d.cor ? "Adicionar fotos desta cor" : "Adicionar fotos";
    if (n) marca("pf-fotos", false);
    if (foco) { var el = $(foco, d.box); if (el && !el.disabled) el.focus(); else up.focus(); }
    pintarVit();
    previa();
  }
  function addFotos(inp) {
    var d = donoDe(inp), m = $("[data-pf-foto-msg]", d.box), arqs = Array.prototype.slice.call(inp.files || []), erros = [], n = 0;
    arqs.forEach(function (a) {
      if (d.fotos.length >= MAX_FOTOS) { erros.push("Limite de " + MAX_FOTOS + " fotos."); return; }
      if (!/^image\/(jpeg|png|webp)$/.test(a.type)) { erros.push(a.name + ": use JPG, PNG ou WebP."); return; }
      var nova = { k: chave(), url: URL.createObjectURL(a), alt: "", file: a };
      d.fotos.push(nova); n++;
      /* largura e altura: a prévia já mostra a foto em pé no formato certo */
      var im = new Image(); im.onload = function () { nova.w = im.naturalWidth; nova.h = im.naturalHeight; previa(); }; im.src = nova.url;
    });
    inp.value = "";
    m.textContent = (n ? (n === 1 ? "Foto adicionada." : n + " fotos adicionadas.") + " Elas vão para a loja quando você salvar. " : "") + erros.filter(function (e, i, l) { return l.indexOf(e) === i; }).join(" ");
    pintarFotos(d, "[data-pf-foto]");
  }
  function mover(l, de, para) {
    if (para < 0 || para >= l.length) return;
    l.splice(para, 0, l.splice(de, 1)[0]);
  }

  /* ----- cores da tela (FARLO-208): { k, id?, nome, hex, ativo, estoque, fotos, servidor, salvo }.
     Como as fotos, só vão para o servidor no "Salvar produto". E.coresServidor = ids que o servidor tem, na ordem dele. ----- */
  function corK(k) { return E.cores.filter(function (c) { return c.k === k; })[0]; }
  function daTela(fotos) { return (fotos || []).filter(function (f) { return f && f.url; }).map(function (f) { return { k: chave(), url: f.url, srv: f.url, alt: f.alt || "", w: f.w, h: f.h }; }); }
  function chaves(l) { return l.map(function (x) { return x.k; }); }
  function urls(l) { return l.map(function (x) { return x.srv; }); }
  function dadosCor(c) { return { nome: c.nome.trim(), hex: c.hex || null, ativo: c.ativo, estoque: c.estoque }; }
  /* só o que mudou: mandar o estoque sem ter mexido nele desfaria uma venda feita com esta tela aberta.
     Quando mexeu, vai junto o que a tela mostrava: o servidor grava a diferença */
  function mudancasCor(c) {
    var d = dadosCor(c), a = JSON.parse(c.salvo), r = {};
    Object.keys(d).forEach(function (k) { if (d[k] !== a[k]) r[k] = d[k]; });
    if (r.estoque !== undefined) r.estoqueBase = a.estoque;
    return r;
  }
  /* soma do estoque das cores à venda, ou null se não há cores ou se alguma usa o total do produto */
  function somaCores(l) {
    l = l.filter(function (c) { return c.ativo; });
    if (!l.length || l.some(function (c) { return c.estoque == null; })) return null;
    return l.reduce(function (n, c) { return n + (c.estoque || 0); }, 0);
  }
  /* o total é a soma (só leitura) ou o campo de sempre; ao voltar, volta o número que estava digitado */
  function pintarTotal() {
    var i = $("#pf-est"), soma = somaCores(E.cores);
    if (soma != null) {
      if (!i.readOnly) E.estManual = i.value;
      i.value = soma; A.mark(i, false);
    } else if (i.readOnly && E.estManual != null) i.value = E.estManual;
    i.readOnly = soma != null;
    $("#pf-est-h").textContent = soma != null ? T.estSoma : T.estAjuda;
  }
  function corTela(c) {
    var f = daTela(c.fotos);
    var o = { k: chave(), id: c.id, nome: c.nome || "", hex: A.hex(c.hex) || null, ativo: c.ativo !== false, estoque: c.estoque == null ? null : c.estoque, fotos: f, servidor: urls(f), aberta: false };
    o.salvo = JSON.stringify(dadosCor(o));
    return o;
  }
  function corRotulo(c, i) { return c.nome.trim() || "cor " + (i + 1); }
  /* FARLO-241: cada cor fica fechada numa linha de resumo (amostra, nome, estoque) com um botão que abre e fecha só ela.
     c.aberta é só da tela: não entra no retrato nem vai ao servidor. */
  function corEstTxt(c) { return c.estoque == null ? "usa o estoque do produto" : c.estoque === 0 ? "esgotada" : c.estoque + " em estoque"; }
  function corAmostraTela(c) { return '<i class="pcor__am' + (c.hex ? "" : " pcor__am--vazia") + '" data-pc-am aria-hidden="true"' + (c.hex ? ' style="background:' + c.hex + '"' : "") + "></i>"; }
  function abreTxt(c) { return c.aberta ? "Fechar" : "Editar"; }
  function abrirCor(c, aberta) {
    c.aberta = aberta;
    var li = $('[data-pc="' + c.k + '"]'); if (!li) return;
    $("[data-pc-corpo]", li).hidden = !aberta;
    var b = $("[data-pc-abre]", li);
    b.setAttribute("aria-expanded", aberta ? "true" : "false");
    $("[data-pc-abre-t]", b).textContent = abreTxt(c);
    li.classList.toggle("pcor--aberta", aberta);
  }
  function corHTML(c, i) {
    var id = "pc-" + c.k, nome = esc(corRotulo(c, i)), ult = i === E.cores.length - 1;
    var padrao = E.cores.filter(function (x) { return x.ativo; })[0] === c;
    return '<li class="pcor' + (c.ativo ? "" : " pcor--off") + (c.aberta ? " pcor--aberta" : "") + '" data-pc="' + c.k + '">' +
      '<div class="pcor__cab">' +
        '<button class="pcor__abre" type="button" data-pc-abre aria-expanded="' + (c.aberta ? "true" : "false") + '" aria-controls="' + id + '-corpo">' +
          corAmostraTela(c) +
          '<span class="pcor__res" data-pc-res><span class="pcor__t"><span data-pc-rot>' + nome + "</span>" + (padrao ? ' <span class="psit">Padrão</span>' : "") + (c.ativo ? "" : ' <span class="psit psit--inativo">Escondida</span>') + "</span>" +
            '<span class="pcor__est-t"><span class="sr-only">, </span><span data-pc-est-t>' + corEstTxt(c) + "</span></span></span>" +
          '<span class="pcor__abre-t"><span data-pc-abre-t>' + abreTxt(c) + '</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 9 7 7 7-7"/></svg></span>' +
        "</button>" +
        '<span class="pcor__mv">' +
          '<button class="icon-btn pfoto__mv" type="button" data-pc-mv="-1" aria-label="Subir ' + nome + '"' + (i ? "" : " disabled") + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 15 7-7 7 7"/></svg></button>' +
          '<button class="icon-btn pfoto__mv" type="button" data-pc-mv="1" aria-label="Descer ' + nome + '"' + (ult ? " disabled" : "") + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 9 7 7 7-7"/></svg></button>' +
        "</span></div>" +
      '<div class="pcor__corpo" id="' + id + '-corpo" data-pc-corpo' + (c.aberta ? "" : " hidden") + ">" +
      '<div class="pcor__dados">' +
        campo(id, "Nome da cor" + AST, "", T.corNome, '<input id="' + id + '" type="text" maxlength="40" autocomplete="off" aria-required="true" data-pc-nome placeholder="Preto e dourado" value="' + esc(c.nome) + '"' + desc(id, 0, 1) + ">") +
        '<div class="field"><label for="' + id + '-hex">Amostra' + OPC + "</label>" +
          '<div class="pcor__hex' + (c.hex ? "" : " pcor__hex--vazia") + '"><input id="' + id + '-hex" type="color" aria-describedby="' + id + '-hex-h" data-pc-hex value="' + (c.hex || "#cfcfcb") + '">' +
          '<span class="small" data-pc-hex-t>' + (c.hex ? "Escolhida" : "Sem amostra") + "</span>" +
          '<button class="link link--quiet pfoto__l" type="button" data-pc-hex-rm' + (c.hex ? "" : " hidden") + '>Tirar<span class="sr-only"> a amostra de ' + nome + '</span></button></div><p class="help" id="' + id + '-hex-h">Aparece como bolinha na vitrine e, na página do produto, enquanto a cor não tem foto.</p></div>' +
        '<div class="pcor__est">' + campo(id + "-est", "Estoque desta cor" + OPC, "Deixe em branco para usar o estoque total do produto.", "", '<input id="' + id + '-est" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" data-pc-est value="' + (c.estoque == null ? "" : c.estoque) + '"' + desc(id + "-est", 1, 0) + ">") + "</div>" +
      "</div>" +
      '<div class="pfotos-field"><div data-pf-fotos></div>' +
        '<label class="btn btn--sm btn--ghost pfotos__up"><input class="sr-only" type="file" multiple accept="image/jpeg,image/png,image/webp" data-pf-foto><span data-pf-up-txt></span><span class="sr-only">: ' + nome + "</span></label>" +
        '<p class="cf__msg" role="status" data-pf-foto-msg></p></div>' +
      '<div class="pcor__pe"><label class="check"><input type="checkbox" data-pc-ativo' + (c.ativo ? " checked" : "") + "><span>Mostrar esta cor na loja</span></label>" +
        '<button class="link link--quiet pfoto__l" type="button" data-pc-rm>Remover cor<span class="sr-only"> ' + nome + "</span></button></div>" +
      "</div>" +
    "</li>";
  }
  function pintarCores(foco, msg) {
    $("[data-pc-lista]").innerHTML = E.cores.map(corHTML).join("");
    $$("[data-pc]").forEach(function (li) { pintarFotos(donoDe(li)); });
    var ad = $("[data-pc-add]"), cheio = E.cores.length >= MAX_CORES;
    ad.disabled = cheio; ad.textContent = cheio ? "Limite de " + MAX_CORES + " cores" : E.cores.length ? "Adicionar outra cor" : "Adicionar cor";
    $("[data-pc-msg]").textContent = msg || "";
    pintarTotal();
    if (foco) {
      var el = $(foco), corpo = el && el.closest("[data-pc-corpo]");
      if (corpo && corpo.hidden) el = $("[data-pc-abre]", corpo.closest("[data-pc]"));
      if (!el || el.disabled) el = ad;
      el.focus();
    }
    previa();
  }
  function noCor(k, s) { return '[data-pc="' + k + '"] ' + s; }
  /* cliques da seção; devolve true se tratou */
  function cliqueCor(t) {
    if (t.closest("[data-pc-add]")) {
      var nova = { k: chave(), id: null, nome: "", hex: null, ativo: true, estoque: null, fotos: [], servidor: [], salvo: "", aberta: true };
      E.cores.push(nova); E.corPrevia = nova.k;
      pintarCores(noCor(nova.k, "[data-pc-nome]"), "Cor nova. Dê um nome e adicione as fotos.");
      return true;
    }
    var li = t.closest("[data-pc]"), c = li && corK(li.getAttribute("data-pc")), b;
    if (!c) return false;
    var i = E.cores.indexOf(c), nome = corRotulo(c, i);
    if (t.closest("[data-pc-abre]")) { abrirCor(c, !c.aberta); return true; }
    if ((b = t.closest("[data-pc-mv]"))) {
      var d = +b.getAttribute("data-pc-mv");
      mover(E.cores, i, i + d);
      var alvo = i + d === 0 || i + d === E.cores.length - 1 ? -d : d; /* chegou na ponta: o foco vai para o outro botão */
      pintarCores(noCor(c.k, '[data-pc-mv="' + alvo + '"]'), nome + " agora é a " + (i + d + 1) + "ª cor" + (E.cores.filter(function (x) { return x.ativo; })[0] === c ? ", a padrão." : "."));
      return true;
    }
    if (t.closest("[data-pc-hex-rm]")) { c.hex = null; pintarCores(noCor(c.k, "[data-pc-hex]"), "Amostra tirada."); return true; }
    if (t.closest("[data-pc-rm]")) {
      E.cores.splice(i, 1);
      if (c.id) E.tiradas[c.id] = c; /* volta para a tela se o servidor não deixar apagar */
      c.fotos.forEach(function (f) { if (f.file) URL.revokeObjectURL(f.url); });
      var viz = E.cores[Math.min(i, E.cores.length - 1)];
      pintarCores(viz ? noCor(viz.k, "[data-pc-rm]") : "[data-pc-add]", nome + " removida." + (c.id ? " Ela sai da loja quando você salvar." : ""));
      return true;
    }
    return false;
  }
  function validarCores() {
    var ok = true, vistos = {};
    E.cores.forEach(function (c) {
      var n = sem(c.nome.trim()), erro = !n ? T.corNome : vistos[n] ? T.corRepetida : "";
      vistos[n] = true;
      ok = marca("pc-" + c.k, !!erro, erro) && ok;
      if (erro) abrirCor(c, true); /* a cor com erro abre sozinha; o foco vai para o campo pelo primeiroInvalido() */
    });
    return ok;
  }

  /* ----- leitura do formulário (também alimenta a prévia) ----- */
  function ler() {
    var f = $("[data-pform]");
    var promoTxt = f.precoPromocional.value.trim();
    return {
      nome: f.nome.value.trim(), categoria: f.categoria.value, linha: f.linha.value,
      marca: f.linha.value === "grife" ? f.marca.value.trim() : f.linha.value === "propria" ? E.marca : null,
      preco: centavos(f.preco.value), descricao: f.descricao.value.trim(),
      precoPromocional: promoTxt === "" ? null : centavos(promoTxt), promocaoAte: f.promocaoAte.value || null,
      estoque: f.estoque.value.trim() === "" ? NaN : +A.digits(f.estoque.value), ativo: f.ativo.checked
    };
  }
  /* ----- na vitrine: foto da armação ou foto com pose (E.vit.k = chave da foto escolhida, do produto ou de uma cor) ----- */
  function todasFotos() {
    var l = E.fotos.map(function (f, i) { return { f: f, cor: null, txt: i ? "Foto " + (i + 1) : "Capa" }; });
    E.cores.forEach(function (c, ci) { c.fotos.forEach(function (f, i) { l.push({ f: f, cor: c, txt: corRotulo(c, ci) + (c.fotos.length > 1 ? ", foto " + (i + 1) : "") }); }); });
    return l;
  }
  function fotoVit() { var k = E.vit.k; return todasFotos().filter(function (x) { return x.f.k === k; })[0] || null; }
  function pintarVit(foco) {
    var box = $("[data-pf-vit-box]"); if (!box) return;
    var l = todasFotos(), pose = E.vit.modo === "pose";
    if (E.vit.k && !fotoVit()) E.vit.k = null; /* a foto escolhida foi removida */
    /* com pose e nenhuma foto marcada (acabou de escolher, ou a marcada foi removida): marca a 1ª em pé, ou a 1ª,
       para a prévia já mostrar o cartão de pose. A Dani troca clicando em outra. */
    if (pose && !E.vit.k && l.length) E.vit.k = (l.filter(function (x) { return A.retrato(x.f); })[0] || l[0]).f.k;
    $$("[data-pf-vit]", box).forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-pf-vit") === E.vit.modo ? "true" : "false"); });
    var g = $("[data-pf-vit-fotos]", box);
    g.hidden = !pose;
    g.innerHTML = pose ? (l.length ? l.map(function (x) {
      return '<button class="pvit__f" type="button" data-pf-vit-f="' + x.f.k + '" aria-pressed="' + (x.f.k === E.vit.k) + '"><img src="' + esc(x.f.url) + '" alt="" loading="lazy">' + esc(x.txt) + "</button>";
    }).join("") : '<p class="help">Adicione fotos ao produto ou a uma cor para escolher a da pose.</p>') : "";
    if (!pose || E.vit.k) box.classList.remove("is-invalid");
    if (foco) { var el = $(foco, box); if (el) el.focus(); }
  }
  /* o que está escolhido na vitrine, com a url que a foto tem no servidor (as fotos são salvas antes) */
  function vitrineAgora() {
    if (E.vit.modo !== "pose") return { modo: "armacao", foto: null };
    var x = fotoVit(); return x && { modo: "pose", foto: x.f.srv };
  }

  function retrato() { var d = ler(); d.vit = [E.vit.modo, E.vit.k]; d.fotos = chaves(E.fotos); d.cores = E.cores.map(function (c) { return [c.k, dadosCor(c), chaves(c.fotos)]; }); return JSON.stringify(d); }
  function mudou() { return E.aberta && retrato() !== E.base; }

  /* ----- prévia ----- */
  function previa() {
    if (!E.aberta) return;
    cancelAnimationFrame(E.raf);
    E.raf = requestAnimationFrame(pintarPrevia);
  }
  /* Foto aberta em cada aba da prévia: E.ver[aba] = { cor, url, i }, ou nada enquanto está na 1ª (que segue a capa).
     Guardada fora do HTML porque a prévia é redesenhada a cada tecla. Sem "i", devolve a foto a mostrar: a mesma de antes,
     a mais próxima se ela foi removida, ou a 1ª se a cor mudou. */
  function fotoPrevia(cor, l, i) {
    var v = E.ver[E.aba], k = cor ? cor.id : "";
    if (i === undefined) {
      i = v && v.cor === k ? l.map(function (f) { return f.url; }).indexOf(v.url) : 0;
      if (i < 0) i = Math.max(0, Math.min(v.i, l.length - 1));
    }
    E.ver[E.aba] = i ? { cor: k, url: l[i].url, i: i } : null;
    return i;
  }
  /* setas, miniaturas e deslize da prévia: troca só a foto, sem redesenhar (o foco fica no botão) */
  function verNaPrevia(i) {
    var st = $("[data-pprev-stage]"), v = E.pv, l = A.fotosCard(v.p, v.cor), n = l.length;
    if (n < 2) return;
    v.o.foto = fotoPrevia(v.cor, l, (i + n) % n);
    if (E.aba === "vitrine") A.cardVer($(".card", st), v.p, v.o);
    else A.galeriaVer(st, A.naCor(v.p, v.cor), v.o.foto);
  }
  function pintarPrevia() {
    var st = $("[data-pprev-stage]"); if (!st) return;
    var d = ler(), n = d.estoque >= 0 ? d.estoque : 0, fora = n === 0;
    var p = { id: "previa", nome: d.nome || "Nome do produto", categoria: d.categoria, linha: d.linha, marca: d.marca,
      preco: d.preco > 0 ? d.preco : 0, precoPromocional: d.precoPromocional > 0 ? d.precoPromocional : null, promocaoAte: d.promocaoAte,
      fotos: E.fotos.map(function (f) { return { url: f.url, alt: d.nome || "Foto do produto", w: f.w, h: f.h }; }),
      vitrine: E.vit.modo === "pose" && fotoVit() ? { modo: "pose", foto: fotoVit().f.url } : { modo: "armacao", foto: null },
      estoque: n, cores: E.cores.map(function (c, i) { return { id: c.k, nome: corRotulo(c, i), hex: c.hex, ativo: c.ativo, estoque: c.estoque, fotos: c.fotos }; }) };
    $$("[data-pprev-aba]").forEach(function (b) {
      var on = b.getAttribute("data-pprev-aba") === E.aba;
      b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1;
    });
    st.setAttribute("aria-labelledby", "pprev-tab-" + E.aba);
    $("[data-pprev-hid]").hidden = d.ativo;
    $("[data-pprev]").classList.toggle("pprev--hid", !d.ativo);
    var vit = E.aba === "vitrine", cor = vit ? A.corCard(p) : A.cor(p, E.corPrevia); /* na página: a cor em edição, ou a padrão */
    E.pv = { p: p, cor: cor, o: { estoque: A.estoqueTotal(p), previa: true, foto: fotoPrevia(cor, A.fotosCard(p, cor)) } };
    if (vit) {
      /* com pose: a vitrine do computador em miniatura (a faixa larga e uma fileira de vizinhos), para ver o formato de verdade.
         No celular a vitrine também empilha, então ali fica o cartão sozinho, como o cliente vai ver. */
      var mini = A.fotoPose(p) && !(mqCel && mqCel.matches);
      st.innerHTML = mini
        ? '<div class="pmini" data-pmini><div class="pmini__in"><ul class="grid pmini__grid">' + A.card(p, E.pv.o) + VIZINHOS + "</ul></div></div>"
        : '<ul class="grid pprev__grid">' + A.card(p, E.pv.o) + "</ul>";
      if (mini) encaixarMini();
    } else {
      n = A.estoqueCor(p, cor); fora = n === 0;
      st.innerHTML = '<div class="pdp pprev__pdp">' + A.galeria(A.naCor(p, cor), E.pv.o.foto, 'loading="eager"') +
        '<div class="pdp__info">' + A.pdpCabeca(p, fora, "h3") + A.seletorCor(p, cor, { previa: true }) +
          (fora ? '<div class="pdp__buy"><p class="stock-out-msg">Esta peça esgotou. Fale com a gente e avisamos quando voltar.</p><button class="btn btn--block" type="button" disabled aria-disabled="true">Esgotado</button></div>'
            : '<div class="pdp__buy">' + (n <= A.ACABANDO ? '<p class="stock-few">' + (n === 1 ? "Última unidade em estoque." : "Últimas " + n + " unidades em estoque.") + "</p>" : '<p class="stock-ok">' + plural(n, "peça", "peças") + " em estoque</p>") +
              '<button class="btn btn--block" type="button" tabindex="-1">Adicionar ao carrinho</button></div>') +
        "</div></div>";
    }
    /* só a foto responde (setas e miniaturas); o resto da prévia não tem clique nem foco */
    st.inert = false;
    $$(".card__body, .card__actions, .pdp__info", st).forEach(function (x) { x.inert = true; });
  }
  /* miniatura da vitrine: desenhada na largura real da grade do computador (MINI_W) e reduzida para caber na prévia */
  var MINI_W = 880, mqCel = window.matchMedia ? window.matchMedia("(max-width: 559px)") : null, miniObs = null;
  var VIZINHOS = new Array(4).join('<li class="pmini__viz" aria-hidden="true"><span class="pmini__foto"></span><span class="pmini__l"></span><span class="pmini__l pmini__l--c"></span></li>');
  function encaixarMini() {
    var st = $("[data-pprev-stage]"), m = st && $("[data-pmini]", st);
    if (!m) return;
    var dentro = m.firstElementChild, s = Math.min(1, m.clientWidth / MINI_W);
    dentro.style.width = MINI_W + "px";
    dentro.style.transform = "scale(" + s + ")";
    m.style.height = Math.ceil(dentro.offsetHeight * s) + "px";
    /* a foto carrega depois e muda a altura; a prévia muda de largura com a janela */
    $$("img", dentro).forEach(function (i) { if (!i.complete) i.addEventListener("load", encaixarMini, { once: true }); });
    if (!miniObs && window.ResizeObserver) { miniObs = new ResizeObserver(function () { encaixarMini(); }); miniObs.observe(st); }
  }
  function abrirPrevia() {
    E.previaAberta = true;
    var pv = $("[data-pprev]");
    pv.classList.add("is-open"); pv.setAttribute("role", "dialog"); pv.setAttribute("aria-modal", "true");
    inertes();
    document.body.classList.add("is-locked");
    pintarPrevia();
    $("[data-pprev-close]").focus();
  }
  function fecharPrevia(semFoco) {
    if (!E.previaAberta) return;
    E.previaAberta = false;
    var pv = $("[data-pprev]");
    pv.classList.remove("is-open"); pv.removeAttribute("role"); pv.removeAttribute("aria-modal");
    inertes();
    if (!document.querySelector(".modal:not([hidden]), .drawer:not([hidden])")) document.body.classList.remove("is-locked");
    if (!semFoco) $("[data-pprev-open]").focus();
  }

  /* o que não aceita toque: tudo embaixo da prévia aberta e, enquanto salva, os campos e os botões de sair */
  function inertes() {
    $("[data-pform]").inert = $(".ped__top").inert = E.previaAberta || E.salvando;
    $(".ped__bar").inert = E.previaAberta;
  }

  /* ----- abrir e fechar a tela ----- */
  /* Editar começa do que está gravado agora: a lista desta aba pode ser de horas atrás */
  function abrirEdicao(id, b) {
    var n = ++S.abrindo;
    b.disabled = true;
    P().chamar(API.admin.produto(id)).then(function (p) {
      b.disabled = false;
      trocar(p);
      if (n === S.abrindo && !E.aberta && !$("[data-prod-wrap]").hidden) abrirTela(p);
    }, function (e) {
      b.disabled = false;
      if (e && (e.status === 401 || e.status === 403)) return;
      if (e && e.status === 404) { carregar().then(function () { $("[data-tab-msg]").textContent = T.apagadoFora; }); return; }
      var m = $('[data-p-msg="' + id + '"]'); if (m) m.textContent = P().msg(e);
    });
  }
  function abrirTela(p) {
    var f = daTela(p && p.fotos), t;
    S.abrindo++;
    t = E = { id: p ? p.id : null, aberta: true, criado: false, salvando: false, pendente: null, desativou: false,
      fotos: f, servidor: urls(f), cores: ((p && p.cores) || []).map(corTela), tiradas: {},
      estBase: p ? p.estoque : 0, estVisto: p ? p.estoque : 0, estManual: null, /* o total que a tela mostra e o último visto no servidor */
      /* a marca própria também tem marca ("Aero"), que não aparece no formulário: guardada para não se perder ao salvar */
      marca: p && p.linha === "propria" ? p.marca || null : null,
      promoAte: p ? p.promocaoAte || null : null, corPrevia: "", aba: "vitrine", ver: {}, previaAberta: false, raf: 0 };
    E.coresServidor = E.cores.map(function (c) { return c.id; });
    /* foto de pose salva -> a chave dela na tela */
    var vu = p && p.vitrine && p.vitrine.modo === "pose" && p.vitrine.foto, vk = null;
    if (vu) E.fotos.concat.apply(E.fotos, E.cores.map(function (c) { return c.fotos; })).some(function (f) { if (f.url === vu) vk = f.k; return !!vk; });
    E.vit = { modo: vk ? "pose" : "armacao", k: vk };
    var box = $("[data-ped]");
    box.innerHTML = tela(p);
    $("[data-dash]").classList.add("is-ped");
    box.hidden = false;
    pintarFotos(donoDe($("[data-pf-fotos-field]")));
    pintarCores();
    pintarPrevia();
    E.base = retrato();
    E.gravado = ler(); E.vitGravada = JSON.stringify(vitrineAgora()); /* como estava no servidor: ao salvar, só vai o que mudou */
    P().titulo((p ? "Editar produto" : "Criar produto") + " | Painel | Aero Ótica");
    A.telaNova({ aberta: function () { return t.aberta; }, voltar: function () { if (E.previaAberta) fecharPrevia(); else sair(); } });
    window.scrollTo(0, 0);
    $("#ped-title").focus();
  }
  function fecharTela(msg, focoId) {
    if (!E.aberta) return;
    fecharPrevia(true);
    E.aberta = false;
    E.cores.reduce(function (l, c) { return l.concat(c.fotos); }, E.fotos).forEach(function (f) { if (f.file) URL.revokeObjectURL(f.url); });
    var box = $("[data-ped]");
    box.hidden = true; box.innerHTML = "";
    $("[data-dash]").classList.remove("is-ped");
    P().titulo("");
    A.acertarVoltar();
    render();
    $("[data-tab-msg]").textContent = msg || "";
    var alvo = $('[data-p-edit="' + (focoId || E.id) + '"]'); /* volta para a peça que estava aberta, e não para o topo da lista */
    (alvo || $("[data-prod-new]")).focus();
    if (S.velha) carregar(true);
  }
  /* Sair (Voltar, Cancelar ou o voltar do celular): com mudança não salva, pergunta antes. Enquanto salva, não sai:
     o salvamento seguiria sozinho, e "Sair sem salvar" acabaria salvando */
  function sair() {
    if (E.salvando) return;
    if (!mudou()) { fecharTela(); return; }
    P().confirmar({
      titulo: "Sair sem salvar?", texto: "As mudanças deste produto vão se perder.", sim: "Sair sem salvar",
      acao: function () { return Promise.resolve(); },
      depois: function () { fecharTela(); }
    });
  }

  function marca(id, bad, texto) {
    var i = document.getElementById(id), e = document.getElementById(id + "-e");
    if (!i) return !bad;
    if (e) { if (!e.hasAttribute("data-padrao")) e.setAttribute("data-padrao", e.textContent); e.textContent = texto || e.getAttribute("data-padrao"); }
    return A.mark(i, bad);
  }
  function validar(f, d) {
    var ok = true;
    ok = marca("pf-fotos", !E.fotos.length && !E.cores.some(function (c) { return c.ativo && c.fotos.length; })) && ok;
    ok = validarCores() && ok;
    ok = marca("pf-nome", !d.nome) && ok;
    ok = marca("pf-tipo", !TIPOS[d.categoria]) && ok;
    ok = marca("pf-linha", !d.linha) && ok;
    if (d.linha === "grife") ok = marca("pf-marca", !d.marca) && ok;
    ok = marca("pf-preco", !(d.preco > 0), f.preco.value.trim() && isNaN(d.preco) ? T.precoForma : "") && ok;
    var temPromo = f.precoPromocional.value.trim() !== "";
    ok = marca("pf-promo", temPromo && !(d.precoPromocional > 0 && (!(d.preco > 0) || d.precoPromocional < d.preco)), isNaN(d.precoPromocional) ? T.precoForma : "") && ok;
    var erroData = d.promocaoAte && !temPromo ? T.dataSemPromo : d.promocaoAte && d.promocaoAte < A.hoje() && d.promocaoAte !== E.promoAte ? T.dataPassou : ""; /* a que já tinha vencido pode ficar */
    ok = marca("pf-ate", !!erroData, erroData) && ok;
    ok = marca("pf-est", !(d.estoque >= 0) || !/^\d+$/.test(f.estoque.value.trim())) && ok;
    var semPose = E.vit.modo === "pose" && !fotoVit();
    $("[data-pf-vit-box]").classList.toggle("is-invalid", semPose);
    if (semPose && ok) { $("[data-pf-vit-box]").scrollIntoView({ block: "center" }); $("[data-pf-vit-box]").focus(); }
    return ok && !semPose;
  }
  function primeiroInvalido() {
    var inv = $('.ped__form [aria-invalid="true"]');
    if (!inv) return;
    var li = inv.closest("[data-pc]"), c = li && corK(li.getAttribute("data-pc"));
    if (c && !c.aberta) abrirCor(c, true);
    if (inv.id === "pf-fotos") { $(".pfotos-field").scrollIntoView({ block: "center" }); }
    inv.focus();
  }

  /* Foto acima do limite do servidor (5 MB): reduzida aqui, no maior tamanho que a loja usa (1600 px). A aba Página inicial usa a mesma */
  A.caber = caber;
  function caber(a) {
    if (a.size <= 5 * 1024 * 1024) return Promise.resolve(a);
    return new Promise(function (ok, nok) {
      var img = new Image(), url = URL.createObjectURL(a);
      function falhou() { URL.revokeObjectURL(url); nok({ mensagem: "Não deu para reduzir a foto " + a.name + ". Tire essa foto ou escolha outra." }); }
      img.onerror = falhou;
      img.onload = function () {
        var k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        /* WebP guarda o fundo transparente do PNG; navegador que não gera WebP devolve PNG */
        c.toBlob(function (b) {
          if (!b || b.size > 5 * 1024 * 1024) { falhou(); return; }
          URL.revokeObjectURL(url); ok(new File([b], a.name, { type: b.type }));
        }, a.type === "image/jpeg" ? "image/jpeg" : "image/webp", .9);
      };
      img.src = url;
    });
  }
  function emFila(l, fn) { return l.reduce(function (pr, x) { return pr.then(function () { return fn(x); }); }, Promise.resolve()); }
  /* Toda gravação da tela passa aqui. t.pendente = a que ficou sem resposta: o próximo "Salvar" começa por ela, igual e com
     o mesmo número, e só depois compara o que falta. mexeTotal = operação de cor, que pode refazer o total do produto. */
  function gravar(t, fazer, ok, mexeTotal) {
    var vez = numeroNovo();
    function mandar() {
      return P().chamar(fazer(vez)).then(function (p) {
        t.pendente = null;
        if (t.ativo && !p.ativo) t.desativou = true; /* ficou sem foto no meio do caminho: volta para a loja no fim */
        t.ativo = p.ativo;
        if (mexeTotal) t.estBase += p.estoque - t.estVisto; /* mudou por causa da cor, e não por venda */
        t.estVisto = p.estoque;
        ok(p); trocar(p);
        return p;
      }, function (e) { if (!semResposta(e)) t.pendente = null; throw e; });
    }
    t.pendente = mandar;
    return mandar();
  }
  /* Deixa as fotos do servidor iguais às da tela: envia as novas, apaga as removidas e ordena.
     o = { fotos, servidor } (a tela ou uma cor); api = { enviar(arquivo, vez), apagar(url, vez), ordenar(urls) }, cada um devolve o Produto */
  function gravarFotos(t, o, api) {
    function removidas() { var ficam = urls(o.fotos); return o.servidor.filter(function (u) { return ficam.indexOf(u) < 0; }).reverse(); }
    function apagar(u) {
      return gravar(t, function (vez) { return api.apagar(u, vez); }, function () { o.servidor.splice(o.servidor.indexOf(u), 1); });
    }
    return emFila(o.fotos.filter(function (x) { return !x.srv; }), function (x) {
      /* no limite, abre a vaga antes: o servidor recusa a 9ª foto. Fora disso, apaga só no fim (o produto nunca fica sem foto) */
      var vaga = o.servidor.length >= MAX_FOTOS && removidas().length ? apagar(removidas()[0]) : Promise.resolve();
      return vaga.then(function () { return caber(x.file); }).then(function (a) {
        return gravar(t, function (vez) { return api.enviar(a, vez); }, function (p) { x.srv = p.fotoNova; o.servidor.push(x.srv); });
      });
    }).then(function () {
      return emFila(removidas(), apagar);
    }).then(function () {
      var ordem = urls(o.fotos);
      if (ordem.join("\n") === o.servidor.join("\n")) return null;
      return P().chamar(api.ordenar(ordem)).then(function (p) { o.servidor = ordem; trocar(p); });
    });
  }
  /* Cores: apaga as removidas → cria ou grava cada uma, com as fotos dela → ordena */
  function gravarCores(t) {
    var id = t.id, ficam = t.cores.map(function (c) { return c.id; });
    return emFila(t.coresServidor.filter(function (x) { return ficam.indexOf(x) < 0; }), function (x) {
      return gravar(t, function (vez) { return API.admin.apagarCor(id, x, vez); }, function () { t.coresServidor.splice(t.coresServidor.indexOf(x), 1); }, true)
        .catch(function (e) { if (e && e.codigo === "cor_com_pedido") devolverCor(t, x); throw e; });
    }).then(function () {
      return emFila(t.cores, function (c) {
        var d = dadosCor(c), txt = JSON.stringify(d), passo = Promise.resolve(), m;
        if (!c.id) passo = gravar(t, function (vez) { return API.admin.criarCor(id, d, vez); }, function (p) { c.id = p.corNova; t.coresServidor.push(c.id); c.salvo = txt; }, true);
        else if (txt !== c.salvo) {
          m = mudancasCor(c);
          passo = gravar(t, function (vez) { return API.admin.salvarCor(id, c.id, m, vez); }, function () { c.salvo = txt; }, true);
        }
        passo = passo.catch(function (e) { if (e && e.campos) e.cor = c; throw e; }); /* para o erro do servidor abrir esta cor */
        return passo.then(function () {
          return gravarFotos(t, c, { enviar: function (a, vez) { return API.admin.enviarFoto(id, a, c.id, vez); },
            apagar: function (u, vez) { return API.admin.apagarFoto(id, u, c.id, vez); }, ordenar: function (l) { return API.admin.ordenarFotos(id, l, c.id); } });
        });
      });
    }).then(function () {
      var ordem = t.cores.map(function (c) { return c.id; });
      if (ordem.join("\n") === t.coresServidor.join("\n")) return null;
      return P().chamar(API.admin.ordenarCores(id, ordem)).then(function (p) { t.coresServidor = ordem; trocar(p); });
    });
  }
  /* o servidor não deixou apagar (pedido em aberto): a cor volta para a tela, com as fotos que já estavam salvas */
  function devolverCor(t, id) {
    var c = t.tiradas[id]; if (!c) return;
    c.fotos = c.fotos.filter(function (f) { return f.srv; }); c.aberta = true;
    t.cores.splice(Math.max(0, t.coresServidor.indexOf(id)), 0, c);
  }
  /* Outro aparelho pode ter mexido no produto com esta tela aberta: o que ele tirou sai daqui e o que ele pôs entra no fim.
     O que foi escolhido aqui e ainda não foi salvo continua. A ordem é a dele, se ninguém mexeu nela aqui.
     novo(x) = a peça da tela para um item do servidor; id(x) = como ela se chama lá (vazio = ainda não foi salva) */
  function juntar(tela, conhecidos, doServidor, id, novo) {
    var la = doServidor.map(function (x) { return x.url || x.id; });
    var vivos = tela.filter(function (x) { return !id(x) || la.indexOf(id(x)) >= 0; }), salvos = vivos.filter(id);
    var mesma = salvos.map(id).join("\n") === conhecidos.filter(function (u) { return salvos.map(id).indexOf(u) >= 0; }).join("\n");
    if (mesma) salvos.sort(function (a, b) { return la.indexOf(id(a)) - la.indexOf(id(b)); });
    return vivos.map(function (x) { return id(x) ? salvos.shift() : x; })
      .concat(doServidor.filter(function (x) { return conhecidos.indexOf(x.url || x.id) < 0; }).map(novo));
  }
  function sincronizar(t, p) {
    var antes = retrato(), srv = function (x) { return x.srv; };
    function fotos(o, l) { o.fotos = juntar(o.fotos, o.servidor, l, srv, function (f) { return daTela([f])[0]; }); o.servidor = l.map(function (f) { return f.url; }); }
    fotos(t, p.fotos);
    t.cores = juntar(t.cores, t.coresServidor, p.cores, function (c) { return c.id; }, corTela);
    t.coresServidor = p.cores.map(function (c) { return c.id; });
    p.cores.forEach(function (x) {
      var c = t.cores.filter(function (y) { return y.id === x.id; })[0]; if (!c) return; /* removida aqui: sai do servidor já já */
      fotos(c, x.fotos);
      if (JSON.stringify(dadosCor(c)) !== c.salvo) return; /* mexida aqui: vai só o que mudou */
      c.nome = x.nome; c.hex = A.hex(x.hex) || null; c.ativo = x.ativo; c.estoque = x.estoque; c.salvo = JSON.stringify(dadosCor(c));
    });
    t.estVisto = p.estoque; t.ativo = p.ativo;
    trocar(p);
    if (retrato() !== antes) { pintarFotos(donoDe($("[data-pf-fotos-field]"))); pintarCores(); }
  }
  function travar(t, sim) {
    t.salvando = sim;
    if (t !== E || !t.aberta) return;
    var b = $('[data-pform] [type="submit"]');
    b.disabled = sim; b.textContent = sim ? "Salvando…" : "Salvar produto";
    inertes();
  }
  /* Salvar: traz o que está no servidor (ou cria escondido, se novo) → fotos → cores (com as fotos de cada uma) → grava os campos
     que mudaram (com "Mostrar no site"). Cada passo anota na tela o que já foi: "Salvar" de novo depois de um erro continua de onde parou. */
  function salvar(f) {
    var t = E, al = $("[data-pf-alert]"); if (t.salvando) return;
    al.hidden = true;
    var d = ler();
    if (!validar(f, d)) { primeiroInvalido(); return; }
    travar(t, true);
    (t.pendente ? t.pendente() : Promise.resolve()).then(function () {
      if (t.id) return P().chamar(API.admin.produto(t.id)).then(function (p) { sincronizar(t, p); });
      return gravar(t, function (vez) { return API.admin.criarProduto(Object.assign({}, d, { ativo: false }), vez); }, function (p) {
        t.id = p.id; t.criado = true;
        t.gravado = Object.assign({}, d, { ativo: false }); t.estBase = p.estoque;
        $("#ped-title").textContent = "Editar produto";
      });
    }).then(function () {
      return gravarFotos(t, t, { enviar: function (a, vez) { return API.admin.enviarFoto(t.id, a, null, vez); },
        apagar: function (u, vez) { return API.admin.apagarFoto(t.id, u, null, vez); }, ordenar: function (l) { return API.admin.ordenarFotos(t.id, l); } });
    }).then(function () {
      return gravarCores(t);
    }).then(function () {
      var campos = {}, vit = vitrineAgora(), vitTxt = JSON.stringify(vit);
      Object.keys(d).forEach(function (k) { if (k !== "estoque" && d[k] !== t.gravado[k]) campos[k] = d[k]; });
      if (t.desativou && d.ativo) campos.ativo = true;
      /* O total só vai quando foi digitado (nunca quando é a soma das cores), junto com o que a tela mostrava: o servidor grava a
         diferença, e uma venda feita enquanto isso não se perde. */
      if (somaCores(t.cores) == null && d.estoque !== t.estBase) { campos.estoque = d.estoque; campos.estoqueBase = t.estBase; }
      if (vit && vitTxt !== t.vitGravada) campos.vitrine = vit;
      if (!Object.keys(campos).length) return acha(t.id);
      return gravar(t, function (vez) { return API.admin.salvarProduto(t.id, campos, vez); }, function () {
        t.gravado = d; t.vitGravada = vitTxt; t.desativou = false;
        if (campos.estoque !== undefined) t.estBase = d.estoque;
      });
    }).then(function (p) {
      travar(t, false);
      if (t !== E || !t.aberta) return;
      fecharTela(p.ativo ? T.salvoNaLoja : T.salvoEscondido, p.id);
    }, function (e) {
      travar(t, false);
      if (t !== E || !t.aberta) return;
      if (e && (e.codigo === "fotos_mudaram" || e.codigo === "cores_mudaram")) {
        P().chamar(API.admin.produto(t.id)).then(function (p) { if (t === E && t.aberta) { sincronizar(t, p); avisar(P().msg(e) + T.mudouFora); } }, function () { avisar(P().msg(e)); });
        return;
      }
      if (e && e.codigo === "cor_com_pedido") { pintarCores(); avisar(P().msg(e)); return; }
      var mapa = { nome: "pf-nome", categoria: "pf-tipo", linha: "pf-linha", marca: "pf-marca", preco: "pf-preco", estoque: "pf-est",
        precoPromocional: "pf-promo", promocaoAte: "pf-ate", fotos: "pf-fotos" }, achou = false;
      if (e && e.cor) { /* erro numa cor: marca o campo dela e abre a cor */
        var k0 = "pc-" + e.cor.k; mapa = { nome: k0, hex: k0 + "-hex", estoque: k0 + "-est" };
        if (Object.keys(e.campos).some(function (k) { return mapa[k]; })) abrirCor(e.cor, true);
      }
      if (e && e.campos && e.campos.vitrine) { var vb = $("[data-pf-vit-box]"); vb.classList.add("is-invalid"); $("#pf-vit-e").textContent = e.campos.vitrine; vb.focus(); return; }
      Object.keys((e && e.campos) || {}).forEach(function (k) { if (mapa[k]) { marca(mapa[k], true, e.campos[k]); achou = true; } });
      if (achou) { primeiroInvalido(); return; }
      avisar((e && e.codigo === "sem_espaco" ? "Sem espaço no navegador para guardar as fotos da demonstração. Use fotos menores ou menos fotos." : P().msg(e)) +
        (t.criado ? " O produto ficou guardado escondido da loja; clique em Salvar produto para tentar de novo." : ""));
    });
    function avisar(txt) { al.textContent = txt; al.hidden = false; al.setAttribute("tabindex", "-1"); al.focus(); }
  }
  function apagar() {
    var p = acha(E.id); if (!p) return;
    P().confirmar({
      titulo: "Apagar “" + p.nome + "”?",
      texto: "O produto some da loja e do painel e não dá para desfazer. Se ele já tem pedido, fica guardado como Inativo. Se você só quer esconder, desmarque “Mostrar no site”.",
      sim: "Apagar produto",
      /* 404: já não existe (apagado em outro aparelho, ou a resposta da 1ª tentativa se perdeu) */
      acao: function () { return P().chamar(API.admin.apagarProduto(p.id)).catch(function (e) { if (!e || e.status !== 404) throw e; }); },
      depois: function () {
        S.lista = S.lista.filter(function (x) { return x.id !== p.id; });
        fecharTela();
        /* com pedido, o servidor só desativa (contrato §7) */
        carregar().then(function () { $("[data-tab-msg]").textContent = acha(p.id) ? T.apagadoComPedido : T.apagado; });
      }
    });
  }

  function eventosTela() {
    var box = $("[data-ped]");
    box.addEventListener("submit", function (e) { if (e.target.matches("[data-pform]")) { e.preventDefault(); salvar(e.target); } });
    A.deslizar("[data-pprev-stage] .card--fotos .card__media", function (m, passo) { verNaPrevia(E.pv.o.foto + passo); });
    box.addEventListener("click", function (e) {
      var t = e.target, b;
      if (t.closest("[data-pprev-stage]")) {
        if ((b = t.closest("[data-photo]"))) verNaPrevia(+b.getAttribute("data-photo"));
        else if ((b = t.closest("[data-photo-step], [data-card-foto-passo]"))) verNaPrevia(E.pv.o.foto + +(b.getAttribute("data-photo-step") || b.getAttribute("data-card-foto-passo")));
        return;
      }
      if (t.closest("[data-ped-back]") || t.closest("[data-pf-cancel]")) { sair(false); return; }
      if (t.closest("[data-pf-del]")) { apagar(); return; }
      if ((b = t.closest("[data-pf-vit]"))) { E.vit.modo = b.getAttribute("data-pf-vit"); pintarVit('[data-pf-vit="' + E.vit.modo + '"]'); previa(); return; }
      if ((b = t.closest("[data-pf-vit-f]"))) { E.vit.k = b.getAttribute("data-pf-vit-f"); pintarVit('[data-pf-vit-f="' + E.vit.k + '"]'); previa(); return; }
      if (cliqueCor(t)) return;
      var o = donoDe(t), fmsg = $("[data-pf-foto-msg]", o.box);
      if (t.closest("[data-pprev-open]")) { abrirPrevia(); return; }
      if (t.closest("[data-pprev-close]")) { fecharPrevia(); return; }
      if ((b = t.closest("[data-pprev-aba]"))) { E.aba = b.getAttribute("data-pprev-aba"); pintarPrevia(); b.focus(); return; }
      if ((b = t.closest("[data-pf-mv]"))) {
        var i = +b.getAttribute("data-i"), para = i + +b.getAttribute("data-pf-mv");
        mover(o.fotos, i, para);
        fmsg.textContent = "Foto " + (i + 1) + " agora é a " + (para + 1) + "ª" + (para === 0 ? (o.cor ? ", a principal." : ", a capa.") : ".");
        pintarFotos(o, '[data-pf-mv="' + b.getAttribute("data-pf-mv") + '"][data-i="' + para + '"]');
        return;
      }
      if ((b = t.closest("[data-pf-capa]"))) {
        mover(o.fotos, +b.getAttribute("data-pf-capa"), 0);
        fmsg.textContent = o.cor ? "Essa foto agora é a principal da cor." : "Essa foto agora é a capa.";
        pintarFotos(o, '[data-pf-rm="0"]');
        return;
      }
      if ((b = t.closest("[data-pf-rm]"))) {
        var k = +b.getAttribute("data-pf-rm"), f = o.fotos.splice(k, 1)[0];
        if (f && f.file) URL.revokeObjectURL(f.url);
        fmsg.textContent = "Foto removida." + (f.srv ? " Ela sai da loja quando você salvar." : "");
        pintarFotos(o, o.fotos.length ? '[data-pf-rm="' + Math.min(k, o.fotos.length - 1) + '"]' : "[data-pf-foto]");
      }
    });
    box.addEventListener("keydown", function (e) {
      var b = e.target.closest("[data-pprev-aba]");
      if (b && (e.key === "ArrowRight" || e.key === "ArrowLeft")) { e.preventDefault(); E.aba = E.aba === "vitrine" ? "pdp" : "vitrine"; pintarPrevia(); $('[data-pprev-aba="' + E.aba + '"]').focus(); }
      if (e.key === "Escape" && E.previaAberta) { e.preventDefault(); fecharPrevia(); }
    });
    box.addEventListener("change", function (e) {
      var t = e.target;
      if (t.matches("[data-pf-foto]")) { addFotos(t); return; }
      if (t.matches("[data-pc-ativo]")) {
        var c = corK(t.closest("[data-pc]").getAttribute("data-pc"));
        c.ativo = t.checked;
        pintarCores(noCor(c.k, "[data-pc-ativo]"), corRotulo(c, E.cores.indexOf(c)) + (c.ativo ? " aparece" : " não aparece") + " na loja quando você salvar.");
        return;
      }
      if (t.name === "linha") $("[data-pf-marca]").hidden = t.value !== "grife";
      if (t.name === "ativo" || t.name === "linha" || t.name === "promocaoAte") previa();
    });
    box.addEventListener("input", function (e) {
      var t = e.target;
      if (t.getAttribute("aria-invalid") === "true") A.mark(t, false);
      var li = t.closest("[data-pc]"), c = li && corK(li.getAttribute("data-pc"));
      if (c && t.matches("[data-pc-nome]")) { c.nome = t.value; $("[data-pc-rot]", li).textContent = corRotulo(c, E.cores.indexOf(c)); }
      if (c && t.matches("[data-pc-hex]")) {
        c.hex = t.value; $("[data-pc-hex-t]", li).textContent = "Escolhida"; $("[data-pc-hex-rm]", li).hidden = false;
        $(".pcor__hex", li).classList.remove("pcor__hex--vazia");
        var am = $("[data-pc-am]", li); am.style.background = c.hex; am.classList.remove("pcor__am--vazia");
      }
      if (c && t.matches("[data-pc-est]")) {
        var ne = A.digits(t.value).slice(0, 3); if (ne !== t.value) t.value = ne;
        c.estoque = ne === "" ? null : +ne; pintarTotal();
        $("[data-pc-est-t]", li).textContent = corEstTxt(c);
      }
      if (t.name === "estoque") { var v = A.digits(t.value).slice(0, 3); if (v !== t.value) t.value = v; }
      if (t.name === "preco" || t.name === "precoPromocional") { var w = t.value.replace(/[^\d.,]/g, ""); if (w !== t.value) t.value = w; }
      previa();
    });
    /* a prévia "Na página do produto" acompanha a cor em edição */
    box.addEventListener("focusin", function (e) {
      var li = e.target.closest("[data-pc]"), k = li ? li.getAttribute("data-pc") : "";
      if (!k || k === E.corPrevia) return;
      E.corPrevia = k; previa();
    });
    window.addEventListener("beforeunload", function (e) { if (mudou()) { e.preventDefault(); e.returnValue = ""; } });
    window.matchMedia("(min-width: 960px)").addEventListener("change", function (m) { if (m.matches) fecharPrevia(true); });
  }

  function eventos() {
    var box = $("[data-prod-wrap]");
    box.addEventListener("click", function (e) {
      var t = e.target, b;
      if ((b = t.closest("[data-p-f]"))) { S.f = b.getAttribute("data-p-f"); render(); $('[data-p-f="' + S.f + '"]').focus(); return; }
      if (t.closest("[data-p-retry]")) { carregar(); return; }
      if ((b = t.closest("[data-p-vendi-cor]"))) { vendi(b.getAttribute("data-id"), b.getAttribute("data-p-vendi-cor")); return; }
      if ((b = t.closest("[data-p-vendi]"))) { vendi(b.getAttribute("data-p-vendi")); return; }
      if ((b = t.closest("[data-p-entrada-ok]"))) { entrada(b.getAttribute("data-p-entrada-ok")); return; }
      if ((b = t.closest("[data-p-entrada]"))) {
        var id = b.getAttribute("data-p-entrada");
        S.entrada = S.entrada === id ? null : id; S.venda = null;
        render();
        var li = $('[data-prow="' + id + '"]');
        var f = S.entrada ? li.querySelector("[data-p-entrada-cor]") || li.querySelector("[data-p-entrada-q]") : li.querySelector("[data-p-entrada]");
        if (f) f.focus();
        return;
      }
      if ((b = t.closest("[data-p-edit]"))) { abrirEdicao(b.getAttribute("data-p-edit"), b); }
    });
    box.addEventListener("input", function (e) {
      var t = e.target;
      /* espera a pausa na digitação: a lista inteira (185 peças) é refeita a cada busca */
      if (t.matches("[data-prod-search]")) { S.q = t.value; clearTimeout(S.espera); S.espera = setTimeout(render, 200); }
      if (t.matches("[data-p-entrada-cor]")) A.mark($("[data-p-entrada-cor]", t.closest("[data-prow]")), false);
      if (t.matches("[data-p-entrada-q]")) { var v = A.digits(t.value).slice(0, 3); if (v !== t.value) t.value = v; A.mark(t, false); }
    });
    box.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.matches("[data-p-entrada-q]")) { e.preventDefault(); entrada(e.target.getAttribute("data-p-entrada-q")); }
    });
    $("[data-prod-new]").addEventListener("click", function () { abrirTela(null); });
    eventosTela();
  }

  A.produtosUI = {
    mostrar: function () { carregar(); },
    atualizar: atualizar,
    editando: function () { return mudou(); },
    iniciar: function () { if ($("[data-prod-wrap]")) eventos(); }
  };
  A.ready(function () { A.produtosUI.iniciar(); });
})();

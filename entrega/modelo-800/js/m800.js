/* Aero Ótica — loja: vitrine com filtros, página de produto, carrinho em gaveta e checkout em etapas.
   Produtos, preço e estoque vêm só do AeroAPI.loja (assets/js/api.js; valores em centavos). O carrinho fica no navegador
   (só id, cor e quantidade) até o pedido ser pago. Checkout ligado ao AeroAPI (conta, frete, pedido, Pix e cartão), spec §3. */
(function () {
  "use strict";
  var A = window.AERO;
  var API = window.AeroAPI;
  var KEY = "aero800-carrinho";
  var ACABANDO = A.ACABANDO; /* aero.js */
  function money(c) { return API.centavos(c); }

  /* ---------- catálogo (AeroAPI.loja.produtos) ---------- */
  var catalogo = null, catErro = null, catReq = null, antigos = {};
  function carregar(forcar) {
    if (catReq && !forcar) return catReq;
    catErro = null;
    var req = API.loja.produtos().then(function (r) {
      if (req === catReq) { catalogo = (r && r.itens) || []; antigos = (r && r.antigos) || {}; }
      return catalogo;
    }, function (e) {
      if (req === catReq) { catErro = e; catReq = null; }
      throw e;
    });
    catReq = req;
    return req;
  }
  function prod(id) {
    var l = catalogo || [];
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    var vi = (V && V.itens) || [];
    for (i = 0; i < vi.length; i++) if (vi[i].id === id) return vi[i];
    return pdpP && pdpP.id === id ? pdpP : null;
  }
  function msgErro(e) { return A.esc((e && e.mensagem) || "Sem conexão com o servidor. Confira a internet e tente de novo."); }
  function caixaErro(e, extra) {
    return '<div class="empty" role="alert"><p>' + msgErro(e) + (extra ? " " + extra : "") + '</p><button class="btn btn--ghost btn--sm" type="button" data-cat-retry>Tentar de novo</button></div>';
  }

  /* ---------- carrinho ---------- */
  function load() {
    try {
      var c = JSON.parse(localStorage.getItem(KEY) || "[]");
      /* item estragado (vazio, sem id ou sem quantidade) fica de fora: um só derrubava a página inteira */
      return (Array.isArray(c) ? c : []).filter(function (i) { return i && typeof i.id === "string" && +i.q >= 1; })
        .map(function (i) { return comQ(i, Math.floor(i.q)); });
    } catch (e) { return []; }
  }
  /* Item = { id, cor?, corNome?, q }. O mesmo modelo em cores diferentes são itens separados (FARLO-208): por dentro, cada
     item é achado pela chave "id" ou "id~cor", a mesma que vai nos botões (data-add, data-id, data-remove). */
  function chaveDe(id, cor) { return cor ? id + "~" + cor : id; }
  function kDe(i) { return chaveDe(i.id, i.cor); }
  function partes(k) { var n = String(k).indexOf("~"); return n < 0 ? { id: k, cor: null } : { id: k.slice(0, n), cor: k.slice(n + 1) }; }
  var cart = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) { /* sem armazenamento: carrinho vale só nesta página */ }
    paint();
  }
  function itens() {
    return cart.map(function (i) {
      var p = prod(i.id), cor = p && A.corExata(p, i.cor);
      return { p: p && A.naCor(p, cor), q: i.q, k: kDe(i), cor: i.cor || null, corNome: cor ? cor.nome : i.corNome || "" };
    }).filter(function (i) { return i.p; });
  }
  /* catálogo chegou: item guardado antes de o produto ter cores passa a ser da cor padrão (junta com o que já houver dela) */
  function acertarCores() {
    var mudou = false, novo = [];
    cart.forEach(function (i) {
      /* peça juntada a outra (FARLO-227): o item passa a ser o produto que ficou, na cor dela */
      var a = !prod(i.id) && antigos[i.id];
      if (a) { mudou = true; i = { id: a.id, cor: i.cor || a.cor || undefined, q: i.q }; }
      var p = prod(i.id), c = p && !i.cor && A.cor(p, null);
      if (c) { mudou = true; i = { id: i.id, cor: c.id, corNome: c.nome, q: i.q }; }
      var ja = novo.filter(function (x) { return kDe(x) === kDe(i); })[0];
      if (ja) ja.q += i.q; else novo.push(i);
    });
    if (mudou) { cart = novo; save(); }
  }
  function count() { return itens().reduce(function (s, i) { return s + i.q; }, 0); }
  /* preço que vale agora (promoção dentro da data, aero.js A.precoAtual); o servidor recalcula no pedido */
  function subtotal() { return itens().reduce(function (s, i) { return s + i.q * A.precoAtual(i.p); }, 0); }
  /* ---------- pedido em aberto que saiu deste carrinho ----------
     As peças dele já saíram do estoque do servidor: sem somar de volta, o carrinho diria que a pessoa esgotou a própria peça.
     Fica no navegador ({ id, usuario, itens, ate }) para continuar de onde parou depois de recarregar ou de voltar do Asaas. */
  var ABERTO = "aero800-pedido", abertoMem = null;
  function lerAberto(vencido) {
    var a = abertoMem;
    try { a = JSON.parse(localStorage.getItem(ABERTO) || "null"); } catch (e) { /* sem armazenamento: vale só nesta página */ }
    return a && a.id && Array.isArray(a.itens) && (vencido || a.ate > Date.now()) ? a : null;
  }
  function gravarAberto(a) {
    abertoMem = a;
    try { if (a) localStorage.setItem(ABERTO, JSON.stringify(a)); else localStorage.removeItem(ABERTO); } catch (e) { /* sem armazenamento */ }
  }
  function esquecerAberto(id) { var a = lerAberto(true); if (a && a.id === id) gravarAberto(null); }
  /* unidades do produto (ou só daquela cor) que o pedido em aberto está segurando */
  function reservado(id, cor) {
    var a = lerAberto();
    return a ? a.itens.reduce(function (s, i) { return s + (i.id === id && (cor === undefined || (i.cor || null) === (cor || null)) ? i.q : 0); }, 0) : 0;
  }
  /* ---------- estoque (o número que veio do servidor) ---------- */
  function est(k) {
    var x = partes(k), p = prod(x.id);
    if (!p) return 0;
    var cor = A.corExata(p, x.cor);
    if (!cor && A.cores(p).length) return 0; /* a cor saiu da loja */
    var total = Math.max(0, p.estoque | 0) + reservado(x.id);
    return cor && cor.estoque != null ? Math.min(total, Math.max(0, cor.estoque | 0) + reservado(x.id, cor.id)) : total;
  }
  /* quanto desta cor ainda cabe no carrinho: as cores dividem o estoque total do produto */
  function limite(k) {
    var x = partes(k), p = prod(x.id), outros = 0;
    cart.forEach(function (i) { if (i.id === x.id && kDe(i) !== k) outros += i.q; });
    return p ? Math.max(0, Math.min(est(k), (p.estoque | 0) + reservado(x.id) - outros)) : 0;
  }
  function noCarrinho(k) { for (var i = 0; i < cart.length; i++) if (kDe(cart[i]) === k) return cart[i].q; return 0; }
  function avisoEstoque(n) { return n ? "Só temos " + n + " em estoque." : "Esgotado."; }
  function avisoLimite(k) { var n = est(k); return n && limite(k) < n ? "Só temos " + n + " em estoque, somando todas as cores." : avisoEstoque(n); }
  function waAviso(p, cor) { return A.wa("Olá! Quero saber quando a peça " + p.nome + (cor ? ", cor " + cor.nome + "," : "") + " voltar ao estoque da Aero Ótica."); }

  /* põe no carrinho sem passar do estoque; devolve quantas unidades entraram */
  function comQ(i, q) { var o = { id: i.id, q: q }; if (i.cor) { o.cor = i.cor; o.corNome = i.corNome; } return o; }
  function add(k, q) {
    q = q || 1;
    var x = partes(k), p = prod(x.id);
    if (!p) { toast("Carregando…"); return 0; }
    var max = limite(k), atual = noCarrinho(k), cor = A.corExata(p, x.cor);
    if (atual >= max) { toast(avisoLimite(k)); return 0; }
    var novo = Math.min(atual + q, max);
    if (atual) cart = cart.map(function (i) { return kDe(i) === k ? comQ(i, novo) : i; });
    else cart.push(comQ({ id: x.id, cor: cor && cor.id, corNome: cor && cor.nome }, novo));
    save();
    /* entrou tudo: o próprio botão avisa ("Item adicionado"); o aviso de baixo fica só para o limite de estoque */
    if (novo < atual + q) toast("Adicionado. " + avisoLimite(k));
    return novo - atual;
  }

  /* ---------- botão "Adicionar ao carrinho" (FARLO-89) ----------
     Clique: o item entra, o texto vira "Item adicionado" e a linha ganha a ponta de seta (desenho no css/fx.css).
     Clicar em "Item adicionado" abre a gaveta; adicionar não abre a gaveta sozinho.
     Volta a "Adicionar ao carrinho" ao recarregar ou 6 s depois do clique (adiado enquanto o mouse está em cima).
     Se o carrinho já tem todo o estoque da peça, continua "Item adicionado" (não há outra unidade para pôr).
     Se o item sai do carrinho, volta na hora. */
  var ADD_MS = 6000, ADD_OK = "Item adicionado";
  var mouseFino = window.matchMedia ? window.matchMedia("(hover: hover) and (pointer: fine)") : null;
  function avisar(msg) {
    var r = document.querySelector("[data-add-sr]");
    if (!r) {
      r = document.createElement("p");
      r.className = "sr-only"; r.setAttribute("role", "status"); r.setAttribute("aria-live", "polite"); r.setAttribute("data-add-sr", "");
      document.body.appendChild(r);
    }
    r.textContent = "";
    setTimeout(function () { r.textContent = msg; }, 60);
  }
  function rotular(b, txt) {
    var t = b.querySelector(".fx-add__txt");
    if (t && t.firstChild && t.firstChild.nodeType === 3) t.firstChild.nodeValue = txt; else b.textContent = txt;
  }
  function addOk(b, id) {
    if (!b) return;
    b.classList.add("is-added");
    b.setAttribute("data-added", id);
    b.setAttribute("aria-label", ADD_OK + ". Abrir o carrinho");
    rotular(b, ADD_OK);
    avisar("Item adicionado ao carrinho.");
    addAgendar(b);
    dica(b);
  }

  /* ---------- caixa "abra a sacola" (FARLO-180) ----------
     Toda peça que entra no carrinho mostra, logo abaixo da sacola do cabeçalho, uma caixa com a setinha
     apontando para ela. Uma só: adicionar de novo reinicia o tempo. Some sozinha em 4,5 s (o tempo para
     enquanto o mouse ou o foco está nela), no ×, no Esc, ao abrir o carrinho ou ao clicar fora.
     Não pega o foco: quem usa leitor de tela já ouve o avisar(). O cabeçalho é sticky, então a sacola
     está à vista; se a caixa cair por cima do botão usado, a página desce o necessário para soltá-lo. */
  var DICA_MS = 4500, dicaEl = null, dicaT = null, dicaBtn = null;
  /* A CONFIRMAR com a Nami */
  var DICA_TXT = "Peça adicionada! Toque na sacola para ver o carrinho.";
  function dicaSacola() { return document.querySelector(".site-header [data-cart-open]"); }
  function dicaCriar() {
    var h = document.querySelector(".site-header");
    if (!h || !dicaSacola()) return null;
    var d = document.createElement("div");
    d.className = "sacola-dica"; d.hidden = true; d.setAttribute("data-sacola-dica", "");
    d.innerHTML = '<p class="sacola-dica__txt"></p>' +
      '<button class="btn btn--sm sacola-dica__ver" type="button" data-cart-open>Ver carrinho</button>' +
      '<button class="icon-btn sacola-dica__x" type="button" aria-label="Fechar aviso" data-dica-x>' + A.icons.close + "</button>";
    h.appendChild(d);
    d.addEventListener("mouseenter", function () { clearTimeout(dicaT); });
    d.addEventListener("mouseleave", function () { if (!d.contains(document.activeElement)) dicaTempo(); });
    d.addEventListener("focusin", function () { clearTimeout(dicaT); });
    d.addEventListener("focusout", function (e) { if (!d.contains(e.relatedTarget) && !d.matches(":hover")) dicaTempo(); });
    d.addEventListener("click", function (e) { if (e.target.closest("[data-dica-x]")) dicaFechar(true); });
    document.addEventListener("pointerdown", function (e) {
      if (d.hidden || d.contains(e.target)) return;
      if (e.target.closest("[data-add], [data-pdp-add], [data-cart-open]")) return; /* adicionar reinicia; a sacola abre o carrinho */
      dicaFechar(false);
    }, true);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !d.hidden) dicaFechar(true); });
    window.addEventListener("resize", function () { if (!d.hidden) dicaPor(); });
    return d;
  }
  /* setinha no centro do ícone; caixa sem sair da tela (8px de folga) */
  function dicaPor() {
    var h = document.querySelector(".site-header"), s = dicaSacola(), d = dicaEl;
    if (!h || !s || !d) return;
    var hr = h.getBoundingClientRect(), sr = s.getBoundingClientRect();
    var cx = sr.left + sr.width / 2 - hr.left, w = d.offsetWidth, larg = h.clientWidth;
    var left = Math.max(8, Math.min(cx - w + 30, larg - 8 - w));
    d.style.left = left + "px";
    d.style.top = (sr.bottom - hr.top + 10) + "px";
    d.style.setProperty("--seta", Math.max(18, Math.min(cx - left, w - 18)) + "px");
  }
  function dicaTempo() { clearTimeout(dicaT); dicaT = setTimeout(function () { dicaFechar(false); }, DICA_MS); }
  function dica(b) {
    if (!dicaEl) dicaEl = dicaCriar();
    var d = dicaEl;
    if (!d) return;
    dicaBtn = b;
    var nova = d.hidden;
    d.querySelector(".sacola-dica__txt").textContent = DICA_TXT;
    d.hidden = false;
    if (nova) { d.classList.remove("is-in"); void d.offsetWidth; d.classList.add("is-in"); }
    dicaPor();
    dicaSoltar(b);
    dicaTempo();
  }
  /* se a caixa tampa o botão que a pessoa acabou de usar, desce a página até ele aparecer inteiro */
  function dicaSoltar(b) {
    if (!b || !b.getBoundingClientRect) return;
    var br = b.getBoundingClientRect(), dr = dicaEl.getBoundingClientRect();
    var cobre = br.top < dr.bottom && br.bottom > dr.top && br.left < dr.right && br.right > dr.left;
    if (cobre) window.scrollBy({ top: -(dr.bottom - br.top + 12), behavior: "instant" });
  }
  /* volta o foco ao botão só se ele estava dentro da caixa (× ou Esc com o foco nela) */
  function dicaFechar(devolver) {
    var d = dicaEl;
    clearTimeout(dicaT);
    if (!d || d.hidden) return;
    var dentro = d.contains(document.activeElement);
    d.hidden = true;
    d.classList.remove("is-in");
    if (devolver && dentro) {
      var alvo = dicaBtn && dicaBtn.isConnected ? dicaBtn : dicaSacola();
      if (alvo) alvo.focus();
    }
  }
  function addAgendar(b) {
    clearTimeout(b.__addT);
    b.__addT = setTimeout(function () { addVolta(b, false); }, ADD_MS);
  }
  function addVolta(b, ja) {
    clearTimeout(b.__addT);
    if (!b.isConnected || !b.classList.contains("is-added")) return;
    var id = b.getAttribute("data-added"), tem = noCarrinho(id);
    if (!ja && tem) {
      if (mouseFino && mouseFino.matches && b.matches(":hover")) { addAgendar(b); return; }
      if (tem >= limite(id)) return; /* sem outra unidade: segue levando ao carrinho */
    }
    b.classList.remove("is-added");
    b.removeAttribute("data-added");
    b.removeAttribute("aria-label");
    rotular(b, A.ROTULO_ADD);
  }
  /* clique num botão de adicionar: devolve true se tratou */
  function cliqueAdd(b, id, q) {
    if (b.classList.contains("is-added")) { openCart(); return true; }
    if (add(id, q) > 0) addOk(b, id);
    return true;
  }
  function setQ(k, q) {
    var max = limite(k);
    if (q > max) toast(avisoLimite(k));
    cart = cart.map(function (i) { return kDe(i) === k ? comQ(i, Math.max(1, Math.min(q, max || 1))) : i; });
    save();
  }
  function remove(k) { cart = cart.filter(function (i) { return kDe(i) !== k; }); save(); }
  function linkItem(i) { return "produto.html?id=" + encodeURIComponent(i.p.id) + (i.cor ? "&amp;cor=" + encodeURIComponent(i.cor) : ""); }
  function corLinha(i) { return i.corNome ? '<span class="item-cor">Cor: ' + A.esc(i.corNome) + "</span>" : ""; }

  function paint() {
    var n = count();
    document.querySelectorAll(".cart-count").forEach(function (e) { e.textContent = n || ""; e.setAttribute("data-n", n); });
    document.querySelectorAll("[data-cart-open]").forEach(function (b) { b.setAttribute("aria-label", "Abrir carrinho, " + n + (n === 1 ? " item" : " itens")); });
    var body = document.querySelector("[data-cart-body]");
    if (body) {
      var l = itens();
      var foot = document.querySelector("[data-cart-foot]");
      if (!catalogo && cart.length) {
        body.innerHTML = catErro ? caixaErro(catErro, "Seu carrinho continua guardado.") : '<div class="empty" role="status"><p>Carregando…</p></div>';
        foot.hidden = true;
      } else if (!l.length) {
        body.innerHTML = '<div class="empty"><p>Seu carrinho está vazio. Que tal dar uma olhada na vitrine?</p><a class="btn btn--ghost btn--sm" href="index.html#vitrine" data-close>Ver a vitrine</a></div>';
        foot.hidden = true;
      } else {
        body.innerHTML = '<ul class="cart-list">' + l.map(function (i) {
          return '<li class="cart-item">' +
            '<a href="' + linkItem(i) + '" class="cart-item__img">' + A.img(i.p, 0, "80px") + "</a>" +
            '<div class="cart-item__info">' +
              '<p class="cart-item__name"><a href="' + linkItem(i) + '">' + A.esc(i.p.nome) + "</a></p>" +
              corLinha(i) +
              A.preco(i.p, "cart") +
              '<div class="cart-item__row">' +
                '<div class="qty" role="group" aria-label="Quantidade de ' + A.esc(A.nomeItem({ nome: i.p.nome, corNome: i.corNome })) + '">' +
                  '<button type="button" data-q="-1" data-id="' + A.esc(i.k) + '" aria-label="Diminuir quantidade"' + (i.q <= 1 ? " disabled" : "") + ">" + A.icons.minus + "</button>" +
                  '<span aria-live="polite">' + i.q + "</span>" +
                  '<button type="button" data-q="1" data-id="' + A.esc(i.k) + '" aria-label="Aumentar quantidade"' + (i.q >= limite(i.k) ? ' aria-disabled="true" class="is-max"' : "") + ">" + A.icons.plus + "</button>" +
                "</div>" +
                '<button class="link link--quiet" type="button" data-remove="' + A.esc(i.k) + '">Remover<span class="sr-only"> ' + A.esc(A.nomeItem({ nome: i.p.nome, corNome: i.corNome })) + "</span></button>" +
              "</div>" +
              (i.q >= limite(i.k) ? '<p class="stock-warn" role="status">' + (est(i.k) ? avisoLimite(i.k) : "Esgotou. Remova este item.") + "</p>" : "") +
            "</div>" +
            '<p class="cart-item__total">' + money(i.q * A.precoAtual(i.p)) + "</p>" +
          "</li>";
        }).join("") + "</ul>";
        foot.hidden = false;
        document.querySelector("[data-cart-subtotal]").textContent = money(subtotal());
      }
    }
    if (document.getElementById("co-form")) summary();
    document.querySelectorAll(".fx-add.is-added").forEach(function (b) { if (!noCarrinho(b.getAttribute("data-added"))) addVolta(b, true); });
  }

  var toastT;
  function toast(msg) {
    var t = document.querySelector("[data-toast]");
    if (!t) return;
    t.innerHTML = '<span>' + msg + '</span><button class="link link--quiet" type="button" data-cart-open>Ver carrinho</button>';
    t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.hidden = true; }, 3200);
  }

  function openCart() {
    var d = document.getElementById("cart");
    if (!d) return;
    var t = document.querySelector("[data-toast]");
    if (t) t.hidden = true;
    dicaFechar(false);
    A.openModal(d);
  }

  /* ---------- cartão de produto ---------- */
  /* FARLO-226: cor e foto em que a pessoa deixou cada cartão. Fica fora do HTML porque a vitrine é redesenhada em filtro,
     busca e página. Os cliques são ouvidos no document (uma vez só), nunca no cartão. */
  var escolha = {}; /* id do produto → { cor, foto } */
  function cardOpc(p) {
    var e = escolha[p.id] || {};
    return { estoque: A.estoqueTotal(prod(p.id) || p), wa: function (cor) { return waAviso(p, cor); }, cor: e.cor, foto: e.foto };
  }
  function card(p) { return A.card(p, cardOpc(p)); }
  function cardProd(li) {
    var id = li.getAttribute("data-card");
    return V.itens.filter(function (p) { return p.id === id; })[0] || prod(id);
  }
  function cardCor(li, cor) {
    var p = cardProd(li);
    if (!p || cor === li.getAttribute("data-card-cor-atual")) return;
    escolha[p.id] = { cor: cor, foto: 0 };
    A.cardVer(li, p, cardOpc(p));
  }
  function cardFoto(li, passo) {
    var p = cardProd(li), cor = li.getAttribute("data-card-cor-atual"), n = p ? A.fotosCard(p, A.corCard(p, cor)).length : 0;
    if (n < 2) return;
    var i = (((escolha[p.id] || {}).foto || 0) + passo + n) % n;
    escolha[p.id] = { cor: cor, foto: i };
    A.cardVer(li, p, cardOpc(p));
    avisar("Foto " + (i + 1) + " de " + n);
  }
  /* Cartões vazios do tamanho dos de verdade, enquanto a vitrine carrega (sem salto de layout) */
  function esqueleto(n) {
    var h = "";
    for (var i = 0; i < n; i++) h += '<li class="card card--sk" aria-hidden="true"><div class="card__media"></div><div class="card__body"><span class="sk sk--s"></span><span class="sk"></span><span class="sk sk--s"></span></div></li>';
    return h;
  }

  /* ---------- vitrine com filtros, busca e paginação (FARLO-152, paginação FARLO-178) ----------
     185 peças: a vitrine pede ao AeroAPI.loja.produtos só a página que mostra ({ linha, marca, busca,
     pagina, porPagina } → { itens, total }). Trocar de página SUBSTITUI as peças (não soma).
     12 por página no computador e no tablet, 8 no celular (abaixo de 560px a grade tem 1 coluna).
     Filtros, busca e página ficam no endereço (?linha=&marca=&busca=&pagina=): quem abre um produto e
     volta cai na mesma página com os mesmos filtros. Página nova = pushState (o voltar do navegador
     volta de página); filtro e busca = replaceState e voltam para a página 1.
     O catálogo inteiro (carregar(), acima) continua servindo o carrinho e o checkout. */
  var mqCel = window.matchMedia ? window.matchMedia("(max-width: 559px)") : null;
  var mqCalmo = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function porPagina() { return mqCel && mqCel.matches ? 8 : 12; }
  var V = { tipo: "", linha: "", marca: "", busca: "", pagina: 1, pp: porPagina(), total: 0, itens: [], estado: "carregando", erro: null, req: 0 };
  var LINHA_TXT = { propria: "da marca própria", grife: "de grife" };
  /* Tipo (FARLO-198): no endereço ?tipo=grau|sol; no servidor, o campo categoria (armacoes = grau). Rótulos em A.TIPOS. */
  var TIPO_CAT = { grau: "armacoes", sol: "sol" };
  function tipoTxt(t) { return A.TIPOS[TIPO_CAT[t]] || ""; }
  var VOLTA_KEY = "aero800-vitrine"; /* endereço da vitrine, para o "Voltar à vitrine" da página do produto */
  function filtroVazio() { return !V.tipo && !V.linha && !V.marca && !V.busca; }
  function nPaginas() { return Math.max(1, Math.ceil(V.total / V.pp)); }

  /* endereço ↔ estado */
  function chaveTxt(s) { return String(s || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } /* "vizzano" = "Vizzano", como no servidor */
  function botaoFiltro(k, v) { return Array.prototype.filter.call(document.querySelectorAll('[data-f="' + k + '"]'), function (b) { return chaveTxt(b.getAttribute("data-v")) === chaveTxt(v); })[0] || null; }
  function marcaValida(m) { var b = m && botaoFiltro("marca", m); return b ? b.getAttribute("data-v") : ""; }
  function lerEndereco() {
    var s = new URLSearchParams(location.search), l = s.get("linha") || "", m = marcaValida(s.get("marca"));
    V.tipo = TIPO_CAT[s.get("tipo")] ? s.get("tipo") : "";
    V.linha = LINHA_TXT[l] ? l : "";
    V.marca = m && (!V.linha || linhaDaMarca(m) === V.linha) ? m : "";
    V.busca = (s.get("busca") || "").trim().slice(0, 80);
    var q = document.querySelector("[data-busca]"); if (q) q.value = V.busca;
    V.qs = location.search;
    return Math.max(1, parseInt(s.get("pagina"), 10) || 1);
  }
  /* página do produto: o "Voltar à vitrine" leva para a página e os filtros de onde a pessoa veio */
  function voltaVitrine() {
    var a = document.querySelector('a.back-link[href="index.html#vitrine"]'), v = null;
    try { v = sessionStorage.getItem(VOLTA_KEY); } catch (x) { /* sem armazenamento */ }
    if (a && v && /^index\.html\?[^#]*#vitrine$/.test(v)) a.setAttribute("href", v);
  }
  function enderecoDe(pg) {
    var s = new URLSearchParams(location.search);
    ["tipo", "linha", "marca", "busca", "pagina"].forEach(function (k) { s.delete(k); });
    if (V.tipo) s.set("tipo", V.tipo);
    if (V.linha) s.set("linha", V.linha);
    if (V.marca) s.set("marca", V.marca);
    if (V.busca) s.set("busca", V.busca);
    if (pg > 1) s.set("pagina", pg);
    var qs = s.toString();
    return { busca: qs ? "?" + qs : "", url: location.pathname + (qs ? "?" + qs : "") + location.hash };
  }
  function gravarEndereco(pg, empilhar) {
    var e = enderecoDe(pg);
    V.qs = e.busca;
    try {
      if (e.busca !== location.search) history[empilhar ? "pushState" : "replaceState"]({ vitrine: pg }, "", e.url);
      if (e.busca) sessionStorage.setItem(VOLTA_KEY, "index.html" + e.busca + "#vitrine");
      else sessionStorage.removeItem(VOLTA_KEY);
    } catch (x) { /* file:// em alguns navegadores ou sem armazenamento: a vitrine funciona, só não guarda a página */ }
  }
  /* sobe até o topo da grade (com o cabeçalho fixo descontado); instantâneo com movimento reduzido */
  function rolarParaGrade() {
    var grid = document.querySelector("[data-grid]");
    if (!grid) return;
    var cab = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header")) || 72;
    var y = Math.max(0, grid.getBoundingClientRect().top + window.pageYOffset - cab - 16);
    if (Math.abs(window.pageYOffset - y) < 4) return;
    var calmo = mqCalmo && mqCalmo.matches;
    if (window.FX_LENIS && !calmo) { window.FX_LENIS.scrollTo(y); return; }
    try { window.scrollTo({ top: y, behavior: calmo ? "instant" : "smooth" }); } catch (x) { window.scrollTo(0, y); }
  }

  /* o = { pagina, empilhar (pushState), rolar (volta ao topo da grade), focar (foco na 1ª peça), endereco (false: não grava) }
     sem pagina = página 1 (filtro, busca, limpar). */
  function buscarVitrine(o) {
    o = o || {};
    if (!document.querySelector("[data-grid]") || !document.querySelector("[data-filters]")) return;
    var req = ++V.req, pg = Math.max(1, o.pagina || 1), pp = V.pp = porPagina();
    V.estado = !V.itens.length ? "carregando" : o.pagina ? "trocando" : "filtrando";
    if (o.endereco !== false) gravarEndereco(pg, o.empilhar);
    renderShop();
    if (o.rolar) rolarParaGrade();
    API.loja.produtos({ categoria: TIPO_CAT[V.tipo] || "", linha: V.linha, marca: V.marca, busca: V.busca, pagina: pg, porPagina: pp }).then(function (r) {
      if (req !== V.req) return;
      var l = (r && r.itens) || [], total = r && r.total != null ? r.total : l.length;
      /* página que não existe mais (endereço antigo, estoque mudou): vai para a última */
      if (!l.length && total && pg > 1) {
        buscarVitrine({ pagina: Math.ceil(total / pp), rolar: o.rolar, focar: o.focar });
        return;
      }
      V.itens = l; V.pagina = pg; V.total = total; V.estado = "ok"; V.erro = null;
      renderShop();
      /* teclado e leitor de tela: depois de trocar de página, o foco vai para a primeira peça */
      if (o.focar && l.length) {
        var link = document.querySelector("[data-grid] > .card .card__name a");
        if (link) link.focus({ preventScroll: true });
      }
    }, function (e) {
      if (req !== V.req) return;
      V.erro = e;
      if (V.estado === "trocando") { V.estado = "ok"; renderShop(); toast(msgErro(e)); }
      else { V.estado = "erro"; renderShop(); }
    });
  }
  /* números com reticências: 1 … 4 5 [6] 7 8 … 16 (vizinhas = 2) ou 1 … 5 [6] 7 … 24 (vizinhas = 1, celular).
     Buraco de um número só mostra o número (1 2 3, não 1 … 3). */
  function numeros(atual, ultima, viz) {
    var l = [], ini = Math.max(2, atual - viz), fim = Math.min(ultima - 1, atual + viz), i;
    l.push(1);
    if (ini === 3) l.push(2); else if (ini > 3) l.push(0);
    for (i = ini; i <= fim; i++) l.push(i);
    if (fim === ultima - 2) l.push(ultima - 1); else if (fim < ultima - 2) l.push(0);
    if (ultima > 1) l.push(ultima);
    return l;
  }
  function pintarPaginas() {
    var nav = document.querySelector("[data-pag]");
    if (!nav) return;
    var ult = nPaginas(), pg = V.pagina;
    nav.hidden = ult <= 1 || !V.itens.length;
    if (nav.hidden) return;
    function link(n, txt, cls, rotulo) {
      return '<a class="' + cls + '" href="' + A.esc(enderecoDe(n).url) + '" data-pag-ir="' + n + '"' + (rotulo ? ' aria-label="' + rotulo + '"' : "") + ">" + txt + "</a>";
    }
    function seta(n, txt, cls, ok) {
      return ok ? link(n, txt, cls) : '<span class="' + cls + '" aria-disabled="true">' + txt + "</span>";
    }
    var nums = numeros(pg, ult, mqCel && mqCel.matches ? 1 : 2).map(function (n) {
      if (!n) return '<li class="pag__gap" aria-hidden="true">…</li>';
      if (n === pg) return '<li><a class="pag__n" href="' + A.esc(enderecoDe(n).url) + '" aria-current="page" aria-label="Página ' + n + ', atual">' + n + "</a></li>";
      return "<li>" + link(n, n, "pag__n", "Página " + n) + "</li>";
    }).join("");
    var de = (pg - 1) * V.pp + 1, ate = de + V.itens.length - 1;
    nav.querySelector("[data-pag-ant]").innerHTML = seta(pg - 1, '<span aria-hidden="true">‹</span> Anterior', "pag__seta", pg > 1);
    nav.querySelector("[data-pag-prox]").innerHTML = seta(pg + 1, 'Próxima <span aria-hidden="true">›</span>', "pag__seta", pg < ult);
    nav.querySelector("[data-pag-nums]").innerHTML = nums;
    nav.querySelector("[data-pag-info]").textContent = "Mostrando " + de + "–" + ate + " de " + V.total + " peças";
  }
  function renderShop() {
    var grid = document.querySelector("[data-grid]");
    if (!grid || !document.querySelector("[data-filters]")) return;
    var vazio = document.querySelector("[data-empty]"), cont = document.querySelector("[data-count]");
    var estado = document.querySelector("[data-shop-state]"), nav = document.querySelector("[data-pag]");
    if (!estado) { estado = document.createElement("div"); estado.setAttribute("data-shop-state", ""); grid.parentNode.insertBefore(estado, grid.nextSibling); }
    pintarFiltros();
    if (V.estado === "carregando" || V.estado === "erro") {
      vazio.hidden = true; nav.hidden = true; pintarAtivos(true);
      if (V.estado === "erro") { grid.innerHTML = ""; grid.removeAttribute("aria-busy"); estado.innerHTML = caixaErro(V.erro); cont.textContent = ""; }
      else { grid.innerHTML = esqueleto(V.pp); grid.setAttribute("aria-busy", "true"); estado.innerHTML = ""; cont.textContent = "Carregando…"; }
      return;
    }
    /* filtro: a contagem diz "Carregando…"; troca de página: só a grade fica ocupada (a paginação continua no lugar) */
    if (V.estado === "filtrando") { grid.setAttribute("aria-busy", "true"); cont.textContent = "Carregando…"; return; }
    if (V.estado === "trocando") { grid.setAttribute("aria-busy", "true"); return; }
    grid.removeAttribute("aria-busy");
    estado.innerHTML = "";
    if (!V.total && filtroVazio()) {
      grid.innerHTML = ""; vazio.hidden = true; cont.textContent = ""; nav.hidden = true;
      /* A CONFIRMAR com a Nami: texto da vitrine vazia */
      estado.innerHTML = '<div class="empty"><p>Nenhuma peça na vitrine agora. Fale com a gente pelo WhatsApp.</p><a class="btn btn--ghost btn--sm" href="' + A.wa("Olá! Vim pelo site da Aero Ótica e gostaria de ver os modelos.") + '" target="_blank" rel="noopener">' + A.icons.wa + "Falar no WhatsApp</a></div>";
      return;
    }
    grid.innerHTML = V.itens.map(card).join("");
    pintarAtivos();
    vazio.hidden = V.itens.length > 0;
    if (!V.itens.length) pintarVazio();
    cont.textContent = (V.tipo ? tipoTxt(V.tipo) + ": " : "") + V.total + (V.total === 1 ? " peça" : " peças") + (V.linha ? " " + LINHA_TXT[V.linha] : "");
    pintarPaginas();
  }
  /* Fim da vitrine: "Filtros ligados" e, embaixo, um botão por filtro com X para tirar.
     Quem rola até o fim sem ver a lateral (ou a faixa de filtros lá em cima, no celular) entende por que há poucas peças.
     Some sem filtro, e quando a vitrine fica vazia (aí o aviso de vazio já explica). */
  function pintarAtivos(esconder) {
    var box = document.querySelector("[data-ativos]");
    if (!box) return;
    box.hidden = !!esconder || filtroVazio() || !V.itens.length;
    if (box.hidden) return;
    var txt = function (k) { var b = botaoFiltro(k, V[k]); return b ? b.textContent.trim() : V[k]; };
    var l = [];
    if (V.busca) l.push(["busca", "Busca: \u201c" + V.busca + "\u201d"]);
    if (V.tipo) l.push(["tipo", txt("tipo")]);
    if (V.linha) l.push(["linha", txt("linha")]);
    if (V.marca) l.push(["marca", txt("marca")]);
    box.querySelector("[data-ativos-t]").textContent = l.length > 1 ? "Filtros ligados" : "Filtro ligado";
    box.querySelector("[data-ativos-l]").innerHTML = l.map(function (f) {
      return '<li><button class="chip ativos__chip" type="button" data-ativo-tira="' + f[0] + '" aria-label="Tirar o filtro ' + A.esc(f[1]) + '">' + A.esc(f[1]) +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button></li>';
    }).join("");
  }
  /* tirar um filtro lá do fim: volta ao topo da grade para a pessoa ver as peças que entraram */
  function tirarFiltro(k) {
    V[k] = "";
    if (k === "busca") { var q = document.querySelector("[data-busca]"); if (q) q.value = ""; }
    buscarVitrine({ rolar: true });
  }
  /* Vitrine sem peças com o filtro. Só o Tipo escolhido e nada dele na loja (ex.: ainda não há óculos de sol):
     frase própria, com WhatsApp e "Ver todas as peças". Com outros filtros juntos, a frase de sempre. */
  function pintarVazio() {
    var vazio = document.querySelector("[data-empty]"), p = vazio && vazio.querySelector("p"), wa = vazio && vazio.querySelector("[data-empty-wa]");
    if (!p) return;
    if (!p.hasAttribute("data-padrao")) p.setAttribute("data-padrao", p.textContent);
    var soTipo = V.tipo && !V.linha && !V.marca && !V.busca, clear = vazio.querySelector("[data-clear]");
    /* A CONFIRMAR com a Nami: texto da vitrine sem peças do tipo escolhido */
    p.textContent = soTipo ? "Ainda não temos " + tipoTxt(V.tipo).toLowerCase() + " na vitrine. Fale com a gente pelo WhatsApp para saber o que chegou na loja." : p.getAttribute("data-padrao");
    if (clear) clear.textContent = soTipo ? "Ver todas as peças" : "Limpar filtros";
    if (soTipo && !wa) {
      wa = document.createElement("a");
      wa.className = "btn btn--ghost btn--sm"; wa.target = "_blank"; wa.rel = "noopener"; wa.setAttribute("data-empty-wa", "");
      vazio.insertBefore(wa, clear);
    }
    if (wa) {
      wa.hidden = !soTipo;
      if (soTipo) { wa.href = A.wa("Olá! Vim pelo site da Aero Ótica e gostaria de ver os " + tipoTxt(V.tipo).toLowerCase() + "."); wa.innerHTML = A.icons.wa + "Falar no WhatsApp"; }
    }
  }
  /* girou a tela e cruzou 560px: refaz a página com o novo tamanho, mantendo à vista a primeira peça que aparecia */
  function trocouLargura() {
    var pp = porPagina();
    if (pp === V.pp) return;
    if (V.estado !== "ok" || !V.itens.length) { V.pp = pp; if (V.estado === "ok") pintarPaginas(); return; }
    var primeira = (V.pagina - 1) * V.pp;
    buscarVitrine({ pagina: Math.floor(primeira / pp) + 1 });
  }
  function paginaEventos() {
    var nav = document.querySelector("[data-pag]");
    if (!nav) return;
    nav.addEventListener("click", function (e) {
      var a = e.target.closest("[data-pag-ir]");
      if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; /* nova aba: deixa o link seguir */
      e.preventDefault();
      var n = +a.getAttribute("data-pag-ir");
      if (n === V.pagina && V.estado === "ok") return;
      buscarVitrine({ pagina: n, empilhar: true, rolar: true, focar: true });
    });
    if (mqCel) {
      if (mqCel.addEventListener) mqCel.addEventListener("change", trocouLargura);
      else if (mqCel.addListener) mqCel.addListener(trocouLargura);
    }
    /* voltar/avançar do navegador entre páginas da vitrine */
    window.addEventListener("popstate", function () {
      if (location.search === V.qs) return; /* só mudou a âncora (#...): a vitrine fica como está */
      var pg = lerEndereco();
      buscarVitrine({ pagina: pg, endereco: false, rolar: true });
    });
  }
  /* Linha e Marca na lateral (FARLO-162). A Linha manda: cada chip de marca diz a sua linha em data-linha.
     Com uma linha escolhida, as marcas de outra linha somem (não dão zero peças à toa) e, se sobrar só uma
     marca (Marca própria = só Aero), o grupo Marca inteiro some. Os cards de categoria e os chips de Linha
     mexem no mesmo V.linha, então o chip certo fica marcado nos dois caminhos. */
  function linhaDaMarca(m) {
    var b = m && botaoFiltro("marca", m);
    return b ? b.getAttribute("data-linha") || "" : "";
  }
  /* Botões de Marca a partir do catálogo: os do HTML ficam na ordem deles, marca nova cadastrada no painel entra
     depois e marca sem peça na loja sai. Sem catálogo (ou sem JS), valem os do HTML. */
  function pintarMarcas() {
    var todas = botaoFiltro("marca", "");
    if (!todas || !catalogo || !catalogo.length) return;
    catalogo.forEach(function (p) {
      if (!p.marca || botaoFiltro("marca", p.marca)) return;
      var b = document.createElement("button");
      b.className = "chip"; b.type = "button"; b.textContent = p.marca;
      b.setAttribute("aria-pressed", "false"); b.setAttribute("data-f", "marca"); b.setAttribute("data-v", p.marca); b.setAttribute("data-linha", p.linha);
      todas.parentNode.appendChild(b);
    });
    document.querySelectorAll('[data-f="marca"]').forEach(function (b) {
      var m = chaveTxt(b.getAttribute("data-v"));
      b.toggleAttribute("data-sem-peca", !!m && !catalogo.some(function (p) { return chaveTxt(p.marca) === m; }));
    });
  }
  function pintarFiltros() {
    document.querySelectorAll("[data-f]").forEach(function (b) {
      var k = b.getAttribute("data-f"), v = b.getAttribute("data-v"), l = b.getAttribute("data-linha");
      b.setAttribute("aria-pressed", V[k] === v ? "true" : "false");
      if (k === "marca" && v) b.hidden = !!(V.linha && l && l !== V.linha) || (b.hasAttribute("data-sem-peca") && V.marca !== v);
    });
    var grupo = document.querySelector("[data-filtro-marca]");
    if (grupo) grupo.hidden = grupo.querySelectorAll('[data-f="marca"]:not([data-v=""]):not([hidden])').length < 2;
    /* celular: cada grupo é uma faixa que rola de lado; o chip marcado fica à vista (sem rolar a página) */
    document.querySelectorAll("[data-filters] .filter__opts").forEach(function (o) {
      var b = o.querySelector('[aria-pressed="true"]');
      if (!b || o.scrollWidth <= o.clientWidth) return;
      var ini = b.offsetLeft - o.offsetLeft, fim = ini + b.offsetWidth;
      if (ini < o.scrollLeft) o.scrollLeft = ini - 8;
      else if (fim > o.scrollLeft + o.clientWidth) o.scrollLeft = fim - o.clientWidth + 8;
    });
  }
  /* a lateral do computador acompanha a rolagem: filtro ou busca feitos no meio da lista levam de volta ao começo dela
     (senão a lista encurta e a pessoa fica no meio, com o campo de busca fora da tela) */
  function noMeio() {
    var grid = document.querySelector("[data-grid]"), lateral = document.querySelector("[data-filters]"), cab = document.querySelector(".site-header");
    return !!(grid && lateral && cab) && getComputedStyle(lateral).position === "sticky" && grid.getBoundingClientRect().top < cab.offsetHeight;
  }
  function filtrar(k, v) {
    V[k] = v;
    /* trocou a linha: a marca escolhida só fica se for dessa linha. A busca fica. */
    if (k === "linha" && v && V.marca && linhaDaMarca(V.marca) !== v) V.marca = "";
    buscarVitrine({ rolar: noMeio() });
  }
  function limparFiltros() {
    V.tipo = ""; V.linha = ""; V.marca = ""; V.busca = "";
    var q = document.querySelector("[data-busca]"); if (q) q.value = "";
    buscarVitrine({ rolar: noMeio() });
  }
  function buscaEventos() {
    var q = document.querySelector("[data-busca]"), t = 0, lateral = document.querySelector("[data-filters]");
    /* altura da lateral, para ela acompanhar a rolagem mesmo quando não cabe na tela (.filters no aero.css) */
    if (lateral && window.ResizeObserver) new ResizeObserver(function () { lateral.style.setProperty("--alto", lateral.offsetHeight + "px"); }).observe(lateral);
    if (!q) return;
    function vai() { clearTimeout(t); var v = q.value.trim(); if (v === V.busca) return; V.busca = v; buscarVitrine({ rolar: noMeio() }); }
    q.addEventListener("input", function () { clearTimeout(t); t = setTimeout(vai, 280); });
    q.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); vai(); } });
    q.addEventListener("search", vai);
  }

  /* ---------- página de produto (AeroAPI.loja.produto) ---------- */
  var pdpEstado = "carregando", pdpErro = null; /* carregando | ok | nao | erro */
  function carregarPdp() {
    var id = new URLSearchParams(location.search).get("id");
    pdpEstado = "carregando"; pdpErro = null; renderPdp();
    if (!id) { pdpEstado = "nao"; renderPdp(); return; }
    API.loja.produto(id).then(function (p) {
      /* link antigo de uma peça juntada a outra (FARLO-227): o endereço passa a ser o do produto que ficou, na cor dela */
      if (p.id !== id) {
        try {
          var u = new URL(location.href); u.searchParams.set("id", p.id);
          if (p.corSelecionada) u.searchParams.set("cor", p.corSelecionada); else u.searchParams.delete("cor");
          history.replaceState(history.state, "", u.pathname + u.search + u.hash);
        } catch (e) { /* file:// antigo: segue sem mudar o endereço */ }
      }
      pdpP = p; pdpEstado = "ok"; renderPdp(); paint();
    }, function (e) {
      pdpErro = e; pdpEstado = e && e.status === 404 ? "nao" : "erro"; renderPdp();
    });
  }
  /* Bloco de compra da cor escolhida (sem cores, do produto) */
  function pdpCompra(p) {
    var k = pdpK(), n = est(k), fora = n === 0;
    pdpQ = Math.max(1, Math.min(pdpQ || 1, n || 1));
    return fora
      ? '<div class="pdp__buy" data-pdp-buy>' +
          '<p class="stock-out-msg">' + (pdpCor ? "Esta cor esgotou." : "Esta peça esgotou.") + " Fale com a gente e avisamos quando voltar.</p>" +
          '<button class="btn btn--block" type="button" disabled aria-disabled="true">Esgotado</button>' +
          '<a class="btn btn--ghost btn--block" href="' + waAviso(p, pdpCor) + '" target="_blank" rel="noopener">' + A.icons.wa + "Avise-me pelo WhatsApp</a>" +
        "</div>"
      : '<div class="pdp__buy" data-pdp-buy>' +
          '<div class="field"><span class="small" id="q-lbl">Quantidade</span>' +
            '<div class="qty qty--lg" role="group" aria-labelledby="q-lbl">' +
              '<button type="button" data-pq="-1" aria-label="Diminuir quantidade">' + A.icons.minus + "</button>" +
              '<span data-pq-val aria-live="polite">' + pdpQ + "</span>" +
              '<button type="button" data-pq="1" aria-label="Aumentar quantidade">' + A.icons.plus + "</button>" +
            "</div></div>" +
          (n <= ACABANDO ? '<p class="stock-few">' + (n === 1 ? "Última unidade em estoque." : "Últimas " + n + " unidades em estoque.") + "</p>" : "") +
          '<p class="stock-warn" data-pq-warn hidden></p>' +
          A.botaoAdd("btn btn--block", ' data-pdp-add="' + A.esc(k) + '"') +
          '<a class="btn btn--ghost btn--block" href="checkout.html" data-pdp-now="' + A.esc(k) + '">Comprar agora</a>' +
        "</div>";
  }
  function pdpK() { return chaveDe(pdpP.id, pdpCor && pdpCor.id); }
  function corDaUrl() { return new URLSearchParams(location.search).get("cor"); }
  /* O giro de 360° (js/fx) é do produto, fotografado na cor padrão: nas outras cores ele sai da galeria (aero.css) */
  function marcarExtra(box, p) { box.classList.toggle("pdp--cor-extra", !!pdpCor && A.cores(p)[0].id !== pdpCor.id); }
  /* Trocar de cor: galeria, nome da cor, preço da compra e endereço mudam sem recarregar nem redesenhar a página inteira
     (o foco fica no botão da cor e nada pula). */
  function trocarCor(id, semEndereco) {
    var box = document.querySelector("[data-pdp]"), p = pdpP, c = A.cor(p, id);
    if (!c || (pdpCor && c.id === pdpCor.id)) return;
    /* giro aberto: volta para a foto antes de trocar */
    if (box.querySelector(".pdp__main.fx-modo-360")) { var ft = box.querySelector("[data-photo], [data-fx-foto]"); if (ft) ft.click(); }
    pdpCor = c; pdpCur = 0;
    marcarExtra(box, p);
    box.querySelector(".pdp__gallery").outerHTML = A.galeria(A.naCor(p, c), 0);
    box.querySelectorAll("[data-cor]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-cor") === c.id ? "true" : "false"); });
    box.querySelector("[data-cor-nome]").textContent = c.nome;
    box.querySelector("[data-cor-nota]").hidden = !!A.foto(c, 0);
    box.querySelector("[data-pdp-buy]").outerHTML = pdpCompra(p);
    if (semEndereco) return;
    try {
      var u = new URL(location.href); u.searchParams.set("cor", c.id);
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    } catch (e) { /* file:// antigo: segue sem mudar o endereço */ }
    topo(); /* o link "Entrar" leva o endereço de volta: agora com a cor */
  }
  /* A lista inteira chegou (ou falhou) com a peça já na tela: se nada mudou nela, só entra o "Você também pode gostar".
     Redesenhar voltava para a primeira foto e apagava o "Item adicionado" de quem estava com a internet lenta. */
  function pdpAtualizar() {
    var box = document.querySelector("[data-pdp]"), novo = pdpP && prod(pdpP.id);
    if (!box || pdpEstado !== "ok" || !novo || pdpTxt(novo) !== pdpTxt(pdpP)) { renderPdp(); return; }
    pdpP = novo;
    pdpMais(novo);
  }
  function pdpTxt(p) { return JSON.stringify(Object.assign({}, p, { corSelecionada: undefined })); }
  function renderPdp() {
    var box = document.querySelector("[data-pdp]");
    if (!box) return;
    if (pdpEstado !== "ok") {
      box.setAttribute("aria-busy", pdpEstado === "carregando" ? "true" : "false");
      document.querySelector("[data-more-wrap]").hidden = true;
      if (pdpEstado === "carregando") {
        box.innerHTML = '<div class="pdp__gallery pdp__gallery--uma pdp__sk"><div class="pdp__main"></div></div><div class="pdp__info pdp__sk"><p role="status">Carregando…</p><span class="sk sk--s"></span><span class="sk sk--l"></span><span class="sk sk--s"></span></div>';
      } else if (pdpEstado === "nao") {
        document.title = "Peça não encontrada | Aero Ótica";
        box.innerHTML = '<div class="empty pdp__none"><p>Esta peça não está mais na vitrine.</p><a class="btn btn--ghost btn--sm" href="index.html#vitrine">Ver a vitrine</a></div>';
      } else {
        box.innerHTML = '<div class="empty pdp__none" role="alert"><p>' + msgErro(pdpErro) + '</p><button class="btn btn--ghost btn--sm" type="button" data-pdp-retry>Tentar de novo</button></div>';
      }
      return;
    }
    box.removeAttribute("aria-busy");
    var p = pdpP = prod(pdpP.id) || pdpP;
    pdpCor = A.corCard(p, pdpCor ? pdpCor.id : corDaUrl()); /* link sem cor abre na primeira que tem estoque */
    pdpCur = 0;
    marcarExtra(box, p);
    document.title = p.nome + " | Aero Ótica";
    box.innerHTML =
      A.galeria(A.naCor(p, pdpCor), 0) +
      '<div class="pdp__info">' +
        A.pdpCabeca(p, A.estoqueTotal(p) === 0) +
        A.seletorCor(p, pdpCor) +
        pdpCompra(p) +
        '<div class="pdp__about">' +
          "<h2>Sobre a peça</h2>" +
          "<p>" + A.esc(p.descricao || "") + "</p>" +
          /* A CONFIRMAR com a cliente: como a loja trabalha com receita e lentes */
        "</div>" +
        '<ul class="pdp__perks">' +
          "<li>Entrega grátis em Goiânia e Aparecida de Goiânia. Para a região do Senador Canedo, a entrega leva 1 dia ou mais.</li>" +
          '<li>Dúvidas sobre trocas? Veja a página de <a href="trocas.html">entregas e trocas</a>.</li>' +
        "</ul>" +
      "</div>";
    pdpMais(p);
  }
  /* "Veja também": as próximas peças da mesma marca no catálogo (dá a volta no fim da lista) */
  function pdpMais(p) {
    var irmas = (catalogo || []).filter(function (x) { return x.marca === p.marca; });
    var at = irmas.map(function (x) { return x.id; }).indexOf(p.id);
    var more = irmas.slice(at + 1).concat(irmas.slice(0, Math.max(0, at))).filter(function (x) { return x.id !== p.id; }).slice(0, 4);
    document.querySelector("[data-more]").innerHTML = more.map(card).join("");
    document.querySelector("[data-more-wrap]").hidden = !more.length;
  }
  /* Abre a foto grande ampliada. A galeria acompanha a janela, então ao fechar ela já está na última foto vista.
     Sem foto ou com o giro de 360° aberto, não faz nada. */
  function ampliar() {
    var box = document.querySelector("[data-pdp]"), p = A.naCor(pdpP, pdpCor);
    if (box.querySelector(".pdp__main.fx-modo-360")) return;
    A.zoom(p, pdpCur, {
      aoVer: function (i) { pdpCur = A.galeriaVer(box, p, i); },
      volta: function () { return box.querySelector("[data-pdp-zoom]"); }
    });
  }
  function pdpEventos() {
    var box = document.querySelector("[data-pdp]");
    if (!box) return;
    box.addEventListener("keydown", function (e) {
      if ((e.key !== "Enter" && e.key !== " ") || !e.target.closest("[data-pdp-zoom]")) return;
      e.preventDefault(); /* o espaço não rola a página */
      if (!e.repeat) ampliar();
    });
    box.addEventListener("click", function (e) {
      if (e.target.closest("[data-pdp-retry]")) { carregarPdp(); return; }
      if (!pdpP || pdpEstado !== "ok") return;
      var p = A.naCor(pdpP, pdpCor), q = pdpQ, k = pdpK();
      var cb = e.target.closest("[data-cor]");
      if (cb) { trocarCor(cb.getAttribute("data-cor")); return; }
      var b = e.target.closest("[data-pq]");
      if (b) {
        var max = est(k), want = q + +b.getAttribute("data-pq");
        pdpQ = Math.max(1, Math.min(want, max));
        box.querySelector("[data-pq-val]").textContent = pdpQ;
        var w = box.querySelector("[data-pq-warn]");
        w.hidden = want <= max; w.textContent = avisoEstoque(max);
        return;
      }
      var t = e.target.closest("[data-photo]");
      if (t) { pdpCur = A.galeriaVer(box, p, +t.getAttribute("data-photo")); return; }
      var st = e.target.closest("[data-photo-step]");
      if (st) { pdpCur = A.galeriaVer(box, p, pdpCur + +st.getAttribute("data-photo-step")); return; }
      /* clique na foto grande (as setas já saíram acima) */
      if (e.target.closest(".pdp__main") && !e.target.closest("button")) { ampliar(); return; }
      var pa = e.target.closest("[data-pdp-add]");
      if (pa) { cliqueAdd(pa, k, q); return; }
      var now = e.target.closest("[data-pdp-now]");
      /* o carrinho fica com pelo menos a quantidade escolhida: o que já está lá não é somado de novo */
      if (now) { var ja = noCarrinho(k); if (ja < q && !add(k, q - ja) && !ja) e.preventDefault(); }
    });
  }
  var pdpP = null, pdpCor = null, pdpQ = 1, pdpCur = 0;

  /* ---------- checkout (spec §3, Loja): Conta → Entrega → Pagamento → Pix → Concluído ---------- */
  /* Tudo pelo AeroAPI: auth.me / login / cadastro, conta.get / salvar, loja.frete, pedidos.criar / pagar / get.
     O servidor recalcula preço, frete e total; a tela só mostra. Textos: .site-build/copy/textos-entrega.md §2. */
  var co = {
    passo: 1,
    usuario: null,      /* Usuario da sessão (null = sem sessão; undefined = verificando) */
    frete: null,        /* resposta de loja.frete { tipo, valor, prazoDias } para o CEP digitado */
    freteCep: "",
    freteQtd: 0,        /* quantas peças entraram na cotação */
    freteEstado: "sem", /* sem | calculando | ok | erro */
    pedido: null,       /* Pedido criado e ainda aguardando pagamento; mudou o carrinho ou o endereço, o próximo pagamento troca por outro */
    retomada: "",       /* checkout.html?pedido=<id>: pagar um pedido que já existe ("Pagar agora"); não depende do carrinho */
    refazer: false,     /* a retomada expirou: o próximo pagamento cria outro pedido com as mesmas peças */
    valores: null,      /* valores que o servidor mandou quando o total mudou { k, subtotal, frete, total, prazoDias } */
    tentativa: null,    /* chave do pedido que está sendo criado: a mesma até dar certo, para não criar dois */
    parcelasMax: 6,
    cad: 1,             /* FARLO-88: passo do cadastro (1 = Seus dados, 2 = Crie seu acesso) */
    fluxoCad: false     /* etapas do topo com "Seus dados" e "Acesso" (quem chegou sem conta e está criando uma) */
  };
  var STATUS_TXT = { aguardando_pagamento: "Aguardando pagamento", pago: "Pago", separado: "Separado", enviado: "Enviado",
    cancelado: "Cancelado", pagamento_recusado: "Pagamento recusado", expirado: "Expirado" };
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function chave() { return cart.map(function (i) { return kDe(i) + ":" + i.q; }).sort().join(","); }
  function chavePedido(o) { return o.itens.map(function (i) { return chaveDe(i.produtoId, i.corId) + ":" + i.quantidade; }).sort().join(","); }
  function chaveEnd(e) { return [A.digits(e.cep), e.rua, e.numero, e.complemento, e.bairro, e.cidade, e.uf].map(function (x) { return String(x || "").trim().replace(/\s+/g, " ").toLowerCase(); }).join("|"); }
  function esperando(o) { return !!o && o.status === "aguardando_pagamento"; }
  function foiPago(o) { return ["pago", "separado", "enviado"].indexOf(o.status) >= 0; }
  /* o pedido em aberto ainda é o que está na tela (mesmas peças e mesmo endereço)? */
  function mesmoPedido() { return !!co.pedido && (!!co.retomada || (esperando(co.pedido) && chavePedido(co.pedido) === chave() && chaveEnd(co.pedido.entrega) === chaveEnd(enderecoAtual()))); }
  function guardarAberto(o) {
    gravarAberto({ id: o.id, usuario: o.cliente.id, ate: Date.now() + 3 * 36e5, itens: o.itens.map(function (i) { return { id: i.produtoId, cor: i.corId || null, q: i.quantidade }; }) });
  }
  function dataBR(iso) { var p = String(iso || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : ""; }
  function hora(iso) { var d = new Date(iso); return isNaN(d) ? "" : ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  function freteTxt(valor) { return valor === null || valor === undefined ? "A combinar" : valor === 0 ? "Grátis" : money(valor); }

  /* Botão em espera: texto trocado e desabilitado (regra geral dos textos) */
  function espera(btn, on, txt) {
    if (!btn) return;
    if (on) { btn.setAttribute("data-txt", btn.textContent); btn.textContent = txt || "Enviando…"; btn.disabled = true; }
    else { btn.textContent = btn.getAttribute("data-txt") || btn.textContent; btn.disabled = false; }
  }

  /* Caixa de aviso do formulário (estoque, recusa, rede, sessão) */
  function aviso(html, neutro) {
    var b = $("[data-co-alert]");
    if (!b) return;
    b.classList.toggle("co-alert--info", !!neutro);
    if (!html) { b.hidden = true; b.innerHTML = ""; return; }
    b.innerHTML = html; b.hidden = false;
    b.focus();
  }
  function msgRede() { return "Não deu para concluir agora. Antes de tentar de novo, confira em \"Meus pedidos\" se o pagamento entrou."; }
  function sessaoAcabou() {
    co.usuario = null; co.pedido = null;
    pintarConta(); mostrar("form"); go(1);
    aviso("<p>Sua sessão acabou. Entre de novo para continuar. Seu carrinho continua guardado.</p>");
    topo();
  }

  /* ---------- resumo lateral ---------- */
  function linhasResumo() {
    if (co.retomada && co.pedido) return co.pedido.itens.map(function (i) { var p = prod(i.produtoId) || { fotos: [] }; return { nome: i.nome, corNome: i.corNome, q: i.quantidade, total: i.quantidade * (co.refazer && p.preco ? A.precoAtual(p) : i.precoUnit), p: A.naCor(p, A.corExata(p, i.corId)) }; });
    return itens().map(function (i) { return { nome: i.p.nome, corNome: i.corNome, q: i.q, total: i.q * A.precoAtual(i.p), p: i.p }; });
  }
  function chaveValores() { return chave() + "|" + A.digits(enderecoAtual().cep); }
  function unidades() { return cart.reduce(function (s, i) { return s + i.q; }, 0); }
  function totais() {
    if (mesmoPedido()) return { sub: co.pedido.subtotal, frete: co.pedido.frete, total: co.pedido.total, freteSabido: true, prazo: co.pedido.entrega && co.pedido.entrega.prazo };
    var v = co.valores;
    if (v && v.k === chaveValores()) return { sub: v.subtotal, frete: v.frete, total: v.total, freteSabido: true, prazoDias: v.prazoDias };
    var sub = subtotal(), ok = co.freteEstado === "ok";
    return { sub: sub, frete: ok ? co.frete.valor : undefined, total: sub + (ok && co.frete.valor ? co.frete.valor : 0), freteSabido: ok, prazoDias: ok ? co.frete.prazoDias : null };
  }
  function summary() {
    var ul = $("[data-sum-items]");
    if (!ul) return;
    var l = linhasResumo();
    /* catálogo ainda chegando: uma linha reservada por peça do carrinho (sem salto de layout) */
    if (!catalogo && !catErro && !co.retomada && cart.length) {
      ul.innerHTML = cart.map(function (i) {
        return '<li aria-hidden="true"><span class="summary__img">' + A.img({ fotos: [] }, 0, "56px") + '<span class="summary__q">' + i.q + '</span></span><span class="muted">Carregando…</span><span class="muted">–</span></li>';
      }).join("");
    } else ul.innerHTML = l.map(function (i) {
      return '<li><span class="summary__img">' + A.img(i.p, 0, "56px") + '<span class="summary__q">' + i.q + "</span></span><span>" + A.esc(i.nome) + corLinha(i) + "</span><span>" + money(i.total) + "</span></li>";
    }).join("");
    var t = totais();
    $("[data-sum-subtotal]").textContent = money(t.sub);
    $("[data-sum-frete]").textContent = t.freteSabido ? freteTxt(t.frete) : co.freteEstado === "calculando" ? "Calculando…" : "Informe o CEP";
    var prRow = $("[data-sum-prazo-row]");
    /* PROVISÓRIO: prazo da loja (2 dias úteis na entrega local, 7 fora) */
    var pr = t.prazo ? dataBR(t.prazo) : t.prazoDias ? t.prazoDias + " dias úteis" : "";
    prRow.hidden = !pr;
    $("[data-sum-prazo]").textContent = pr;
    $("[data-sum-total]").textContent = money(t.total) + (t.freteSabido && t.frete === null ? " + frete" : "");
    if (co.passo === 3) { renderInstallments(); textoBotaoPagar(); }
    /* mudou a quantidade: o frete é cotado de novo */
    if (!co.retomada && co.freteEstado === "ok" && cart.length && co.freteQtd !== unidades()) calcularFrete(co.freteCep);
    /* carrinho esvaziou no meio do checkout (na gaveta ou em outra aba) */
    if (!co.retomada && catalogo && !l.length && !$('[data-co-view="form"]').hidden) mostrar("empty");
  }

  /* ---------- telas e passos ---------- */
  function mostrar(nome) {
    $$("[data-co-view]").forEach(function (v) { v.hidden = v.getAttribute("data-co-view") !== nome; });
    var head = $("[data-co-head]");
    head.hidden = nome === "empty" || nome === "loading";
    var t = $("[data-co-title]"), num = $("[data-co-num]");
    var titulos = { form: "Finalizar compra", pix: "Pague com Pix", ok: "Pedido confirmado" };
    t.textContent = titulos[nome] || "Finalizar compra";
    document.title = (nome === "ok" ? "Pedido confirmado" : "Finalizar compra") + " | Aero Ótica";
    num.hidden = !(co.pedido && (nome === "pix" || nome === "ok"));
    if (!num.hidden) num.textContent = "Pedido nº " + co.pedido.numero;
    $("[data-co-back]").hidden = nome === "ok";
    if (nome === "pix") indicador(4); else if (nome === "ok") indicador(5); else if (nome === "form") indicador(co.passo);
    if (nome !== "form") { window.scrollTo(0, 0); t.focus(); }
  }
  /* Etapas do topo. Sem conta: Seus dados · Acesso · Entrega · Pagamento · Concluído (FARLO-88). Com conta: Conta · Entrega · ... */
  function indicador(n) {
    if (n === 1 && co.fluxoCad && co.cad === 2) n = 1.5;
    var pix = $('[data-step-ind="4"]'), comPix = n === 4 || (n >= 3 && metodo() === "pix");
    pix.hidden = !comPix;
    var l1 = $('[data-step-ind="1"]');
    l1.lastChild.nodeValue = co.fluxoCad ? "Seus dados" : "Conta";
    $('[data-step-ind="1.5"]').hidden = !co.fluxoCad;
    var vis = $$("[data-step-ind]").filter(function (li) { return !li.hidden; }), pos = 1;
    vis.forEach(function (li, i) {
      var k = +li.getAttribute("data-step-ind");
      li.firstChild.textContent = i + 1;
      li.classList.toggle("is-done", k < n);
      if (k === n) { li.setAttribute("aria-current", "step"); pos = i + 1; } else li.removeAttribute("aria-current");
    });
    $("[data-step-sr]").textContent = "Passo " + pos + " de " + vis.length + ": " + vis[pos - 1].lastChild.nodeValue;
  }
  function go(n, semFoco) {
    var f = $("#co-form");
    co.passo = n;
    $$("[data-step]", f).forEach(function (s) { s.hidden = +s.getAttribute("data-step") !== n; });
    $("[data-alert]").hidden = true;
    if (n !== 3) aviso("");
    indicador(n);
    if (n === 2) prepararEntrega();
    if (n === 3) prepararPagamento();
    if (semFoco) return;
    var leg = $('[data-step="' + n + '"] .co-legend', f);
    if (leg) { leg.setAttribute("tabindex", "-1"); leg.focus(); }
    var top = $(".co-head").getBoundingClientRect().top + window.scrollY - 90;
    if (window.scrollY > top) window.scrollTo(0, top);
  }

  /* ---------- passo 1: conta ---------- */
  function pintarConta() {
    var u = co.usuario, w = u === undefined;
    $("[data-conta-wait]").hidden = !w;
    $("[data-conta-box]").hidden = u === null;
    /* verificando: o bloco de quem está logado ocupa o lugar, invisível, para nada pular quando a resposta chega */
    $$("[data-conta-on]").forEach(function (e) { e.hidden = !u && !w; e.classList.toggle("co-res", w); });
    $("[data-conta-off]").hidden = u !== null;
    if (u) { $("[data-conta-nome]").textContent = u.nome; $("[data-conta-email]").textContent = u.email; }
    else if (w) { $("[data-conta-nome]").textContent = "Nome Sobrenome"; $("[data-conta-email]").textContent = "nome@exemplo.com.br"; }
    if (u === null) co.fluxoCad = abaAtual() === "criar";
    legenda();
    if (co.passo === 1 && !$('[data-co-view="form"]').hidden) indicador(1);
  }
  function abaAtual() { var p = $("[data-auth]:not([hidden])"); return p ? p.getAttribute("data-auth") : "criar"; }
  /* o título do passo 1 diz o que está na tela */
  function legenda() {
    var leg = $('[data-step="1"] .co-legend'); if (!leg) return;
    leg.textContent = co.usuario !== null ? "Sua conta" : abaAtual() === "entrar" ? "Entrar" : co.cad === 1 ? "Seus dados" : "Crie seu acesso";
  }
  function cadPasso(n, foco) {
    co.cad = n;
    $$("[data-cad]").forEach(function (d) { d.hidden = +d.getAttribute("data-cad") !== n; });
    $("[data-cad-acts]").hidden = n !== 2;
    var al = $('[data-auth="criar"] [data-auth-alert]'); if (al) al.hidden = true;
    legenda(); indicador(1);
    if (foco) { var i = $('[data-cad="' + n + '"] input'); if (i) i.focus(); }
  }
  function validarCad1() {
    var nome = $("#r-nome"), tel = $("#r-tel"), nasc = $("#r-nasc");
    var ok = A.mark(nome, nome.value.trim().length < 2);
    ok = A.mark(tel, !A.validPhone(tel.value)) && ok;
    ok = A.mark(nasc, !A.validDate(nasc.value.trim())) && ok;
    return ok;
  }
  function validarCad2() {
    var em = $("#r-email"), s1 = $("#r-senha"), s2 = $("#r-senha2"), lg = $("#r-lgpd");
    $("#r-email-e").textContent = "Informe um e-mail válido, como nome@exemplo.com.";
    var ok = A.mark(em, !emailOk(em.value));
    ok = A.mark(s1, s1.value.length < 8) && ok;
    ok = A.mark(s2, s2.value !== s1.value || !s2.value) && ok;
    ok = A.mark(lg, !lg.checked) && ok;
    return ok;
  }
  function cadAvancar() {
    var box = $('[data-auth="criar"]'), al = $("[data-auth-alert]", box);
    if (!validarCad1()) { al.textContent = "Confira os campos marcados."; al.hidden = false; $('[data-cad="1"] [aria-invalid="true"]', box).focus(); return; }
    cadPasso(2, true);
  }
  /* "Repita a senha": avisa no campo assim que dá para comparar */
  function conferirSenhas() {
    var s1 = $("#r-senha"), s2 = $("#r-senha2");
    if (!s2.value) return;
    if (s2.value === s1.value) A.mark(s2, false);
    else if (s2.value.length >= s1.value.length) A.mark(s2, true);
  }
  function verificarConta() {
    co.usuario = undefined; pintarConta();
    return API.auth.me().then(function (u) { co.usuario = u; pintarConta(); return u; },
      function () { co.usuario = null; pintarConta(); return null; });
  }
  function aba(qual, foco) {
    $$("[data-auth]").forEach(function (p) { p.hidden = p.getAttribute("data-auth") !== qual; });
    if (co.usuario === null) co.fluxoCad = qual === "criar";
    legenda();
    if (co.passo === 1) indicador(1);
    if (foco) { var i = qual === "criar" ? $('[data-cad="' + co.cad + '"] input') : $("#l-email"); if (i) i.focus(); }
  }
  function emailOk(v) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || "").trim()); }
  /* Erros por campo do servidor (erro.campos) sob o campo certo */
  function errosCampos(campos, mapa) {
    var primeiro = null;
    Object.keys(campos || {}).forEach(function (k) {
      var id = mapa[k]; if (!id) return;
      var i = document.getElementById(id); if (!i) return;
      var e = document.getElementById(id + "-e"); if (e) e.textContent = campos[k];
      A.mark(i, true); if (!primeiro) primeiro = i;
    });
    if (primeiro) primeiro.focus();
    return !!primeiro;
  }
  function depoisDeEntrar(u, criou) {
    co.usuario = u; pintarConta(); topo(); aviso("");
    $("[data-conta-criada]").hidden = !criou;
    if (u.emailAtivo === false) $("[data-conta-criada]").textContent = "Conta criada.";   /* envio desligado: não saiu link */
    if (co.retomada) { abrirRetomada(); return; }
    retomarAberto().then(function (foi) { if (!foi) go(2); });
  }
  function entrar(btn) {
    var box = $('[data-auth="entrar"]'), em = $("#l-email"), se = $("#l-senha"), al = $("[data-auth-alert]", box);
    al.hidden = true;
    var ok = A.mark(em, !emailOk(em.value));
    ok = A.mark(se, !se.value) && ok;
    if (!ok) { $('[aria-invalid="true"]', box).focus(); return; }
    espera(btn, true, "Entrando…");
    API.auth.login(em.value.trim(), se.value).then(function (u) { espera(btn, false); se.value = ""; depoisDeEntrar(u); }, function (e) {
      espera(btn, false);
      al.textContent = e && e.codigo === "credenciais_invalidas" ? "E-mail ou senha incorretos. Confira e tente de novo." : (e && e.mensagem) || "Sem conexão com o servidor. Confira a internet e tente de novo.";
      al.hidden = false; se.focus();
    });
  }
  function criarConta(btn) {
    var box = $('[data-auth="criar"]'), al = $("[data-auth-alert]", box);
    var nome = $("#r-nome"), em = $("#r-email"), tel = $("#r-tel"), nasc = $("#r-nasc"), s1 = $("#r-senha"), s2 = $("#r-senha2"), lg = $("#r-lgpd");
    al.hidden = true;
    if (!validarCad1()) { cadPasso(1); al.textContent = "Confira os campos marcados."; al.hidden = false; $('[data-cad="1"] [aria-invalid="true"]', box).focus(); return; }
    if (!validarCad2()) { al.textContent = "Confira os campos marcados."; al.hidden = false; $('[data-cad="2"] [aria-invalid="true"]', box).focus(); return; }
    var n = nasc.value.trim().split("/");
    espera(btn, true, "Criando conta…");
    API.auth.cadastro({ nome: nome.value.trim(), email: em.value.trim(), senha: s1.value, telefone: A.digits(tel.value),
      nascimento: n.length === 3 ? n[2] + "-" + n[1] + "-" + n[0] : null, aceitaNovidades: $("#r-novidades").checked, aceiteLgpd: true
    }).then(function (u) { espera(btn, false); s1.value = s2.value = ""; depoisDeEntrar(u, true); }, function (e) {
      espera(btn, false);
      if (e && e.codigo === "email_em_uso") { e.campos = { email: "Já existe uma conta com este e-mail. Tente entrar." }; }
      var c1 = e && e.campos && (e.campos.nome || e.campos.telefone || e.campos.nascimento);
      if (c1) cadPasso(1);
      var marcou = errosCampos(e && e.campos, { nome: "r-nome", email: "r-email", telefone: "r-tel", nascimento: "r-nasc", senha: "r-senha", aceiteLgpd: "r-lgpd" });
      al.textContent = e && e.codigo === "email_em_uso" ? "Este e-mail já tem conta." : e && e.status === 422 ? "Confira os campos marcados." : (e && e.mensagem) || "Sem conexão com o servidor. Confira a internet e tente de novo.";
      al.hidden = false;
      if (!marcou) btn.focus();
    });
  }

  /* ---------- passo 2: entrega ---------- */
  var endPreparado = false;
  function prepararEntrega() {
    var f = $("#co-form"), u = co.usuario || {}, e = u.endereco;
    var escolha = $("[data-end-escolha]");
    escolha.hidden = !e;
    if (e) $("[data-end-salvo]").textContent = e.rua + ", " + e.numero + (e.complemento ? " " + e.complemento : "") + ", " + e.bairro + ", " + e.cidade + " - " + e.uf;
    if (!endPreparado) {
      endPreparado = true;
      if (e) {
        f.endereco.value = "salvo";
      }
      $("[data-end-salvar]").checked = !e; /* sem endereço salvo: já vem marcado */
    }
    usarEndereco();
  }
  /* Põe um endereço nos campos: o da conta, se for o mesmo; senão "Entregar em outro endereço" */
  function preencherEntrega(e) {
    var f = $("#co-form"), salvo = co.usuario && co.usuario.endereco;
    endPreparado = true;
    if (salvo && chaveEnd(salvo) === chaveEnd(e)) { f.endereco.value = "salvo"; return; }
    f.endereco.value = "outro";
    f.cep.value = A.maskCep(e.cep || "");
    ["rua", "numero", "complemento", "bairro", "cidade", "uf"].forEach(function (k) { f[k].value = e[k] || ""; });
    $("[data-end-salvar]").checked = false;
  }
  function usandoSalvo() { var f = $("#co-form"); return !!(co.usuario && co.usuario.endereco) && f.endereco.value === "salvo"; }
  function usarEndereco() {
    var salvo = usandoSalvo();
    $("[data-end-campos]").hidden = salvo;
    $("[data-end-salvar-wrap]").hidden = salvo;
    calcularFrete(salvo ? co.usuario.endereco.cep : A.digits($("#c-cep").value));
  }
  function enderecoAtual() {
    if (usandoSalvo()) { var e = co.usuario.endereco; return { cep: A.digits(e.cep), rua: e.rua, numero: e.numero, complemento: e.complemento || "", bairro: e.bairro, cidade: e.cidade, uf: e.uf }; }
    var f = $("#co-form");
    return { cep: A.digits(f.cep.value), rua: f.rua.value.trim(), numero: f.numero.value.trim(), complemento: f.complemento.value.trim(),
      bairro: f.bairro.value.trim(), cidade: f.cidade.value.trim(), uf: f.uf.value };
  }
  var freteReq = 0;
  function calcularFrete(cep) {
    var box = $("[data-ship-box]"), qtd = unidades();
    cep = A.digits(cep);
    if (cep.length !== 8) {
      co.freteEstado = "sem"; co.frete = null; co.freteCep = "";
      box.className = "ship-box"; box.textContent = "Informe o CEP para ver o frete.";
      summary(); return;
    }
    if (cep === co.freteCep && qtd === co.freteQtd && co.freteEstado === "ok") { pintarFrete(); summary(); return; }
    var my = ++freteReq;
    co.freteEstado = "calculando"; co.freteCep = cep; co.freteQtd = qtd; co.freteProm = null;
    box.className = "ship-box"; box.textContent = "Calculando o frete…";
    summary();
    co.freteProm = API.loja.frete(cep, qtd).then(function (r) {
      if (my !== freteReq) return;
      co.frete = r; co.freteEstado = "ok"; pintarFrete(); summary();
    }, function (e) {
      if (my !== freteReq) return;
      co.frete = null; co.freteEstado = "erro";
      if (e && e.campos && e.campos.cep && !usandoSalvo()) { $("#c-cep-e").textContent = e.campos.cep; A.mark($("#c-cep"), true); }
      box.className = "ship-box";
      box.innerHTML = "Não deu para calcular o frete agora. Tente de novo. " + '<button class="link" type="button" data-frete-retry>Tentar de novo</button>';
      summary();
    });
  }
  function pintarFrete() {
    var box = $("[data-ship-box]"), r = co.frete;
    /* PROVISÓRIO: prazos da loja; "a combinar" depende da decisão do frete fora da região (contrato §2) */
    if (r.tipo === "local") {
      box.className = "ship-box ship-box--ok";
      box.innerHTML = "<strong>Frete grátis.</strong> Entregamos em " + A.esc(r.cidade || "Goiânia") + ".<br>Previsão: " + r.prazoDias + " dias úteis." +
        (r.aviso ? '<br><span class="ship-box__aviso">' + A.esc(r.aviso) + "</span>" : "");
    } else if (r.valor === null || r.valor === undefined) {
      box.className = "ship-box";
      box.innerHTML = "<strong>Frete a combinar.</strong> Você paga as peças agora e a gente combina o envio com você pelo WhatsApp.<br>Previsão: " + r.prazoDias + " dias úteis depois do envio.";
    } else {
      box.className = "ship-box";
      box.innerHTML = "<strong>Frete: " + money(r.valor) + ".</strong> Envio pelos Correios" + (r.servico ? " (" + A.esc(r.servico) + ")" : "") + ".<br>Previsão: " + r.prazoDias + " dias úteis depois do envio.";
    }
  }
  /* ViaCEP por JSONP: funciona também por file:// (só preenche a tela; o frete vem do AeroAPI) */
  var cepReq = 0;
  function buscaCep(d) {
    var f = $("#co-form"), help = $("[data-cep-help]", f), err = $("[data-cep-err]", f);
    var my = ++cepReq, cb = "__aeroCep" + my, s = document.createElement("script"), done = false;
    help.textContent = "Buscando o endereço…";
    var fim = function (data) {
      if (done || my !== cepReq) return;
      done = true; delete window[cb];
      if (s.parentNode) s.parentNode.removeChild(s);
      help.textContent = "Preenchemos o endereço para você.";
      if (!data || data.erro) { err.textContent = "Não achamos esse CEP. Confira os números ou preencha o endereço à mão."; A.mark(f.cep, true); return; }
      A.mark(f.cep, false);
      if (data.logradouro) { f.rua.value = data.logradouro; A.mark(f.rua, false); }
      if (data.bairro) { f.bairro.value = data.bairro; A.mark(f.bairro, false); }
      if (data.localidade) { f.cidade.value = data.localidade; A.mark(f.cidade, false); }
      if (data.uf) { f.uf.value = data.uf; A.mark(f.uf, false); }
      f.numero.focus();
    };
    window[cb] = fim;
    s.src = "https://viacep.com.br/ws/" + d + "/json/?callback=" + cb;
    s.onerror = function () { fim({ erro: true }); };
    document.head.appendChild(s);
    setTimeout(function () { if (!done) fim({ erro: true }); }, 7000);
  }

  /* ---------- passo 3: pagamento ---------- */
  function metodo() { var r = $('#co-form [name="pagamento"]:checked'); return r ? r.value : "pix"; }
  function precisaCpf() { return !(co.usuario && co.usuario.cpf); }
  function prepararPagamento() {
    $("[data-cpf-box]").hidden = !precisaCpf();
    $("[data-card-box]").hidden = metodo() !== "cartao";
    renderInstallments(); textoBotaoPagar();
  }
  function textoBotaoPagar() {
    var b = $("[data-pay-btn]");
    if (!b || b.disabled) return;
    b.textContent = metodo() === "cartao" ? "Ir para o pagamento" : "Gerar código Pix";
  }
  /* Parcelas sem juros: o máximo vem do servidor (PROVISÓRIO 6x, a cliente confirma) */
  function renderInstallments() {
    var box = $("[data-installments]");
    if (!box || !$("#co-form")) return;
    var total = totais().total, cur = box.querySelector("input:checked"), sel = cur ? +cur.value : 1, h = "";
    for (var n = 1; n <= co.parcelasMax; n++) {
      h += '<label class="inst"><input type="radio" name="parcelas" value="' + n + '"' + (n === sel ? " checked" : "") + "><span>" +
        (n === 1 ? "1x de " + money(total) : n + "x de " + money(Math.round(total / n)) + " sem juros") + "</span></label>";
    }
    box.innerHTML = h;
  }
  function parcelas() { var p = $('#co-form [name="parcelas"]:checked'); return p ? +p.value : 1; }

  function validar(n) {
    var f = $("#co-form"), ok = true;
    if (n === 1) ok = !!co.usuario;
    if (n === 2 && !usandoSalvo()) {
      var cepOk = A.digits(f.cep.value).length === 8;
      if (!cepOk) $("[data-cep-err]", f).textContent = "Informe um CEP com 8 números.";
      ok = A.mark(f.cep, !cepOk) && ok;
      ok = A.mark(f.rua, !f.rua.value.trim()) && ok;
      ok = A.mark(f.numero, !f.numero.value.trim()) && ok;
      ok = A.mark(f.bairro, !f.bairro.value.trim()) && ok;
      ok = A.mark(f.cidade, !f.cidade.value.trim()) && ok;
      ok = A.mark(f.uf, !f.uf.value) && ok;
    }
    if (n === 3) {
      if (precisaCpf()) ok = A.mark(f.cpf, !A.validCpf(f.cpf.value)) && ok;
    }
    $("[data-alert]").hidden = ok || n === 1;
    if (!ok) { var bad = $('[data-step="' + n + '"] [aria-invalid="true"]', f); if (bad) bad.focus(); }
    return ok;
  }
  function avancar(para) {
    if (para === 2 && !co.usuario) return;
    if (para === 3) {
      if (!validar(2)) return;
      if (co.freteEstado !== "ok") {
        var b = $("[data-next=\"3\"]");
        if (co.freteEstado !== "calculando") calcularFrete(enderecoAtual().cep);
        if (!co.freteProm) return;
        espera(b, true, "Calculando o frete…");
        co.freteProm.then(function () { espera(b, false); if (co.freteEstado === "ok" && co.passo === 2) go(3); });
        return;
      }
    }
    go(para);
  }

  /* 409: lista as peças em falta e oferece ajustar o carrinho */
  var faltando = [];
  function avisoEstoque409(e) {
    faltando = (e && e.itens) || [];
    var linhas = faltando.map(function (i) {
      var p = prod(i.produtoId), cor = p && A.corExata(p, i.corId), nome = p ? A.nomeItem({ nome: p.nome, corNome: cor && cor.nome }) : "Peça";
      return "<li>" + A.esc(nome) + ": " + (i.disponivel > 0 ? "restam " + i.disponivel : "Esgotado") + "</li>";
    }).join("");
    aviso("<p><strong>Algumas peças acabaram</strong></p><p>Estas peças não têm mais estoque na quantidade pedida. " + (co.retomada ? "" : "Ajuste o carrinho para continuar. ") + "Seu pagamento não foi feito.</p>" +
      (linhas ? "<ul>" + linhas + "</ul>" : "") + (co.retomada ? '<a class="btn btn--sm btn--ghost" href="index.html#vitrine">Ver a vitrine</a>' : '<button class="btn btn--sm btn--ghost" type="button" data-ajustar>Ajustar carrinho</button>'));
    carregar(true).then(function () { paint(); }, function () {});
  }
  function ajustarCarrinho() {
    var novo = [], resta = {};
    cart.forEach(function (i) {
      /* as cores do mesmo produto dividem o que restou dele */
      var f = faltando.filter(function (x) { return x.produtoId === i.id && (!x.corId || x.corId === i.cor); })[0];
      if (!f) { novo.push(i); return; }
      if (resta[i.id] === undefined) resta[i.id] = Math.max.apply(null, faltando.map(function (x) { return x.produtoId === i.id ? x.disponivel : 0; }));
      var q = Math.min(i.q, f.disponivel, resta[i.id]);
      resta[i.id] -= q;
      if (q > 0) novo.push(comQ(i, q));
    });
    cart = novo; faltando = []; co.pedido = null; save();
    aviso(""); go(3);
    if (cart.length) openCart();
  }
  /* 403 email_nao_confirmado (contrato §3.1): a partir da segunda compra; carrinho e dados ficam na tela */
  function avisoEmail(repetiu) {
    var em = co.usuario && co.usuario.email;
    aviso("<p><strong>Confirme seu e-mail para continuar.</strong></p><p>Enviamos o link para " + (em ? A.esc(em) : "o seu e-mail") + ".</p>" +
      '<div class="co-alert__acts"><button class="btn btn--sm btn--ghost" type="button" data-email-reenviar>Reenviar e-mail</button>' +
      '<button class="btn btn--sm btn--light" type="button" data-email-ja>Já confirmei</button></div>' +
      '<p class="small" role="status" data-email-st>' + (repetiu ? "Ainda não chegou a confirmação. Abra o link do e-mail e tente de novo." : "") + "</p>", true);
  }
  function reenviarEmail(btn) {
    if (btn.disabled) return;
    var st = $("[data-email-st]");
    st.textContent = ""; espera(btn, true, "Enviando…");
    API.auth.reenviarConfirmacao().then(function () {
      btn.textContent = "E-mail reenviado";
      setTimeout(function () { if (btn.isConnected) espera(btn, false); }, 60000);
    }, function (e) {
      espera(btn, false);
      if (e && e.status === 401) { sessaoAcabou(); return; }
      st.textContent = e && e.codigo === "muitas_tentativas" ? "Espere um minuto para pedir de novo." : (e && e.mensagem) || "Sem conexão com o servidor. Confira a internet e tente de novo.";
    });
  }
  var emailTentou = false;

  /* Cria o pedido. total = o que a tela mostrou: se o servidor calcular outro, responde valores_mudaram em vez de criar */
  function criarDe(itens, entrega, total) {
    var k = JSON.stringify([itens, entrega]);
    if (!co.tentativa || co.tentativa.k !== k) co.tentativa = { k: k, chave: Date.now().toString(36) + Math.random().toString(36).slice(2) };
    return API.pedidos.criar({ itens: itens, entrega: entrega, chave: co.tentativa.chave, totalVisto: total }).then(function (o) { co.tentativa = null; co.valores = null; co.pedido = o; return o; }, function (e) {
      /* sem resposta: o pedido pode ter sido criado e a peça pode ser a que ele reservou */
      if (co.tentativa) co.tentativa.incerta = !e || !(e.status > 0 && e.status < 500);
      throw e;
    });
  }
  /* Outro pedido com as peças e o endereço de um que expirou */
  function refazer(o) {
    var e = o.entrega, daqui = (lerAberto(true) || {}).id === o.id;
    return criarDe(o.itens.map(function (i) { var x = { produtoId: i.produtoId, quantidade: i.quantidade }; if (i.corId) x.corId = i.corId; return x; }),
      { cep: e.cep, rua: e.rua, numero: e.numero, complemento: e.complemento || "", bairro: e.bairro, cidade: e.cidade, uf: e.uf }, o.total
    ).then(function (n) {
      co.refazer = false;
      if (daqui || !co.retomada) guardarAberto(n);
      if (co.retomada) { co.retomada = n.id; endereco(n.id); }
      return n;
    });
  }
  /* o pedido no endereço da página: recarregar continua nele */
  function endereco(id) { try { history.replaceState(null, "", "checkout.html?pedido=" + encodeURIComponent(id)); } catch (e) { /* file:// em alguns navegadores */ } }
  /* O pedido que vai ser pago: o que já está em aberto ou um novo, do carrinho */
  function prepararPedido() {
    var velho = co.pedido;
    if (co.retomada) return co.refazer ? refazer(velho) : Promise.resolve(velho);
    if (mesmoPedido()) return Promise.resolve(velho);
    if (co.freteEstado === "calculando" && co.freteProm) return co.freteProm.then(prepararPedido);
    var visto = totais(), entrega = enderecoAtual(), salvarEnd = !usandoSalvo() && $("[data-end-salvar]").checked;
    return carregar(true).then(function () {
      if (!(co.tentativa && co.tentativa.incerta) && conferirEstoque().length) throw new API.Erro(409, "estoque_local", "");
      /* mudou o carrinho ou o endereço: o pedido antigo sai antes, para soltar as peças e a cobrança */
      return esperando(velho) ? API.pedidos.cancelar(velho.id).then(function () { esquecerAberto(velho.id); co.pedido = null; }) : null;
    }).then(function () {
      return criarDe(cart.map(function (i) { var x = { produtoId: i.id, quantidade: i.q }; if (i.cor) x.corId = i.cor; return x; }), entrega, visto.total);
    }).then(function (o) {
      guardarAberto(o);
      if (salvarEnd) API.conta.salvar({ endereco: entrega }).then(function (u) { if (co.usuario) co.usuario.endereco = u.endereco; }, function () { /* o pedido já saiu; salvar na conta fica para depois */ });
      return o;
    });
  }
  /* Pede a cobrança. O CPF digitado só fica na conta se a caixa estiver marcada */
  function cobrar(o, d) {
    var f = $("#co-form"), cpf = precisaCpf() && A.validCpf(f.cpf.value) ? A.digits(f.cpf.value) : "";
    if (cpf) { d.cpf = cpf; d.salvarCpf = f.salvarCpf.checked; }
    return API.pedidos.pagar(o.id, d).then(function (r) {
      if (d.salvarCpf && co.usuario) co.usuario.cpf = cpf;
      return r;
    });
  }
  function pagar() {
    var btn = $("[data-pay-btn]"), wait = $("[data-pay-wait]"), m = metodo();
    aviso("");
    espera(btn, true, m === "cartao" ? "Abrindo o pagamento…" : "Processando…"); wait.hidden = m === "cartao";
    var fim = function () { espera(btn, false); wait.hidden = true; textoBotaoPagar(); };
    prepararPedido().then(function (o) {
      return cobrar(o, m === "pix" ? { metodo: "pix" } : { metodo: "cartao", parcelas: parcelas() });
    }).then(function (r) {
      co.pedido = r.pedido;
      /* Cartão (contrato v1.5 §6): vai para a página de pagamento do Asaas com o carrinho guardado como está.
         A volta cai em pedido.html?id=<id>&retorno=asaas, que confere o pagamento e esvazia o carrinho se aprovar. */
      if (r.redirecionarPara) { location.assign(r.redirecionarPara); return; }
      fim();
      if (m === "pix") mostrarPix(r.pix); else concluir(r.pedido);
    }, function (e) { fim(); erroPagar(e); });
  }
  function erroPagar(e) {
    if (!e) { aviso("<p>" + msgRede() + "</p>"); return; }
    if (e.codigo === "estoque_local") { focaAlerta(); return; }
    if (e.status === 401) { sessaoAcabou(); return; }
    if (e.codigo === "estoque_insuficiente") { avisoEstoque409(e); return; }
    if (e.codigo === "email_nao_confirmado") { avisoEmail(emailTentou); emailTentou = false; return; }
    if (e.codigo === "transicao_invalida" && co.pedido) { conferirPedido(); return; }
    if (e.codigo === "valores_mudaram" && e.valores) { novosValores(e.valores); return; }
    if (e.codigo === "pedidos_em_aberto" && e.pedido) {
      aviso("<p>" + A.esc(e.mensagem) + '</p><a class="btn btn--sm btn--ghost" href="pedido.html?id=' + encodeURIComponent(e.pedido.id) + '">Ver o pedido nº ' + A.esc(e.pedido.numero) + "</a>");
      return;
    }
    if (e.status === 422) {
      var ent = Object.keys(e.campos || {}).some(function (k) { return k.indexOf("entrega.") === 0; });
      if (ent && !co.retomada) {
        /* o endereço da conta não passou: abre os campos com ele, para dar para corrigir */
        if (usandoSalvo()) { var s = co.usuario.endereco; co.usuario.endereco = null; preencherEntrega(s); co.usuario.endereco = s; }
        go(2);
      }
      if (e.campos && e.campos.cpf) $("[data-cpf-box]").hidden = false;
      errosCampos(e.campos, { cpf: "c-cpf", "entrega.cep": "c-cep", "entrega.rua": "c-rua", "entrega.numero": "c-num", "entrega.bairro": "c-bairro", "entrega.cidade": "c-cidade", "entrega.uf": "c-uf" });
      aviso("<p>" + A.esc(e.mensagem || "Confira os campos marcados.") + "</p>");
      return;
    }
    aviso("<p>" + (e.status === 0 || e.status >= 500 ? msgRede() : A.esc(e.mensagem || msgRede())) + "</p>");
  }
  /* O preço ou o frete mudou: mostra o total novo e a pessoa confirma clicando de novo */
  function novosValores(v) {
    if (co.retomada) co.pedido = Object.assign({}, co.pedido, { subtotal: v.subtotal, frete: v.frete, total: v.total });
    else co.valores = { k: chaveValores(), subtotal: v.subtotal, frete: v.frete, total: v.total, prazoDias: v.prazoDias };
    if (co.frete) co.frete = Object.assign({}, co.frete, { valor: v.frete, prazoDias: v.prazoDias });
    paint();
    aviso("<p>O total mudou para " + money(v.total) + (v.frete === null ? " + frete a combinar" : "") + ". Confira e clique de novo para continuar.</p>");
  }
  /* O pedido mudou de status por fora (ex.: o Pix caiu enquanto a pessoa voltava, ou o tempo acabou): lê de novo e segue */
  function conferirPedido() {
    API.pedidos.get(co.pedido.id).then(function (o) {
      if (foiPago(o)) { concluir(o); return; }
      if (esperando(o)) { co.pedido = o; aviso("<p>" + msgRede() + "</p>"); return; }
      encerrado(o);
      aviso("<p>" + (o.status === "expirado" ? "O tempo para pagar este pedido acabou." : "Este pedido foi cancelado.") + " Para fazer de novo com as mesmas peças, clique no botão de pagar.</p>");
    }, function () { aviso("<p>" + msgRede() + "</p>"); });
  }
  /* Pedido expirado ou cancelado: o próximo pagamento cria outro */
  function encerrado(o) {
    esquecerAberto(o.id);
    if (co.retomada) { co.pedido = o; co.refazer = true; }
    else { co.pedido = null; calcularFrete(enderecoAtual().cep); }
    carregar(true).then(paint, function () {});
  }
  /* "Pagar agora": só o pedido do endereço, sem olhar o carrinho */
  function abrirRetomada() {
    return API.pedidos.get(co.retomada).then(function (o) {
      co.pedido = o; co.refazer = false;
      if (foiPago(o)) { concluir(o); return; }
      if (!esperando(o)) { location.href = "pedido.html?id=" + encodeURIComponent(o.id); return; }
      mostrar("form");
      $$('[data-step-ind="1"], [data-step-ind="2"]').forEach(function (li) { li.classList.add("is-done"); });
      $$("[data-prev]", $('[data-step="3"]')).forEach(function (b) { b.hidden = true; });
      go(3); summary();
      if ((history.state || {}).pix === o.id) pagar();   /* recarregou a tela do Pix: o mesmo código */
    }).then(null, function (e) {
      mostrar("form");
      if (e && e.status === 401) { sessaoAcabou(); return; }
      aviso("<p>" + A.esc(e && e.status === 404 ? "Não achamos este pedido na sua conta." : msgErro(e)) + "</p>");
    });
  }
  /* Recarregou a página ou voltou do Asaas: o pedido em aberto deste carrinho continua de onde parou. true = a tela já é a dele */
  function retomarAberto() {
    var a = lerAberto();
    if (!a || !co.usuario || a.usuario !== co.usuario.id) return Promise.resolve(false);
    return API.pedidos.get(a.id).then(function (o) {
      if (foiPago(o)) { concluir(o); return true; }
      if (!esperando(o)) { esquecerAberto(o.id); return carregar(true).then(function () { conferirEstoque(); paint(); return false; }); }
      co.pedido = o;
      if (chavePedido(o) !== chave() || co.passo !== 1) return false;   /* o carrinho mudou: segue do começo e troca o pedido ao pagar */
      preencherEntrega(o.entrega);
      var pg = o.pagamento || {}, op = $('#co-form [name="pagamento"][value="' + (pg.metodo === "cartao" ? "cartao" : "pix") + '"]');
      if (op) op.checked = true;
      go(3); summary();
      var pc = $('#co-form [name="parcelas"][value="' + (pg.parcelas || 1) + '"]');
      if (pc) pc.checked = true;
      if (pg.metodo === "pix" && pg.status === "pendente") pagar();   /* mostra o mesmo código Pix */
      return true;
    }).then(null, function () { return false; });
  }

  /* ---------- Pix ---------- */
  var pixPoll = null, pixRelogio = null;
  function pararPix() { clearInterval(pixPoll); clearInterval(pixRelogio); pixPoll = pixRelogio = null; }
  function marcarPix(id) { try { history.replaceState(id ? { pix: id } : null, ""); } catch (e) { /* file:// em alguns navegadores */ } }
  function mostrarPix(px) {
    var v = $('[data-co-view="pix"]');
    $("[data-pix-ativo]", v).hidden = false;
    $("[data-pix-venceu]", v).hidden = true;
    var qr = $("[data-pix-qr]", v);
    if (px.qrCodeImagem) {
      var src = /^data:/.test(px.qrCodeImagem) ? px.qrCodeImagem : "data:image/png;base64," + px.qrCodeImagem;
      qr.innerHTML = '<img class="pix__qr-img" src="' + A.esc(src) + '" width="280" height="280" alt="Código QR do Pix para o pedido nº ' + A.esc(co.pedido.numero) + '">';
    } else {
      /* modo demo: o api.js não gera imagem; o copia e cola basta */
      qr.innerHTML = '<div class="pix__qr-img pix__qr-vazio"><span>Modo de demonstração: sem código QR. Use o Pix copia e cola.</span></div>';
    }
    $("[data-pix-total]", v).textContent = money(co.pedido.total) + (co.pedido.frete === null ? " + frete a combinar" : "");
    $("[data-pix-code]", v).value = px.copiaECola || "";
    $("[data-pix-copied]", v).textContent = "";
    $("[data-pix-status]", v).textContent = "Aguardando o pagamento. Esta tela confirma sozinha quando o Pix cair.";
    $("[data-pix-validade]", v).textContent = px.expiraEm ? "O código vale até " + hora(px.expiraEm) + "." : "";
    mostrar("pix");
    marcarPix(co.pedido.id);
    pararPix();
    var expira = Date.parse(px.expiraEm) || 0;
    pixRelogio = setInterval(function () { if (expira && Date.now() >= expira) pixVenceu(); }, 1000);
    pixPoll = setInterval(consultarPix, 5000);
  }
  function consultarPix() {
    var v = $('[data-co-view="pix"]');
    API.pedidos.get(co.pedido.id).then(function (o) {
      co.pedido = o;
      if (o.status === "aguardando_pagamento") { $("[data-pix-status]", v).textContent = "Aguardando o pagamento. Esta tela confirma sozinha quando o Pix cair."; return; }
      pararPix();
      if (o.status === "pago" || o.status === "separado" || o.status === "enviado") {
        $("[data-pix-status]", v).textContent = "Pagamento confirmado.";
        concluir(o);
      } else pixVenceu(o.status);
    }, function (e) {
      if (e && e.status === 401) { pararPix(); sessaoAcabou(); mostrar("form"); return; }
      $("[data-pix-status]", v).textContent = "Não deu para conferir o pagamento agora. Vamos tentar de novo.";
    });
  }
  function pixVenceu(status) {
    pararPix();
    var v = $('[data-co-view="pix"]');
    $("[data-pix-ativo]", v).hidden = true;
    $("[data-pix-venceu]", v).hidden = false;
    $("[data-pix-erro]", v).hidden = true;
    /* pedido encerrado no servidor (expirado ou cancelado): o novo código precisa de outro pedido */
    if (status && status !== "aguardando_pagamento") co.pedido = Object.assign({}, co.pedido, { status: status });
    var h = $("[data-pix-venceu] h2", v); h.setAttribute("tabindex", "-1"); h.focus();
  }
  function novoPix(btn) {
    var v = $('[data-co-view="pix"]'), err = $("[data-pix-erro]", v);
    err.hidden = true;
    espera(btn, true, "Enviando…");
    /* o servidor pode já ter encerrado o pedido (ou recebido o pagamento): lê antes de cobrar */
    API.pedidos.get(co.pedido.id).then(function (o) {
      if (foiPago(o)) { concluir(o); return null; }
      co.pedido = o;
      return (esperando(o) ? Promise.resolve(o) : refazer(o)).then(function (n) { co.pedido = n; return cobrar(n, { metodo: "pix" }); });
    }).then(function (r) {
      espera(btn, false);
      if (r) { co.pedido = r.pedido; mostrarPix(r.pix); }
    }, function (e) {
      espera(btn, false);
      if (e && (e.status === 401 || e.status === 422 || ["estoque_insuficiente", "valores_mudaram", "pedidos_em_aberto"].indexOf(e.codigo) >= 0)) {
        mostrar("form"); go(3);
        if (e.status !== 401 && !esperando(co.pedido)) encerrado(co.pedido);
        erroPagar(e);
        return;
      }
      err.textContent = "Não deu para gerar o código agora. Tente de novo."; err.hidden = false;
    });
  }

  /* ---------- concluído ---------- */
  function concluir(o) {
    pararPix();
    co.pedido = o;
    A.pedidoOk($('[data-co-view="ok"]'), o);   /* aero.js: a mesma confirmação da volta do Asaas (pedido.html) */
    A.esvaziarCarrinhoDe(o.id);
    endereco(o.id);   /* recarregou: continua na confirmação */
    mostrar("ok");
  }

  /* ---------- montagem ---------- */
  function checkout() {
    var f = $("#co-form");
    if (!f) return;
    A.bindMasks(f);
    if (API.modoDemo) $$("[data-demo-only]").forEach(function (e) { e.hidden = false; });
    f.addEventListener("click", function (e) {
      var t = e.target;
      var nx = t.closest("[data-next]"); if (nx) { avancar(+nx.getAttribute("data-next")); return; }
      var pv = t.closest("[data-prev]"); if (pv) { go(+pv.getAttribute("data-prev")); return; }
      var tb = t.closest("[data-co-tab]"); if (tb) { aba(tb.getAttribute("data-co-tab"), true); return; }
      if (t.closest("[data-cad-next]")) { cadAvancar(); return; }
      if (t.closest("[data-cad-prev]")) { cadPasso(1, true); return; }
      if (t.closest("[data-entrar]")) { entrar(t.closest("[data-entrar]")); return; }
      if (t.closest("[data-criar]")) { criarConta(t.closest("[data-criar]")); return; }
      var vs = t.closest("[data-ver-senha]");
      if (vs) { var i = document.getElementById(vs.getAttribute("data-ver-senha")), mostra = i.type === "password"; i.type = mostra ? "text" : "password"; vs.textContent = mostra ? "Ocultar senha" : "Mostrar senha"; vs.setAttribute("aria-pressed", mostra ? "true" : "false"); return; }
      var sair = t.closest("[data-conta-sair]");
      if (sair) {
        espera(sair, true, "Saindo…");
        API.auth.logout().then(null, function () {}).then(function () { espera(sair, false); co.usuario = null; co.pedido = null; endPreparado = false; pintarConta(); topo(); aba("entrar"); $("#l-email").focus(); });
        return;
      }
      if (t.closest("[data-frete-retry]")) { co.freteCep = ""; calcularFrete(enderecoAtual().cep); return; }
      if (t.closest("[data-ajustar]")) { ajustarCarrinho(); return; }
      if (t.closest("[data-email-reenviar]")) { reenviarEmail(t.closest("[data-email-reenviar]")); return; }
      if (t.closest("[data-email-ja]")) { emailTentou = true; pagar(); return; }
    });
    f.addEventListener("input", function (e) {
      if (e.target.getAttribute("aria-invalid") === "true") A.mark(e.target, false);
      if (e.target.id === "r-senha" || e.target.id === "r-senha2") conferirSenhas();
      if (e.target === f.cep) {
        var d = A.digits(f.cep.value);
        calcularFrete(d);
        if (d.length === 8) buscaCep(d);
      }
    });
    f.addEventListener("change", function (e) {
      if (e.target.name === "pagamento") { prepararPagamento(); indicador(3); }
      if (e.target.name === "endereco") usarEndereco();
      if (e.target.name === "parcelas") textoBotaoPagar();
      if (e.target.name === "uf" && e.target.value) A.mark(e.target, false);
      if (e.target.type === "checkbox" && e.target.checked) A.mark(e.target, false);
    });
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      if (co.passo === 1) {
        if (co.usuario) { avancar(2); return; }
        var ativa = $("[data-auth]:not([hidden])");
        if (ativa && ativa.getAttribute("data-auth") === "criar") { if (co.cad === 1) cadAvancar(); else criarConta($("[data-criar]")); }
        else entrar($("[data-entrar]"));
        return;
      }
      if (co.passo === 2) { avancar(3); return; }
      if (!validar(3)) return;
      pagar();
    });

    var v = $('[data-co-view="pix"]');
    v.addEventListener("click", function (e) {
      if (e.target.closest("[data-pix-back]")) { pararPix(); marcarPix(null); mostrar("form"); go(3); return; }
      if (e.target.closest("[data-pix-novo]")) { novoPix(e.target.closest("[data-pix-novo]")); return; }
      if (e.target.closest("[data-pix-copy]")) {
        var i = $("[data-pix-code]", v), msg = $("[data-pix-copied]", v);
        var ok = function () { msg.textContent = "Código copiado."; };
        var nok = function () { msg.textContent = "Não deu para copiar. Selecione o código e copie à mão."; i.select(); };
        i.select();
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(i.value).then(ok, nok);
        else { var feito = false; try { feito = document.execCommand("copy"); } catch (err) { feito = false; } if (feito) ok(); else nok(); }
      }
    });

    API.pedidos.opcoes().then(function (r) { if (r && r.parcelasMax > 0) { co.parcelasMax = r.parcelasMax; renderInstallments(); } }, function () { /* fica o máximo padrão */ });

    /* "Pagar agora" de um pedido que já existe: checkout.html?pedido=<id> */
    co.retomada = new URLSearchParams(location.search).get("pedido") || "";
    if (co.retomada) {
      mostrar("loading");
      verificarConta().then(function (u) {
        if (!u) { location.href = "entrar.html?volta=" + encodeURIComponent("checkout.html?pedido=" + co.retomada); return; }
        abrirRetomada();
      });
      return;
    }
    verificarConta().then(retomarAberto);
    go(1, true);
    summary();
  }
  /* Voltou da página do Asaas pelo botão Voltar do navegador (página restaurada do cache): o botão de pagar volta a funcionar */
  window.addEventListener("pageshow", function (e) {
    var b = document.querySelector("[data-pay-btn]");
    if (e.persisted && b && b.disabled) { espera(b, false); textoBotaoPagar(); }
  });

  /* Confere o carrinho com o estoque atual: tira o que esgotou e ajusta o que passou do limite.
     Devolve a lista de avisos (vazia = tudo certo). */
  function conferirEstoque() {
    var avisos = [], novo = [], usado = {};
    cart.forEach(function (i) {
      var p = prod(i.id);
      /* já está reservada no pedido em aberto desta pessoa */
      if (reservado(i.id, i.cor || null) >= i.q) { usado[i.id] = (usado[i.id] || 0) + i.q; novo.push(i); return; }
      if (!p) { avisos.push("Uma peça saiu da vitrine e saiu do carrinho."); return; }
      var tem = est(kDe(i)), n = Math.max(0, Math.min(tem, (p.estoque | 0) + reservado(i.id) - (usado[i.id] || 0)));
      var nome = A.nomeItem({ nome: p.nome, corNome: i.corNome });
      if (i.cor && !A.corExata(p, i.cor)) { avisos.push(nome + " saiu da vitrine e saiu do carrinho."); return; }
      if (n === 0) { avisos.push(tem ? nome + " saiu do carrinho: só temos " + tem + " em estoque, somando todas as cores." : nome + " esgotou e saiu do carrinho."); return; }
      if (i.q > n) { avisos.push(nome + ": só temos " + tem + " em estoque" + (n < tem ? ", somando todas as cores" : "") + ". Ajustamos a quantidade."); i = comQ(i, n); }
      usado[i.id] = (usado[i.id] || 0) + i.q;
      novo.push(i);
    });
    if (avisos.length) { cart = novo; save(); }
    var box = document.querySelector("[data-co-alert]");
    if (box && avisos.length) {
      box.hidden = false;
      box.innerHTML = "<p><strong>O estoque mudou enquanto você comprava.</strong></p><p>" + avisos.map(A.esc).join("<br>") + "</p>" + (cart.length ? "<p>Confira o resumo e continue.</p>" : "");
    }
    return avisos;
  }
  function focaAlerta() { var box = document.querySelector("[data-co-alert]"); if (box && !box.hidden) box.focus(); }

  /* ---------- topo: "Entrar" ou "Minha conta", e Painel só para admin (spec §2) ---------- */
  /* Nada aparece até o AeroAPI.auth.me() responder (sem piscar): "Entrar" guarda o lugar invisível (is-wait) e o Painel começa hidden. */
  function topo() {
    var conta = document.querySelector("[data-conta]"), painel = document.querySelector(".header-panel");
    if (!conta && !painel) return;
    function mostrar(u) {
      if (conta) {
        var aqui = (location.pathname.split("/").pop() || "index.html") + location.search;
        conta.href = u ? "conta.html" : "entrar.html?volta=" + encodeURIComponent(aqui);
        conta.querySelector("span").textContent = u ? "Minha conta" : "Entrar";
        conta.classList.remove("is-wait");
      }
      if (painel) painel.hidden = !(u && u.papel === "admin");
    }
    API.auth.me().then(mostrar, function () { mostrar(null); });
  }

  /* Pedido pago (Pix, volta do Asaas ou "Meus pedidos"): o que ele levou sai do carrinho, se ele nasceu deste carrinho */
  A.esvaziarCarrinhoDe = function (id) {
    var a = lerAberto(true);
    if (!a || a.id !== id) return;
    a.itens.forEach(function (x) {
      var k = chaveDe(x.id, x.cor);
      cart = cart.map(function (i) { return kDe(i) === k ? comQ(i, i.q - x.q) : i; }).filter(function (i) { return i.q > 0; });
    });
    esquecerAberto(id); save();
  };
  A.esquecerPedido = esquecerAberto;   /* conta.js: o pedido foi cancelado na tela dele */

  /* ---------- eventos ---------- */
  function tudo() { pintarMarcas(); renderShop(); pdpAtualizar(); paint(); renderInstallments(); }
  function iniciarCatalogo() {
    carregar(true).then(function () {
      acertarCores();
      tudo();
      if (document.getElementById("co-form") && !co.retomada) conferirEstoque();
    }, tudo);
    tudo();
  }

  A.ready(function () {
    if (!API) return; /* sem assets/js/api.js a loja não tem de onde ler os produtos */
    topo();
    checkout();
    pdpEventos();
    buscaEventos();
    iniciarCatalogo();
    paginaEventos();
    A.deslizar(".card--fotos[data-card] .card__media", function (m, passo) { cardFoto(m.closest(".card"), passo); });
    voltaVitrine();
    if (document.querySelector("[data-grid]")) {
      var abrir = function () { buscarVitrine({ pagina: lerEndereco() }); }, mUrl = new URLSearchParams(location.search).get("marca");
      /* ?marca= de uma marca que não está no HTML: espera o catálogo para saber se ela existe */
      if (mUrl && !marcaValida(mUrl)) carregar().then(abrir, abrir); else abrir();
    }
    if (document.querySelector("[data-pdp]")) carregarPdp();
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-cat-retry]")) { iniciarCatalogo(); if (V.estado === "erro") buscarVitrine({ pagina: V.pagina }); return; }
      if (e.target.closest("[data-cart-open]")) { openCart(); return; }
      var cc = e.target.closest("[data-card-cor]");
      if (cc) { cardCor(cc.closest(".card"), cc.getAttribute("data-card-cor")); return; }
      var cf = e.target.closest("[data-card-foto-passo]");
      if (cf) { cardFoto(cf.closest(".card"), +cf.getAttribute("data-card-foto-passo")); return; }
      var a = e.target.closest("[data-add]");
      if (a) { cliqueAdd(a, a.getAttribute("data-add"), 1); return; }
      var q = e.target.closest("[data-q]");
      if (q) { var it = cart.filter(function (i) { return kDe(i) === q.getAttribute("data-id"); })[0]; if (it) setQ(kDe(it), it.q + +q.getAttribute("data-q")); var again = document.querySelector('[data-q="' + q.getAttribute("data-q") + '"][data-id="' + q.getAttribute("data-id") + '"]'); if (again && !again.disabled) again.focus(); return; }
      var r = e.target.closest("[data-remove]");
      if (r) { remove(r.getAttribute("data-remove")); var c = document.querySelector("#cart .icon-btn"); if (c) c.focus(); return; }
      var fb = e.target.closest("[data-f]");
      if (fb) { filtrar(fb.getAttribute("data-f"), fb.getAttribute("data-v")); return; }
      if (e.target.closest("[data-clear]")) { limparFiltros(); return; }
      var at = e.target.closest("[data-ativo-tira]");
      if (at) { tirarFiltro(at.getAttribute("data-ativo-tira")); return; }
      var c2 = e.target.closest("[data-filter-linha]");
      if (c2) filtrar("linha", c2.getAttribute("data-filter-linha"));
    });
    window.addEventListener("storage", function (e) {
      if (e.key === KEY) { cart = load(); paint(); }
    });
    /* voltou para uma página que o navegador guardou inteira: o carrinho pode ter mudado nas outras (nem todo navegador avisa) */
    window.addEventListener("pageshow", function (e) { if (e.persisted) { cart = load(); paint(); } });
  });
})();

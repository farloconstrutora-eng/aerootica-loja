/* Aero Ótica — animações da loja (FARLO-78): página inicial e página do produto.
   Precisa de: js/fx/vendor/gsap.min.js, ScrollTrigger.min.js, lenis.min.js e js/fx/giro.js (todos locais, sem CDN).
   Se faltar biblioteca, cada efeito que depende dela simplesmente não liga; a página continua igual.
   Com "reduzir movimento": sem rolagem suave, sem entradas, sem lente e sem giro pela rolagem.
   O giro de 360° da página do produto continua (só gira quando a pessoa arrasta ou usa as setas).

   Efeitos e como desligar um só (apague a linha em iniciar(), no fim do arquivo):
   A. rolagem suave (Lenis) ................ suave()
   B. nome letra a letra + título do topo ... topo()
   C. seções entrando aos poucos ............ secoes()
   D. óculos girando com a rolagem .......... giroTopo()      gancho: [data-fx="giro"] no topo
   E. efeito lente no palco do topo ......... lente()         gancho: .hero .hero__media
   F. cartão troca de ângulo no hover ....... angulo()        gancho: [data-grid] e [data-more]
   G. lupa de zoom na foto do produto ....... lupa()          gancho: [data-pdp] .pdp__main img
   H. galeria arrastável (toque e mouse) .... arrastar()      gancho: [data-pdp] .pdp__main
   I. 360° como opção da galeria ............ giroPeca()      dados: produto.giro (lista de quadros) ou DESTAQUE_PROVISORIO
   J. lente e arrastar na foto ampliada ..... lenteAmpliada() gancho: #photo-modal .modal__img > img e [data-zoom-step] */
(function () {
  "use strict";

  var raiz = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function calmo() { return !!(mq && mq.matches); }
  var mouseFino = window.matchMedia ? window.matchMedia("(hover: hover) and (pointer: fine)") : null;
  function temMouse() { return !!(mouseFino && mouseFino.matches); }
  var G = window.gsap, ST = window.ScrollTrigger;
  if (G && ST) G.registerPlugin(ST);
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* PROVISÓRIO: peça com giro de 360° enquanto o back-end não manda o campo "giro" (lista de quadros, contrato v1.3).
     Só uma: a mesma do óculos do topo, porque é a única que terá a sequência completa fotografada (FARLO-89).
     Quando o produto tiver produto.giro = ["url1", ...], vale a lista dele e esta não é usada. */
  var DESTAQUE_PROVISORIO = ["a001"];
  /* renders do modelo 3D da a001 (FARLO-184): giro-00 é a frente, de 10 em 10 graus */
  var GIRO_A001 = [];
  for (var gi = 0; gi < 36; gi++) GIRO_A001.push("../assets/img/giro/a001/giro-" + (gi < 10 ? "0" : "") + gi + ".webp");

  /* ---------- A. rolagem suave ---------- */
  var lenis = null;
  function suave() {
    if (calmo() || !window.Lenis || !G || !ST) return;
    /* âncoras: quem cuida é ancoras(), abaixo (a opção "anchors" do Lenis só pega href="#..." puro) */
    lenis = new window.Lenis({ lerp: 0.12, anchors: false, autoRaf: false });
    lenis.on("scroll", ST.update);
    G.ticker.add(function (t) { lenis.raf(t * 1000); });
    G.ticker.lagSmoothing(0);
    /* gaveta, janelas e menu rolam sozinhos; com a página travada (modal aberto) a rolagem suave para.
       Ao religar, o Lenis parte de onde a página está de verdade (se algo rolou com ele parado, ele não puxa de volta). */
    $$(".drawer__panel, .modal__panel, .mobile-nav").forEach(function (el) { el.setAttribute("data-lenis-prevent", ""); });
    var travado = false;
    new MutationObserver(function () {
      var t = document.body.classList.contains("is-locked");
      if (t === travado) return;
      travado = t;
      if (t) lenis.stop();
      else { lenis.start(); sincronizar(); }
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("pageshow", function (e) { if (e.persisted) sincronizar(); });
    ancoras();
    window.FX_LENIS = lenis;
  }
  function sincronizar() {
    if (lenis) lenis.scrollTo(window.scrollY, { immediate: true, force: true });
  }

  /* Links para uma seção da mesma página ("#vitrine" ou "index.html#vitrine" estando na inicial),
     dentro ou fora da gaveta, do menu ou de janela: a gaveta/menu fecha (aero.js) e depois a página
     rola suave até a seção, no mesmo ponto do salto nativo (scroll-margin-top da seção). */
  function caminho(p) { return p.replace(/index\.html$/, ""); }
  function secaoDoLink(a) {
    var href = a.getAttribute("href");
    if (!href || href.indexOf("#") < 0 || a.target === "_blank" || a.hasAttribute("download")) return null;
    var u;
    try { u = new URL(a.href, location.href); } catch (er) { return null; }
    if (u.protocol !== location.protocol || u.host !== location.host || caminho(u.pathname) !== caminho(location.pathname) || u.search !== location.search) return null;
    var id = "";
    try { id = decodeURIComponent(u.hash.slice(1)); } catch (er) { return null; }
    if (!id) return null;
    var el = document.getElementById(id);
    return el ? { el: el, hash: u.hash } : null;
  }
  function ancoras() {
    /* fase de bolha na window: roda depois do aero.js (fecha gaveta e menu) e do m800.js (filtros da vitrine) */
    window.addEventListener("click", function (e) {
      if (!lenis || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest("a[href]");
      var s = a && secaoDoLink(a);
      if (!s) return;
      e.preventDefault();
      if (location.hash !== s.hash && history.pushState) { try { history.pushState(null, "", s.hash); } catch (er) { /* file:// antigo */ } }
      /* espera a gaveta terminar de sair (a página destrava) e só então rola */
      var t0 = Date.now();
      (function ir() {
        if (document.body.classList.contains("is-locked") && Date.now() - t0 < 1200) { requestAnimationFrame(ir); return; }
        if (lenis.isStopped) { lenis.start(); sincronizar(); }
        lenis.scrollTo(s.el); /* o Lenis já desconta o scroll-margin-top da seção */
      })();
    });
  }

  /* Chegando de outra página com "#secao" (ex.: index.html#contato, vindo de Entrega): o salto nativo
     acontece cedo, antes da vitrine carregar e do ScrollTrigger montar, e a altura da página muda depois,
     o que deixava a pessoa longe da seção. Realinha na seção até a página assentar (4 s)
     ou até a pessoa rolar por conta própria. */
  var chegou = false; /* a página abriu já numa seção: sem animação de entrada (o conteúdo não pisca em branco) */
  function chegada() {
    var id = "";
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (er) { return; }
    var el = id && document.getElementById(id);
    if (!el) return;
    chegou = true;
    var fim = Date.now() + 4000, parou = false;
    function parar() { parou = true; }
    ["wheel", "touchstart", "keydown", "mousedown"].forEach(function (t) { window.addEventListener(t, parar, { once: true, passive: true }); });
    function alvo() { return Math.max(0, el.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0)); }
    (function alinhar() {
      if (parou) return;
      var y = alvo();
      if (Math.abs(window.scrollY - y) > 2) {
        if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
        else { try { window.scrollTo({ top: y, behavior: "instant" }); } catch (er) { window.scrollTo(0, y); } }
      }
      if (Date.now() < fim) setTimeout(alinhar, 150);
    })();
  }

  /* ---------- B. nome "Aero Ótica" letra a letra e título do topo ---------- */
  function topo() {
    var hero = $(".hero");
    if (!hero || calmo() || !G) return;
    var marca = $(".site-header .brand"), tl = G.timeline({ defaults: { ease: "power3.out" } });
    if (marca && !marca.querySelector(".fx-letra")) {
      /* o link já tem aria-label="Aero Ótica, início": as letras soltas ficam só no visual */
      var txt = marca.textContent;
      marca.innerHTML = txt.split("").map(function (ch) {
        return ch === " " ? '<span class="fx-letra fx-letra--esp" aria-hidden="true"> </span>' : '<span class="fx-letra" aria-hidden="true">' + ch + "</span>";
      }).join("");
      tl.from($$(".fx-letra", marca), { yPercent: 70, opacity: 0, duration: 0.6, stagger: 0.045 }, 0);
    }
    var partes = $$(".hero__title > *", hero);
    if (partes.length) tl.from(partes, { y: 26, opacity: 0, duration: 0.7, stagger: 0.12 }, 0.15);
    var resto = $$(".hero__text > :not(.hero__title)", hero);
    if (resto.length) tl.from(resto, { y: 16, opacity: 0, duration: 0.6, stagger: 0.08 }, 0.45);
  }

  /* ---------- C. seções entrando aos poucos ---------- */
  function secoes() {
    if (calmo() || !G || !ST || chegou) return;
    var alvos = $$("main > section:not(.hero) .section-head, .cat, .perk, .brands > li, .reviews > li, .reviews-foot, .store__media figure, .store__text, .visit__block, .map");
    if (!alvos.length) return;
    G.set(alvos, { opacity: 0, y: 28 });
    ST.batch(alvos, {
      start: "top 90%",
      once: true,
      onEnter: function (l) { G.to(l, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: 0.08, overwrite: true, clearProps: "transform" }); }
    });
    /* rede de segurança: se algo ficou abaixo do fim da página e nunca "entrou", aparece no fim da rolagem */
    ST.create({ start: "bottom bottom+=1", end: "max", onEnter: function () { G.to(alvos.filter(function (a) { return +G.getProperty(a, "opacity") < 1; }), { opacity: 1, y: 0, duration: 0.4 }); } });
  }

  /* ---------- D. óculos girando com a rolagem (topo) ---------- */
  function giroTopo() {
    var el = $('.hero [data-fx="giro"]');
    if (!el || !window.FXGiro || calmo()) return;
    var g = window.FXGiro.criar(el, { rotulo: "Giro 360° pela rolagem" });
    var estado = { f: 0.12 };
    g.ir(estado.f);
    /* entrada: um quarto de volta até ficar de frente */
    if (G) G.to(estado, { f: 0, duration: 1.4, ease: "power2.out", delay: 0.2, onUpdate: function () { g.ir(estado.f); } });
    if (!G || !ST) return;
    ST.create({
      trigger: $(".hero"), start: "top top", end: "bottom top", scrub: true,
      onUpdate: function (s) { G.killTweensOf(estado); g.ir(s.progress); }
    });
  }

  /* ---------- E. efeito lente ---------- */
  function lente() {
    /* A tabela fica dentro do palco do óculos, atrás do giro (FARLO-85: antes ficava atrás do texto do topo).
       Assim nenhuma letra cruza o nome, o subtítulo, o texto ou os botões, no computador e no celular. */
    var hero = $(".hero .hero__media");
    /* com foto no palco (sem giro 3D) a tabela ficaria escondida atrás dela: não liga */
    if (!hero || calmo() || hero.querySelector(".hero__foto")) return;
    /* fundo decorativo: uma tabela de letras de exame de vista. Desfocada embaixo; nítida dentro da lente. */
    var LINHAS = ["E", "F P", "T O Z", "L P E D", "P E C F D", "E D F C Z P", "F E L O P Z D", "D E F P O T E C"];
    var tabela = '<div class="fx-lente__tabela">' + LINHAS.map(function (l, i) {
      return '<p style="--i:' + i + '">' + l + "</p>";
    }).join("") + "</div>";
    var camada = document.createElement("div");
    camada.className = "fx-lente";
    camada.setAttribute("aria-hidden", "true");
    camada.innerHTML = '<div class="fx-lente__base">' + tabela + '</div><div class="fx-lente__lupa"><div class="fx-lente__nitido">' + tabela + "</div></div>";
    hero.classList.add("fx-lente-on");
    hero.insertBefore(camada, hero.firstChild);
    var lupa = $(".fx-lente__lupa", camada), nit = $(".fx-lente__nitido", camada);
    var D = 0, W = 0, H = 0, x = 0, y = 0, tx = 0, ty = 0, vis = false, raf = 0, auto = !temMouse();
    function medir() {
      W = hero.clientWidth; H = hero.clientHeight;
      D = lupa.offsetWidth;
      nit.style.width = W + "px"; nit.style.height = H + "px";
      camada.style.setProperty("--fx-w", W + "px"); camada.style.setProperty("--fx-h", H + "px"); camada.style.setProperty("--fx-d", D + "px");
    }
    function pos() {
      lupa.style.transform = "translate3d(" + (x - D / 2) + "px," + (y - D / 2) + "px,0)";
      nit.style.transform = "translate3d(" + (D / 2 - x) + "px," + (D / 2 - y) + "px,0)";
    }
    function quadro() {
      raf = 0;
      x += (tx - x) * 0.22; y += (ty - y) * 0.22; pos();
      if (Math.abs(tx - x) > 0.3 || Math.abs(ty - y) > 0.3) raf = requestAnimationFrame(quadro);
    }
    function pedir() { if (!raf) raf = requestAnimationFrame(quadro); }
    function mostrar(on) { if (on !== vis) { vis = on; camada.classList.toggle("is-on", on); } }
    medir();
    if (window.ResizeObserver) new ResizeObserver(medir).observe(hero); else window.addEventListener("resize", medir);
    if (auto) {
      /* toque: a lente passeia sozinha, devagar, por animação de CSS (só transform, sem JS a cada quadro).
         Pausa quando o topo sai da tela. */
      camada.classList.add("fx-lente--auto");
      mostrar(true);
      if (window.IntersectionObserver) new IntersectionObserver(function (es) {
        camada.classList.toggle("is-pausa", !es[0].isIntersecting);
      }).observe(hero);
      return;
    }
    hero.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var r = hero.getBoundingClientRect();
      tx = e.clientX - r.left; ty = e.clientY - r.top;
      if (!vis) { x = tx; y = ty; pos(); }
      mostrar(true); pedir();
    });
    hero.addEventListener("pointerleave", function () { mostrar(false); });
  }

  /* ---------- F. cartão troca de ângulo no hover (segunda foto, quando houver) ---------- */
  var catalogo = null, pedindo = null;
  function produtos() {
    if (catalogo) return Promise.resolve(catalogo);
    if (pedindo) return pedindo;
    var API = window.AeroAPI;
    if (!API || !API.loja || !API.loja.produtos) return Promise.resolve([]);
    pedindo = API.loja.produtos().then(function (r) {
      var l = (r && (r.itens || r)) || [];
      catalogo = {}; (Array.isArray(l) ? l : []).forEach(function (p) { catalogo[p.id] = p; });
      return catalogo;
    }, function () { pedindo = null; return {}; });
    return pedindo;
  }
  function idDoCard(card) {
    var a = card.querySelector('a[href*="produto.html?id="]');
    var m = a && /[?&]id=([^&#]+)/.exec(a.getAttribute("href"));
    return m ? decodeURIComponent(m[1]) : "";
  }
  function angulo() {
    if (!temMouse()) return;
    function entrar(card) {
      if (card.__fxAng !== undefined) { if (card.__fxAng) card.classList.add("fx-ang-on"); return; }
      card.__fxAng = null;
      produtos().then(function (c) {
        var p = c && c[idDoCard(card)], f = p && p.fotos && p.fotos[1];
        var media = card.querySelector(".card__media");
        if (!f || !f.url || !media) { card.__fxAng = false; return; }
        var img = new Image();
        img.className = "fx-ang"; img.alt = ""; img.setAttribute("aria-hidden", "true");
        img.decoding = "async"; img.width = 800; img.height = 1000; img.src = f.url;
        var a0 = media.firstElementChild; /* logo depois da foto: os selos (Promoção, Esgotado) ficam por cima */
        media.insertBefore(img, a0 ? a0.nextSibling : null);
        card.__fxAng = img;
        if (card.matches(":hover")) card.classList.add("fx-ang-on");
      });
    }
    document.addEventListener("pointerover", function (e) {
      if (e.pointerType !== "mouse") return;
      var card = e.target.closest && e.target.closest("[data-grid] > .card, [data-more] > .card");
      /* cartão com cores ou várias fotos (FARLO-226): a 2ª foto do produto cobriria a cor escolhida e a pessoa
         já passa as fotos pelas setas. Aqui o efeito nem liga, então a foto extra não é baixada. */
      if (card && !card.matches(".card--sk, .card--cores, .card--fotos")) entrar(card);
    });
    document.addEventListener("pointerout", function (e) {
      var card = e.target.closest && e.target.closest(".card.fx-ang-on");
      if (card && !card.contains(e.relatedTarget)) card.classList.remove("fx-ang-on");
    });
  }

  /* ---------- página do produto ---------- */
  function aoDesenharPdp(fn) {
    var box = $("[data-pdp]");
    if (!box) return;
    new MutationObserver(function () { fn(box); }).observe(box, { childList: true });
    fn(box);
  }

  /* Lente circular (usada na foto do produto e na foto ampliada).
     cont: onde o círculo fica (elemento posicionado); fotoAtual(): a <img> sob a lente, ou null para desligar.
     A lente só aparece quando a cópia ampliada já carregou a foto de agora: nunca mostra a foto anterior. */
  function criarLente(cont, fotoAtual, D, ZOOM) {
    var l = document.createElement("div");
    l.className = "fx-lupa"; l.setAttribute("aria-hidden", "true");
    l.style.width = l.style.height = D + "px";
    l.innerHTML = "<img alt=\"\">";
    var li = l.firstChild, src = "", pronta = false, raf = 0, ex = 0, ey = 0, ativa = false;
    li.addEventListener("load", function () { if (li.src === src) { pronta = true; if (ativa) pedir(); } });
    function apagar() { l.classList.remove("is-on"); }
    function pintar() {
      raf = 0;
      var img = ativa && fotoAtual();
      if (!img) return apagar();
      var r = img.getBoundingClientRect(), mx = ex - r.left, my = ey - r.top;
      if (!r.width || mx < 0 || my < 0 || mx > r.width || my > r.height) return apagar();
      var s = img.currentSrc || img.src;
      if (s !== src) { src = s; pronta = false; apagar(); li.src = s; pronta = li.complete && li.naturalWidth > 0 && li.src === s; }
      if (!pronta) return;
      li.style.width = r.width * ZOOM + "px"; li.style.height = r.height * ZOOM + "px";
      var cr = cont.getBoundingClientRect();
      l.style.transform = "translate3d(" + (ex - cr.left + cont.scrollLeft - D / 2) + "px," + (ey - cr.top + cont.scrollTop - D / 2) + "px,0)";
      li.style.transform = "translate3d(" + (D / 2 - mx * ZOOM) + "px," + (D / 2 - my * ZOOM) + "px,0)";
      l.classList.add("is-on");
    }
    function pedir() { if (!raf) raf = requestAnimationFrame(pintar); }
    cont.appendChild(l);
    return {
      el: l,
      mover: function (e) { ex = e.clientX; ey = e.clientY; ativa = true; pedir(); },
      /* some na hora (troca de foto, saída do mouse, botão, janela fechada) e só volta com o próximo movimento */
      some: function () { ativa = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } apagar(); }
    };
  }

  /* G. lupa: círculo que amplia a foto sob o mouse. Só com mouse e com foto de verdade.
     Não cobre os botões (fica por baixo deles). O clique na foto abre a foto ampliada (a página cuida disso). */
  function lupa() {
    if (!temMouse()) return;
    aoDesenharPdp(function (box) {
      var main = $(".pdp__main", box);
      if (!main || main.__fxLupa) return;
      main.__fxLupa = true;
      /* no modo 360° a lupa não liga: ela é só das fotos */
      var lt = criarLente(main, function () { return main.classList.contains("fx-modo-360") ? null : main.querySelector(":scope > img"); }, 170, 1.7);
      main.addEventListener("pointermove", function (e) {
        if (e.pointerType !== "mouse") return;
        if (main.classList.contains("fx-arrastando") || e.target.closest("button")) { lt.some(); return; }
        lt.mover(e);
      });
      main.addEventListener("pointerleave", lt.some);
      /* foto trocada (setas, miniaturas, cor): a lente some até o mouse mexer de novo */
      new MutationObserver(lt.some).observe(main, { childList: true });
    });
  }

  /* J. foto ampliada (#photo-modal): a mesma lente com o mouse e, no toque, arrastar para o lado troca a foto.
     Contrato com a estrutura: a foto é sempre #photo-modal .modal__img > img, trocada dentro do mesmo .modal__img;
     as setas são [data-zoom-step="-1"] e [data-zoom-step="1"] dentro de #photo-modal. */
  function lenteAmpliada() {
    var m = document.getElementById("photo-modal");
    var box = m && $(".modal__img", m), painel = box && box.closest(".modal__panel");
    if (!box || !painel) return;
    function fotoModal() { return m.hidden ? null : box.querySelector(":scope > img"); }
    if (temMouse()) {
      var lt = criarLente(painel, fotoModal, 220, 1.8);
      lt.el.classList.add("fx-lupa--ampliada");
      painel.addEventListener("pointermove", function (e) {
        if (e.pointerType !== "mouse") return;
        if (!box.contains(e.target) || e.target.closest("button, a")) { lt.some(); return; }
        lt.mover(e);
      });
      painel.addEventListener("pointerleave", lt.some);
      painel.addEventListener("scroll", lt.some, { passive: true });
      new MutationObserver(lt.some).observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcset"] });
      new MutationObserver(function () { if (m.hidden) lt.some(); }).observe(m, { attributes: true, attributeFilter: ["hidden"] });
    }
    /* toque: um dedo, gesto rápido e mais de lado que de cima a baixo. Dois dedos (pinça) nunca trocam a foto,
       e com a tela ampliada pela pinça o arrasto continua passeando pela foto. Eventos passivos: a pinça segue do navegador. */
    var x0 = 0, y0 = 0, t0 = 0, um = false;
    box.addEventListener("touchstart", function (e) {
      um = e.touches.length === 1;
      if (um) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); }
    }, { passive: true });
    box.addEventListener("touchmove", function (e) { if (e.touches.length > 1) um = false; }, { passive: true });
    box.addEventListener("touchcancel", function () { um = false; }, { passive: true });
    box.addEventListener("touchend", function (e) {
      if (!um || e.touches.length) return;
      um = false;
      var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      if (Date.now() - t0 > 900 || Math.abs(dx) < Math.max(40, box.clientWidth * 0.15) || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (window.visualViewport && window.visualViewport.scale > 1.05) return;
      var dir = dx < 0 ? 1 : -1, bt = m.querySelector('[data-zoom-step="' + dir + '"]');
      if (!bt || bt.disabled || bt.hidden) return;
      bt.click();
      var nova = box.querySelector(":scope > img");
      if (nova && nova.animate && !calmo()) nova.animate([
        { transform: "translate3d(" + (dir * 30) + "%,0,0)", opacity: 0.3 }, { transform: "none", opacity: 1 }
      ], { duration: 240, easing: "cubic-bezier(.2,.7,.2,1)" });
    }, { passive: true });
  }

  /* H. galeria arrastável: arrastar a foto para o lado troca para a próxima/anterior (usa as setas da própria página) */
  function arrastar() {
    aoDesenharPdp(function (box) {
      var main = $(".pdp__main", box);
      if (!main || main.__fxArr || !main.querySelector("[data-photo-step]")) return;
      main.__fxArr = true;
      main.classList.add("fx-arrastavel");
      var x0 = 0, y0 = 0, dx = 0, ativo = false, decidido = false, id = null;
      function foto() { return main.querySelector(":scope > img, :scope > .ph-img"); }
      main.addEventListener("pointerdown", function (e) {
        /* cada toque ou clique começa do zero: o que sobrou de um arrasto ou de uma rolagem não engole o próximo clique */
        decidido = false; ativo = false;
        if (e.button || e.target.closest("button") || main.classList.contains("fx-modo-360")) return;
        x0 = e.clientX; y0 = e.clientY; dx = 0; ativo = true; id = e.pointerId;
      });
      main.addEventListener("pointermove", function (e) {
        if (!ativo || e.pointerId !== id) return;
        var mx = e.clientX - x0, my = e.clientY - y0;
        if (!decidido) {
          if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
          decidido = true;
          if (Math.abs(my) > Math.abs(mx)) { ativo = false; return; } /* rolagem vertical: deixa passar */
          try { main.setPointerCapture(id); } catch (er) { /* sem captura */ }
          main.classList.add("fx-arrastando");
        }
        dx = mx;
        var f = foto(); if (f) f.style.transform = "translate3d(" + dx + "px,0,0)";
        e.preventDefault();
      });
      function soltar() {
        if (!ativo) return;
        ativo = false; main.classList.remove("fx-arrastando");
        var f = foto(), lim = Math.min(80, main.clientWidth * 0.18);
        if (Math.abs(dx) > lim) {
          var dir = dx < 0 ? 1 : -1, bt = main.querySelector('[data-photo-step="' + dir + '"]');
          if (f) f.style.transform = "";
          if (bt) bt.click();
          var nova = foto();
          if (nova && nova.animate && !calmo()) nova.animate([
            { transform: "translate3d(" + (dir * 40) + "%,0,0)", opacity: 0.4 }, { transform: "none", opacity: 1 }
          ], { duration: 260, easing: "cubic-bezier(.2,.7,.2,1)" });
        } else if (f) {
          if (f.animate && !calmo() && dx) f.animate([{ transform: "translate3d(" + dx + "px,0,0)" }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(.2,.7,.2,1)" });
          f.style.transform = "";
        }
        dx = 0;
      }
      main.addEventListener("pointerup", soltar);
      main.addEventListener("pointercancel", soltar);
      /* um arrasto (mesmo curto, que volta) não pode virar clique na foto, senão abriria a foto ampliada.
         Clique parado passa direto para [data-pdp]. */
      main.addEventListener("click", function (e) { if (decidido && !e.target.closest("button")) { e.preventDefault(); e.stopPropagation(); decidido = false; } }, true);
    });
  }

  /* I. giro de 360° como opção da galeria do produto (FARLO-104).
     A peça com giro ganha uma miniatura "360°" junto das fotos. Ao escolher, o giro ocupa o lugar da foto principal,
     do mesmo tamanho; setas de foto, contador, lupa e "Ampliar foto" saem enquanto o giro está aberto.
     Peça com uma foto só (ou espaço de imagem): a galeria ganha a miniatura da foto e a do 360°.
     Gira arrastando ou pelas setas do teclado (role="slider"). Ao abrir, dá um quarto de volta para mostrar que gira;
     com "reduzir movimento", nada gira sozinho. Peça sem giro: nada muda. */
  function giroPeca() {
    var box = $("[data-pdp]"), API = window.AeroAPI;
    if (!box || !window.FXGiro || !API || !API.loja || !API.loja.produto) return;
    var id = new URLSearchParams(location.search).get("id");
    if (!id) return;
    var aberto = false, g = null, tw = null;
    API.loja.produto(id).then(function (p) {
      var quadros = (p && Array.isArray(p.giro) && p.giro.length) ? p.giro : null;
      if (!quadros && DESTAQUE_PROVISORIO.indexOf(id) < 0) return;
      if (!quadros && id === "a001") quadros = GIRO_A001;
      aoDesenharPdp(function (b) { montar(b, quadros || []); });
    }, function () { /* sem produto: sem giro */ });

    var ICONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<ellipse cx="12" cy="12" rx="9" ry="3.6"/><path d="M12 5.2v1.6M12 17.2v1.6"/><path d="m17.6 13.9 2.1 1.1-1 2.2"/></svg>';

    function montar(b, quadros) {
      var gal = $(".pdp__gallery", b), main = gal && $(".pdp__main", gal);
      /* esqueleto de "carregando" não tem foto: espera o desenho de verdade */
      if (!main || gal.classList.contains("pdp__sk") || main.querySelector(".fx-360")) return;
      if (tw) { tw.kill(); tw = null; }
      if (g) { g.destruir(); g = null; }
      gal.classList.add("fx-gal-360");

      /* miniaturas: usa as da página; com uma foto só, cria a da foto */
      var tb = $(".pdp__thumbs", gal), fotoBt = null;
      if (!tb) {
        tb = document.createElement("div");
        tb.className = "pdp__thumbs fx-thumbs-360";
        fotoBt = document.createElement("button");
        fotoBt.type = "button"; fotoBt.className = "pdp__thumb";
        fotoBt.setAttribute("data-fx-foto", ""); fotoBt.setAttribute("aria-label", "Foto da peça"); fotoBt.setAttribute("aria-pressed", "true");
        var f0 = main.querySelector(":scope > img, :scope > .ph-img");
        if (f0) {
          var c = f0.cloneNode(true);
          c.removeAttribute("fetchpriority"); c.setAttribute("aria-hidden", "true");
          if (c.tagName === "IMG") { c.alt = ""; c.loading = "lazy"; }
          fotoBt.appendChild(c);
        }
        tb.appendChild(fotoBt);
        gal.classList.remove("pdp__gallery--uma");
        gal.appendChild(tb);
      }
      var bt = document.createElement("button");
      bt.type = "button"; bt.className = "pdp__thumb fx-thumb-360";
      bt.setAttribute("data-fx-360", ""); bt.setAttribute("aria-pressed", "false");
      bt.setAttribute("aria-label", "Ver a peça em 360°");
      bt.innerHTML = ICONE + '<span aria-hidden="true">360°</span>';
      tb.appendChild(bt);

      /* camada do giro, por cima da foto principal */
      var camada = document.createElement("div");
      camada.className = "fx-360"; camada.hidden = true;
      camada.innerHTML = '<div class="fx-360__palco" tabindex="0" role="slider" aria-label="Girar a peça" aria-valuemin="0" aria-valuemax="359" aria-valuenow="0" aria-valuetext="0 graus"></div>' +
        '<p class="fx-360__dica" aria-hidden="true">Arraste para girar</p>';
      main.appendChild(camada);
      /* girar a peça não é clique na foto: não chega a [data-pdp] (que abriria a foto ampliada) */
      camada.addEventListener("click", function (e) { e.stopPropagation(); });
      var palco = camada.firstChild;
      g = window.FXGiro.criar(palco, { frames: quadros, rotulo: "Giro 360° da peça" });
      var f = 0, x0 = 0, fi = 0, puxando = false;
      function ir(v) {
        f = ((v % 1) + 1) % 1; g.ir(f);
        var a = g.angulo();
        palco.setAttribute("aria-valuenow", a); palco.setAttribute("aria-valuetext", a + " graus");
      }
      function parar() { if (tw) { tw.kill(); tw = null; } }
      ir(0);
      palco.addEventListener("pointerdown", function (e) {
        if (e.button) return;
        parar(); puxando = true; x0 = e.clientX; fi = f;
        try { palco.setPointerCapture(e.pointerId); } catch (er) { /* sem captura */ }
        palco.classList.add("is-puxando");
      });
      palco.addEventListener("pointermove", function (e) {
        if (!puxando) return;
        ir(fi - (e.clientX - x0) / Math.max(240, palco.clientWidth * 1.2));
      });
      function fim() { puxando = false; palco.classList.remove("is-puxando"); }
      palco.addEventListener("pointerup", fim);
      palco.addEventListener("pointercancel", fim);
      palco.addEventListener("keydown", function (e) {
        var passo = 1 / g.quadros;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") ir(f + passo);
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") ir(f - passo);
        else if (e.key === "Home") ir(0);
        else if (e.key === "End") ir(0.5);
        else return;
        parar(); e.preventDefault();
      });

      function ligar(on, mostrar) {
        aberto = on;
        main.classList.toggle("fx-modo-360", on);
        camada.hidden = !on;
        bt.setAttribute("aria-pressed", on ? "true" : "false");
        if (on) {
          $$("[data-photo], [data-fx-foto]", tb).forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
          /* um quarto de volta ao abrir, para mostrar que gira (nunca com "reduzir movimento") */
          if (mostrar && !calmo() && G) {
            parar();
            var o = { v: f };
            tw = G.to(o, { v: f + 0.25, duration: 1.1, ease: "power2.inOut", onUpdate: function () { ir(o.v); }, onComplete: function () { tw = null; } });
          }
        } else {
          parar();
          if (fotoBt) fotoBt.setAttribute("aria-pressed", "true");
        }
      }
      gal.addEventListener("click", function (e) {
        if (e.target.closest("[data-fx-360]")) { if (!aberto) ligar(true, true); return; }
        /* foto escolhida (miniatura ou seta): a página troca a foto; aqui só fecha o giro */
        if (aberto && e.target.closest("[data-photo], [data-photo-step], [data-fx-foto]")) ligar(false);
      });
      /* a página redesenhou o produto (estoque, carrinho): volta como estava, sem girar de novo */
      if (aberto) ligar(true, false);
    }
  }

  function iniciar() {
    suave();
    chegada();
    topo();
    secoes();
    giroTopo();
    lente();
    angulo();
    lupa();
    arrastar();
    lenteAmpliada();
    giroPeca();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();

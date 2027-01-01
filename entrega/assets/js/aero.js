/* Aero Ótica — funções comuns dos dois modelos. JS puro, sem módulos (abre por file://).
   Sem rastreamento. */
(function () {
  "use strict";

  var A = (window.AERO = window.AERO || {});

  /* Contato da loja: do site atual (aerootica.com.br, 27/11). PROVISÓRIO: a confirmar com a cliente. */
  A.loja = {
    whatsapp: "5562998472767",
    telefone: "(62) 99847-2767",
    email: "contato@aerootica.com.br",
    instagram: "@aerootica"
  };

  A.base = document.documentElement.getAttribute("data-base") || "../";

  A.wa = function (texto) {
    return "https://wa.me/" + A.loja.whatsapp + "?text=" + encodeURIComponent(texto);
  };

  A.fmt = function (n) {
    return "R$ " + Number(n).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  };

  A.esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  A.produtos = function () { return window.AERO_PRODUTOS || []; };
  A.produto = function (id) {
    var l = A.produtos();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  };
  /* Tipo da peça (FARLO-198): o campo "categoria" do contrato guarda armacoes | sol; na tela é sempre
     "Óculos de grau" ou "Óculos de sol" (mesmo texto na vitrine, no painel e no endereço ?tipo=grau|sol). */
  A.TIPOS = { armacoes: "Óculos de grau", sol: "Óculos de sol" };
  A.cat = function (p) { return A.TIPOS[p.categoria] || ""; };
  A.linha = function (p) { return (window.AERO_LINHAS || {})[p.linha] || ""; };

  /* Espaço de imagem (spec-entrega §4): mesmo tamanho da foto que vai entrar, para nada pular quando ela chegar */
  A.ph = function (tipo, ratio) {
    return '<span class="ph-img" style="--ph-ratio: ' + ratio.replace(":", " / ") + '" role="img" aria-label="Espaço para imagem: ' +
      A.esc(tipo.toLowerCase()) + ", " + ratio + '"><span class="ph-img__txt">Espaço para imagem<br><small>' + A.esc(tipo) + " · " + ratio + "</small></span></span>";
  };
  /* Foto idx do produto ({ url, alt } do contrato) ou null quando não tem */
  A.foto = function (p, idx) {
    var f = p && p.fotos && p.fotos[idx || 0];
    return f && f.url ? f : null;
  };
  /* Foto de produto (FARLO-152): as da cliente são paisagem, 1100×512. A caixa de toda foto de produto (vitrine, página
     do produto, carrinho, resumo e painel) tem essa proporção, e a foto fica inteira dentro dela (object-fit: contain,
     no aero.css), sem cortar a armação. Foto de outro formato enviada pelo painel aparece inteira, com fundo neutro em volta. */
  A.FOTO_W = 1100; A.FOTO_H = 512;
  /* Foto em pé (w, h guardados pelo painel ao enviar): a página do produto deixa a caixa da foto no formato dela.
     Foto sem w/h (as do catálogo inicial e as recortadas antes) é tratada como deitada. */
  A.retrato = function (f) { return !!(f && f.w > 0 && f.h > f.w); };
  function medidas(f) { return f && f.w > 0 && f.h > 0 ? [f.w, f.h] : [A.FOTO_W, A.FOTO_H]; }
  /* <img> da foto do produto (idx = 0 principal) ou o espaço de imagem paisagem quando o produto não tem foto */
  A.img = function (p, idx, sizes, extra) {
    var f = A.foto(p, idx);
    if (!f) return A.ph("Foto do produto", "1100:512");
    var m = medidas(f);
    return '<img' + (A.retrato(f) ? ' class="foto--retrato"' : "") + ' src="' + A.esc(f.url) + '" width="' + m[0] + '" height="' + m[1] + '" alt="' + A.esc(f.alt || p.nome) +
      (idx ? ", detalhe" : "") + '" ' + (extra || 'loading="lazy" decoding="async"') + ">";
  };

  /* ---------- Cores do mesmo modelo (FARLO-208, contrato na FARLO-206) ----------
     p.cores = [{ id, nome, hex, fotos, estoque, ativo }], a primeira é a padrão. Sem cores, tudo segue como antes.
     O estoque do produto é o total do modelo; o da cor (opcional, null = sem) é um limite a mais, só daquela cor. */
  A.cores = function (p) { return ((p && p.cores) || []).filter(function (c) { return c && c.ativo !== false; }); };
  /* a cor pedida, a padrão quando id vem vazio ou não existe mais, ou null quando o produto não tem cores */
  A.cor = function (p, id) {
    var l = A.cores(p);
    return l.filter(function (c) { return c.id === id; })[0] || l[0] || null;
  };
  A.corExata = function (p, id) { return A.cores(p).filter(function (c) { return c.id === id; })[0] || null; };
  /* o produto visto numa cor: as fotos são as dela (sem foto própria, ficam as do produto) */
  A.naCor = function (p, cor) {
    if (!cor || !A.foto(cor, 0)) return p;
    var o = {}; for (var k in p) o[k] = p[k];
    o.fotos = cor.fotos;
    return o;
  };
  A.estoqueCor = function (p, cor) {
    var n = Math.max(0, p.estoque | 0);
    return cor && cor.estoque != null ? Math.min(n, Math.max(0, cor.estoque | 0)) : n;
  };
  /* o que dá para vender do modelo: o total do produto, até onde as cores à venda deixam */
  A.estoqueTotal = function (p) {
    var l = A.cores(p), n = 0;
    if (!l.length) return A.estoqueCor(p, null);
    l.forEach(function (c) { n += A.estoqueCor(p, c); });
    return Math.min(A.estoqueCor(p, null), n);
  };
  A.hex = function (h) { return /^#[0-9a-f]{6}$/i.test(h || "") ? h : ""; };
  /* nome do item de carrinho ou pedido com a cor, numa linha só: "Armação X (cor Preto)" */
  A.nomeItem = function (i) { return i.nome + (i.corNome ? " (cor " + i.corNome + ")" : ""); };
  /* miniatura da cor: a foto principal dela, a amostra ou, sem as duas, a inicial do nome */
  function corAmostra(c) {
    var f = A.foto(c, 0), h = A.hex(c.hex);
    if (f) return '<img src="' + A.esc(f.url) + '" width="' + A.FOTO_W + '" height="' + A.FOTO_H + '" alt="" decoding="async">';
    return '<span class="cor__hex"' + (h ? ' style="background:' + h + '"' : "") + ' aria-hidden="true">' + (h ? "" : A.esc(String(c.nome || "").charAt(0))) + "</span>";
  }
  /* seletor da página do produto. o.previa: sem botões vivos (prévia do painel) */
  A.seletorCor = function (p, atual, o) {
    var l = A.cores(p);
    if (!l.length) return "";
    return '<div class="cores" role="group" aria-label="Cor">' +
      '<p class="cores__t" aria-live="polite">Cor: <strong data-cor-nome>' + A.esc(atual.nome) + "</strong></p>" +
      '<div class="cores__l">' + l.map(function (c) {
        var fora = A.estoqueCor(p, c) === 0;
        return '<button type="button" class="cor' + (fora ? " cor--fora" : "") + '" data-cor="' + A.esc(c.id) + '" aria-pressed="' + (c.id === atual.id) + '"' +
          ' aria-label="' + A.esc(c.nome) + (fora ? ", esgotada" : "") + '" title="' + A.esc(c.nome) + '"' + (o && o.previa ? ' tabindex="-1"' : "") + ">" + corAmostra(c) + "</button>";
      }).join("") + "</div>" +
      '<p class="cores__nota small muted" data-cor-nota' + (A.foto(atual, 0) ? " hidden" : "") + ">Esta cor ainda está sem foto. A imagem mostra o mesmo modelo em outra cor.</p>" +
    "</div>";
  };
  /* ---------- cores e fotos no cartão da vitrine (FARLO-226) ----------
     cor em que o cartão está: a escolhida ou, sem escolha, a primeira com estoque (a padrão, se todas esgotaram) */
  A.corCard = function (p, id) {
    return (id && A.corExata(p, id)) || A.cores(p).filter(function (c) { return A.estoqueCor(p, c) > 0; })[0] || A.cor(p);
  };
  /* Vitrine com pose (escolhida no painel, p.vitrine = { modo: "pose", foto: url }): a foto escolhida, que pode ser
     do produto ou de uma cor, e a cor dona dela. null quando o produto aparece com a foto da armação. */
  A.fotoPose = function (p) {
    var v = p && p.vitrine, url = v && v.modo === "pose" && v.foto;
    if (!url) return null;
    var achou = null;
    /* as cores primeiro: na loja p.fotos repete as fotos da 1ª cor, e a dona da foto é a cor */
    A.cores(p).map(function (c) { return { fotos: c.fotos, cor: c }; }).concat({ fotos: p.fotos, cor: null }).some(function (o) {
      var f = (o.fotos || []).filter(function (x) { return x && x.url === url; })[0];
      if (f) achou = { foto: f, cor: o.cor };
      return !!f;
    });
    return achou;
  };
  A.fotosCard = function (p, cor) { return (A.naCor(p, cor).fotos || []).filter(function (f) { return f && f.url; }); };
  var CARD_CORES = 5;
  /* bolinhas: até 5 botões, um por cor, e "+N" para a página do produto. previa: amostras sem botão */
  function corBolinhas(p, cor, href) {
    var l = A.cores(p), vis = l.slice(0, CARD_CORES);
    if (l.length < 2) return "";
    /* a cor em que o cartão abre e a escolhida estão sempre entre as visíveis */
    [A.corCard(p), cor].forEach(function (c) { if (vis.indexOf(c) < 0) vis[vis.length - 1] = c; });
    return '<div class="card__cores">' +
      '<p class="card__cor-nome">Cor: <strong data-card-cor-nome>' + A.esc(cor.nome) + "</strong></p>" +
      '<div class="card__cores-l"' + (href ? ' role="group" aria-label="Cor"' : ' aria-hidden="true"') + ">" + vis.map(function (c) {
        var fora = A.estoqueCor(p, c) === 0, h = A.hex(c.hex), cls = "card__cor" + (fora ? " card__cor--fora" : "") + (c === cor ? " is-on" : "");
        var amostra = '<span class="card__cor-v"' + (h ? ' style="background:' + h + '"' : "") + ' aria-hidden="true">' + (h ? "" : A.esc(String(c.nome || "").charAt(0))) + "</span>";
        return href ? '<button type="button" class="' + cls + '" data-card-cor="' + A.esc(c.id) + '" aria-pressed="' + (c === cor) + '" aria-label="' + A.esc(c.nome) + (fora ? ", esgotada" : "") +
          '" title="' + A.esc(c.nome) + '">' + amostra + "</button>" : '<span class="' + cls + '">' + amostra + "</span>";
      }).join("") +
      /* PROVISÓRIO (a confirmar com a Nami): "ver todas as cores", só para leitor de tela */
      (l.length > vis.length ? (href ? '<a class="card__mais" href="' + href + '">+' + (l.length - vis.length) + '<span class="sr-only">, ver todas as cores</span></a>'
        : '<span class="card__mais">+' + (l.length - vis.length) + "</span>") : "") +
    "</div></div>";
  }
  /* setas e contador, só com 2 fotos ou mais */
  function cardNav(p, i, n) {
    if (n < 2) return "";
    var seta = function (passo, lado, txt, d) {
      return '<button type="button" class="card__seta card__seta--' + lado + '" data-card-foto-passo="' + passo + '" aria-label="' + txt + ": " + A.esc(p.nome) +
        '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="' + d + '"/></svg></button>';
    };
    return seta(-1, "ant", "Foto anterior", "m15 5-7 7 7 7") + seta(1, "prox", "Próxima foto", "m9 5 7 7-7 7") +
      '<span class="card__conta" aria-hidden="true" data-card-conta>' + (i + 1) + " / " + n + "</span>";
  }

  /* ---------- Peças da vitrine usadas pela loja (m800.js) e pela prévia do painel (produtos.js) ----------
     Uma fonte só para o cliente e a Daniella verem a mesma coisa. Dinheiro em centavos (contrato §1). */
  A.ACABANDO = 2; /* PROVISÓRIO: "Acabando" = 1 ou 2 peças (a confirmar com a cliente) */
  function brl(c) { return "R$ " + (c / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
  /* "2026-12-06" no fuso do navegador (a loja é de Goiânia; a data da promoção vale até o fim desse dia) */
  A.hoje = function () {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  };
  /* Promoção valendo agora: preço promocional entre zero e o preço normal e dentro da data (contrato §2, Produto) */
  A.promo = function (p) {
    var por = p && +p.precoPromocional, de = p && +p.preco;
    if (!(por > 0 && por < de)) return null;
    if (p.promocaoAte && String(p.promocaoAte).slice(0, 10) < A.hoje()) return null;
    return { de: de, por: por, off: Math.max(1, Math.round((1 - por / de) * 100)) };
  };
  /* Só a marca ("Vizzano"); sem marca, a linha ("Marca própria"). A loja só vende armação (16/12), então o tipo não aparece */
  function meta(p) { return (p.marca ? A.esc(p.marca) : A.linha(p)) || "&nbsp;"; }
  A.precoAtual = function (p) { var o = A.promo(p); return o ? o.por : p.preco; };
  /* Bloco de preço. onde: "card" (vitrine), "pdp" (página do produto) ou "cart" (carrinho e resumo).
     Com promoção: preço normal riscado em cima, preço promocional grande com centavos sobrescritos e o selo "36% OFF". */
  A.preco = function (p, onde, extra) {
    var o = A.promo(p), cls = onde === "pdp" ? "pdp__price" : onde === "cart" ? "small muted" : "card__price";
    if (!o) return '<p class="' + cls + '">' + brl(p.preco) + (extra || "") + "</p>";
    var r = brl(o.por).split(","), sr = "De " + brl(o.de) + " por " + brl(o.por) + ", " + o.off + "% de desconto";
    if (onde === "cart") {
      return '<p class="price price--cart"><span class="sr-only">' + sr + '</span><span aria-hidden="true"><s class="price__old">' + brl(o.de) +
        '</s> <span class="price__now">' + brl(o.por) + '</span> <span class="price__off">' + o.off + "% OFF</span></span></p>";
    }
    return '<div class="price price--' + onde + '"><p class="sr-only">' + sr + "</p>" +
      '<s class="price__old" aria-hidden="true">' + brl(o.de) + "</s>" +
      '<p class="price__row" aria-hidden="true"><span class="price__now">' + r[0] + '<sup class="price__c">' + r[1] + "</sup></span>" +
      '<span class="price__off">' + o.off + "% OFF</span></p>" + (extra ? '<p class="price__extra">' + extra + "</p>" : "") + "</div>";
  };
  /* Botão "Adicionar ao carrinho" (vitrine e página do produto). Texto num span e a ponta da seta em SVG (aria-hidden):
     a linha embaixo do texto, a seta e a troca para "Item adicionado" ficam no css/fx.css e no m800.js (FARLO-89). */
  A.ROTULO_ADD = "Adicionar ao carrinho";
  A.botaoAdd = function (cls, attrs) {
    return '<button class="' + cls + ' fx-add" type="button"' + (attrs || "") + '><span class="fx-add__txt">' + A.ROTULO_ADD +
      '<svg class="fx-add__ponta" viewBox="0 0 8 10" aria-hidden="true" focusable="false"><path d="M1.5 1.5 6.5 5 1.5 8.5" pathLength="1"/></svg>' +
      "</span></button>";
  };
  /* Cartão da vitrine. o.estoque: peças disponíveis; o.wa(cor): link "Avise-me" (só na loja); o.previa: sem links nem botões vivos (só as setas da foto);
     o.cor e o.foto: cor (id) e foto (índice) em que a pessoa deixou o cartão. Trocar sem redesenhar: A.cardVer. */
  A.card = function (p, o) {
    o = o || {};
    var vp = A.fotoPose(p);
    /* com pose: o cartão abre na cor da foto de pose (ela mostra a peça nessa cor) */
    var cor = A.corCard(p, o.cor || (vp && vp.cor && A.estoqueCor(p, vp.cor) > 0 ? vp.cor.id : null)), total = Math.max(0, o.estoque | 0), n = cor ? A.estoqueCor(p, cor) : total, fora = total === 0, corFora = !fora && n === 0;
    var varias = A.cores(p).length > 1, fotos = A.fotosCard(p, cor), fi = fotos[o.foto] ? o.foto | 0 : 0, pf = { nome: p.nome, fotos: fotos };
    /* com pose, a foto de pose vem primeiro (as outras seguem nas setas); trocar de cor não troca o formato do cartão,
       mas a foto passa a ser a da cor escolhida */
    var pose = vp ? (A.retrato(vp.foto) ? "lado" : "cima") : "";
    if (vp && (!vp.cor || vp.cor === cor)) { fotos = [vp.foto].concat(fotos.filter(function (f) { return f.url !== vp.foto.url; })); fi = fotos[o.foto] ? o.foto | 0 : 0; pf = { nome: p.nome, fotos: fotos }; }
    var href = o.previa ? null : "produto.html?id=" + encodeURIComponent(p.id) + (cor ? "&amp;cor=" + encodeURIComponent(cor.id) : "");
    var link = function (txt, attrs) { return href ? '<a href="' + href + '"' + (attrs || "") + ">" + txt + "</a>" : txt; };
    var aviso = corFora ? "Esta cor esgotou." : !fora && n <= A.ACABANDO ? (n === 1 ? "Última unidade" : "Últimas " + n + " unidades") : "";
    /* se alguma cor tem aviso, a linha dele fica reservada em todas: trocar de cor não muda a altura do cartão */
    var reserva = varias && !fora && A.cores(p).some(function (c) { return A.estoqueCor(p, c) <= A.ACABANDO; });
    var zap = o.wa && o.wa(corFora ? cor : null);
    return '<li class="card' + (pose ? " card--pose card--pose-" + pose : "") + (fora ? " card--out" : "") + (varias ? " card--cores" : "") + (fotos.length > 1 ? " card--fotos" : "") + '"' +
        (href ? ' data-card="' + A.esc(p.id) + '"' + (cor ? ' data-card-cor-atual="' + A.esc(cor.id) + '"' : "") : "") + ">" +
      '<div class="card__media">' + (href ? '<a href="' + href + '" tabindex="-1" aria-hidden="true">' + A.img(pf, fi, "(min-width: 900px) 24vw, 50vw") + "</a>" : A.img(pf, fi, "320px")) +
        (A.promo(p) ? '<span class="promo-tag">Promoção</span>' : "") +
        (fora ? '<span class="stock-tag">Esgotado</span>' : "") +
        /* PROVISÓRIO (a confirmar com a Nami): versão curta do aviso da página do produto */
        (varias ? '<span class="card__outra" data-card-outra' + (A.foto(cor, 0) || !fotos.length ? " hidden" : "") + ">Foto de outra cor</span>" : "") +
        (fotos.length > 1 || (href && varias) ? '<div class="card__nav" data-card-nav>' + cardNav(p, fi, fotos.length) + "</div>" : "") +
      "</div>" +
      '<div class="card__body">' +
        '<p class="card__meta">' + meta(p) + "</p>" +
        '<h3 class="card__name">' + link(A.esc(p.nome)) + "</h3>" +
        corBolinhas(p, cor, href) +
        A.preco(p, "card") + /* o preço vem depois da foto, do nome e das cores, discreto */
        (aviso || reserva ? '<p class="stock-few"' + (reserva ? ' data-card-aviso aria-live="polite"' : "") + ">" + aviso + "</p>" : "") +
      "</div>" +
      '<div class="card__actions">' +
        (fora || corFora
          ? '<button class="btn" type="button" disabled aria-disabled="true">Esgotado</button>' +
            (zap ? '<a class="link link--quiet" href="' + zap + '" target="_blank" rel="noopener">Avise-me pelo WhatsApp</a>' : '<span class="link link--quiet">Avise-me pelo WhatsApp</span>')
          : A.botaoAdd("btn", href ? ' data-add="' + A.esc(p.id + (cor ? "~" + cor.id : "")) + '"' : ' tabindex="-1"') +
            (href ? '<a class="link link--quiet" href="' + href + '">Ver detalhes</a>' : '<span class="link link--quiet">Ver detalhes</span>')) +
      "</div>" +
    "</li>";
  };
  /* Leva um cartão já desenhado (li) para a cor e a foto de "o" (os mesmos dados do A.card). O li, a caixa da foto, a <img>
     e as bolinhas continuam os mesmos elementos: o foco não se perde e animação em andamento não é cortada. */
  A.cardVer = function (li, p, o) {
    var t = document.createElement("template"); /* inerte: nada daqui baixa imagem */
    t.innerHTML = A.card(p, o);
    var novo = t.content.firstElementChild, de = function (s) { return li.querySelector(s); }, para = function (s) { return novo.querySelector(s); };
    var x = de(".card__media img, .card__media .ph-img"), y = para(".card__media img, .card__media .ph-img");
    if (x.tagName === "IMG" && y.tagName === "IMG") {
      x.loading = "eager";
      if (x.getAttribute("src") !== y.getAttribute("src")) x.setAttribute("src", y.getAttribute("src"));
      x.alt = y.alt;
    } else x.outerHTML = y.outerHTML;
    li.classList.toggle("card--fotos", novo.classList.contains("card--fotos"));
    var nav = de("[data-card-nav]"), nn = para("[data-card-nav]");
    if (nav && nav.children.length === nn.children.length) { if (nn.children.length) de("[data-card-conta]").textContent = para("[data-card-conta]").textContent; }
    else if (nav) nav.innerHTML = nn.innerHTML;
    var cor = novo.getAttribute("data-card-cor-atual");
    if (cor === li.getAttribute("data-card-cor-atual")) return; /* só passou a foto */
    li.setAttribute("data-card-cor-atual", cor);
    [".card__media > a", ".card__name a", ".card__mais"].forEach(function (s) { if (de(s)) de(s).setAttribute("href", para(s).getAttribute("href")); });
    li.querySelectorAll("[data-card-cor]").forEach(function (c) {
      var on = c.getAttribute("data-card-cor") === cor;
      c.setAttribute("aria-pressed", on ? "true" : "false"); c.classList.toggle("is-on", on);
    });
    de("[data-card-cor-nome]").textContent = para("[data-card-cor-nome]").textContent;
    de("[data-card-outra]").hidden = para("[data-card-outra]").hidden;
    if (de("[data-card-aviso]")) de("[data-card-aviso]").textContent = para("[data-card-aviso]").textContent;
    de(".card__actions").innerHTML = para(".card__actions").innerHTML;
  };
  /* deslizar a foto para os lados (toque) passa uma foto por gesto: passar(caixa, 1 ou -1). Para cima e para baixo a página
     rola (touch-action: pan-y no aero.css), e o navegador cancela o gesto daqui. sel = a caixa da foto */
  A.deslizar = function (sel, passar) {
    var g = null, passou = 0;
    document.addEventListener("pointerdown", function (e) {
      g = null; passou = 0; /* o deslize não gera clique: sem zerar aqui, ele engoliria o próximo toque */
      if (e.pointerType === "mouse" || !e.isPrimary || !e.target.closest || e.target.closest("button")) return;
      var m = e.target.closest(sel);
      if (m) g = { m: m, id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    document.addEventListener("pointermove", function (e) {
      if (!g || e.pointerId !== g.id) return;
      var dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (Math.abs(dx) < 30 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      var m = g.m; g = null; passou = Date.now();
      if (m.isConnected) passar(m, dx < 0 ? 1 : -1);
    });
    ["pointerup", "pointercancel"].forEach(function (t) {
      document.addEventListener(t, function () { g = null; if (passou) passou = Date.now(); });
    });
    /* o clique que sobra do gesto não abre o produto */
    document.addEventListener("click", function (e) {
      var foi = passou && Date.now() - passou < 350; passou = 0;
      if (foi && e.target.closest && e.target.closest(".card__media")) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  };
  /* Galeria da página do produto: foto grande com setas (2 fotos ou mais) e miniaturas. cur = foto aberta.
     Na loja, a própria foto é o botão de ampliar (AMPLIA). A prévia do painel manda "extra" e fica sem isso. */
  var AMPLIA = ' data-pdp-zoom role="button" tabindex="0" aria-label="Ampliar foto"';
  A.galeria = function (p, cur, extra) {
    var l = (p.fotos || []).filter(function (f) { return f && f.url; }), varias = l.length > 1;
    cur = Math.max(0, Math.min(cur || 0, l.length - 1));
    var thumbs = varias ? l.map(function (f, i) {
      return '<button type="button" class="pdp__thumb" data-photo="' + i + '" aria-label="Foto ' + (i + 1) + " de " + l.length + '" aria-pressed="' + (i === cur) + '">' + A.img(p, i, "96px") + "</button>";
    }).join("") : "";
    return '<div class="pdp__gallery' + (varias ? "" : " pdp__gallery--uma") + '">' +
      '<div class="pdp__main' + formato(l[cur]) + '>' + A.img(p, cur, "(min-width: 900px) 50vw, 100vw", extra || 'fetchpriority="high"' + AMPLIA) +
        (varias ? '<button class="icon-btn pdp__arrow pdp__arrow--prev" type="button" data-photo-step="-1" aria-label="Foto anterior"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>' +
          '<button class="icon-btn pdp__arrow pdp__arrow--next" type="button" data-photo-step="1" aria-label="Próxima foto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>' +
          '<p class="pdp__count" aria-hidden="true" data-photo-count>' + (cur + 1) + " / " + l.length + "</p>" : "") +
      "</div>" +
      (varias ? '<div class="pdp__thumbs">' + thumbs + "</div>" : "") +
    "</div>";
  };
  /* caixa da foto grande: deitada (padrão) ou no formato da foto de pose */
  function formato(f) { return A.retrato(f) ? ' pdp__main--retrato" style="--foto-pose: ' + f.w + " / " + f.h + '"' : '"'; }
  /* Troca a foto aberta da galeria já desenhada em box (setas, miniaturas e contador) */
  A.galeriaVer = function (box, p, i) {
    var n = (p.fotos || []).length;
    if (!n) return 0;
    i = (i + n) % n;
    var main = box.querySelector(".pdp__main img, .pdp__main .ph-img");
    if (main) {
      var foco = main === document.activeElement;
      main.outerHTML = A.img(p, i, "(min-width: 900px) 50vw, 100vw", 'loading="eager"' + (main.hasAttribute("data-pdp-zoom") ? AMPLIA : ""));
      if (foco) box.querySelector(".pdp__main img").focus({ preventScroll: true });
    }
    /* caixa da foto grande no formato da foto: deitada (padrão) ou em pé (foto de pose) */
    var caixa = box.querySelector(".pdp__main"), f = p.fotos[i];
    if (caixa) {
      caixa.classList.toggle("pdp__main--retrato", A.retrato(f));
      if (A.retrato(f)) caixa.style.setProperty("--foto-pose", f.w + " / " + f.h); else caixa.style.removeProperty("--foto-pose");
    }
    box.querySelectorAll("[data-photo]").forEach(function (x) { x.setAttribute("aria-pressed", +x.getAttribute("data-photo") === i ? "true" : "false"); });
    var c = box.querySelector("[data-photo-count]"); if (c) c.textContent = (i + 1) + " / " + n;
    return i;
  };
  /* Cabeça da página do produto: marca, nome e bloco de preço */
  A.pdpCabeca = function (p, fora, tag) {
    var esg = fora ? ' <span class="stock-tag stock-tag--inline">Esgotado</span>' : "";
    return '<p class="card__meta">' + meta(p) + "</p>" +
      "<" + (tag || "h1") + ' class="pdp__title">' + A.esc(p.nome) + "</" + (tag || "h1") + ">" +
      A.preco(p, "pdp", esg);
  };

  A.icons = {
    wa: '<svg class="ico ico-wa" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.08-.3-.15-1.26-.47-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.18-1.42-.08-.12-.27-.2-.57-.34m-5.42 7.4h-.01a9.87 9.87 0 0 1-5.03-1.37l-.36-.22-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.17-3.48-8.41Z"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M5 12h14"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>'
  };

  /* Cabeçalho: borda ao rolar; menu do celular */
  function header() {
    var h = document.querySelector(".site-header");
    if (h) {
      var on = function () { h.classList.toggle("is-scrolled", window.scrollY > 8); };
      on();
      window.addEventListener("scroll", on, { passive: true });
    }
    var btn = document.querySelector(".menu-btn");
    var nav = document.getElementById("mobile-nav");
    if (!btn || !nav) return;
    var set = function (open) {
      nav.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
      btn.innerHTML = open ? A.icons.close : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 8h16M4 16h16"/></svg>';
    };
    btn.addEventListener("click", function () { set(nav.hidden); });
    nav.addEventListener("click", function (e) { if (e.target.closest("a")) set(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !nav.hidden) { set(false); btn.focus(); } });
  }

  /* "Voltar" do celular fecha a tela de cima em vez de sair da página. Só onde é ligado, com A.voltarLigar() (o painel).
     Cada tela aberta (janela ou edição de produto) tem um passo no histórico; a que fecha por um botão devolve o dela.
     o = { aberta(): ainda está na tela?, voltar(): fecha como o botão dela (pode perguntar antes e continuar aberta) } */
  var ligado = false, telas = [], passos = 0, indo = false, espera = 0;
  A.voltarLigar = function () {
    ligado = true;
    /* página recarregada com uma tela aberta: a tela não volta, então os passos dela saem */
    var n = history.state && history.state.aeroTela;
    if (n) { indo = true; history.go(-n); }
  };
  A.acertarVoltar = function () {
    if (!ligado) return;
    telas = telas.filter(function (t) { return t.aberta(); });
    if (indo || espera) return; /* o acerto em andamento termina primeiro e chama de novo */
    try { while (passos < telas.length) { history.pushState({ aeroTela: passos + 1 }, ""); passos++; } } catch (e) { return; /* file:// antigo */ }
    /* espera um instante: fechar uma e abrir outra em seguida não mexe no histórico */
    if (passos > telas.length) espera = setTimeout(function () {
      espera = 0; telas = telas.filter(function (t) { return t.aberta(); });
      var sobra = passos - telas.length;
      if (sobra > 0) { indo = true; passos = telas.length; history.go(-sobra); } else A.acertarVoltar();
    }, 0);
  };
  A.telaNova = function (o) { telas.push(o); A.acertarVoltar(); };
  window.addEventListener("popstate", function (e) {
    if (!ligado) return;
    if (indo) { indo = false; A.acertarVoltar(); return; }
    passos = (e.state && e.state.aeroTela) || 0;
    telas = telas.filter(function (t) { return t.aberta(); });
    if (telas.length > passos) telas[telas.length - 1].voltar();
    A.acertarVoltar(); /* se ela continuou aberta, ou abriu uma pergunta, repõe o passo */
  });

  /* Janela modal acessível. volta (opcional): função que diz quem recebe o foco ao fechar, quando quem abriu pode ser redesenhado */
  var lastFocus = null;
  A.openModal = function (el, volta) {
    lastFocus = volta || document.activeElement;
    var ja = !el.hidden;
    el.hidden = false;
    document.body.classList.add("is-locked");
    if (ligado && !ja) A.telaNova({ aberta: function () { return !el.hidden; }, voltar: function () { el.querySelector(".btn[data-confirm-no], [data-close]").click(); } });
    var f = el.querySelector("[autofocus], input, button, a[href]");
    if (f) setTimeout(function () { f.focus(); }, 30);
  };
  A.closeModal = function (el) {
    el.hidden = true;
    if (!document.querySelector(".modal:not([hidden]), .drawer:not([hidden])")) document.body.classList.remove("is-locked");
    var f = typeof lastFocus === "function" ? lastFocus() : lastFocus;
    if (f && f.focus) f.focus();
    A.acertarVoltar();
  };
  function trap(e) {
    var open = document.querySelector(".modal:not([hidden]), .drawer:not([hidden])");
    if (!open) return;
    if (e.key === "Escape") { A.closeModal(open); return; }
    if (e.key !== "Tab") return;
    /* só o que aparece: o rodapé do carrinho vazio fica escondido e o último botão dele deixava o Tab sair da janela */
    var items = Array.prototype.filter.call(open.querySelectorAll('a[href], button:not([disabled]):not([hidden]), input:not([disabled]), select, [tabindex="0"]'), function (x) { return x.getClientRects().length; });
    if (!items.length) return;
    var first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener("keydown", trap);
  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-close]");
    if (c) A.closeModal(c.closest(".modal, .drawer"));
  });

  /* Foto ampliada (só quando o produto tem foto). Com 2 fotos ou mais: setas, contador e ← → do teclado.
     o.aoVer(i): a foto em que a janela está (a galeria acompanha); o.volta(): quem recebe o foco ao fechar.
     Contrato com o js/fx: a foto é sempre "#photo-modal .modal__img > img", trocada dentro do mesmo .modal__img;
     as setas são [data-zoom-step]. */
  var Z = null;
  function zoomVer(i) {
    var m = Z.m, n = Z.p.fotos.length, f, c = m.querySelector("[data-zoom-count]");
    Z.i = i = (i + n) % n; f = Z.p.fotos[i];
    var md = medidas(f);   /* foto de pose (em pé) abre no formato dela */
    m.querySelector(".modal__img").innerHTML = '<img src="' + A.esc(f.url) + '" width="' + md[0] + '" height="' + md[1] + '" alt="' + A.esc(f.alt || Z.p.nome) + '">';
    c.innerHTML = '<span aria-hidden="true">' + (i + 1) + " / " + n + '</span><span class="sr-only">Foto ' + (i + 1) + " de " + n + "</span>";
  }
  function zoomPasso(d) { zoomVer(Z.i + d); if (Z.o.aoVer) Z.o.aoVer(Z.i); }
  A.zoom = function (p, idx, o) {
    var m = document.getElementById("photo-modal");
    if (!m || !A.foto(p, idx)) return;
    Z = { m: m, p: p, i: 0, o: o || {} };
    m.querySelectorAll("[data-zoom-step], [data-zoom-count]").forEach(function (x) { x.hidden = p.fotos.length < 2; });
    m.querySelector(".modal__panel").setAttribute("aria-label", p.nome + ", foto ampliada");
    zoomVer(idx || 0);
    A.openModal(m, Z.o.volta);
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest("#photo-modal [data-zoom-step]");
    if (b && Z) zoomPasso(+b.getAttribute("data-zoom-step"));
  });
  document.addEventListener("keydown", function (e) {
    if (!Z || Z.m.hidden || Z.p.fotos.length < 2 || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault(); zoomPasso(e.key === "ArrowRight" ? 1 : -1);
  });

  /* Máscaras e validação */
  A.digits = function (s) { return String(s || "").replace(/\D/g, ""); };
  A.maskPhone = function (v) {
    var d = A.digits(v).slice(0, 11);
    if (d.length <= 2) return d.length ? "(" + d : "";
    if (d.length <= 6) return "(" + d.slice(0, 2) + ") " + d.slice(2);
    if (d.length <= 10) return "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6);
    return "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7);
  };
  A.maskDate = function (v) {
    var d = A.digits(v).slice(0, 8);
    if (d.length > 4) return d.slice(0, 2) + "/" + d.slice(2, 4) + "/" + d.slice(4);
    if (d.length > 2) return d.slice(0, 2) + "/" + d.slice(2);
    return d;
  };
  A.maskCep = function (v) {
    var d = A.digits(v).slice(0, 8);
    return d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d;
  };
  A.validPhone = function (v) {
    var d = A.digits(v);
    return (d.length === 10 || d.length === 11) && d[0] !== "0";
  };
  A.validDate = function (v) {
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v || "");
    if (!m) return false;
    var dd = +m[1], mm = +m[2], yy = +m[3];
    var dt = new Date(yy, mm - 1, dd);
    var now = new Date();
    return dt.getFullYear() === yy && dt.getMonth() === mm - 1 && dt.getDate() === dd && yy > 1900 && dt < now;
  };
  /* Cartão: só números, grupos de 4, até 19 dígitos */
  A.maskCard = function (v) {
    return A.digits(v).slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 ");
  };
  /* Validade MM/AA: barra automática, mês de 01 a 12 */
  A.maskExp = function (v, apagando) {
    var d = A.digits(v);
    if (d.length && d[0] > "1") d = "0" + d;            /* "4" vira "04" */
    if (d.length >= 2) {
      var mm = +d.slice(0, 2);
      if (mm < 1 || mm > 12) d = d.slice(0, 1) + d.slice(2); /* "13" ou "00": o 2º dígito não entra */
    }
    d = d.slice(0, 4);
    if (d.length > 2) return d.slice(0, 2) + "/" + d.slice(2);
    if (d.length === 2 && !apagando) return d + "/";
    return d;
  };
  A.maskCvv = function (v) { return A.digits(v).slice(0, 4); };
  A.validCard = function (v) { var n = A.digits(v).length; return n >= 13 && n <= 19; };
  A.validExp = function (v) {
    var m = /^(\d{2})\/(\d{2})$/.exec(v || "");
    if (!m || +m[1] < 1 || +m[1] > 12) return false;
    var now = new Date(), yy = 2000 + +m[2];
    return yy > now.getFullYear() || (yy === now.getFullYear() && +m[1] >= now.getMonth() + 1);
  };
  A.validCvv = function (v) { var n = A.digits(v).length; return n === 3 || n === 4; };
  /* CPF: 000.000.000-00, com os dígitos verificadores */
  A.maskCpf = function (v) {
    var d = A.digits(v).slice(0, 11);
    if (d.length > 9) return d.slice(0, 3) + "." + d.slice(3, 6) + "." + d.slice(6, 9) + "-" + d.slice(9);
    if (d.length > 6) return d.slice(0, 3) + "." + d.slice(3, 6) + "." + d.slice(6);
    if (d.length > 3) return d.slice(0, 3) + "." + d.slice(3);
    return d;
  };
  A.validCpf = function (v) {
    var d = A.digits(v);
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    for (var t = 9; t < 11; t++) {
      var s = 0;
      for (var i = 0; i < t; i++) s += +d[i] * (t + 1 - i);
      if (((s * 10) % 11) % 10 !== +d[t]) return false;
    }
    return true;
  };

  /* Aplica a máscara mantendo o cursor no mesmo dígito (para editar ou apagar no meio) */
  A.bindMasks = function (root) {
    root.querySelectorAll("[data-mask]").forEach(function (i) {
      var kind = i.getAttribute("data-mask");
      var fn = { phone: A.maskPhone, date: A.maskDate, cep: A.maskCep, card: A.maskCard, exp: A.maskExp, cvv: A.maskCvv, cpf: A.maskCpf }[kind];
      if (!fn) return;
      i.addEventListener("input", function (e) {
        var apagando = e && e.inputType && e.inputType.indexOf("delete") === 0;
        var pos = i.selectionStart == null ? i.value.length : i.selectionStart;
        var antes = A.digits(i.value.slice(0, pos)).length;
        var noFim = pos >= i.value.length;
        var novo = fn(i.value, apagando);
        if (novo === i.value) return;
        i.value = novo;
        if (noFim || document.activeElement !== i) return;
        var c = 0, k = 0;
        while (k < novo.length && c < antes) { if (/\d/.test(novo[k])) c++; k++; }
        try { i.setSelectionRange(k, k); } catch (err) { /* campo sem seleção */ }
      });
    });
  };
  /* Marca um campo como inválido (ou limpa) */
  A.mark = function (input, bad) {
    var f = input.closest(".field, .check-wrap");
    if (f) f.classList.toggle("is-invalid", !!bad);
    input.setAttribute("aria-invalid", bad ? "true" : "false");
    return !bad;
  };

  /* Mapa: o iframe do Google só entra no clique (peso e privacidade) */
  function map() {
    document.querySelectorAll("[data-map-load]").forEach(function (b) {
      b.addEventListener("click", function () {
        var box = b.closest(".map");
        var q = encodeURIComponent("Aero Ótica Galeria One Vila Rosa Goiânia");
        box.innerHTML = '<iframe title="Mapa da Aero Ótica" src="https://www.google.com/maps?q=' + q + '&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>';
      });
    });
  }

  /* Ano no rodapé */
  function year() {
    document.querySelectorAll("[data-year]").forEach(function (e) { e.textContent = new Date().getFullYear(); });
  }

  /* Pedido pago (FARLO-108): a mesma confirmação no checkout (Pix) e na pedido.html (volta do Asaas).
     Preenche [data-ok-sub], [data-ok-cartao], [data-ok-list] e [data-ok-wa] dentro de el. */
  function okMoney(c) { return window.AeroAPI ? window.AeroAPI.centavos(c || 0) : String(c); }
  function okData(iso) { var p = String(iso || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : ""; }
  function okFrete(v) { return v === null || v === undefined ? "A combinar" : v === 0 ? "Grátis" : okMoney(v); }
  /* Mensagem para o WhatsApp da Daniella (textos-entrega 2.5): sem CPF, e-mail, senha nem cartão; linha sem dado sai */
  A.pedidoMsg = function (o) {
    var e = o.entrega || {}, pg = o.pagamento || {};
    return "Olá, Aero Ótica! Acabei de pagar um pedido pelo site.\n\n" +
      "Pedido nº " + o.numero + "\n\n" +
      "Itens:\n" + o.itens.map(function (i) { return "• " + i.quantidade + "x " + A.nomeItem(i) + " — " + okMoney(i.quantidade * i.precoUnit); }).join("\n") + "\n\n" +
      "Subtotal: " + okMoney(o.subtotal) + "\n" +
      "Frete: " + (o.frete === null ? "a combinar" : o.frete === 0 ? "Grátis" : okMoney(o.frete)) + "\n" +
      "Total: " + okMoney(o.total) + "\n" +
      "Pagamento: " + (pg.metodo === "cartao" ? "Cartão em " + (pg.parcelas || 1) + "x" : "Pix") + "\n\n" +
      "Entrega:\n" + e.rua + ", " + e.numero + (e.complemento ? " " + e.complemento : "") + "\n" +
      e.bairro + ", " + e.cidade + " - " + e.uf + ", CEP " + A.maskCep(e.cep || "") + "\n\n" +
      "Meus dados:\n" +
      "• Nome: " + o.cliente.nome + "\n" +
      "• Telefone: " + A.maskPhone(o.cliente.telefone || "");
  };
  A.pedidoOk = function (el, o) {
    var e = o.entrega || {}, pg = o.pagamento || {};
    var row = function (k, v) { return "<dt>" + k + "</dt><dd>" + v + "</dd>"; };
    el.querySelector("[data-ok-sub]").textContent = "Recebemos o pagamento do pedido nº " + o.numero + ". Para a gente combinar os detalhes, envie o pedido para o WhatsApp da loja.";
    var cartao = el.querySelector("[data-ok-cartao]");
    cartao.hidden = pg.metodo !== "cartao";
    cartao.textContent = "Pagamento aprovado no cartão em " + (pg.parcelas || 1) + "x.";
    el.querySelector("[data-ok-list]").innerHTML =
      row("Itens", o.itens.map(function (i) { return i.quantidade + "x " + A.esc(A.nomeItem(i)); }).join("<br>")) +
      row("Entrega para", A.esc(e.rua + ", " + e.numero + (e.complemento ? " " + e.complemento : "")) + "<br>" + A.esc(e.bairro + ", " + e.cidade + " - " + e.uf) + ', <span style="white-space:nowrap">CEP ' + A.esc(A.maskCep(e.cep || "")) + "</span>") +
      row("Telefone", A.esc(A.maskPhone(o.cliente.telefone || ""))) +
      row("Frete", o.frete === null ? "Frete a combinar pelo WhatsApp" : okFrete(o.frete)) +
      /* PROVISÓRIO: previsão pelo prazo da loja */
      (e.prazo ? row("Previsão de entrega", okData(e.prazo)) : "") +
      row("Forma de pagamento", pg.metodo === "cartao" ? "Cartão de crédito em " + (pg.parcelas || 1) + "x" : "Pix") +
      row("Total", okMoney(o.total) + (o.frete === null ? " + frete" : ""));
    el.querySelector("[data-ok-wa]").href = A.wa(A.pedidoMsg(o));
  };

  A.ready = function (fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  };
  A.ready(function () { header(); map(); year(); });
})();

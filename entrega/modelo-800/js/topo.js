/* Topo da página inicial: fila de fotos que troca sozinha (visual em css/topo.css).
   O tempo de cada foto é a animação da linha embaixo dela: quando a linha enche, passa para a próxima.
   Com o mouse em cima, continua trocando (a seta da esquerda volta para a foto anterior).
   Para com o foco do teclado, fora da tela e no botão de pausar.
   Com "reduzir movimento" ligado no aparelho, não troca sozinha. */
(function () {
  "use strict";
  var fila = document.querySelector("[data-fila]");
  if (!fila) return;
  var lista = fila.querySelector(".fila__fotos");
  var fotos = [].slice.call(lista.children), linhas = [].slice.call(fila.querySelectorAll(".fila__ir"));
  var pausa = fila.querySelector(".fila__pausa"), n = fotos.length, atual = 0;
  var motivos = { foco: false, fora: false };

  function ir(i) {
    atual = (i + n) % n;
    fotos.forEach(function (f, k) {
      f.setAttribute("data-pos", (k - atual + n) % n);
      f.setAttribute("aria-hidden", k === atual ? "false" : "true");
    });
    linhas.forEach(function (l, k) { l.setAttribute("aria-current", k === atual ? "true" : "false"); });
  }
  function parar(motivo, sim) {
    motivos[motivo] = sim;
    fila.classList.toggle("is-parada", motivos.foco || motivos.fora);
  }

  linhas.forEach(function (l, k) { l.addEventListener("click", function () { ir(k); }); });
  fila.addEventListener("animationend", function (e) { if (e.animationName === "fila-tempo") ir(atual + 1); });
  pausa.addEventListener("click", function () {
    var pausado = pausa.getAttribute("aria-pressed") !== "true";
    pausa.setAttribute("aria-pressed", pausado);
    fila.classList.toggle("is-auto", !pausado);
  });

  /* setas: voltam ou avançam uma foto; o tempo da foto recomeça do zero */
  fila.querySelector("[data-fila-volta]").addEventListener("click", function () { ir(atual - 1); });
  fila.querySelector("[data-fila-vai]").addEventListener("click", function () { ir(atual + 1); });
  fila.addEventListener("focusin", function (e) { if (e.target.matches(":focus-visible")) parar("foco", true); });
  fila.addEventListener("focusout", function () { parar("foco", false); });
  if (window.IntersectionObserver) new IntersectionObserver(function (es) { parar("fora", !es[es.length - 1].isIntersecting); }).observe(fila);

  /* arrastar para o lado troca a foto; tocar numa foto de trás traz ela para a frente */
  var x0 = null, arrastou = false;
  lista.addEventListener("pointerdown", function (e) { x0 = e.clientX; arrastou = false; });
  lista.addEventListener("pointercancel", function () { x0 = null; });
  lista.addEventListener("pointerup", function (e) {
    if (x0 === null) return;
    var dx = e.clientX - x0, f = e.target.closest(".fila__foto");
    x0 = null;
    arrastou = Math.abs(dx) > 40;
    if (arrastou) ir(atual + (dx < 0 ? 1 : -1));
    else if (f && f.getAttribute("data-pos") !== "0") ir(fotos.indexOf(f));
  });

  /* arrastou começando em cima do botão: é troca de foto, não clique */
  lista.addEventListener("click", function (e) { if (arrastou) { e.preventDefault(); e.stopPropagation(); arrastou = false; } }, true);

  /* botão de cada foto: produto e texto vêm do painel (aba Página inicial). Sem produto, ou sem resposta, leva para a vitrine. */
  function pronta() { fila.classList.add("is-pronta"); }
  var API = window.AeroAPI;
  if (!API || !API.loja.topo) pronta();
  else API.loja.topo().then(function (r) {
    r.fotos.forEach(function (f) {
      var li = fila.querySelector('[data-foto="' + f.foto + '"]'), b = li && li.querySelector("[data-fila-btn]");
      if (!b) return;
      var im = li.querySelector("img");
      if (f.imagem && im && im.getAttribute("src") !== f.imagem.url) { im.srcset = f.imagem.url480 + " 480w, " + f.imagem.url + " 900w"; im.src = f.imagem.url; }
      b.hidden = !f.ativo;
      b.firstElementChild.textContent = f.texto;
      if (!f.produto) return;
      b.href = "produto.html?id=" + encodeURIComponent(f.produto.id) + (f.produto.cor ? "&cor=" + encodeURIComponent(f.produto.cor) : "");
      b.setAttribute("aria-label", f.texto + ": " + f.produto.nome);
    });
  }).then(pronta, pronta);

  fila.classList.add("is-on", "is-auto");
})();

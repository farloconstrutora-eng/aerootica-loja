/* Aero Ótica — modelo 3D da a001 no topo da loja, acompanhando o mouse (FARLO-189, teste).
   Script comum (sem módulo). Expõe window.FXModelo3D e liga sozinho no palco do topo: .hero [data-fx="giro"].

   O giro por imagens (giro.js) continua sendo a base e o fallback. O 3D só entra por cima dele quando:
   - a página está em http(s) (por file:// o navegador não carrega módulo nem o .glb: fica o giro);
   - há WebGL e import() de módulo;
   - "reduzir movimento" está desligado;
   - o palco chegou perto da tela (só então baixa o three.js, o decoder Draco e o .glb).
   Enquanto carrega, se der erro ou se o celular não aguentar (quadros lentos), fica o giro de imagens.

   Arquivos (todos locais, sem CDN): js/fx/modelo3d-cena.js (a cena, módulo),
   js/fx/vendor/three/ (three.js r170 + addons + decoder Draco) e ../assets/3d/a001/a001.glb.
   O import map do "three" fica no index.html.

   Para desligar: tire a linha <script src="js/fx/modelo3d.js"> do index.html. Para forçar o 3D mesmo com
   quadros lentos (teste em máquina sem GPU): ?fx3d=forcar na URL. */
(function () {
  "use strict";

  var eu = document.currentScript;
  var BASE = eu ? eu.src.replace(/[^\/]*$/, "") : "js/fx/";
  var GLB = new URL("../../../assets/3d/a001/a001.glb", BASE).href;
  var DRACO = new URL("vendor/three/addons/libs/draco/gltf/", BASE).href;
  var CENA = new URL("modelo3d-cena.js", BASE).href;

  var mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function calmo() { return !!(mq && mq.matches); }
  function temMouse() { return !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches); }
  function forcar() { return /[?&]fx3d=forcar\b/.test(location.search); }

  function temWebGL() {
    try {
      var c = document.createElement("canvas");
      return !!(window.WebGL2RenderingContext && c.getContext("webgl2")) || !!c.getContext("webgl");
    } catch (e) { return false; }
  }
  function pode() {
    if (!/^https?:$/.test(location.protocol)) return false;
    if (calmo()) return false;
    if (!window.IntersectionObserver || !window.Promise || !window.URL) return false;
    if (!(HTMLScriptElement.supports && HTMLScriptElement.supports("importmap"))) return false;
    return temWebGL();
  }

  function criar(el) {
    var cena = null, morto = false;
    el.setAttribute("data-fx3d", "carregando");
    function falhou(motivo) {
      if (morto) return;
      morto = true;
      el.classList.remove("fx-3d-on");
      el.setAttribute("data-fx3d", "fallback:" + motivo);
      if (cena) { try { cena.destruir(); } catch (e) { /* nada */ } cena = null; }
    }
    import(CENA).then(function (m) {
      if (morto) return null;
      return m.montar(el, {
        glb: GLB, draco: DRACO, alvo: el.closest(".hero") || el,
        quadro: { w: 2200, h: 1024 }, /* renders do giro: a câmera do 3D enquadra igual (contain) */
        mouse: temMouse(), forcar: forcar(),
        aoFalhar: falhou
      });
    }).then(function (c) {
      if (!c) return;
      if (morto) { c.destruir(); return; }
      cena = c;
      el.classList.add("fx-3d-on");
      el.setAttribute("data-fx3d", "on");
    }).catch(function () { falhou("erro"); });

    /* se a pessoa ligar "reduzir movimento" com a página aberta, volta para o giro */
    if (mq && mq.addEventListener) mq.addEventListener("change", function () { if (calmo()) falhou("reduzir-movimento"); });

    return {
      destruir: function () { falhou("destruido"); },
      estado: function () { return el.getAttribute("data-fx3d"); },
      cena: function () { return cena; }
    };
  }

  function iniciar() {
    var el = document.querySelector('.hero [data-fx="giro"]');
    if (!el) return;
    if (!pode()) { el.setAttribute("data-fx3d", "fallback:sem-suporte"); return; }
    var io = new IntersectionObserver(function (es) {
      if (!es.some(function (e) { return e.isIntersecting; })) return;
      io.disconnect();
      window.FXModelo3D.topo = criar(el);
    }, { rootMargin: "200px" });
    io.observe(el);
  }

  window.FXModelo3D = { criar: criar, topo: null };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();

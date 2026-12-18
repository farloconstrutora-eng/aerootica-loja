/* PROVISÓRIO (pedido do Alexandre, 18/12/2026): botão "Preencher dados de teste" para demonstrar a compra.
   Para remover: apague este arquivo e a linha <script src="js/demo-preencher.js"> em checkout.html e entrar.html. */
(function () {
  function cpf() {
    var n = []; for (var i = 0; i < 9; i++) n.push(Math.floor(Math.random() * 10));
    for (var t = 9; t < 11; t++) {
      var s = 0; for (var j = 0; j < t; j++) s += n[j] * (t + 1 - j);
      n.push((s * 10) % 11 % 10);
    }
    var c = n.join(""); return c.slice(0, 3) + "." + c.slice(3, 6) + "." + c.slice(6, 9) + "-" + c.slice(9);
  }
  var dados = {
    "r-nome": "Cliente Demonstração", "r-tel": "(62) 99999-0000", "r-nasc": "15/03/1990",
    "r-email": "demo+" + Date.now().toString(36) + "@exemplo.com", "r-senha": "demo1234", "r-senha2": "demo1234",
    "c-cep": "74230-010", "c-num": "100", "c-rua": "Rua T-30", "c-comp": "Apto 101", "c-bairro": "Setor Bueno",
    "c-cidade": "Goiânia", "c-uf": "GO", "c-cpf": cpf(),
  };
  function preencher() {
    Object.keys(dados).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || el.offsetParent === null) return; // só o que está na tela
      el.value = dados[id];
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    var lgpd = document.getElementById("r-lgpd");
    if (lgpd && lgpd.offsetParent !== null && !lgpd.checked) lgpd.click();
  }
  var b = document.createElement("button");
  b.type = "button";
  b.textContent = "Preencher dados de teste";
  b.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:9999;padding:10px 14px;border:2px dashed #c00;" +
    "background:#fff3f3;color:#c00;font:600 14px system-ui,sans-serif;border-radius:8px;cursor:pointer";
  b.addEventListener("click", preencher);
  document.body.appendChild(b);
})();

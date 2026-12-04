/* Aero Ótica — aba Clientes do painel: PONTO ÚNICO DE DADOS (demonstração).
 *
 * A tela (js/clientes.js) só conversa com estas 4 funções. Para ligar no servidor, a equipe do back-end
 * troca o miolo delas por chamadas à API (mesmos nomes, mesmas respostas) e a tela não muda.
 * Todas devolvem uma Promise; erro = Promise rejeitada (a tela mostra "Tentar de novo").
 *
 *   AERO.clientesAPI.listar()                          → Promise<Cliente[]>
 *   AERO.clientesAPI.obter(id)                         → Promise<Cliente>
 *   AERO.clientesAPI.salvarObservacoes(id, texto)      → Promise<Cliente>
 *   AERO.clientesAPI.salvarEtiquetas(id, etiquetas[])  → Promise<Cliente>
 *
 * Cliente = {
 *   id, nome, telefone, email, nascimento ("dd/mm/aaaa" ou ""), cadastro (ISO), aceitaNovidades (bool),
 *   regiaoGoiania (bool: endereço principal em Goiânia e região, mesma regra de CEP do frete grátis do checkout),
 *   cidade (do endereço principal),
 *   enderecos: [{ rotulo, rua, numero, complemento, bairro, cidade, cep }],
 *   pedidos: [{ id, data (ISO), itens: [{ nome, q, preco }], total, freteCalcular (bool), status ("pago" | "separado" | "enviado") }],
 *   etiquetas: [texto], observacoes: texto
 * }
 * Sem CPF e sem dados de cartão: não fazem parte do contrato (LGPD).
 *
 * Nesta DEMONSTRAÇÃO: os clientes vêm de data/clientes-exemplo.js; observações e etiquetas ficam no
 * localStorage deste navegador ("aero800-clientes-extra"); os pedidos que também estão nas abas Entregas e
 * Histórico (e o pedido feito agora na loja de demonstração) usam os dados de lá, para tudo bater.
 * Para ver os estados da tela: painel.html?clientes=vazio (nenhum cliente) e ?clientes=erro (falha ao carregar;
 * "Tentar de novo" funciona na segunda tentativa). */
(function () {
  "use strict";
  var A = (window.AERO = window.AERO || {});
  var KEY_EXTRA = "aero800-clientes-extra";
  var ESPERA = 450; /* ms: simula a resposta do servidor, para a tela mostrar "carregando" */
  var REGIAO = { de: 74000000, ate: 76799999 }; /* igual a FRETE_GRATIS de js/m800.js */
  var modo = (location.search.match(/[?&]clientes=(vazio|erro)/) || [])[1] || "";
  var falhas = 0;

  function digits(s) { return String(s || "").replace(/\D/g, ""); }
  function diasAtras(n, h) { var d = new Date(); d.setDate(d.getDate() - n); d.setHours(h == null ? 11 : h, 0, 0, 0); return d.toISOString(); }
  function lerExtra() { try { return JSON.parse(localStorage.getItem(KEY_EXTRA) || "{}") || {}; } catch (e) { return {}; } }
  function gravarExtra(m) { try { localStorage.setItem(KEY_EXTRA, JSON.stringify(m)); } catch (e) { /* sem armazenamento: vale até recarregar */ } }
  var memoria = {}; /* se o navegador não deixar gravar, guarda aqui até recarregar */

  function noRegiao(cep) { var n = +digits(cep); return n >= REGIAO.de && n <= REGIAO.ate; }
  function itemDe(par) {
    var p = A.produto ? A.produto(par[0]) : null;
    return { nome: p ? p.nome : par[0], q: par[1], preco: p ? p.preco : 0 };
  }
  function soma(itens) { return itens.reduce(function (s, i) { return s + i.q * i.preco; }, 0); }

  /* pedidos das abas Entregas e Histórico (js/painel.js), quando existirem */
  function pedidosDoPainel() { return A.painel && A.painel.pedidos ? A.painel.pedidos() : []; }

  function montar() {
    var extra = lerExtra();
    var vivos = {}, usados = {};
    pedidosDoPainel().forEach(function (o) { vivos[o.id] = o; });
    var lista = (window.AERO_CLIENTES_EXEMPLO || []).map(function (c) {
      var pedidos = c.pedidos.map(function (p) {
        var v = vivos[p[0]];
        if (v) {
          usados[v.id] = 1;
          return { id: v.id, data: v.data, itens: v.itens.map(function (i) { return { nome: i.nome, q: i.q, preco: i.preco }; }), total: v.total, freteCalcular: !!(v.freteCalcular || /calcular/i.test(v.frete || "")), status: v.status };
        }
        var itens = p[2].map(itemDe);
        return { id: p[0], data: diasAtras(p[1]), itens: itens, total: soma(itens), freteCalcular: false, status: p[3] || "enviado" };
      });
      var cadastro = c.cadastro != null ? diasAtras(c.cadastro, 9) : null;
      return {
        id: c.id, nome: c.nome, telefone: c.telefone, email: c.email || "", nascimento: c.nascimento || "",
        cadastro: cadastro, aceitaNovidades: !!c.aceitaNovidades,
        enderecos: c.enderecos.slice(), pedidos: pedidos,
        etiquetas: c.etiquetas.slice(), observacoes: c.observacoes || ""
      };
    });
    /* pedido feito agora na loja de demonstração: entra no cliente do mesmo telefone ou vira cliente novo */
    pedidosDoPainel().forEach(function (o) {
      if (usados[o.id]) return;
      var tel = digits(o.telefone);
      var c = lista.filter(function (x) { return digits(x.telefone) === tel; })[0];
      var ped = { id: o.id, data: o.data, itens: o.itens.map(function (i) { return { nome: i.nome, q: i.q, preco: i.preco }; }), total: o.total, freteCalcular: !!(o.freteCalcular || /calcular/i.test(o.frete || "")), status: o.status };
      if (!c) {
        c = { id: "n" + tel, nome: o.nome, telefone: o.telefone, email: "", nascimento: o.nascimento || "", cadastro: o.data,
          aceitaNovidades: !!o.mensagens, novoDaLoja: true,
          enderecos: [{ rotulo: "Entrega", rua: o.rua, numero: o.numero, complemento: o.complemento || "", bairro: o.bairro, cidade: o.cidade, cep: o.cep }],
          pedidos: [], etiquetas: [], observacoes: "" };
        lista.unshift(c);
      }
      c.pedidos.push(ped);
    });
    lista.forEach(function (c) {
      var x = extra[c.id] || memoria[c.id];
      if (x) { if (x.observacoes != null) c.observacoes = x.observacoes; if (x.etiquetas) c.etiquetas = x.etiquetas.slice(); }
      c.pedidos.sort(function (a, b) { return a.data < b.data ? 1 : -1; });
      if (!c.cadastro) c.cadastro = c.pedidos.length ? c.pedidos[c.pedidos.length - 1].data : diasAtras(0);
      var principal = c.enderecos[0] || {};
      c.cidade = principal.cidade || "";
      c.regiaoGoiania = noRegiao(principal.cep);
    });
    return lista;
  }

  function responder(fn) {
    return new Promise(function (ok, falha) {
      setTimeout(function () { try { ok(fn()); } catch (e) { falha(e); } }, ESPERA);
    });
  }
  function achar(id) {
    var c = montar().filter(function (x) { return x.id === id; })[0];
    if (!c) throw new Error("Cliente não encontrado");
    return c;
  }
  function guardar(id, campo, valor) {
    var m = lerExtra();
    m[id] = m[id] || {};
    m[id][campo] = valor;
    memoria[id] = m[id];
    gravarExtra(m);
  }

  A.clientesAPI = {
    listar: function () {
      return responder(function () {
        if (modo === "erro" && falhas++ === 0) throw new Error("Falha simulada ao carregar os clientes");
        return modo === "vazio" ? [] : montar();
      });
    },
    obter: function (id) { return responder(function () { return achar(id); }); },
    salvarObservacoes: function (id, texto) {
      return responder(function () { guardar(id, "observacoes", String(texto || "").slice(0, 1000)); return achar(id); });
    },
    salvarEtiquetas: function (id, etiquetas) {
      return responder(function () { guardar(id, "etiquetas", (etiquetas || []).slice(0, 8)); return achar(id); });
    }
  };
})();

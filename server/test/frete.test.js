import { test } from "node:test";
import assert from "node:assert/strict";
import { fretePara } from "../util.js";

const ENV = { MELHOR_ENVIO_TOKEN: "t", CEP_ORIGEM: "74230-010" };
function comFetch(resposta, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = async () => resposta;
  return fn().finally(() => { globalThis.fetch = orig; });
}

test("Goiânia: grátis, sem chamar a API", async () => {
  assert.deepEqual(await fretePara("74230010", ENV), { tipo: "local", valor: 0, prazoDias: 2, cidade: "Goiânia", uf: "GO", aviso: "Para a região do Senador Canedo, a entrega leva 1 dia ou mais." });
});

test("fora da região sem token: a combinar", async () => {
  assert.equal((await fretePara("01001000", {})).valor, null);
});

test("fora da região: o serviço mais barato, em centavos, com 1 dia de manuseio", () =>
  comFetch({ ok: true, json: async () => [
    { id: 2, name: "SEDEX", custom_price: "48.10", custom_delivery_time: 2 },
    { id: 1, name: "PAC", custom_price: "27.35", custom_delivery_time: 6 },
    { id: 3, name: "X", error: "indisponível" },
  ] }, async () => {
    const f = await fretePara("01001000", ENV);
    assert.equal(f.valor, 2735);
    assert.equal(f.prazoDias, 7);
    assert.equal(f.servico, "PAC");
  }));

test("API fora do ar: a combinar", () =>
  comFetch({ ok: false, status: 500 }, async () => assert.equal((await fretePara("01001000", ENV)).valor, null)));

test("grátis só em Goiânia e Aparecida de Goiânia, com o aviso da região do Senador Canedo", async () => {
  const go = await fretePara("74230010", ENV);
  assert.deepEqual([go.tipo, go.valor, go.cidade], ["local", 0, "Goiânia"]);
  assert.match(go.aviso, /Senador Canedo.*1 dia ou mais/);
  const ap = await fretePara("74905010", ENV);
  assert.deepEqual([ap.tipo, ap.valor, ap.cidade], ["local", 0, "Aparecida de Goiânia"]);
});

test("resto de Goiás (Anápolis, Trindade, cidade de Senador Canedo) não é grátis: vai para a cotação", () =>
  comFetch({ ok: true, json: async () => [{ id: 1, name: "PAC", custom_price: "19.50", custom_delivery_time: 3 }] }, async () => {
    for (const cep of ["75020000", "75380000", "75250000", "76800000"]) {
      const f = await fretePara(cep, ENV);
      assert.equal(f.tipo, "correio");
      assert.equal(f.valor, 1950);
    }
  }));

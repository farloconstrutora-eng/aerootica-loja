import { test } from "node:test";
import assert from "node:assert/strict";
import { fretePara } from "../util.js";

const ENV = { MELHOR_ENVIO_TOKEN: "t", CEP_ORIGEM: "74230-010" };
function comFetch(resposta, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = async () => resposta;
  return fn().finally(() => { globalThis.fetch = orig; });
}

test("Goiânia e região: grátis, sem chamar a API", async () => {
  assert.deepEqual(await fretePara("74230010", ENV), { tipo: "local", valor: 0, prazoDias: 2, cidade: "Goiânia", uf: "GO" });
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

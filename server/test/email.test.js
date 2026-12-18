import { test } from "node:test";
import assert from "node:assert/strict";
import { enviarEmail } from "../email.js";

test("e-mail desligado não envia", async () => {
  assert.equal(await enviarEmail({ emailAtivo: false }, { para: "a@b.c", tipo: "redefinir_senha", link: "x" }), false);
});

test("falha do SMTP não derruba a rota", async () => {
  const env = { SMTP_HOST: "127.0.0.1", SMTP_PORT: "1", SMTP_USER: "u@b.c", SMTP_SENHA: "x" };
  assert.equal(await enviarEmail({ emailAtivo: true }, { para: "a@b.c", tipo: "redefinir_senha", link: "x" }, env), false);
});

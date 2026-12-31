// Aplica as migrações de db/migrations em ordem (uma vez cada) e semeia o catálogo se o banco estiver vazio.
// O servidor roda ao subir, com a trava de db.sozinho (dois subindo juntos não aplicam a mesma migração). À mão: `npm run migrar`.
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { abrirBanco } from "./db.js";
import { semear } from "./semente.js";

const PASTA = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");

async function execMulti(db, sql) {
  if (db.exec) return db.exec(sql);
  return db.query(sql);
}

/* O banco pode estar reiniciando na hora em que o servidor sobe. Sair com erro a cada tentativa gasta os reinícios do Railway
   (10) em segundos e a loja fica fora do ar; então espera um pouco. Senha errada ou banco inexistente falham na hora. */
const SEM_BANCO = /^(ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EPIPE|57P0|08|53300)/;
async function esperarBanco(db, esperaMs, log) {
  for (const fim = Date.now() + esperaMs; ;) {
    try { return await db.query("select 1"); } catch (e) {
      if (Date.now() >= fim || !(SEM_BANCO.test(e.code || "") || /timeout|terminated/i.test(e.message))) throw e;
      log(`[migrar] banco fora do ar (${e.code || e.message}); tentando de novo`);
      await new Promise((ok) => setTimeout(ok, 2000));
    }
  }
}

export async function migrar(db, { log = console.log, esperaMs = 60_000 } = {}) {
  await esperarBanco(db, esperaMs, log);
  await db.sozinho(() => aplicar(db, log));
}

async function aplicar(db, log) {
  await db.query(`create table if not exists migracoes (nome text primary key, aplicada_em timestamptz not null default now())`);
  const feitas = new Set((await db.query("select nome from migracoes")).rows.map((r) => r.nome));
  const arquivos = (await readdir(PASTA)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  for (const f of arquivos) {
    if (feitas.has(f)) continue;
    const sql = await readFile(path.join(PASTA, f), "utf8");
    if (db.exec) {
      await execMulti(db, `begin;\n${sql}\ninsert into migracoes (nome) values ('${f}');\ncommit;`);
    } else {
      await db.tx(async (q) => {
        // migração pode demorar mais que uma consulta do site (tabela grande, índice)
        await q.query("set local statement_timeout = '10min'");
        await q.query({ text: sql, query_timeout: 11 * 60_000 });
        await q.query("insert into migracoes (nome) values ($1)", [f]);
      });
    }
    log(`[migrar] aplicada ${f}`);
  }
  await semear(db, { log });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = await abrirBanco();
  try {
    await migrar(db);
  } finally {
    await db.fechar();
  }
}

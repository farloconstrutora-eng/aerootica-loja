// Aplica as migrações de db/migrations em ordem (uma vez cada) e semeia o catálogo se o banco estiver vazio.
// Uso: `npm run migrar` (o Railway roda antes de cada deploy, ver railway.json). O servidor também roda ao subir.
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

export async function migrar(db, { log = console.log } = {}) {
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
        await q.query(sql);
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

// Acesso ao banco. Produção: Postgres do Railway (DATABASE_URL). Testes e uso local sem DATABASE_URL: PGlite (Postgres em memória).
// Interface única: db.query(sql, params) → { rows } e db.tx(async (q) => ...) com q.query dentro da transação.
import pg from "pg";

export async function abrirBanco(opcoes = {}) {
  const url = opcoes.url ?? process.env.DATABASE_URL;
  if (url) return abrirPg(url);
  return abrirPglite(opcoes.pasta);
}

function abrirPg(url) {
  const local = /localhost|127\.0\.0\.1|\.railway\.internal/.test(url);
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    ssl: local ? false : { rejectUnauthorized: false },
  });
  pool.on("error", (e) => console.error("[db] erro na conexão ociosa:", e.message));
  return {
    tipo: "pg",
    query: (sql, params) => pool.query(sql, params),
    async tx(fn) {
      const cli = await pool.connect();
      try {
        await cli.query("begin");
        const r = await fn({ query: (s, p) => cli.query(s, p) });
        await cli.query("commit");
        return r;
      } catch (e) {
        await cli.query("rollback").catch(() => {});
        throw e;
      } finally {
        cli.release();
      }
    },
    fechar: () => pool.end(),
  };
}

async function abrirPglite(pasta) {
  const { PGlite } = await import("@electric-sql/pglite");
  const lite = new PGlite(pasta);
  await lite.waitReady;
  // PGlite roda uma conexão só: as transações entram em fila para não se misturarem.
  let fila = Promise.resolve();
  const emFila = (fn) => {
    const r = fila.then(fn, fn);
    fila = r.catch(() => {});
    return r;
  };
  return {
    tipo: "pglite",
    query: (sql, params) => emFila(() => lite.query(sql, params)),
    tx: (fn) => emFila(() => lite.transaction((t) => fn({ query: (s, p) => t.query(s, p) }))),
    exec: (sql) => emFila(() => lite.exec(sql)),
    fechar: () => lite.close(),
  };
}

// Acesso ao banco. Produção: Postgres do Railway (DATABASE_URL). Testes e uso local sem DATABASE_URL: PGlite (Postgres em memória).
// Interface única: db.query(sql, params) → { rows } e db.tx(async (q) => ...) com q.query dentro da transação.
// db.sozinho(fn) roda fn com a trava de subida: dois servidores subindo juntos entram um de cada vez.
import pg from "pg";

export async function abrirBanco(opcoes = {}) {
  const url = opcoes.url ?? process.env.DATABASE_URL;
  if (url) return abrirPg(url, opcoes.prazoMs);
  return abrirPglite(opcoes.pasta);
}

/* Prazo das consultas: a mais pesada do site leva milissegundos e a foto do painel é gravada em uma consulta só, já reduzida.
   Sem prazo, uma conexão que emudece prende quem chamou para sempre. */
const PRAZO_MS = 30_000;
const TRAVA_SUBIDA = 20260731; // número qualquer: só precisa ser sempre o mesmo

function abrirPg(url, prazoMs = PRAZO_MS) {
  const local = /localhost|127\.0\.0\.1|\.railway\.internal/.test(url);
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    ssl: local ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 10_000,
    statement_timeout: prazoMs, // o banco cancela a consulta
    query_timeout: prazoMs * 1.2, // e, se a rede emudeceu, quem desiste é o servidor
    idle_in_transaction_session_timeout: 60_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });
  pool.on("error", (e) => console.error("[db] erro na conexão ociosa:", e.message));
  /* Empresta uma conexão do pool para fn. Se ela cair no meio, o aviso vem por evento: sem ninguém ouvindo, o Node derruba o
     servidor inteiro. Conexão marcada como ruim é descartada em vez de voltar para o pool. */
  async function comConexao(fn) {
    const cli = await pool.connect();
    const estado = { ruim: undefined };
    const aoCair = (e) => { estado.ruim = e; };
    cli.on("error", aoCair);
    try {
      return await fn(cli, estado);
    } finally {
      cli.off("error", aoCair);
      cli.release(estado.ruim);
    }
  }
  return {
    tipo: "pg",
    query: (sql, params) => pool.query(sql, params),
    tx: (fn) => comConexao(async (cli, estado) => {
      try {
        await cli.query("begin");
        const r = await fn({ query: (s, p) => cli.query(s, p) });
        await cli.query("commit");
        return r;
      } catch (e) {
        // conexão muda: o rollback esperaria o prazo de novo. Descartada, o banco desfaz sozinho
        if (e.message === "Query read timeout") estado.ruim = e;
        else await cli.query("rollback").catch((x) => { estado.ruim = x; });
        throw e;
      }
    }),
    sozinho: (fn) => comConexao(async (cli, estado) => {
      for (let i = 0; !(await cli.query("select pg_try_advisory_lock($1) as ok", [TRAVA_SUBIDA])).rows[0].ok; i++) {
        if (i >= 60) throw new Error("outro servidor está preparando o banco há mais de 1 minuto");
        await new Promise((ok) => setTimeout(ok, 1000));
      }
      try {
        return await fn();
      } finally {
        await cli.query("select pg_advisory_unlock($1)", [TRAVA_SUBIDA]).catch((x) => { estado.ruim = x; });
      }
    }),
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
    sozinho: (fn) => fn(),
    fechar: () => lite.close(),
  };
}

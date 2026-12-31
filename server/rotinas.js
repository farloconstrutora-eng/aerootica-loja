// Rotinas do servidor (ligadas em index.js): cada uma com a própria trava, para uma demorada não segurar as outras.
import * as sessao from "./sessao.js";

export function criarRotinas(log) {
  const rodando = new Map();
  return {
    rodar(nome, fn) {
      if (rodando.has(nome)) return;
      rodando.set(nome, (async () => {
        try {
          const n = await fn();
          if (n) log.info({ rotina: nome, n }, "rotina");
        } catch (e) {
          log.error(e, `rotina ${nome} falhou`);
        } finally {
          rodando.delete(nome);
        }
      })());
    },
    /* no desligamento: espera o que está no meio antes de fechar o banco */
    terminar: () => Promise.all(rodando.values()),
  };
}

/* Uma vez por dia: avisos do Asaas já processados há mais de 90 dias, e sessões e links vencidos. */
export async function limparBanco(db) {
  const { rows } = await db.query(
    "with d as (delete from webhook_eventos where processado_em < now() - interval '90 days' returning 1) select count(*)::int as n from d");
  await sessao.limparVencidos?.(db);
  return rows[0].n;
}

-- Pedido com problema (FARLO-234). Só acrescenta: nada que existe muda.
-- problema null = sem problema. Formato do jsonb:
--   { motivo, nota, abertoEm, abertoPor, resolvidoEm, resolvidoPor, resolucao }
--   motivo: atraso | nao_chegou | pedido_errado | defeito | outro
--   resolvidoEm null = problema em aberto.
alter table pedidos add column problema jsonb;

-- Lista dos problemas em aberto, mais novos primeiro.
create index pedidos_problema_aberto_idx on pedidos (criado_em desc)
  where problema is not null and problema->>'resolvidoEm' is null;

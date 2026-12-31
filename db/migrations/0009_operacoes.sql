-- Operações do painel que mudam foto, cor, produto ou estoque. Só acrescenta: nada que existe muda.
-- Quando a internet cai antes de a resposta chegar, o painel repete o pedido com o mesmo número: se ele já está aqui, não grava de novo.
-- alvo = o que a operação criou (id do produto ou da cor, url da foto), para a repetição devolver o mesmo.
create table operacoes_painel (
  id         text primary key,
  alvo       text not null default '',
  criado_em  timestamptz not null default now()
);

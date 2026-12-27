-- Junção das cores do mesmo modelo (FARLO-227). Só acrescenta tabelas: nada que existe muda.
-- Registro desativado na junção aponta para o produto que ficou (e a cor dele): links, busca e carrinhos antigos seguem funcionando.
create table produto_redirecionamentos (
  id_antigo   text primary key references produtos(id) on delete cascade,
  produto_id  text not null references produtos(id) on delete cascade,
  cor_id      text references produto_cores(id) on delete set null,
  criado_em   timestamptz not null default now()
);
create index produto_redirecionamentos_produto_idx on produto_redirecionamentos (produto_id);

-- Como cada modelo estava antes da junção (para o caminho de volta). Uma linha por modelo juntado.
create table juncao_backup (
  produto_id  text primary key references produtos(id) on delete cascade,
  antes       jsonb not null,
  criado_em   timestamptz not null default now()
);

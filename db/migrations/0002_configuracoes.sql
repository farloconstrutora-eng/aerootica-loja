-- Segredos gerados pelo próprio servidor (ex.: token do webhook do Asaas), para ninguém precisar digitá-los.
create table configuracoes (
  chave       text primary key,
  valor       text not null,
  criado_em   timestamptz not null default now()
);

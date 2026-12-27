-- Cores do mesmo modelo (FARLO-206/207). Opcional: produto sem linha aqui continua igual (usa produtos.fotos).
-- Não mexe em nada que existe: as fotos atuais ficam em produtos.fotos e valem para o produto sem cor.
-- estoque null = a cor usa só o estoque do produto; preenchido = limite próprio da cor (descontado junto com o do produto).
create table produto_cores (
  id          text primary key,
  produto_id  text not null references produtos(id) on delete cascade,
  nome        text not null,
  hex         text check (hex is null or hex ~ '^#[0-9a-fA-F]{6}$'),
  ordem       integer not null default 0,
  ativo       boolean not null default true,
  estoque     integer check (estoque is null or estoque >= 0),
  fotos       jsonb not null default '[]',
  criado_em   timestamptz not null default now()
);
create index produto_cores_produto_idx on produto_cores (produto_id, ordem);

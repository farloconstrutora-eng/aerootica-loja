-- Aero Ótica: esquema inicial. Contrato: docs/contrato-api.md v1.7 (repo aerootica-site).
-- Regra: nunca editar uma migração já aplicada; crie a próxima (0002_...).

create table usuarios (
  id                text primary key,
  nome              text not null,
  email             text not null unique,
  senha_hash        text not null,
  telefone          text,
  nascimento        date,
  cpf               text,
  papel             text not null default 'cliente' check (papel in ('cliente', 'admin')),
  email_confirmado  boolean not null default false,
  endereco          jsonb,
  aceita_novidades  boolean not null default false,
  observacoes       text not null default '',
  etiquetas         text[] not null default '{}',
  asaas_cliente_id  text,
  aceite_lgpd_em    timestamptz,
  criado_em         timestamptz not null default now()
);

create table sessoes (
  token_hash  text primary key,
  usuario_id  text not null references usuarios(id) on delete cascade,
  criado_em   timestamptz not null default now(),
  expira_em   timestamptz not null
);
create index sessoes_usuario_idx on sessoes (usuario_id);

-- Links de confirmação de e-mail e de redefinição de senha: só o hash fica no banco.
create table tokens (
  hash        text primary key,
  usuario_id  text not null references usuarios(id) on delete cascade,
  tipo        text not null check (tipo in ('confirmar_email', 'redefinir_senha')),
  criado_em   timestamptz not null default now(),
  expira_em   timestamptz not null,
  usado_em    timestamptz
);
create index tokens_usuario_idx on tokens (usuario_id, tipo);

create sequence produtos_ordem_seq;
create table produtos (
  id                 text primary key,
  ordem              integer not null default nextval('produtos_ordem_seq'),
  nome               text not null,
  categoria          text not null check (categoria in ('armacoes', 'sol')),
  linha              text not null check (linha in ('propria', 'grife')),
  marca              text,
  preco              integer not null check (preco > 0),
  preco_promocional  integer check (preco_promocional is null or preco_promocional > 0),
  promocao_ate       date,
  descricao          text not null default '',
  fotos              jsonb not null default '[]',
  giro               jsonb,
  estoque            integer not null default 0 check (estoque >= 0),
  ativo              boolean not null default false,
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now()
);
create index produtos_ordem_idx on produtos (ordem);

-- Fotos enviadas pelo painel (as do catálogo inicial ficam como arquivo estático no repo).
create table fotos (
  id          text primary key,
  produto_id  text references produtos(id) on delete set null,
  tipo        text not null,
  dados       bytea not null,
  criado_em   timestamptz not null default now()
);

create sequence pedidos_numero_seq start 100101;
create table pedidos (
  id                   text primary key,
  numero               bigint not null unique default nextval('pedidos_numero_seq'),
  usuario_id           text not null references usuarios(id),
  status               text not null check (status in ('aguardando_pagamento', 'pago', 'separado', 'enviado', 'cancelado', 'pagamento_recusado', 'expirado')),
  cliente              jsonb not null,
  entrega              jsonb not null,
  itens                jsonb not null,
  subtotal             integer not null,
  frete                integer,
  total                integer not null,
  pagamento            jsonb not null,
  historico            jsonb not null default '[]',
  asaas_cobranca_id    text,
  asaas_parcelamento_id text,
  pagamento_expira_em  timestamptz,
  criado_em            timestamptz not null default now()
);
create index pedidos_usuario_idx on pedidos (usuario_id, criado_em desc);
create index pedidos_status_idx on pedidos (status, criado_em desc);
create index pedidos_expira_idx on pedidos (pagamento_expira_em) where status = 'aguardando_pagamento';
create index pedidos_cobranca_idx on pedidos (asaas_cobranca_id);

-- Toda mudança de estoque fica registrada (venda, entrada, correção, reserva de pedido, devolução).
create table movimentos_estoque (
  id          bigserial primary key,
  produto_id  text not null references produtos(id) on delete cascade,
  ajuste      integer not null,
  motivo      text not null,
  pedido_id   text references pedidos(id) on delete set null,
  usuario_id  text references usuarios(id) on delete set null,
  criado_em   timestamptz not null default now()
);
create index movimentos_produto_idx on movimentos_estoque (produto_id, criado_em desc);

create table notificacoes (
  id         text primary key,
  tipo       text not null,
  titulo     text not null,
  texto      text not null default '',
  pedido_id  text references pedidos(id) on delete set null,
  criada_em  timestamptz not null default now(),
  lida       boolean not null default false
);
create index notificacoes_criada_idx on notificacoes (criada_em desc);

-- Eventos do Asaas como chegaram (para não processar repetido e para conferir depois).
create table webhook_eventos (
  id             text primary key,
  evento         text not null,
  payload        jsonb not null,
  recebido_em    timestamptz not null default now(),
  processado_em  timestamptz,
  erro           text
);

-- Modo simulado (sem chave do Asaas): resultados de pagamento agendados, como se fossem o webhook.
create table simulacoes (
  pedido_id    text primary key references pedidos(id) on delete cascade,
  acao         text not null check (acao in ('confirmar', 'recusar', 'estornar')),
  executar_em  timestamptz not null
);

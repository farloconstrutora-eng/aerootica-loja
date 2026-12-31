-- Pagamento sem perda e sem cobrança em dobro (revisão de 31/12/2026). Só acrescenta: nada que existe muda.

-- Cada cobrança criada para um pedido. pedidos.asaas_cobranca_id continua sendo a atual (ou a que foi paga).
--   aberta = ainda pode ser paga; cancelada; paga = pagou o pedido; devolver = foi paga, mas o dinheiro tem que voltar;
--   estornada; estorno_falhou; valor_diferente = pago com outro valor (a loja confere).
create table cobrancas (
  id               text primary key,
  pedido_id        text not null references pedidos(id) on delete cascade,
  parcelamento_id  text,
  metodo           text,
  parcelas         integer not null default 1,
  url              text,
  situacao         text not null default 'aberta'
                   check (situacao in ('aberta', 'cancelada', 'paga', 'devolver', 'estornada', 'estorno_falhou', 'valor_diferente')),
  criada_em        timestamptz not null default now()
);
create index cobrancas_pedido_idx on cobrancas (pedido_id);

insert into cobrancas (id, pedido_id, parcelamento_id, metodo, parcelas, situacao, criada_em)
select asaas_cobranca_id, id, asaas_parcelamento_id, pagamento->>'metodo', coalesce((pagamento->>'parcelas')::int, 1),
       case when pagamento->>'pagoEm' is not null then 'paga' when status = 'aguardando_pagamento' then 'aberta' else 'cancelada' end,
       criado_em
from pedidos where asaas_cobranca_id is not null
on conflict (id) do nothing;

-- Quantas vezes o servidor tentou aplicar o evento do Asaas e não conseguiu.
alter table webhook_eventos add column tentativas integer not null default 0;

-- Chave que a tela manda ao criar o pedido: se a resposta se perder e ela tentar de novo, volta o mesmo pedido.
alter table pedidos add column chave_cliente text;
create unique index pedidos_chave_cliente_idx on pedidos (usuario_id, chave_cliente) where chave_cliente is not null;

-- Dados do cliente apagados a pedido dele (LGPD). Só acrescenta: nada que existe muda.
-- Preenchido = a conta e os pedidos dela não têm mais dado pessoal; ela some da aba Clientes e os pedidos ficam.
alter table usuarios add column anonimizado_em timestamptz;

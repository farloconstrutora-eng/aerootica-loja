# Handoff: Aero Ótica (servidor)
Atualizado: 31/12/2026
## Estado
Etapa atual: entrega
## Fatias
| # | Funcionalidade | Status | Observação |
| 1 | Banco, migrações, semente | pronta | 185 peças + admin por variável |
| 2 | Auth e conta | pronta | e-mail não sai (EMAIL_ATIVO=false) |
| 3 | Loja pública | pronta | busca por nome, marca e nº |
| 4 | Pedido + estoque + expiração | pronta | rotina a cada 1 min |
| 5 | Pagamento Asaas + simulado | pronta (sem chave) | falta testar com a chave sandbox real |
| 6 | Painel (pedidos, produtos, fotos, clientes, notificações) | pronta | |
| 7 | Deploy Railway + Postgres | em andamento | |
## Até o lançamento (decisão do Alexandre, 16/12)
- O painel usa uma conta FICTÍCIA de teste (ADMIN_EMAIL=teste@aerootica.invalid). Os dados atuais são de teste.
- No lançamento: zerar o banco (pedidos, clientes, notificações e estoque de teste; precisa de ok), apagar a conta de teste
  e a Dani cria a conta dela com verificação por CÓDIGO enviado por e-mail (precisa ligar o envio de e-mail antes).
## Roteiro do lançamento (tirar do modo demonstração)
Só com o ok do Alexandre. Não crie um banco novo: ele voltaria com o catálogo inicial (185 peças sem cores nem fotos do painel).
O SQL abaixo tira só o que é de teste e mantém produtos, cores, fotos, topo e segredos. Foi testado no Postgres 16 com as
migrações 0001 a 0006; se houver tabela nova desde então, veja se ela também guarda dado de teste.

1. **Backup**: Railway > Postgres > Backups > New Backup, e uma cópia fora: `pg_dump "$DATABASE_PUBLIC_URL" -Fc -f aero-antes.dump`.
2. **Código**, em um commit: apagar `db/dados-teste.json` e o botão "Preencher dados de teste"; tirar o `noindex` de início, produto, trocas
   e privacidade; liberar o `robots.txt`; tirar `/modelo-800`, `/previa`, `/assets` e `/data` do público (o site novo só usa `/entrega/`).
   Trocar os textos "a definir". Não publicar ainda.
3. **Variáveis** no Railway:
   - `DATABASE_URL` (já existe), `URL_PUBLICA` com o domínio final, `RAILWAY_DEPLOYMENT_DRAINING_SECONDS=30`.
   - `ASAAS_API_KEY` de produção, `ASAAS_API_URL=https://api.asaas.com/v3`, `ASAAS_WEBHOOK_EMAIL`,
     `ASAAS_WEBHOOK_TOKEN` fixo, de 32 a 255 caracteres (não deixe o servidor gerar: banco limpo geraria outro).
   - E-mail ligado e testado. `ADMIN_EMAIL` com o e-mail da Dani; apagar `ADMIN_SENHA`.
   - `LOJA_LANCADA=true`: sem alguma das obrigatórias o servidor não sobe e o log diz qual falta; pedidos de teste não voltam.
4. **Limpar o banco** (avisar antes: apaga contas, pedidos e avisos, e não tem volta sem o backup):
```sql
begin;
-- devolve ao estoque o que os pedidos de teste seguram
with i as (select x->>'produtoId' p, x->>'corId' c, (x->>'quantidade')::int q from pedidos, jsonb_array_elements(itens) x
           where status in ('aguardando_pagamento', 'pago', 'separado', 'enviado')),
 a as (update produto_cores set estoque = estoque + s.q from (select c, sum(q)::int q from i where c is not null group by c) s
       where id = s.c and estoque is not null)
update produtos set estoque = estoque + s.q from (select p, sum(q)::int q from i group by p) s where id = s.p;
truncate usuarios, pedidos, cobrancas, sessoes, tokens, simulacoes, notificacoes, webhook_eventos, movimentos_estoque, operacoes_painel;
alter sequence pedidos_numero_seq restart;
commit;
```
5. **Publicar** o commit do passo 2 logo em seguida. O log mostra o link para a Dani criar a senha (48 h, uso único).
6. **Conferir**: `/api/saude` com `"pagamento":"asaas"`; webhook ativo no painel do Asaas com o endereço do domínio final; um Pix de
   valor baixo de verdade, pago e estornado pelo painel; nenhuma conta de teste em Clientes; só a Dani como admin
   (`select email from usuarios where papel = 'admin'`).
7. A Dani confere preço e estoque de cada peça (o estoque inicial é 1 de cada, provisório). Ligar o backup diário do Postgres.

Deu errado: `LOJA_LANCADA=false`, voltar o deploy anterior pelo Railway e, se preciso, restaurar o backup do passo 1.
## Pendências do cliente
- Chave de API do Asaas sandbox + chave Pix cadastrada no sandbox
- E-mail da Dani (só no lançamento, com verificação por código)
- Frete fora de Goiânia (hoje "a combinar"), parcelas máximas, região local real
## Próximo passo
Testar Pix e cartão com a chave sandbox; depois ligar o envio de e-mail.

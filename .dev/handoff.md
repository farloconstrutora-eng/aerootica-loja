# Handoff: Aero Ótica (servidor)
Atualizado: 16/12/2026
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
## Pendências do cliente
- Chave de API do Asaas sandbox + chave Pix cadastrada no sandbox
- E-mail da Dani (só no lançamento, com verificação por código)
- Frete fora de Goiânia (hoje "a combinar"), parcelas máximas, região local real
## Próximo passo
Testar Pix e cartão com a chave sandbox; depois ligar o envio de e-mail.

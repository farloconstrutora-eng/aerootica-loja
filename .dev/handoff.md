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
## Pendências do cliente
- Chave de API do Asaas sandbox + chave Pix cadastrada no sandbox
- E-mail da conta admin da Dani e da FARLO
- Frete fora de Goiânia (hoje "a combinar"), parcelas máximas, região local real
## Próximo passo
Testar Pix e cartão com a chave sandbox; depois ligar o envio de e-mail.

# Aero Ótica (FARLO)

Loja e painel da Aero Ótica. Front estático em `entrega/` (feito pela equipe de sites, repo `aerootica-site`);
servidor Node + Postgres em `server/` (equipe do Alexandre Júnior). Contrato entre os dois: `docs/contrato-api.md` v1.7
no repo `aerootica-site` (branch `front/visual`).

## Stack
- Node ≥ 22, ESM, JavaScript puro (sem build). Fastify 5, pg, zod 4, sharp (fotos → WebP), qrcode.
- Postgres no Railway (`DATABASE_URL`). Sem ela, PGlite em memória (testes e uso local).
- Migrações SQL numeradas em `db/migrations/NNNN_*.sql` (nunca editar uma aplicada). O servidor migra e semeia ao subir.

## Comandos
- `npm start` sobe em `PORT` (padrão 3000). `npm test` roda os testes (PGlite). `npm run migrar` só migra.
- `npm start` usa `exec` para o Node receber o SIGTERM no deploy (o `|| node ...` é só para o Windows, que não tem `exec`).
- Local rápido: `ADMIN_EMAIL=a@b.c ADMIN_SENHA=12345678 npm start` e abra http://localhost:3000/

## Como o front liga no servidor
O servidor injeta `window.AERO_API_BASE="/api"` nas páginas de `/entrega/`. Sem isso (GitHub Pages, file://) o `api.js`
roda o modo demo com localStorage. Nenhuma tela muda.

## Mapa do código
- Regras de pedido, estoque, pagamento, estorno, expiração: `server/pedidos.js`
- Asaas e modo simulado: `server/pagamentos.js` (sem `ASAAS_API_KEY` = simulado)
- Rotas: `server/rotas/{auth,loja,pagamento,admin}.js`; sessão/permissão: `server/sessao.js`
- Objetos do contrato: `server/modelos.js`; semente (185 armações + admin): `server/semente.js`
- Site estático, cabeçalhos, compressão e o que é público: `server/app.js` (lista `PUBLICO`)
- Prévia do link do produto (WhatsApp): `server/compartilhar.js`; rotinas e limpeza diária: `server/rotinas.js`

## Armadilhas
- A loja está em demonstração. `LOJA_LANCADA=true` só no lançamento (exige as variáveis de verdade): roteiro em `.dev/handoff.md`.
- Consulta ao banco tem prazo de 30 s (`server/db.js`); migração, 10 min.
- Estoque é reservado ao criar o pedido e devolvido ao expirar/cancelar. Só `RESERVADO` devolve (evita devolver em dobro).
- Webhook do Asaas com erro de processamento responde 500 (o Asaas reenvia) e a rotina de 1 min também tenta; depois de 8 vezes
  responde 200 e avisa a loja, porque 15 erros seguidos param a fila inteira do Asaas. Só `processado_em` conta como repetido.
- Cada cobrança do pedido fica na tabela `cobrancas`; só uma pode estar `aberta`. `pedidos.asaas_cobranca_id` é a atual ou a que foi
  paga (é nela que o estorno vai). Ações de pagamento passam pela fila por pedido (`emFila`, em memória: 1 instância).
- A tela guarda o pedido em aberto do carrinho em `aero800-pedido` (localStorage) e soma as peças dele de volta no estoque.
- `successUrl` do cartão só funciona com o domínio cadastrado na conta Asaas; se o Asaas recusar, a cobrança sai sem ela.
- Pix no sandbox exige uma chave Pix cadastrada na conta sandbox.

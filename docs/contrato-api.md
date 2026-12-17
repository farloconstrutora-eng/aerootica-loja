# Aero Ótica — contrato entre o front e o back-end

Versão 1.7 — 16/12/2026 (FARLO-152: catálogo real com 185 peças; `GET /produtos` ganha `marca`, `busca` e paginação opcional). Versão 1.6 — 09/12/2026 (FARLO-108: cartão recusado na página do Asaas não encerra o pedido; `estorno_falhou` na lista de notificações). Versão 1.5 — 09/12/2026 (decisões do Pedro: cartão pela página de pagamento do Asaas; estorno automático ao cancelar pedido pago, com notificação e etiqueta). Versão 1.4 — 08/12/2026 (data de nascimento obrigatória e seção 3.1: confirmação de e-mail). Versão 1.3 — 06/12/2026 (FARLO-78: campo opcional `giro` no Produto, para o giro de 360°). Versão 1.2 — 06/12/2026 (seção 6.1: como o servidor detecta Pix expirado e cartão recusado). Versão 1.1 — 06/12/2026 (FARLO-70: preço promocional, foto obrigatória e ordem das fotos). Versão 1 — 04/12/2026 (Pedro Júnior, equipe de sites). Base para a equipe do Alexandre Júnior montar o servidor no Railway.
O front fala com o servidor só por `assets/js/api.js`. Enquanto o servidor não existe, o `api.js` responde com dados fictícios
guardados no navegador (modo demo). Quando o servidor estiver no ar, basta apontar `AERO_API_BASE` para ele: nenhuma tela muda.

Itens marcados **A DECIDIR** dependem de decisão do Pedro (sócio) ou da equipe do back-end. Eles não travam o front.

## 1. Regras gerais

- **Formato:** JSON (UTF-8). Datas em ISO 8601 com fuso (`2026-12-04T13:20:00-03:00`).
- **Dinheiro:** sempre inteiro em **centavos** (`18900` = R$ 189,00). O front só formata.
- **Preço e estoque valem o que está no servidor.** O front manda só `produtoId` e `quantidade`; o servidor recalcula preço, frete,
  total e confere o estoque no momento do pedido.
- **Sessão:** cookie `httpOnly`, `Secure`, `SameSite=Lax`, emitido no login. O front chama tudo com `credentials: "include"`.
  Recomendação: API num subdomínio do mesmo domínio do site (`api.<dominio-da-cliente>`), para o cookie valer sem `SameSite=None`.
  CORS liberando só a origem do site, com `Access-Control-Allow-Credentials: true`.
- **Papéis:** `cliente` e `admin`. Contas `admin`: a da FARLO (e-mail ainda a confirmar pelo Pedro) e a da Daniella (e-mail depois).
  Todo `/admin/*` responde `401` sem sessão e `403` com sessão de `cliente`. O front esconde o botão Painel, mas quem barra é o servidor.
- **Lista paginada:** `?pagina=1&porPagina=20` → `{ "itens": [...], "total": 57, "pagina": 1, "porPagina": 20 }`.
- **Erro:** status HTTP certo e corpo
  ```json
  { "erro": { "codigo": "estoque_insuficiente", "mensagem": "Texto que pode ir para a tela.", "campos": { "email": "Já cadastrado." } } }
  ```
  `campos` só em erro de validação (`422`). Códigos usados pelo front estão na §9.

## 2. Objetos

### Usuario
```json
{ "id": "u_1", "nome": "Maria Souza", "email": "maria@exemplo.com", "telefone": "62999990000",
  "nascimento": "1990-05-14", "cpf": "12345678909", "papel": "cliente",
  "endereco": { "cep": "74000000", "rua": "Rua 1", "numero": "100", "complemento": "", "bairro": "Centro", "cidade": "Goiânia", "uf": "GO" },
  "aceitaNovidades": false, "emailConfirmado": false, "aceiteLgpdEm": "2026-12-04T13:20:00-03:00", "criadoEm": "2026-12-04T13:20:00-03:00" }
```
- `telefone` e `cpf` só com dígitos. `nascimento` é obrigatório no cadastro desde 08/12/2026 (decisão do Pedro; contas antigas podem ter `null`). `endereco` pode ser `null`.
- `emailConfirmado`: `true` depois que o comprador abre o link de confirmação (seção 3.1).
- `aceitaNovidades`: aceite opcional do cadastro para receber mensagens da loja.
- Só o painel vê, e nunca na conta do comprador: `observacoes` (texto interno da loja) e `etiquetas` (lista de textos livres, ex.: `["VIP"]`).
- **A DECIDIR — CPF:** o Asaas pede CPF do comprador para criar a cobrança. Proposta: CPF opcional no cadastro e obrigatório no checkout
  (o front pede se faltar e salva na conta).

### Produto
```json
{ "id": "p01", "nome": "Armação acetato redonda", "categoria": "armacoes", "linha": "propria", "marca": null,
  "preco": 18900, "precoPromocional": 12100, "promocaoAte": "2026-12-31",
  "descricao": "…", "fotos": [ { "url": "https://…/p01-800.webp", "alt": "…" } ],
  "estoque": 6, "ativo": true, "criadoEm": "…", "atualizadoEm": "…" }
```
- `categoria`: `armacoes` | `sol`. `linha`: `propria` | `grife` (`marca` preenchida quando é grife).
- `fotos`: a primeira é a **capa** (a foto da vitrine). A página do produto mostra todas, na ordem da lista.
  `fotos` vazio só acontece em produto antigo ou escondido: o front mostra o espaço de imagem.
- `giro` (opcional): lista de URLs dos quadros do giro de 360°, na ordem, de 24 a 36 imagens WebP do mesmo tamanho
  (ex.: `["https://…/p01-giro-01.webp", …]`). Só as peças-destaque têm. Ausente, `null` ou vazio = a página do produto não mostra o giro.
  Enquanto o servidor não manda o campo, o front gira só a a001 com quadros provisórios (`DESTAQUE_PROVISORIO` em
  `modelo-800/js/fx/loja.js`). **A DECIDIR com o back-end:** como a loja envia esses quadros pelo painel (hoje não há tela para isso).
- **Foto obrigatória:** produto com `ativo: true` precisa de pelo menos 1 foto. O servidor recusa ativar sem foto
  (`422 validacao`, `campos.fotos: "Adicione pelo menos uma foto."`) e, se a última foto for apagada, deixa o produto `ativo: false`.
- **Promoção (opcional):** `precoPromocional` em centavos ou `null`; `promocaoAte` = data `AAAA-MM-DD` ou `null` (sem data = até tirar).
  Regra: `0 < precoPromocional < preco`, senão `422` com `campos.precoPromocional`. A promoção vale até 23:59 do dia `promocaoAte`,
  no horário de Brasília. Depois disso volta o preço normal sem ninguém mexer.
- **Preço que vale** = `precoPromocional` quando a promoção está valendo; senão `preco`. O servidor usa esse valor no pedido
  (`itens[].precoUnit`) e na cobrança do Asaas. O front calcula o mesmo valor só para mostrar (vitrine, página, carrinho, resumo do checkout).
  Recomendação: na rota pública, mandar `precoPromocional: null` quando a data já passou, para tela e servidor nunca divergirem.
- No público, `estoque` pode vir só como número disponível (0 = esgotado).
- A rota pública lista só `ativo: true`.

### Pedido
```json
{ "id": "o_9f2", "numero": "100231", "criadoEm": "…", "status": "pago",
  "cliente": { "id": "u_1", "nome": "…", "email": "…", "telefone": "…", "nascimento": "…" },
  "entrega": { "cep": "…", "rua": "…", "numero": "…", "complemento": "", "bairro": "…", "cidade": "…", "uf": "GO",
               "tipo": "local", "prazo": "2026-12-08", "rastreio": null },
  "itens": [ { "produtoId": "p01", "nome": "Armação acetato redonda", "quantidade": 1, "precoUnit": 18900 } ],
  "subtotal": 18900, "frete": 0, "total": 18900,
  "pagamento": { "metodo": "pix", "parcelas": 1, "status": "confirmado", "pagoEm": "…" },
  "historico": [ { "status": "aguardando_pagamento", "em": "…" }, { "status": "pago", "em": "…" } ] }
```
- `status` do pedido: `aguardando_pagamento` → `pago` → `separado` → `enviado`. Saídas: `cancelado`, `pagamento_recusado`, `expirado`.
- `entrega.tipo`: `local` (Goiânia e região, frete grátis) | `correio`. `rastreio` só em `correio`, formato `AA123456789BR`.
- `pagamento.status`: `pendente` | `confirmado` | `recusado` | `estorno_pendente` | `estornado` | `estorno_falhou` (§7).
- **A DECIDIR — frete fora da região:** na demo ele aparece como "a calcular" e é combinado no WhatsApp. Com pagamento online o total
  precisa ser fechado. Opções: (a) cálculo nos Correios pelo servidor; (b) valor fixo por faixa de CEP; (c) pagar só os produtos e
  combinar o frete. Enquanto não decidir, `frete: null` = "a combinar" e o front mostra assim.

### Notificacao
```json
{ "id": "n_1", "tipo": "pedido_pago", "titulo": "Pedido nº 100231 pago", "texto": "Maria Souza · R$ 189,00 · Pix",
  "pedidoId": "o_9f2", "criadaEm": "…", "lida": false }
```
- `tipo`: `pedido_pago` (obrigatório, criado pelo webhook do Asaas) | `pedido_estornado` (obrigatório, quando um estorno é confirmado; ver §7) | `estorno_falhou` (obrigatório, quando o Asaas recusa o estorno; ver §7) | `pagamento_estornado` (pagamento que chegou depois de expirar, §6.1) | `estoque_baixo` (opcional, quando o estoque chega a 1).

## 3. Autenticação — `/auth`

| Método e rota | Corpo | Resposta |
|---|---|---|
| `POST /auth/cadastro` | `{ nome, email, senha, telefone, nascimento, aceitaNovidades?, aceiteLgpd: true }` | `201` `Usuario` + cookie |
| `POST /auth/login` | `{ email, senha }` | `200` `Usuario` + cookie · `401 credenciais_invalidas` |
| `POST /auth/logout` | — | `204` |
| `GET /auth/me` | — | `200` `Usuario` · `401 nao_autenticado` |
| `POST /auth/senha/esqueci` | `{ email }` | `204` sempre (não revela se o e-mail existe) |
| `POST /auth/senha/redefinir` | `{ token, senha }` | `204` · `400 token_invalido` |

Senha: mínimo 8 caracteres. O e-mail de redefinição leva para `redefinir-senha.html?token=…` (o envio de e-mail é do back-end).

### 3.1 Confirmação de e-mail (decisão do Pedro, 08/12/2026)

A conta fica liberada na hora do cadastro; a confirmação vem depois e é exigida a partir da **segunda** compra.

| Método e rota | Corpo | Resposta |
|---|---|---|
| `POST /auth/email/confirmar` | `{ token }` | `200` `Usuario` com `emailConfirmado: true` · `400 token_invalido` (expirado ou já usado) |
| `POST /auth/email/reenviar` | — (exige login) | `204` · `429 muitas_tentativas` (no máximo 1 por minuto e 5 por dia) |

- No `POST /auth/cadastro` o servidor grava `emailConfirmado: false` e manda o e-mail "Confirme seu e-mail" com o link
  `confirmar-email.html?token=…`. O token vale 7 dias, é de uso único e só o hash fica no banco.
- Trocar o e-mail da conta (se um dia existir) volta `emailConfirmado` para `false` e manda um link novo.
- **Primeira compra liberada:** o `POST /pedidos` aceita conta sem confirmação se ela ainda não tem pedido pago.
  A partir da segunda, responde `403 email_nao_confirmado`. O front mostra "Confirme seu e-mail para continuar"
  com o botão "Reenviar e-mail", e o carrinho fica guardado.
- A conta do comprador mostra um aviso discreto enquanto `emailConfirmado` for `false`, com "Reenviar e-mail".
- O painel continua igual: o admin é criado já confirmado.

## 4. Conta do comprador — `/conta`

| Método e rota | Corpo | Resposta |
|---|---|---|
| `GET /conta` | — | `Usuario` |
| `PATCH /conta` | campos de `Usuario` (menos `email`, `papel`) | `Usuario` |
| `GET /conta/pedidos` | `?pagina` | lista de `Pedido` (do mais novo ao mais antigo) |
| `GET /conta/pedidos/:id` | — | `Pedido` · `404` se não for dele |

## 5. Loja (público)

| Método e rota | Resposta |
|---|---|
| `GET /produtos?categoria=&linha=&marca=&busca=&pagina=&porPagina=` | com `pagina`: `{ itens, total, pagina, porPagina }` (a vitrine usa `porPagina=12`); sem `pagina`: `{ itens: Produto[] }` com a lista inteira (o carrinho e o checkout usam assim) |
| `GET /produtos/:id` | `Produto` · `404` |
| `GET /frete?cep=74000000` | `{ tipo: "local" \| "correio", valor: 0 \| centavos \| null, prazoDias: 2, cidade: "Goiânia", uf: "GO" }` |

- Filtros de `GET /produtos` (todos opcionais e combináveis): `categoria` (`armacoes` | `sol`), `linha` (`propria` | `grife`), `marca` (ex.: `Vizzano`, sem diferença de maiúscula e acento) e `busca`.
- `busca`: procura no nome e na marca, sem diferença de maiúscula e acento. Se for só um número (`81`, `081`, `nº 81`), devolve a peça com esse nº no catálogo da loja (id `a081`).
- Ordem: pelo nº da peça. Só produtos com `ativo: true`.

Prazo provisório até a cliente confirmar: 2 dias úteis em Goiânia e região, 7 fora.

## 6. Pedido e pagamento (exige login)

| Método e rota | Corpo | Resposta |
|---|---|---|
| `POST /pedidos` | `{ itens: [{ produtoId, quantidade }], entrega: { cep, rua, numero, complemento, bairro, cidade, uf }, cpf? }` | `201` `Pedido` em `aguardando_pagamento` · `409 estoque_insuficiente` (com `itens` em falta) |
| `POST /pedidos/:id/pagamento` | Pix: `{ metodo: "pix" }` | `{ pedido, pix: { qrCodeImagem (base64 PNG), copiaECola, expiraEm } }` |
| | Cartão: `{ metodo: "cartao", parcelas: 1..6 }` | `{ pedido, redirecionarPara: "https://www.asaas.com/i/…" }`: o front manda o comprador para a página de pagamento do Asaas |
| `GET /pedidos/:id` | — | `Pedido` (o front consulta a cada 5 s na tela do Pix até sair de `aguardando_pagamento`) |

- O servidor reserva o estoque ao criar o pedido e devolve se o pagamento expirar ou for recusado.
- **Cartão pela página de pagamento do Asaas (decisão do Pedro, 09/12/2026).** O site nunca recebe nem envia número de cartão.
  1. O servidor cria a cobrança no Asaas (`POST /v3/payments` com `billingType: "CREDIT_CARD"`, `installmentCount` = `parcelas`,
     `externalReference` = id do pedido e `callback.successUrl` = `https://<site>/pedido.html?id=<id>&retorno=asaas`, com `autoRedirect: true`)
     e devolve `redirecionarPara` = `invoiceUrl` da cobrança.
  2. O front guarda o carrinho como está e faz `location.assign(redirecionarPara)`.
  3. Quem confirma é o webhook (`PAYMENT_CONFIRMED`/`PAYMENT_RECEIVED` → `pago`; recusa → o pedido **continua** `aguardando_pagamento`, com `pagamento.status: "recusado"`, ver §6.1). A volta para o site
     **não** confirma nada sozinha: a `pedido.html` com `retorno=asaas` consulta `GET /pedidos/:id` a cada 5 s (até 2 min) e mostra
     "Confirmando pagamento…", depois "Pagamento aprovado" ou "Pagamento não aprovado" com "Tentar de novo" (cria nova cobrança no mesmo
     pedido enquanto ele estiver `aguardando_pagamento`).
  4. Quem fecha a página do Asaas sem pagar deixa o pedido em `aguardando_pagamento`. A rotina da §6.1 expira o pedido depois de
     `CARTAO_PRAZO_MIN` (proposta: 60 min), cancela a cobrança e devolve o estoque.
- O CPF continua sendo pedido no checkout, porque o Asaas exige CPF do cliente para criar a cobrança.
- Parcelas: até 6x sem juros na demo (**A DECIDIR** com a cliente).
- **Webhook** `POST /webhooks/asaas` (só servidor): confirma o pagamento, muda o pedido para `pago`, baixa o estoque em definitivo e cria a
  `Notificacao` `pedido_pago`. Validar o token do webhook.
- Pós-compra: o front monta a mensagem do WhatsApp da loja com os dados do `Pedido`; o servidor não envia WhatsApp.

### 6.1 Pix expirado e cartão recusado: como o servidor detecta

O painel e a conta do comprador só mostram o `status` que o servidor gravar. Quem decide que um pedido expirou ou foi recusado é o servidor.

**Cartão recusado (v1.6).**
- Com o cartão na página do Asaas, a recusa chega por webhook (`PAYMENT_CREDIT_CARD_CAPTURE_REFUSED`, `PAYMENT_REPROVED_BY_RISK_ANALYSIS`)
  ou pela consulta da cobrança. Recusa → o pedido **continua** `aguardando_pagamento`, com `pagamento.status: "recusado"`, e o estoque
  segue reservado. Assim o "Tentar de novo" da `pedido.html` cria uma nova cobrança no **mesmo pedido** (`POST /pedidos/:id/pagar`, que
  volta `pagamento.status` para `pendente`); "Pagar com Pix" faz o mesmo com `metodo: "pix"`.
- Sem nova tentativa, a rotina abaixo expira o pedido depois de `CARTAO_PRAZO_MIN` e devolve o estoque.
- O status `pagamento_recusado` do pedido fica para casos antigos e para o servidor encerrar um pedido de vez, se precisar. O front
  aceita os dois: com o pedido encerrado, "Tentar de novo" e "Pix" voltam ao checkout com o carrinho e criam outro pedido.

**Pix expirado (o servidor precisa expirar sozinho).**
- O vencimento da cobrança no Asaas é contado em **dias**, e o aviso de vencida (`PAYMENT_OVERDUE`) só chega no dia seguinte. Por isso o
  prazo curto do Pix é controlado pelo nosso servidor, não pelo Asaas.
- Prazo: **30 minutos** a partir da geração do código (`PIX_PRAZO_MIN`, configurável). O servidor grava `expiraEm` e devolve no
  `POST /pedidos/:id/pagamento`. O checkout mostra "O código vale até HH:MM" e troca a tela quando a hora passa.
- **Rotina a cada 1 minuto** (cron do Railway ou job interno): pedidos em `aguardando_pagamento` com `expiraEm` vencido →
  1. cancela a cobrança no Asaas (`DELETE /v3/payments/:id`), para o QR Code deixar de aceitar pagamento;
  2. muda o pedido para `expirado` e devolve o estoque reservado;
  3. registra no `historico`. Não cria notificação.
- A rotina precisa ser **idempotente** (rodar duas vezes não devolve o estoque em dobro). Use uma transação que só expira se o
  status ainda for `aguardando_pagamento`.
- **Gerar novo código** com o pedido ainda em `aguardando_pagamento`: cancela a cobrança anterior no Asaas, cria outra e grava um novo
  `expiraEm`. Com o pedido já `expirado`, o front cria um pedido novo (o estoque pode ter acabado nesse meio-tempo → `409`).
- **Pagamento que chega depois de expirar** (raro: o cliente pagou segundos antes do cancelamento): o webhook `PAYMENT_RECEIVED` de um
  pedido `expirado`:
  - se ainda há estoque de todos os itens → reserva de novo, muda para `pago` e cria a `Notificacao` `pedido_pago` como sempre;
  - se não há → mantém `expirado`, faz o estorno no Asaas (`POST /v3/payments/:id/refund`), marca `pagamento.status: "estornado"` e cria
    uma `Notificacao` para a loja avisar o cliente. **A DECIDIR** com o back-end: o `tipo` dessa notificação (proposta:
    `pagamento_estornado`; o front mostra qualquer `tipo` desconhecido com o `titulo` e o `texto` que vierem).
- O webhook confere o valor e o `externalReference` (id do pedido) antes de mudar qualquer status, e ignora evento repetido.

**Como testar no sandbox do Asaas:** Pix pago dentro do prazo; Pix deixado vencer (conferir o estoque de volta e a cobrança cancelada);
Pix pago logo depois de expirar; cartão de teste recusado; dois cliques em "Gerar novo código".

## 7. Painel — `/admin` (só `admin`)

| Método e rota | Corpo / filtros | Resposta |
|---|---|---|
| `GET /admin/pedidos` | `?status=&busca=&de=&ate=&pagina=` (`busca`: nome, telefone ou número) | lista de `Pedido` |
| `GET /admin/pedidos/:id` | — | `Pedido` |
| `PATCH /admin/pedidos/:id` | `{ status?, rastreio? }` (só avança: pago → separado → enviado; `cancelado` a qualquer momento antes de enviado) | `Pedido` · `409 transicao_invalida` |
| `GET /admin/produtos` | `?busca=&ativo=` | `{ itens: Produto[] }` (inclui inativos) |
| `POST /admin/produtos` | `Produto` sem `id`, `fotos` (o front manda `ativo: false`, ver abaixo) | `201` `Produto` · `422` com `campos.fotos` se vier `ativo: true` |
| `PATCH /admin/produtos/:id` | campos de `Produto` (inclui `precoPromocional`, `promocaoAte`) | `Produto` · `422` com `campos` (`fotos`, `precoPromocional`, `promocaoAte`…) |
| `DELETE /admin/produtos/:id` | — | `204` (recomendado: só desativar se já tem pedido) |
| `POST /admin/produtos/:id/fotos` | `multipart/form-data`, campo `foto` (JPG/PNG/WebP, até 5 MB) | `Produto` · servidor gera WebP 480 e 800 px |
| `DELETE /admin/produtos/:id/fotos/:indice` | — | `Produto` (sem foto nenhuma, o produto fica `ativo: false`) |
| `PUT /admin/produtos/:id/fotos/ordem` | `{ ordem: [2, 0, 1] }` (todos os índices atuais, sem repetir; o primeiro vira a capa) | `Produto` · `422` se a lista não bater |
| `POST /admin/produtos/:id/estoque` | `{ ajuste: -1 \| 5, motivo: "venda na loja" \| "entrada" \| "correção" }` | `Produto` |
| `GET /admin/clientes` | `?busca=&regiao=local\|fora&comprouEmDias=30\|90&semComprarDias=180&etiqueta=&ordem=ultimo\|gasto\|nome&pagina=` | lista de `{ id, nome, email, telefone, cidade, regiao, pedidos: 3, totalGasto: 56700, ultimoPedidoEm, etiquetas, aceitaNovidades }` |
| `GET /admin/clientes/resumo` | — | `{ total, novosNoMes, recorrentes }` (recorrente = mais de um pedido pago) |
| `GET /admin/clientes/:id` | — | `{ cliente: Usuario + observacoes + etiquetas (sem cpf), pedidos: Pedido[] }` |
| `PATCH /admin/clientes/:id` | `{ observacoes?, etiquetas? }` | o mesmo objeto do `GET` |
| `GET /admin/clientes/etiquetas` | — | `{ itens: ["VIP", "atacado"] }` (todas em uso, para o filtro) |
| `GET /admin/notificacoes` | `?naoLidas=true&pagina=` | lista de `Notificacao` |
| `GET /admin/notificacoes/resumo` | — | `{ naoLidas: 2 }` (o front consulta a cada 30 s para o número na aba) |
| `POST /admin/notificacoes/:id/lida` | — | `204` |
| `POST /admin/notificacoes/lidas` | — | `204` (marca todas) |

- **Cancelar pedido:** o servidor devolve ao estoque os itens do pedido e registra no `historico`.
- **Pedido já pago → estorno automático (decisão do Pedro, 09/12/2026):**
  1. No mesmo `PATCH … { status: "cancelado" }`, o servidor pede o estorno total no Asaas (`POST /v3/payments/:id/refund`) e grava
     `pagamento.status: "estorno_pendente"`.
  2. Quando o Asaas confirma (webhook `PAYMENT_REFUNDED`), grava `pagamento.status: "estornado"` e `pagamento.estornadoEm`, e cria a
     `Notificacao` `pedido_estornado` ("Pedido nº 100231 estornado", "Maria Souza · R$ 189,00 · Cartão").
  3. Se o Asaas recusar o estorno, o pedido fica `cancelado` com `pagamento.status: "estorno_falhou"` e uma notificação
     `estorno_falhou` ("Estorno do pedido nº … não foi feito. Faça pelo app do Asaas.").
  4. O painel mostra a etiqueta **Estornado** (ou "Estorno em andamento" / "Estorno falhou") no pedido, no Histórico e na busca, e tem
     o filtro "Estornados" no Histórico. A conta do comprador mostra "Cancelado · valor estornado".
  - `pagamento.status` passa a aceitar: `pendente` | `confirmado` | `recusado` | `estorno_pendente` | `estornado` | `estorno_falhou`.

**Como o painel salva um produto** (tela Criar/Editar produto): as fotos ficam só na tela até "Salvar produto". Ao salvar, o front faz,
em ordem: (1) produto novo: `POST /admin/produtos` com `ativo: false`; (2) `POST …/fotos` para cada foto nova, uma de cada vez; (3) `DELETE …/fotos/:indice`
das removidas, do maior índice para o menor; (4) `PUT …/fotos/ordem` se a ordem mudou; (5) `PATCH /admin/produtos/:id` com todos os campos e o
`ativo` escolhido. Se um passo falhar, a tela mostra o erro e "Salvar" de novo continua de onde parou; produto novo fica escondido até dar certo.
Limite do front: 8 fotos por produto, JPG/PNG/WebP até 5 MB cada. **A DECIDIR com o back-end:** aceitar as fotos no próprio `POST` (multipart) para
criar tudo numa chamada só; o front muda só no `api.js`.

Dados de clientes são pessoais (LGPD): só `admin` lê. O painel **não mostra CPF** nem dado de cartão, e não tem exportação de planilha.
Aniversariantes e qualquer filtro por data de nascimento estão fora por enquanto (decisão pendente do Pedro); o nascimento só aparece na ficha.
`observacoes` não deve guardar dado de saúde (receita de grau): a tela avisa.

## 8. Estados que o front trata

| Situação | Tela |
|---|---|
| `401` em rota da conta ou do checkout | vai para `entrar.html?volta=<página>` |
| `401` no painel | aviso "Entre com sua conta para abrir o painel" e botão para o login, que volta ao painel |
| `403` no painel | aviso "Esta conta não tem acesso ao painel" e link para a loja |
| erro de rede / `5xx` | aviso com "Tentar de novo"; nada é perdido do carrinho |
| `409 estoque_insuficiente` | carrinho marca os itens em falta e pede para ajustar |
| `402 pagamento_recusado` | volta ao passo de pagamento com a mensagem do servidor |

## 9. Códigos de erro

`nao_autenticado` (401), `sem_permissao` (403), `credenciais_invalidas` (401), `email_em_uso` (422), `validacao` (422),
`nao_encontrado` (404), `estoque_insuficiente` (409), `transicao_invalida` (409), `pagamento_recusado` (402),
`token_invalido` (400), `email_nao_confirmado` (403), `muitas_tentativas` (429), `erro_interno` (500).

## 10. Modo demo do `api.js`

- Liga quando `window.AERO_API_BASE` não está definido. Tudo fica no `localStorage` (chaves `aero-api-*`), com atraso de 300 ms.
- Contas fictícias: `cliente@exemplo.com` e `admin@exemplo.com`, senha `demo1234`.
- Pix fictício: o pagamento confirma sozinho 8 s depois de gerado. Cartão terminado em `0002` é recusado; os outros passam.
- Fotos do demo: reduzidas no navegador para 800 px (WebP) e guardadas como data URL. Os produtos de exemplo continuam sem foto.
- O demo aplica as mesmas regras de foto obrigatória, promoção e preço que vale no pedido descritas acima.
- `AeroAPI.demo.reset()` volta ao estado inicial. Na versão do servidor o modo demo sai.

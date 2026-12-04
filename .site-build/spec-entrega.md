# Aero Ótica — spec final do front de entrega

Pedro Júnior, 04/12/2026. Issue FARLO-49. Base: demo v5 (`modelos/v1`, commit e63172b). Branch de trabalho: `front/entrega`.
Contrato com o back-end: `docs/contrato-api.md`. Porta única para dados: `assets/js/api.js` (modo demo com dados fictícios).

## 1. Escopo

- Loja online com conta do comprador, checkout Pix e cartão (Asaas, pelo servidor) e painel administrativo.
- A equipe de sites faz todo o front. Servidor, banco, Asaas, e-mail e hospedagem (Railway) são da equipe do Alexandre Júnior.
- A entrega ao back-end só sai com a autorização do Pedro (sócio), depois que ele revisar.
- Sem fotos por enquanto: todo lugar de imagem é um **espaço de imagem** (§4).
- O que sai da demo: o `localStorage` como "banco" (`aero800-*`), o seletor de temas no topo (fica só o tema escolhido, **A DECIDIR**: a
  demo tinha Clássico, Dourado clean e Site atual; até o Pedro decidir, mantém o Clássico e remove os botões), o login falso do painel,
  a etiqueta "Exemplo" das fotos (as fotos saem), o `data/estoque-exemplo.js` e o QR falso do Pix.
- O que fica: textos, estrutura das seções, máscaras e validações (`aero.js`), carrinho em gaveta (o carrinho continua no navegador, em
  `localStorage`, até o pedido ser criado), passos do checkout, abas Entregas e Histórico do painel.

## 2. Regras de código

- O site continua HTML/CSS/JS sem framework e sem build. Todas as páginas carregam `assets/js/api.js` antes do JS da página.
- **Nenhuma tela lê ou grava dados de negócio direto**: tudo passa por `AeroAPI` (Promises). Valores em centavos → `AeroAPI.centavos(n)`.
- Todo carregamento tem três estados: carregando (esqueleto ou "Carregando…"), vazio (texto da Nami) e erro (mensagem do servidor + botão
  "Tentar de novo"). Botão de envio fica desabilitado e com "Enviando…" enquanto espera.
- Erros por campo (`erro.campos`) aparecem abaixo do campo, com `aria-invalid` e `aria-describedby`.
- `401` → `entrar.html?volta=<página atual>`; depois do login volta para a página. `volta` só aceita caminho relativo do próprio site.
- Topo: link "Entrar" (sem sessão) ou "Minha conta" (com sessão). Botão **Painel** só para `papel === "admin"`.
  O topo chama `AeroAPI.auth.me()` uma vez por página; enquanto não responde, não mostra nenhum dos dois (sem piscar).
- Acessibilidade e visual seguem a demo: branco, cinza e preto; cor só no produto e nos ícones (WhatsApp verde); 375, 768 e 1440 px.
- Fim de linha: os arquivos da branch são LF; manter LF.
- Por enquanto o site fica em `modelo-800/` (as rotas abaixo são relativas a ela). A mudança para a raiz entra na revisão final.

## 3. Mapa de telas

### Loja (pública)
| Tela | Arquivo | Dados | Estados |
|---|---|---|---|
| Início com vitrine, categorias, entrega, marcas, avaliações, loja | `index.html` | `loja.produtos` | vitrine carregando / vazia / erro; filtros Armações · Sol · Própria · Grife |
| Produto | `produto.html?id=` | `loja.produto` | não encontrado; esgotado (botão "Avise-me" pelo WhatsApp); limite do estoque no carrinho |
| Carrinho (gaveta) | todas | carrinho local + `loja.produtos` para preço e estoque atuais | vazio; item esgotou; quantidade acima do estoque |
| Checkout passo 1 — Conta | `checkout.html` | `auth.me` | sem sessão: entrar ou criar conta sem sair do checkout (o carrinho fica) |
| Checkout passo 2 — Entrega | `checkout.html` | `conta.get` (endereço salvo), `loja.frete`, ViaCEP para preencher | CEP inválido; local x correio; frete "a combinar" se `valor: null`; opção "salvar este endereço" |
| Checkout passo 3 — Pagamento | `checkout.html` | `pedidos.criar` + `pedidos.pagar` | Pix ou cartão (até 6x); pede CPF se a conta não tem; `409` volta ao carrinho marcando itens; `402` mostra a recusa |
| Pix | `checkout.html` | `pedidos.pagar` → QR + copia e cola; `pedidos.get` a cada 5 s | aguardando; expirado (gerar de novo); pago → concluído |
| Concluído | `checkout.html` | `Pedido` | resumo, previsão de entrega, **botão "Enviar pedido no WhatsApp"** para a Daniella (mensagem montada com o pedido), link "Ver meus pedidos" |
| Trocas e devoluções | `trocas.html` | — | — |
| Privacidade (LGPD) | `privacidade.html` | — | cita conta, CPF, nascimento e o uso pelo Asaas (**REVISAR COM ADVOGADO**) |

### Conta do comprador
| Tela | Arquivo | Dados | Estados |
|---|---|---|---|
| Entrar / Criar conta (abas) | `entrar.html?volta=` | `auth.login`, `auth.cadastro` | e-mail em uso; senha errada; aceite LGPD obrigatório no cadastro; nascimento opcional |
| Esqueci a senha | `esqueci-senha.html` | `auth.esqueci` | sempre "Se o e-mail tiver conta, mandamos um link" |
| Nova senha | `redefinir-senha.html?token=` | `auth.redefinir` | link expirado |
| Minha conta | `conta.html` | `conta.get`, `conta.salvar` | seções Meus dados, Endereço, Meus pedidos (lista curta), Sair |
| Meus pedidos | `conta.html#pedidos` | `conta.pedidos` | vazio ("Você ainda não comprou") |
| Detalhe do pedido | `pedido.html?id=` | `conta.pedido` | linha do tempo (aguardando → pago → separado → enviado), rastreio dos Correios com link, botão WhatsApp da loja; aguardando pagamento → "Pagar agora" |

### Painel (só admin) — `painel.html`
| Parte | Dados | Estados |
|---|---|---|
| Porta de entrada | `auth.me` | verificando; **sem login**: aviso + botão "Entrar" (`entrar.html?volta=painel.html`); **sem permissão**: aviso + link para a loja; sessão expirou no meio do uso → mesmo aviso de sem login |
| Aba Entregas (igual à demo v5) | `admin.pedidos` (pago e separado) | agrupado pela previsão, atrasados em vermelho, botão de ordem |
| Aba Histórico (igual à demo v5) | `admin.pedidos` | filtros por status e período, busca |
| Detalhe do pedido (modal) | `admin.pedido`, `admin.atualizarPedido` | avançar status; rastreio obrigatório só para "Enviado" em correio; cancelar com confirmação; WhatsApp do comprador |
| Aba **Produtos** (substitui a aba Estoque) | `admin.produtos`, criar, salvar, apagar, fotos, `ajustarEstoque` | lista com busca e filtro ativo/inativo/esgotado/acabando; formulário criar/editar (nome, categoria, linha, marca, preço, descrição, estoque, ativo); fotos com envio e remoção (espaço de imagem quando não tem); "Vendi na loja" (−1) e "Entrada"; apagar com confirmação |
| Aba **Clientes** | `admin.clientes`, `admin.cliente` | lista com busca (nome, e-mail, telefone), pedidos e total gasto; detalhe com dados (sem CPF) e pedidos; WhatsApp do cliente |
| Aba **Notificações** | `admin.notificacoes`, `resumoNotificacoes` (a cada 30 s), `marcarLida`, `marcarTodasLidas` | número de não lidas na aba e no título da página; lista com "abrir pedido"; vazio |
| Sair | `auth.logout` | volta para a loja |

## 4. Espaço de imagem

Componente único, no lugar de toda `<img>` de foto (produto, galeria, hero, loja, categorias, `og:image` fica de fora):

```html
<div class="ph-img" style="--ph-ratio: 4/5" role="img" aria-label="Espaço para imagem: foto do produto, 4:5">
  <span class="ph-img__txt">Espaço para imagem<br><small>Foto do produto · 4:5</small></span>
</div>
```
- Fundo de uma cor só (cinza claro do tema), texto centralizado, sem ícone de foto quebrada, mesma proporção da imagem que vai entrar,
  para nada pular quando a foto chegar (CLS 0).
- Produto com `fotos` vazio usa o componente; com foto, `<img>` normal com `width`/`height` e `loading="lazy"`.
- Proporções (as molduras da demo v5, que são o tamanho real das fotos; decidido na revisão da FARLO-52): produto 4:5 (cartão e galeria), hero 4:5 no computador e 5:4 no celular, loja 4:5, categoria 4:5.
- As fotos de exemplo (Unsplash) saem do repo junto com `.site-build/provisorios.md` §2 atualizado.

## 5. Textos (Nami)

Novos: entrar/cadastro, esqueci e nova senha, minha conta, meus pedidos, detalhe do pedido, passo "Conta" do checkout, CPF, Pix
aguardando/expirado, recusa do cartão, concluído com o botão do WhatsApp, mensagem do WhatsApp, avisos do painel (sem login, sem
permissão, sessão expirou), abas Produtos, Clientes e Notificações (títulos, ajudas, vazios, confirmações), erros (§8 do contrato),
textos de LGPD do cadastro. Tom da demo: curto, direto, sem inventar dado.

## 6. Animações (Toga)

Leves, depois das telas prontas: entrada da vitrine, troca de passo no checkout, confirmação do pagamento, gaveta do carrinho, número de
notificações. Respeitar `prefers-reduced-motion`. Nada no painel que atrase o trabalho.

## 7. Pendências A DECIDIR (não travam o front)

1. Frete fora de Goiânia e região com pagamento online (contrato §2).
2. CPF obrigatório no checkout (exigência do Asaas).
3. Cartão pelo servidor ou link hospedado do Asaas.
4. Parcelas (até 6x na demo).
5. Tema final (Clássico até decidir).
6. E-mail da conta admin da FARLO (Pedro) e da Daniella (depois).
7. Região de entrega local exata e prazos (cliente).

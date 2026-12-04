# Handoff — Aero Ótica (aerootica-site)

| Etapa | Estado | Data |
|---|---|---|
| 1 — engenharia reversa do site atual | pronta (aguarda briefing da call) | 2026-11-27 |
| 2 — gráfico | não iniciada | |
| 3 — avançado | não iniciada | |
| 4 — entrega | não iniciada | |

## Decisões travadas
- CALL DE VENDA 27/11 (D:\FARLO\Reuniões\2026-11-27-call-venda-aero-otica) SOBREPÕE a base visual do site atual: sem logo, só o nome "Aero Ótica" na letra do Instagram dela; branco, cinza e preto; página branca, itens em preto, cor só nos produtos e ícones (WhatsApp verde); leve e moderno. O creme/dourado da spec 01-reverso NÃO vale mais; da spec valem estrutura, conteúdo e pontos fracos.
- Loja online; pedido chega no WhatsApp da dona com produto, endereço e telefone; telefone obrigatório e data de nascimento (com aceite LGPD). Entrega grátis em Goiânia e região; fora, correio.
- 3D fica para depois.
- Pagamento (Pedro, 27/11): checkout dentro do site com Pix E cartão de crédito com parcelamento; depois o pedido vai ao WhatsApp da dona. Exige gateway (Asaas ou Mercado Pago, conta no CNPJ dela) e função de servidor (equipe do Alexandre Júnior). Leitura de comprovante por IA descartada (não prova pagamento).
- Dois modelos para 30/11: R$ 500 (simples) e R$ 800 (com adicionais). Tarefa do painel 541f7a6c.

## Pendências do cliente / briefing
- Transcrição da call de venda (Otto): pacote, páginas, objetivo, o que não quer, contato.
- Fotos profissionais (hero, fachada, loja, produtos); licença das 3 fotos de categoria.
- Grifes que podem aparecer; 3 avaliações reais do Google.
- Repo no GitHub: nome precisa do OK de um sócio (proposta: aerootica-site).

## Decisões para o sócio (recomendação em spec.md)
1. Óculos 3D como adicional (sequência de imagens, ~2 MB). 2. Sessão de fotos. 3. Vitrine de grife em texto. 4. Avaliações do Google sem widget. 5. One-page com âncoras.

## Comercial
- Pagamento 50% no início e 50% na publicação; domínio no nome da cliente; Pixel/GA4 só se ela quiser.

## 2026-12-01 — Fechado
- Site com loja online + painel de pedidos, R$ 2.000, sinal de R$ 1.000 pago (Alexandre, via Otto). Tarefa 28baebf7.
- Pendentes: meio de pagamento (5649d5b8) e material da cliente (78a67e38). Back-end (pagamento, pedidos, login) com a equipe do Alexandre Júnior.

## 2026-12-04 — Front de entrega (FARLO-49)
- Branch `front/entrega` (a partir de `modelos/v1`). Spec: `.site-build/spec-entrega.md`. Contrato: `docs/contrato-api.md`. Dados só por `assets/js/api.js` (modo demo sem `AERO_API_BASE`).
- Ordem: Nami (textos) + Frieren (espaços de imagem e api.js nas telas) → Frieren loja → conta → painel → Toga → revisão do Pedro Júnior → aprovação do Pedro (sócio) → equipe do Alexandre Júnior.
- Frieren e Toga não trabalham juntas na branch. Arquivos em LF.

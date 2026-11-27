# Estrutura do site NOVO (Aero Ótica, upgrade premium)

Base: one-page atual (`#inicio #loja #diferenciais #localizacao #contato`), mesma ordem de leitura, com 3 blocos novos (vitrine, peça 3D, avaliações) e um opcional (FAQ). Idioma único pt-BR (FALTA DADO (call): confirmar se precisa de outro idioma). Páginas extras: só `privacidade.html` se entrar analytics ou widget de terceiros (FALTA DADO (call)).

Legenda: **[ETAPA 2: MARCAÇÃO ESPECIAL]** = a etapa 2 entrega o HTML/CSS estático já pronto para a etapa 3 ligar o efeito. Sem JS da etapa 3, tudo funciona e fica legível (fallback = layout estático).

## 0. Esqueleto da página

```html
<body>
  <a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
  <div class="fx-progress" data-fx="progress" aria-hidden="true"></div>   <!-- fixo, fora do wrapper -->
  <header class="site-header">…</header>                                    <!-- fixo, fora do wrapper -->
  <div id="mobile-nav" class="mobile-nav" hidden>…</div>                   <!-- fixo, fora do wrapper -->
  <a class="fab-whatsapp" …>…</a>                                          <!-- fixo, fora do wrapper -->
  <div id="smooth-wrapper" data-fx="smooth">                               <!-- [ETAPA 2: MARCAÇÃO ESPECIAL] wrapper de scroll suave -->
    <div id="smooth-content">
      <main id="conteudo"> …seções 2 a 12… </main>
      <footer>…</footer>
    </div>
  </div>
</body>
```
- **[ETAPA 2: MARCAÇÃO ESPECIAL] Wrapper de scroll suave:** `#smooth-wrapper > #smooth-content` envolvendo `main` + `footer`. Header, menu mobile, FAB do WhatsApp e barra de progresso ficam **fora** do wrapper (ScrollSmoother quebra `position:sticky/fixed` de quem está dentro). Por isso o header deixa de ser `sticky` e vira `position:fixed`, com `padding-top` = altura do header no `main` (76px / 88px md). A etapa 2 já entrega assim, sem JS de scroll.
- Todas as seções com `id` recebem `scroll-margin-top: 88px` (falta no original).

## 1. Header (fixo)
| Item | Spec | Origem |
|---|---|---|
| Barra | `bg ink`, altura 76px / 88px (md), container 1280px, 3 blocos: logo / nav / CTA | atual (A) |
| Estado rolado | classe `.is-scrolled` depois de 24px: altura 64px, fundo `ink` 92% + `backdrop-filter: blur(8px)`, filete inferior `line-on-dark` | ADAPTADO: header mais leve ao rolar |
| Logo | Hoje PNG 220x76. Pedir SVG (ver midia.md). `h-14` / 68px md | atual |
| Nav (>=1024) | Início, A Loja, Vitrine, Diferenciais, Localização, Contato. 13px, tracking .025em, `on-dark-soft`, hover dourado, item ativo com filete dourado de 1px embaixo (scroll-spy) | atual + "Vitrine" novo |
| CTA | `.btn-gold` pequeno "Chamar no WhatsApp" (só >=1024) | atual |
| Hambúrguer (<1024) | 44x44 (era 40x40, abaixo do mínimo de toque), `aria-controls="mobile-nav"`, `aria-expanded` e `aria-label` alternando "Abrir menu"/"Fechar menu" (hoje diz "Fechar menu" fechado: bug) | corrigido |
| Menu mobile | INCERTO no original (painel não capturado). Proposta: painel de tela cheia `ink`, links em Cormorant 2rem empilhados, CTA WhatsApp largo no pé, fecha com Esc, clique em link e no X; foco preso no painel enquanto aberto | proposta |

## 2. Hero `#inicio` (creme)
- Grid `lg:grid-cols-2`, gap 48/64px. Texto à esquerda; foto à direita com `border-top-right-radius: 4.5rem` (assinatura). No mobile a foto vem antes do texto (como hoje) com `max-height: 52vh`.
- Eyebrow 11px caixa-alta .2em em `gold-deep` (texto atual).
- H1 "Seu olhar. Seu estilo. Sua melhor versão." em 3 linhas (`<span class="line">` por frase, para o SplitText), última em itálico `gold-deep`. Tamanho `clamp(2.35rem, 5vw, 4.5rem)`.
- 2 linhas de corpo (texto atual), CTA duplo: `.btn-gold` "Chamar no WhatsApp" + `.btn-outline` "Ver a vitrine" (âncora `#vitrine`; hoje o outline existe só no hero).
- Legenda "Vem viver essa experiência." em cartão `ink` sobre a foto (canto inf. esq.).
- Mini-prova sob os botões: "5,0 no Google · 44 avaliações" com estrelas SVG, link para o perfil (FALTA DADO (call): URL do perfil e número atualizado).
- Marcação para efeito: `.hero-title[data-fx="split"]`, `.hero-media[data-fx="parallax"]` com a `<img>` dentro de um `div` com `overflow:hidden` (a etapa 3 anima a imagem, não o contêiner).

## 3. Faixa de selos (ink)
- 3 selos atuais: Marca própria, Grife, Assistência técnica. `sm:grid-cols-3`, ícone dourado 40px (era 28px), rótulo 14px/500 `on-dark`. Divisórias verticais de 1px `line-on-dark` entre os selos (>=640).

## 4. Categorias "Estilo em cada detalhe." (creme) `#colecoes`
- Título centralizado + 3 cartões 3/4 (`md:grid-cols-3`, gap 16/20px): Óculos de grau, Óculos de sol, Armações. Gradiente `overlay-from → overlay-via → transparente`, título Cormorant 1.5/1.75rem, "Conheça mais →". Cada cartão abre o WhatsApp com mensagem própria (como hoje).
- Contêiner dos cartões com `data-fx="reveal-batch"`.
- A foto larga 21/9 que repetia `loja-interior.jpg` sai daqui: vira a seção 5 (3D) ou, sem o adicional 3D, uma foto larga NOVA (placeholder) com `data-fx="parallax"`.

## 5. Peça assinatura 3D (ADICIONAL, decisão do usuário) `#peca`
- **[ETAPA 2: MARCAÇÃO ESPECIAL] Seção de altura de tela para pin:** `<section id="peca" class="fx-pin" data-fx="pin-scrub">` com `min-height: 100svh` (100vh de fallback), fundo `ink`, conteúdo centrado: título display-xl "Desenhados para o seu rosto." (FALTA DADO (call): texto aprovado; proposta), 3 legendas curtas que aparecem em sequência (ex.: armação, lente, ajuste: textos do cliente) e o palco `<div class="fx-stage">` com `<img class="fx-poster" src="assets/3d/oculos-poster.webp" alt="…">`. A etapa 2 entrega só o poster estático centrado e as legendas empilhadas; a etapa 3 troca por sequência de imagens/canvas e prende a seção.
- Sem o adicional: a seção vira a foto larga 21/9 (sem pin), mesmo lugar.

## 6. A Loja `#loja` (creme)
- `lg:grid-cols-2`: foto 4/5 com `border-top-right-radius: 3rem` + foto quadrada sobreposta (`border: 4px solid cream`, `shadow-xl`) / texto (2 parágrafos atuais) + 4 itens numerados 01-04 (Marca própria, Grife, Atendimento próximo, Avaliação no Google). Números "01" em `gold-deep`.
- Mobile: os stat cards 2x2 de hoje (5,0 / 44 / Vila Rosa / WhatsApp) continuam; os números `5,0` e `44` com `data-fx="counter"` e `data-to`. O número real vai no HTML (o contador só anima até ele).
- Botão: um texto só nas duas larguras (hoje muda de "Agendar uma visita" para "Conheça nossa equipe" com o mesmo destino). Proposta: "Agendar uma visita" (WhatsApp). "Conheça nossa equipe" só volta se houver seção de equipe com foto real (FALTA DADO (call)).

## 7. Vitrine `#vitrine` (NOVA: marca própria + grife)
- **[ETAPA 2: MARCAÇÃO ESPECIAL] Trilho de scroll horizontal:** 
```html
<section id="vitrine" class="vitrine" data-fx="hscroll">
  <div class="vitrine-head">eyebrow + h2 + 1 frase + abas "Marca própria | Grife"</div>
  <div class="fx-viewport">            <!-- overflow hidden no desktop -->
    <ul class="fx-track" role="list">  <!-- display:flex; gap 20px -->
      <li class="vitrine-card">foto 4/5 em fundo cream-2, nome do modelo (Cormorant 1.5rem), linha (marca própria / nome da grife), link "Quero este modelo" → WhatsApp com o nome</li>
      … 6 a 10 cartões …
    </ul>
  </div>
</section>
```
- Etapa 2 entrega o trilho rolável nativo: `overflow-x:auto; scroll-snap-type:x mandatory`, cartões 78vw (mobile) / 32vw (md) / 26vw (lg), setas anterior/próximo acessíveis. A etapa 3 converte em scroll horizontal pinado só em >=1024 e sem `prefers-reduced-motion`.
- Abas "Marca própria | Grife": filtro simples (etapa 2 com `hidden`; etapa 3 anima com Flip).
- Conteúdo: FALTA DADO (call): nomes dos modelos da marca própria, quais grifes a loja revende (nomes e se pode usar logotipo), fotos de produto. Até lá: 6 cartões placeholder "Modelo 01..06" com legenda "foto e nome a definir", sem nomes de grife inventados.

## 8. Diferenciais `#diferenciais` (ink)
- `lg:grid-cols-4` (2 col em sm), `article` com filete dourado 30% no topo + ícone 36px + h3 Cormorant + texto `on-dark-muted`.
- Hoje repete "Marca própria" e "Grife" (já ditos nos selos e em #loja). Proposta sem inventar serviço: Óculos de grau (lentes a partir da receita do cliente), Óculos de sol, Ajuste e manutenção, Assistência técnica. Todos já aparecem no site atual. Textos: reaproveitar e confirmar (FALTA DADO (call)).
- `data-fx="reveal-batch"` no grid; o filete do topo desenha com `scaleX` (CSS, dono 2).

## 9. Avaliações (NOVA, creme)
- Título "Quem passou pela loja." (proposta) + nota grande "5,0" Cormorant display + "44 avaliações no Google" + botão "Ver no Google".
- 3 cartões de depoimento: FALTA DADO (call). Só avaliações reais, copiadas do perfil do Google com nome como aparece lá (primeiro nome + inicial) e autorização do cliente. Até lá a etapa 2 usa 3 cartões placeholder com texto "[depoimento real do Google]". Nunca inventar texto.
- Sem widget de terceiros (peso, cookies). Atualização manual em `content.js`.

## 10. Localização `#localizacao` (creme)
- `lg:grid-cols-2`: foto fachada 5/4 (4/3 mobile) / rótulos ENDEREÇO e HORÁRIO (12px .16em `gold-deep`), endereço completo do site atual (conferir com o cliente), horários: Seg-Sex 08:00-18:00, Sáb 08:00-12:00, Dom fechado; link "Ver localização no mapa" + botão "Como chegar" (Google Maps).
- Mapa: sai do rodapé e vem para cá, como fachada clicável (imagem estática do mapa + botão "Carregar mapa"); o `iframe` só entra no clique (peso e privacidade).
- Aviso honesto e visível: "Não realizamos exame de vista." (hoje só na meta description) em texto pequeno, com orientação neutra "Traga sua receita." (confirmar com o cliente).

## 11. FAQ (OPCIONAL)
- `<details>`/`<summary>` nativo, 4-6 perguntas. FALTA DADO (call): perguntas e respostas do cliente (ex.: formas de pagamento, prazo de entrega de lentes, se aceita receita de qualquer profissional). Cortar se não vier conteúdo.

## 12. Contato `#contato` (creme com cartão ink)
- Cartão `ink` com raio 1.5rem (ADAPTADO, era 4px), `lg:grid-cols-[1.2fr_0.8fr]`, letra "A" Cormorant gigante `gold` 15% ao fundo (`data-fx="parallax"`, velocidade baixa), h2 atual, `.btn-gold` grande com `data-fx="magnetic"`, coluna de contatos: telefone/WhatsApp (62) 99847-2767, contato@aerootica.com.br, Instagram @aerootica (FALTA DADO (call): URL real do perfil; hoje o link é `instagram.com/` genérico).

## 13. Rodapé (creme)
- 4 colunas: logo (caixa `ink`) / links (os 6 do menu) / contato + endereço / horários (o mapa foi para a seção 10). Barra de copyright com ano, CNPJ (FALTA DADO (call)), link de privacidade se existir, crédito FARLO.

## FAB WhatsApp
- Fixo `bottom 20px / 28px md`, 58x58, círculo `whatsapp`, sombra `fab`, `aria-label="Conversar no WhatsApp"`. Some quando o cartão de contato está na tela (evita CTA duplicado sobreposto). Mensagem padrão atual: "Olá! Vim pelo site da Aero Ótica e gostaria de atendimento."

## Componentes
| Componente | Spec |
|---|---|
| `.btn-gold` | fundo `gold`, texto `ink` (7,24:1), raio 4px, 14px/500, padding .875rem 1.5rem, altura >= 48px; hover `gold-hover` .2s; active scale .98 |
| `.btn-outline` | borda 1px `ink`; hover fundo `ink` texto `cream` |
| `.btn-gold--lg` | só no contato: padding 1.125rem 2rem, 16px |
| Link de texto | `gold-deep` em fundo claro, `gold` em fundo escuro; sublinhado que cresce no hover (CSS) |
| Eyebrow | 11px, 500, caixa-alta, .2em, `gold-deep` (claro) / `gold` (escuro) |
| Cartão de categoria | ver seção 4 |
| Cartão de vitrine | foto 4/5 sobre `cream-2`, raio 4px, nome + linha + link; hover: foto scale 1.04 .7s + sombra `card-hover` |
| Cartão de depoimento | fundo `cream-2`, 5 estrelas SVG `gold` (decorativas, `aria-hidden`) + texto `ink` + nome + "Google" |
| Foco | `:focus-visible { outline: 2px solid gold-deep; outline-offset: 3px }` (em fundo escuro: `gold`). Substitui o seletor inválido `:{outline:auto}` |

## SEO e semântica (etapa 2 entrega no `<head>`)
- `title` atual; `meta description` nova sem a negação no fim (proposta: "Ótica na Vila Rosa, Goiânia: óculos de grau, de sol e armações de marca própria e grife. Atendimento pelo WhatsApp."; confirmar com o cliente).
- `link rel=canonical`, `og:url`, `og:image` 1200x630 (ver midia.md), `twitter:card=summary_large_image`, favicon/apple-touch-icon.
- JSON-LD `Optician`: `name`, `url`, `telephone` "+55 62 99847-2767", `email`, `address` (PostalAddress do site atual, conferir), `geo` (FALTA DADO), `openingHoursSpecification` (Mo-Fr 08:00-18:00; Sa 08:00-12:00), `sameAs` (Instagram real, perfil Google: FALTA DADO), `image`, `priceRange` só se o cliente informar. Sem `aggregateRating` (o Google não exibe avaliação autorreferente de LocalBusiness; manter a nota só no texto visível).
- Hierarquia: 1 h1, h2 por seção, h3 sem duplicar rótulo entre seções. `lang="pt-BR"`. Todas as imagens com `alt` descritivo (hoje 10/10 ok).

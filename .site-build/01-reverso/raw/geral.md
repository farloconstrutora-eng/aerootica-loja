# Lente GERAL (estrutura + visual + movimento) - aerootica.com.br

Confiança: A = lido no código, M = inferido de imagem, B = palpite/suposição.

## A - ESTRUTURA E CONTEÚDO

### A1. Mapa do site
| Item | Evidência | Função | Conf |
|---|---|---|---|
| One-page única | digest.dom.navegacao: só âncoras `#inicio #loja #diferenciais #localizacao #contato` | Tudo na home; "páginas" são seções | A |
| `#inicio` | `section#inicio` | Hero | A |
| `#loja` | `section#loja` | Apresentação da loja (marca própria/grife) | A |
| `#diferenciais` | `section#diferenciais.bg-ink` | 4 diferenciais em fundo escuro | A |
| `#localizacao` | `section#localizacao` | Fachada, endereço, horário, link de mapa | A |
| `#contato` | `section#contato` | Cartão escuro de CTA + telefone/e-mail/Instagram | A |
| Catálogo "Estilo em cada detalhe" | `section.bg-cream.px-4` sem id | Categorias grau/sol/armações; fora do menu | A |
| Outras URLs (produto, blog, política, 404) | `forms:0`, só âncoras | Não dá para saber se existem; faltaria sitemap | M |

### A2. Home - seções em ordem
| # | Seção | Papel | Composição | Conf |
|---|---|---|---|---|
| 1 | Header | Navegação + CTA | Barra escura sticky, 3 blocos (logo / nav / botão) | A |
| 2 | Hero `#inicio` | Promessa + CTA duplo | `lg:grid-cols-2`, texto à esquerda (`lg:order-1`), foto 4/5 à direita; no mobile a foto vem ANTES do texto (`order-1`) | A |
| 3 | Faixa de 3 selos (Marca própria, Grife, Assistência técnica) | Credenciais rápidas | `bg-ink`, `sm:grid-cols-3`, ícone dourado + rótulo | A |
| 4 | "Estilo em cada detalhe." | Categorias | Título centralizado + 3 cartões 3/4 (`md:grid-cols-3`) + foto larga 21/9 (16/9 mobile) | A |
| 5 | `#loja` "Marca própria e grife no mesmo lugar." | Posicionamento + prova social (5,0 / 44 avaliações) | `lg:grid-cols-2`: foto 4/5 com canto sup. dir. arredondado + foto quadrada sobreposta / texto + 4 itens numerados 01-04 | A |
| 6 | `#diferenciais` "O que você encontra na Aero Ótica." | Benefícios | Fundo escuro, `lg:grid-cols-4`, `article` com filete dourado + ícone + título serif + texto | A |
| 7 | `#localizacao` "Seu próximo olhar começa na loja." | Endereço/horário | `lg:grid-cols-2`: foto fachada 5/4 / texto + horários + link de mapa | A |
| 8 | `#contato` "Encontre os óculos que combinam com você." | CTA final | Cartão escuro arredondado dentro de seção creme, `lg:grid-cols-[1.2fr_0.8fr]`, letra "A" gigante a 15% dourado | A |
| 9 | Rodapé | Navegação, contato, mapa | 4 colunas: logo / links / contato+endereço / iframe Google Maps + barra de copyright | A |

Ritmo de fundos: creme, ESCURO (faixa), creme, creme, creme, ESCURO, creme, creme com cartão escuro, creme (shot-faixa-1..3). As seções 4, 5 e 7 ficam em creme sem divisão além do padding. M

### A3. Navegação
| Item | Detalhe | Conf |
|---|---|---|
| Tipo | `header.sticky.top-0.z-50.bg-ink`, 76px mobile / 88px (`md:h-[88px]`), container 1280px | A |
| Itens desktop | Início, A Loja, Diferenciais, Localização, Contato; `text-[13px] tracking-wide text-cream/80`, hover dourado; só `lg:flex` (>=1024px) | A |
| CTA no header | "Chamar no WhatsApp" `rounded-[4px] bg-gold`, só `lg:inline-flex` | A |
| Mobile | Botão hambúrguer 40x40, `aria-controls="mobile-nav"`, `aria-expanded=false`; o painel #mobile-nav não está no HTML fechado: layout aberto não dá para saber (faltaria captura com menu aberto) | A |
| Tablet 640-1023 | Usa hambúrguer, sem CTA no header | A |
| Rodapé | `nav aria-label="Rodapé"` repete os 5 links + telefone + @aerootica + endereço + mapa | A |
| WhatsApp flutuante | `fixed bottom-5 right-5 md:bottom-7 md:right-7 z-50 h-[58px] w-[58px] rounded-full bg-[#25D366]`, sombra `0 4px 14px rgba(0,0,0,.22)` | A |
| Logo | PNG 220x76 (`h-14`, `md:h-[68px]`); no rodapé dentro de caixa `bg-ink` | A |

### A4. Componentes repetidos
| Componente | Variações | Conf |
|---|---|---|
| `.btn-gold` | Fundo `#c5a267`, texto `#1a1a1a`, raio 4px, padding .875rem 1.5rem, 14px/500. Versão menor no header (`px-4 py-2.5 text-[13px]`). Usado 4x | A |
| `.btn-outline` | Borda 1px `#1a1a1a`; hover inverte. Só no hero | A |
| Cartão de categoria | `a.group` aspect 3/4, `rounded-sm`, gradiente `from-ink/85 via-ink/20 to-transparent`, título serif 24/28px, "Conheça mais →"; cada um abre WhatsApp com mensagem própria | A |
| Item numerado | "01" dourado 12px tracking .14em + título 16px/500 + texto 14px muted | A |
| Cartão de diferencial | `article.border-t.border-gold/30.pt-6`, ícone SVG 36px dourado | A |
| Stat card (só mobile) | `rounded-[4px] border border-line bg-cream-2/60`, número serif 24px (5,0 / 44 / Vila Rosa / WhatsApp) | A |
| Link de contato | ícone 20px dourado + texto `text-cream/75`, hover dourado | A |
| Rótulo + valor | Rótulo 12px caixa-alta `tracking-[0.16em]` dourado; horário em `flex justify-between max-w-xs` | A |
| Mapa | Só `iframe` Google Maps no rodapé (180/200px) + link "Ver localização no mapa" | A |
| Formulário | Nenhum (`forms:0`); contato é WhatsApp/tel/mailto | A |
| Legenda sobre a foto do hero | `bg-ink rounded-[4px] shadow-lg`, "Vem viver essa experiência." canto inf. esq. | A |

### A5. Hierarquia tipográfica e idioma
| Nível | Estilo | Extensão típica | Conf |
|---|---|---|---|
| Rótulo (eyebrow) | 11px, 500, uppercase, `.2em`, dourado | ~4 palavras | A |
| H1 | Cormorant Garamond, 2.35rem, 3rem (sm), 3.5rem (lg), lh 1.12, tracking -.025em; 3ª frase em itálico dourado | ~8 palavras | A |
| H2 | Cormorant, 1.875rem, 3rem (md), tracking tight | 4-7 palavras | A |
| H3 | Cormorant 1.5rem (1.75rem md) em cartões/diferenciais; Outfit 16px/500 nos itens numerados | 1-3 palavras | A |
| Corpo | Outfit 15px (16px md), lh 1.625, cor muted, `max-w` 42-48ch | 1-2 frases | A |
| Micro | 12-14px | - | A |
- Idioma único pt-BR (`lang=pt-BR`); sem versão EN. Copy curta. A

### A6. SEO / semântica
| Item | Estado | Conf |
|---|---|---|
| title | "Aero Ótica \| Óculos e Armações em Goiânia" (local, adequado) | A |
| meta description | Cita Vila Rosa, Goiânia; termina com "Não realizamos exame de vista" (ruim como snippet) | A |
| OG/Twitter | og:title/description/locale/type/site_name; `twitter:card=summary`; SEM `og:image`, `og:url`, canonical | A |
| JSON-LD | Nenhum (`jsonLdTypes:[]`); falta LocalBusiness/Optician | A |
| Headings | 1 h1, 5 h2; h3 "Marca própria" e "Grife" duplicados em seções diferentes | A |
| Ordem | h1 > h2 > h3 sem salto | A |
| Alt | 10 imagens, `semAlt:0`, descritivos | A |
| Outros | `html lang` ok; `aria-label` nos navs; link do Instagram é `https://instagram.com/` genérico | A |

### A7. Conteúdo existente (reaproveitar vs. pedir à cliente)
| Seção | Imagens | Texto/dados | Reaproveitar? | Conf |
|---|---|---|---|---|
| Hero | `loja-interior.jpg` | Eyebrow, h1, 2 linhas de corpo | Texto sim; foto fraca | A/M |
| Selos | 3 ícones SVG | Marca própria, Grife, Assistência técnica | Sim | A |
| Categorias | `cat-grau.jpg`, `cat-sol.jpg`, `cat-armacoes.jpg` (3/4) | 3 títulos + 1 frase | Fotos mais bem resolvidas do site | M |
| Foto larga | `loja-interior.jpg` repetida | - | Trocar | A |
| Loja | `vitrine.jpg` + `oculos-sol.jpg` | 2 parágrafos + 4 itens | Texto sim | A |
| Diferenciais | 4 ícones SVG | 4 títulos+frases | Reescrever (repete seção 5) | A |
| Localização | `fachada.jpg` | Endereço completo, Seg-Sex 08:00-18:00, Sáb 08:00-12:00, Dom fechado | Dados sim; foto refazer | A |
| Contato | só letra "A" | Tel (62) 99847-2767, contato@aerootica.com.br, @aerootica | Sim; confirmar Instagram | A |
- Dados reais: nota Google 5,0 com 44 avaliações; "Não realizamos exame de vista"; mesmo número para tel e WhatsApp. A
- Pedir à cliente: lista de marcas de grife, depoimentos reais, fotos de produto próprias, equipe (o botão desktop "Conheça nossa equipe" só abre WhatsApp), faixa de preços, formas de pagamento (fachada mostra "Parcelamos no cartão sem juros"), perfil real do Instagram. M

## B - SISTEMA VISUAL

### B1. Cores
| Token | Hex | Papel e uso | Conf |
|---|---|---|---|
| cream | `#f5f3ef` | Fundo base: body, seções claras, footer | A |
| cream-2 | `#ebe7df` | Stat cards mobile (60%), caixa do mapa | A |
| ink | `#1a1a1a` | Texto principal; fundo de header, faixa de selos, diferenciais, cartão de contato, caixa do logo | A |
| ink-soft | `#2a2a2a` | Definido, sem uso observado | A |
| gold | `#c5a267` | Acento: botão, eyebrow, itálico do h1, ícones, numeração, filete (30%), links, seleção de texto (40%) | A |
| gold-hover | `#d4b57a` | Hover de botão/link dourado | A |
| muted | `#6b6560` | Corpo em fundo claro | A |
| line | `#1a1a1a1a` | Bordas finas e divisórias | A |
| cream/65-90 | cream com alfa | Texto em fundo escuro: nav 80%, corpo 65%, contato 75%, "Conheça mais" 85% | A |
| WhatsApp | `#25d366` / hover `#20bd5a` | Só o botão flutuante (verde fora da paleta) | A |
- Alternância: creme é o padrão; ink aparece em 2 faixas full-bleed + header + cartão de contato. M
- Contraste: dourado `#c5a267` sobre creme `#f5f3ef` fica perto de 2,3:1 (cálculo próprio; suposição); eyebrow 11px, link do mapa e "01-04" ficam abaixo de 4,5:1. B

### B2. Tipografia
| Item | Valor | Conf |
|---|---|---|
| Display | Cormorant Garamond (Google, livre), `--font-cormorant`, normal+itálico 400-700 | A |
| Corpo/UI | Outfit (Google, livre), variável 100-900, `--font-outfit` | A |
| Pesos usados | 400 display; 500 botões, títulos pequenos, eyebrow; 600 só crédito do rodapé | A |
| Escala px | 11 / 12 / 13 / 14 / 15 / 16 / 24 / 28 / 30 / 38 (2.35rem) / 48 / 56 (3.5rem); decorativo 14rem/18rem | A |
| Fluidez | Sem `clamp()`; saltos por breakpoint (`sm:text-5xl`, `md:text-5xl`, `lg:text-[3.5rem]`) | A |
| Entrelinha | H1 1.12; H2 `leading-tight` 1.25 (no h2 "Estilo" vale o do text-5xl = 1); corpo 1.625; cartões 1.33 | A |
| Tracking | Títulos -0.025em; eyebrow 0.2em; rótulos 0.16em; numeração 0.14em; nav 0.025em | A |
| Caixa-alta | Só eyebrow e rótulos ENDEREÇO/HORÁRIO | A |
| Itálico dourado | `span.italic.text-gold` no fim do h1 ("Sua melhor versão."), só no h1 | A |
| Fallback | Outfit Fallback (Arial) e Cormorant Fallback (Times) com size-adjust | A |
- Cormorant em 400 é fina; o circunflexo de "você" aparece solto no render de shot-faixa-2/3. M

### B3. Espaçamento
| Item | Valor | Conf |
|---|---|---|
| Unidade | `--spacing:.25rem` (4px) | A |
| Padding de seção | `py-16` (64px) mobile, `md:py-24` (96px) | A |
| Hero | `py-10 md:py-14 lg:py-16` | A |
| Faixa de selos | `py-9 md:py-8` | A |
| Gutter | `px-4` (16px), `md:px-8` (32px) | A |
| Largura máxima | `max-w-[1280px]` em todas; texto 42-48ch; cabeçalho de seção 42rem | A |
| Gaps | cartões `gap-4 md:gap-5`; 2 col `gap-12 lg:gap-16`; diferenciais `gap-10 lg:gap-12` | A |
| Breakpoints | 40rem (640), 48rem (768), 64rem (1024) | A |

### B4. Forma
| Item | Valor | Conf |
|---|---|---|
| Raio base | 4px (`rounded-[4px]`, `--radius-sm:.25rem`): botões, cartões, fotos | A |
| Raio assinatura | `.img-hero-shape{border-top-right-radius:4.5rem}` (hero); `.img-soft-tr{border-top-right-radius:3rem}` (foto de `#loja`). Só o canto sup. direito | A |
| Círculo | WhatsApp `rounded-full` | A |
| Bordas | 1px line (10%), 1px ink no outline, `border-gold/30` filete, `border-4 border-cream` na foto sobreposta | A |
| Sombras | `shadow-lg` legenda hero; `shadow-xl` foto sobreposta; `0 4px 14px rgba(0,0,0,.22)` WhatsApp | A |
| Overlays | Gradiente `to top` ink 85% > ink 20% > transparente nos cartões; nenhum no hero | A |
| Decorativo | "A" serifado `text-[14rem] md:text-[18rem] text-gold/15`, `-right-4 bottom-[-2rem]` no cartão de contato | A |

### B5. Imagem
| Item | Valor | Conf |
|---|---|---|
| Proporções | Hero 5/4 (mobile, `max-h-[52vh]`) e 4/5 (`lg`, `max-h-[640px]`); categorias 3/4; faixa 16/9 e 21/9; loja 4/5; sobreposta 1/1; fachada 4/3 e 5/4 | A |
| Ajuste | `object-cover` sem `object-position` (foco centralizado) | A |
| Tratamento | Nenhum filtro; só gradiente nos cartões e zoom no hover | A |
| Formatos | 8 JPG + 2 PNG (logo); 0 srcset, 0 `picture`, 0 WebP; `loading=lazy` em 8 | A |
| Qualidade | Fotos de loja parecem de celular, grande-angular, perspectiva inclinada, pilares brancos em primeiro plano, luz mista; fachada com carro vermelho e cartazes de preço; as 3 de categoria (mármore, luz suave) parecem de estúdio | M |
| Repetição | `loja-interior.jpg` usada 2x (hero e faixa larga) | A |
| Galeria | Cartões `gap-4 md:gap-5`; foto larga `mt-4 md:mt-5` | A |
| Peso/resolução reais | não dá para saber (faltaria tamanho dos arquivos de `/fotos/`) | - |

### B6. Botões e links
| Estado | `.btn-gold` | `.btn-outline` | Link de texto | Conf |
|---|---|---|---|---|
| Normal | bg gold, texto ink, raio 4px, 14px/500, pad 14x24px | borda 1px ink, texto ink | dourado 14px/500 ou `cream/80` | A |
| Hover | bg `#d4b57a` (.2s) | bg ink + texto creme (.2s) | gold / gold-hover (.15s) | A |
| Ativo | `scale(.98)` .15s | `scale(.98)` | - | A |
| Foco | Sem estilo próprio; `:{outline:auto}` no reset é seletor inválido, foco fica no padrão do navegador | - | - | A |
| Tamanho | ~48px de altura; header ~40px (`py-2.5`, 13px) | ~48px | alvo pequeno | M |
| Mobile | `w-full` até 640px, `sm:w-auto` | idem | - | A |
- Hovers só sob `@media (hover:hover)`. A

### B7. Responsivo
| Faixa | Mudança | Conf |
|---|---|---|
| <640 | 1 coluna; foto do hero antes do texto, `max-h-[52vh]`; botões 100%; header 76px; selos empilhados; stat cards 2x2 no lugar dos itens 01-04; CTA da loja "Agendar uma visita" | A |
| >=640 | Selos em 3 col; diferenciais 2 col; botões lado a lado; h1 3rem | A |
| >=768 | Padding 96px; gutter 32px; header 88px; categorias 3 col; itens 01-04 visíveis; foto larga 21/9; CTA vira "Conheça nossa equipe"; WhatsApp a 28px da borda | A |
| >=1024 | Nav + CTA no header; hero e loja 2 col; diferenciais 4 col; contato 1.2fr/.8fr; footer 4 col; h1 3.5rem | A |
| Antipadrão | Texto do mesmo botão muda entre mobile e desktop, mesmo destino | A |

### B8. tokens
```json
{
  "color": {
    "bg": "#f5f3ef", "bg-alt": "#ebe7df", "ink": "#1a1a1a", "ink-soft": "#2a2a2a",
    "gold": "#c5a267", "gold-hover": "#d4b57a", "muted": "#6b6560",
    "line": "rgba(26,26,26,.10)", "on-dark": "#f5f3ef", "on-dark-muted": "rgba(245,243,239,.65)",
    "whatsapp": "#25d366", "whatsapp-hover": "#20bd5a"
  },
  "font": {
    "display": "'Cormorant Garamond', 'Times New Roman', serif",
    "body": "'Outfit', system-ui, sans-serif"
  },
  "size": {
    "eyebrow": "11px", "small": "14px", "body": "15px", "body-md": "16px",
    "h3": "1.5rem", "h2": "clamp(1.875rem,4vw,3rem)", "h1": "clamp(2.35rem,5vw,3.5rem)"
  },
  "leading": {"h1": 1.12, "heading": 1.25, "body": 1.625},
  "tracking": {"heading": "-0.025em", "eyebrow": "0.2em", "label": "0.16em", "index": "0.14em"},
  "space": {"unit": "4px", "section-y": "clamp(64px,8vw,96px)", "gutter": "clamp(16px,3vw,32px)", "max": "1280px", "measure": "48ch"},
  "radius": {"base": "4px", "shape-hero": "72px", "shape-soft": "48px", "pill": "9999px"},
  "shadow": {"md": "0 10px 15px -3px rgba(0,0,0,.1)", "lg": "0 20px 25px -5px rgba(0,0,0,.1)", "fab": "0 4px 14px rgba(0,0,0,.22)"},
  "motion": {"fast": ".15s", "base": ".2s", "image": ".7s", "ease": "cubic-bezier(.4,0,.2,1)"},
  "breakpoint": {"sm": "640px", "md": "768px", "lg": "1024px"}
}
```
(Os `clamp()` de h1/h2, section-y e gutter são proposta de upgrade; o original usa saltos fixos. B)

## C - MOVIMENTO E INTERAÇÃO
Sem `@keyframes` (digest.keyframes=[]) e sem biblioteca (digest.marcadoresDeMovimento=[]). O reveal vem de estilo inline no HTML.

| Nome | Seletor/seção | Gatilho | Propriedade | Duração | Easing | Atraso/stagger | Dific. | Receita CSS | Dono |
|---|---|---|---|---|---|---|---|---|---|
| Reveal de blocos | Wrappers de hero, títulos, cartões, itens, contato (`style="opacity:0;transform:translateY(20-24px)"`) | Entrada na viewport (suposição: JS do Next, não confirmado; faltaria js-extract) | opacity 0>1, translateY 20-24px>0 | não dá para saber | não dá para saber | não dá para saber | Baixa | `.reveal{opacity:0;transform:translateY(24px);transition:opacity .7s var(--ease),transform .7s var(--ease)} .reveal.in{opacity:1;transform:none}` + IntersectionObserver ~10 linhas; `transition-delay:calc(var(--i)*80ms)` | 2 |
| Zoom da foto do cartão | `.group img` (categorias) | hover (`@media(hover:hover)`) | scale 1 > 1.04 | `.7s` (`.duration-700`) | `cubic-bezier(.4,0,.2,1)` | - | Baixa | `.card:hover img{scale:1.04}` + `transition:scale .7s var(--ease)` + `overflow:hidden` | 2 |
| Cor de "Conheça mais" | `.group p` | hover do cartão | color cream/85 > gold | .15s | cubic-bezier(.4,0,.2,1) | - | Baixa | `.card:hover .more{color:var(--gold)}` | 2 |
| Botão dourado | `.btn-gold` | hover / active | background > `#d4b57a`; scale(.98) | .2s fundo, .15s transform | `ease` (não declarado) | - | Baixa | `transition:background .2s,transform .15s` | 2 |
| Botão outline | `.btn-outline` | hover / active | bg > ink, color > cream; scale .98 | .2s / .15s | `ease` | - | Baixa | idem | 2 |
| Links nav/rodapé/contato | `.hover:text-gold` + `.transition` | hover | color > gold | .15s | cubic-bezier(.4,0,.2,1) | - | Baixa | `a{transition:color .15s var(--ease)}` | 2 |
| WhatsApp flutuante | `a.fixed.bottom-5` | hover / active | bg > `#20bd5a`; scale 1.04 / .95 | .15s | cubic-bezier(.4,0,.2,1) | - | Baixa | `transition:background .15s,scale .15s` | 2 |
| Scroll suave | `html{scroll-behavior:smooth}` | clique em âncora | rolagem | do navegador | do navegador | - | Baixa | já é CSS; somar `scroll-margin-top:88px` nas seções (não existe no original e o header é sticky) | 2 |
| Menu mobile | `[aria-controls=mobile-nav]` + `#mobile-nav` | clique | abre/fecha painel | não dá para saber (painel ausente do HTML fechado) | idem | - | Média | classe `.open` com `grid-template-rows:0fr>1fr` + `transition .3s`; JS ~8 linhas (aria-expanded, Esc, fechar ao clicar em link) | 2 |
| Header sticky | `header.sticky.top-0` | rolagem | fixo, sem encolher nem mudar cor | - | - | - | Baixa | `position:sticky;top:0`; opcional `.scrolled` com sombra | 2 |
| Reduced motion | `@media(prefers-reduced-motion:reduce)` | preferência do SO | `scroll-behavior:auto`; transition/animation-duration `.01ms !important` | - | - | - | Baixa | copiar o bloco e garantir `.reveal{opacity:1;transform:none}` nesse modo | 2 |
| Foco de teclado | todos | Tab | nenhum estilo customizado | - | - | - | Baixa | `:focus-visible{outline:2px solid var(--gold);outline-offset:3px}` | 2 |
- Não há parallax, vídeo, carrossel, contador, cursor customizado nem nada dono 3 no original. A
- Opções premium (proposta fora do original, todas CSS+IntersectionObserver, dono 2): clip/máscara de imagem no reveal, linha dourada com `scaleX` .8s, contador 5,0/44. B

## D - PONTOS FRACOS (upgrade)
| # | Fraqueza | Evidência |
|---|---|---|
| 1 | Foto do hero amadora: celular, grande-angular, inclinada, pilares brancos cortando o quadro | shot-desktop, shot-mobile |
| 2 | Mesma foto no hero e na faixa larga 21/9, com o mesmo defeito | `loja-interior.jpg` 2x no HTML; shot-faixa-1 |
| 3 | Fachada com carro vermelho e cartazes de preço; destoa do tom premium | shot-faixa-3 |
| 4 | Só as 3 fotos de categoria têm cara de estúdio; falta linguagem fotográfica única | shot-faixa-1 vs shot-faixa-2 |
| 5 | Prova social fraca: só "5,0 / 44 avaliações" em texto pequeno; sem depoimentos nem marcas | HTML `#loja` item 04 |
| 6 | Conteúdo duplicado: "Marca própria" e "Grife" em selos, itens 01-04 e diferenciais | h3 do digest |
| 7 | "Conheça nossa equipe" não leva a equipe alguma, abre WhatsApp | HTML `#loja` botão |
| 8 | Instagram aponta para `instagram.com/` genérico | href em `#contato` e rodapé |
| 9 | Contraste baixo do dourado sobre creme em textos pequenos (eyebrow 11px, "01", link do mapa) | `#c5a267` / `#f5f3ef` (cálculo próprio) |
| 10 | SEO: sem JSON-LD, sem og:image/canonical, `twitter:card=summary`, description termina com negação | digest.dom |
| 11 | Imagens JPG sem srcset nem WebP | digest.midia (`srcset:0`, jpg 8) |
| 12 | Sem foco visível customizado; `:{outline:auto}` inválido | all.slim.css linha 69 |
| 13 | Movimento mínimo (fade-up + hover); reveal deixa `opacity:0` inline e depende de JS de framework | HTML inline `opacity:0` |
| 14 | Categorias abrem WhatsApp; sem catálogo, marcas ou preços | links `wa.me` por categoria |
| 15 | Seções 4, 5 e 7 seguidas em creme, ritmo monótono; ícones de selos pequenos (28px) | shot-faixa-1, shot-desktop |

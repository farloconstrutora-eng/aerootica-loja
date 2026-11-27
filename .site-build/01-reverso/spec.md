# Spec: Aero Ótica, site novo (upgrade premium do site atual)

Fonte da verdade para as etapas 2 (estrutura gráfica) e 3 (animação, 3D, interação). Modelo = o site atual do próprio cliente, https://aerootica.com.br/ (coletado em 27/11/2026). Arquivos irmãos: `tokens.json`, `estrutura.md`, `movimento.md`, `midia.md`. Briefing completo ainda não chegou: o que depende dele está marcado **FALTA DADO (call)** com a recomendação ao lado. Nenhum fato do negócio foi inventado.

## 1. Resumo executivo (1 página)

**O que é:** a mesma Aero Ótica, uma ótica na Vila Rosa (Goiânia) com marca própria e grife, que vende pelo WhatsApp, agora com cara de loja de luxo. Site de uma página, pt-BR, HTML/CSS/JS puros, sem build, abre por `file://`.

**O que fica (identidade):** fundo creme `#f5f3ef`, preto `#1a1a1a`, dourado `#c5a267`, Cormorant Garamond nos títulos e Outfit no texto, o canto superior direito arredondado das fotos, o H1 "Seu olhar. Seu estilo. Sua melhor versão." com a última frase em itálico dourado, a letra "A" gigante no contato, o botão verde de WhatsApp e todo o conteúdo real (textos, horários, telefone, nota 5,0 com 44 avaliações).

**O que muda (upgrade):**
1. **Fotografia profissional** no lugar das fotos de celular (hero, fachada, loja). É o maior ganho de "premium" e não depende de código.
2. **Movimento de entrada refinado:** o título do hero sobe linha a linha por máscara, a foto revela de baixo para cima, cartões entram em lote, números contam. Tudo leve e desligável.
3. **Vitrine nova** de marca própria e grife em trilho horizontal (pinado no desktop, deslizável no celular), cada peça com "Quero este modelo" que abre o WhatsApp já com o nome.
4. **Peça 3D (adicional FARLO, decisão do usuário):** um óculos da marca própria girando conforme a pessoa rola, numa seção de tela cheia.
5. **Prova social de verdade:** seção de avaliações do Google com depoimentos reais (FALTA DADO (call)).
6. **SEO local e acessibilidade:** JSON-LD `Optician`, `og:image`, canonical, contraste AA, foco visível, menu mobile acessível, imagens WebP com `srcset`.

**Divisão:** etapa 2 entrega tudo navegável e bonito só com CSS + IntersectionObserver (itens dono 2 de `movimento.md`) e a marcação especial já pronta (wrapper de scroll suave, trilho `.fx-track`, seção de tela para pin). Etapa 3 liga GSAP (itens dono 3) e a peça 3D, sem quebrar o fallback.

**Não prometer:** preço, prazo, resultado de saúde, exame de vista (a loja informa que não realiza).

## 2. Decisões de design (em linguagem direta)

1. **Creme é a base, preto é o palco.** Ritmo de fundos: creme (hero) → preto (selos) → creme (categorias) → preto (peça 3D) → creme (loja, vitrine) → preto (diferenciais) → creme (avaliações, localização) → cartão preto (contato). Isso quebra a sequência monótona de 3 seções creme seguidas de hoje.
2. **Dourado em dois tons.** O dourado da marca `#c5a267` continua em botões, ícones, filetes e em qualquer texto sobre preto (7,24:1). Sobre creme ele dá só 2,17:1 (medido), ilegível em texto pequeno; ali usamos o `gold-deep #7d5f2c` (5,34:1). Isso inclui o itálico do H1: **ADAPTADO: contraste AA**. O botão dourado com texto preto (7,24:1) não muda.
3. **Tipografia mais editorial.** Mesmas fontes e pesos (Cormorant 400, Outfit 400/500). O H1 cresce até 4.5rem em telas largas e os títulos passam a ser fluidos com `clamp()` (o original salta por breakpoint). **ADAPTADO: hero mais editorial, sem salto entre larguras.**
4. **Mais respiro.** Padding de seção 64px (celular) / 96px (tablet) mantidos; 128px no desktop >=1280. **ADAPTADO.**
5. **Forma:** raio 4px em botões, cartões e fotos (atual); canto superior direito 4.5rem no hero e 3rem na foto da loja (atual, assinatura). Só o cartão de contato ganha raio 1.5rem (**ADAPTADO**: destaque do CTA final).
6. **Um CTA, um destino, um texto.** Todos os botões principais levam ao WhatsApp `5562998472767` com mensagem própria por contexto. O botão de `#loja` passa a dizer "Agendar uma visita" em todas as larguras (hoje muda para "Conheça nossa equipe" no desktop e não existe equipe na página).
7. **Conteúdo sem repetição.** "Marca própria" e "Grife" aparecem nos selos e na loja; saem dos diferenciais, que passam a ser Óculos de grau, Óculos de sol, Ajuste e manutenção, Assistência técnica (todos já citados no site atual).
8. **Honestidade visível.** "Não realizamos exame de vista." sai do fim da meta description (onde atrapalha o Google) e vai para a seção de localização, em texto pequeno, com "Traga sua receita." (confirmar com o cliente).
9. **WhatsApp verde fica.** O verde `#25d366` é reconhecimento imediato; continua só no FAB. O FAB some quando o cartão de contato está na tela.
10. **Movimento com freio.** Nada de cursor customizado, nada de animação que atrase a leitura. Pin e scroll horizontal só no desktop. `prefers-reduced-motion` desliga tudo que não é fade curto.

## 3. Tokens adaptados (de propósito) e notas do verificador
| Token | Valor | Original | Motivo |
|---|---|---|---|
| `color.gold-deep` | `#7d5f2c` | não existe | ADAPTADO: dourado mais escuro para contraste AA em texto sobre creme (5,34:1 no `cream`, 4,80:1 no `cream-2`). Uso só em texto/ícone pequeno sobre fundo claro |
| `size.h1` | teto 4.5rem | 3.5rem (lg) | ADAPTADO: hero mais editorial no desktop largo |
| `size.display-xl` | `clamp(3rem, 7vw, 5.5rem)` | não existe | ADAPTADO: título da peça 3D e da vitrine |
| `size.deco-letter` | clamp 14rem → 18rem | 14rem / 18rem fixos | ADAPTADO: só fluidez, mesmos limites |
| `space.section-y-lg` | 128px | 96px | ADAPTADO: respiro no desktop largo |
| `space.header-scrolled` | 64px | não existe (header não muda) | ADAPTADO: header encolhe ao rolar |
| `radius.card-lg` | 1.5rem | 4px | ADAPTADO: cartão de contato |
| `radius.circle` | 50% | `rounded-full` (Tailwind) | equivalente, só notação |
| `shadow.card-hover` | sombra quente dourada | não existe | ADAPTADO: hover da vitrine |
| `motion.reveal` / `reveal-long` / `stagger` | .9s / 1.2s / 80ms | não legível no bundle (INCERTO 1) | ADAPTADO: durações do movimento novo |
| `motion.gsap-ease*` | `power3.out`, `expo.out`, `none` | "ease"/"easeOut" no bundle | ADAPTADO: eases GSAP do movimento novo |
| `breakpoint.xl` | 80rem | não existe (há `max-w` 1280px) | ADAPTADO: ajuste fino do desktop largo |
| `z.progress`, `z.menu` | 60, 70 | só z-50 | ADAPTADO: camadas novas |
| `tracking.*` (`-.025em`, `.025em`, `.2em`, `.16em`, `.14em`) e `size.micro` (`.75rem`) | — | **existem na fonte** (`--tracking-tight`, `--tracking-wide`, `letter-spacing` do digest, `--text-xs`) | não é adaptação: o verificador acusa por causa do zero à esquerda (procura `0.2em`, a fonte escreve `.2em`) |

## 4. Tabela de confiança
A = lido no código (CSS/digest); M = visto nas capturas; B = proposta/suposição.
| Item | Conf. | Observação |
|---|---|---|
| Paleta (cream, cream-2, ink, ink-soft, gold, gold-hover, muted, line, verdes do WhatsApp) | A | `:root` do CSS |
| Contraste gold/cream 2,17:1; gold/ink 7,24:1; muted/cream 5,18:1 | A | calculado com os hex reais (a lente estimava 2,3:1) |
| Fontes Cormorant Garamond + Outfit, pesos 400/500/600 | A | `@font-face` e variáveis |
| Escala de texto, tracking, entrelinhas | A | utilitários Tailwind no CSS |
| Espaçamento, container 1280px, breakpoints 640/768/1024 | A | CSS |
| Raios 4px, 4.5rem, 3rem; sombras lg/xl/fab | A | CSS (a lente chamava a `shadow-lg` de "md" e omitia a 2ª camada; corrigido pelo código) |
| Ordem e conteúdo das seções, headings, links de WhatsApp | A | digest.dom |
| Header 76/88px, FAB 58px, aspect ratios das fotos | A | CSS |
| Transições de hover (.15s, .2s, .7s, `cubic-bezier(.4, 0, .2, 1)`) | A | CSS e estados.md |
| Mecanismo e duração do reveal original | B | INCERTO 1 |
| Layout do menu mobile aberto | B | INCERTO 2 |
| Qualidade das fotos (celular x estúdio) | M | capturas |
| Origem/licença das 3 fotos de categoria | B | INCERTO 3 |
| Nota 5,0 / 44 avaliações | A (no site em 27/11) | pode estar desatualizada: FALTA DADO (call) |
| Endereço completo, horários, telefone, e-mail | A | copiar do site atual; conferir NAP com o cliente |
| Perfil real do Instagram | — | link atual é `instagram.com/` genérico: FALTA DADO (call) |
| Marcas de grife, modelos da marca própria, depoimentos, equipe, formas de pagamento, CNPJ | — | FALTA DADO (call) |
| Toda a parte nova (vitrine, 3D, avaliações, FAQ, movimento novo) | B | proposta desta spec |

## 5. Conflitos resolvidos e INCERTOs
Só houve uma lente (geral); os conflitos foram entre ela, `estados.md`, o código e as capturas.
- **Resolvido (código):** sombras: `shadow-lg` = `0 10px 15px -3px #0000001a, 0 4px 6px -4px #0000001a` e `shadow-xl` = `0 20px 25px -5px …, 0 8px 10px -6px …` (a lente tinha só a 1ª camada e nomes trocados).
- **Resolvido (código):** contraste dourado sobre creme é 2,17:1, não ~2,3:1.
- **Resolvido (estados.md + lente):** botão do menu tem `aria-expanded=false` mas `aria-label="Fechar menu"` com o menu fechado. É bug; o site novo alterna o rótulo.
- **Resolvido (lente, CSS):** o FAB do WhatsApp faz hover scale 1.04 e active scale .95 (`active:scale-95`), confere.
- **INCERTO 1 (reveal original):** A) "JS do Next, não confirmado" (lente). B) Framer Motion (`.animate(`, `IntersectionObserver`, ease `"easeOut"` nos chunks, js-extract.md). Duração/atraso não legíveis. Recomendação: irrelevante para o site novo; usar `movimento.md` #8/#10.
- **INCERTO 2 (menu mobile aberto):** o painel `#mobile-nav` não está no HTML fechado e não foi capturado aberto. Versões possíveis: gaveta lateral ou painel suspenso. Recomendação: painel de tela cheia `ink` descrito em `estrutura.md` §1; quem quiser fidelidade abre o site no celular e confere.
- **INCERTO 3 (fotos de categoria):** A) fotos próprias de estúdio. B) banco de imagem (a qualidade destoa muito das outras). Recomendação: perguntar ao cliente antes de reaproveitar; se for banco, conferir licença.

## 6. Upgrade premium (enxuto)
| Upgrade | Onde | Dono | Depende de |
|---|---|---|---|
| Abertura do hero por máscara (SplitText) + revelação da foto | hero | 3 | nada |
| Reveals e filetes dourados que se desenham | todas | 2 | nada |
| Vitrine marca própria + grife em trilho horizontal | `#vitrine` | 2 (base) + 3 (pin) | FALTA DADO (call): modelos, grifes, fotos |
| Óculos 3D girando no scroll | `#peca` | 3 | **adicional, decisão do usuário**; modelo real da marca própria |
| Avaliações do Google (texto real, sem widget) | seção Avaliações | 2 | FALTA DADO (call): depoimentos e link do perfil |
| Contador 5,0 / 44 | `#loja`, Avaliações | 3 | número atualizado |
| Botão magnético no CTA final, barra de progresso dourada, scroll suave no desktop | contato, global | 3 | nada |
| SEO local: JSON-LD `Optician`, canonical, `og:image`, description nova | `<head>` | 2 | endereço/geo/Instagram confirmados |
| Acessibilidade: AA, foco visível, menu acessível, alvos de toque 44px, skip link | global | 2 | nada |
| Fotos profissionais | hero, loja, fachada, vitrine | cliente/FARLO | sessão de fotos |

**Orçamento da peça 3D (adicional):**
- Recomendado (funciona por `file://`): sequência de 72 quadros WebP renderizados no Blender. ~1,8-2,5 MB no desktop, ~1-1,3 MB no celular, carregada sob demanda (fora da 1ª tela, então não pesa o LCP). Mais GSAP já usado no resto. Qualidade de render (reflexo de lente, metal) melhor que tempo real.
- Alternativa interativa (girar com o dedo): three.js local (~600 KB min / ~150 KB gzip) + GLTFLoader + `oculos.glb` <= 1,5 MB ≈ 2,2 MB. **Não roda em `file://`** (módulos e `fetch` bloqueados); só hospedado.
- As duas exigem poster estático, fallback sem WebGL/JS e `prefers-reduced-motion` = poster.

## 7. Tecnologia: receita mínima
(de `fonte/tecnologia.auto.md`: site atual é Next.js, modo "rápido", sem GSAP/WebGL, 0 keyframes, 9 regras de transição, CSS próprio 37 KB, 10 imagens JPG/PNG sem srcset, 1 iframe, 0 JSON-LD, 1 script no `<head>` bloqueando.)
- **Base (etapa 2):** `index.html` + `css/style.css` (tokens como variáveis CSS) + `js/main.js` (menu, header rolado, scroll-spy, reveals por IntersectionObserver, abas da vitrine com `hidden`, fachada do mapa) + `js/content.js` (horários, telefone, mensagens de WhatsApp, depoimentos: fácil de editar). Fontes Cormorant Garamond e Outfit **auto-hospedadas** em `assets/fonts/` (woff2, `font-display: swap`, só os pesos usados: Cormorant 400/400 itálico/500, Outfit variável), com `size-adjust` de fallback como o atual. Imagens WebP com `srcset`, `width/height`, `loading="lazy"` fora da 1ª tela e `fetchpriority="high"` na foto do hero.
- **Avançado (etapa 3):** GSAP + ScrollTrigger + SplitText + Flip + ScrollSmoother em `js/vendor/` (UMD, versão fixa, `defer`), `js/fx.js` com `gsap.matchMedia()` (desktop/mobile/reduced-motion). Entra porque `movimento.md` tem itens dono 3.
- **3D (se contratado):** quadros WebP em `assets/3d/seq/` + `oculos-poster.webp`; three.js só se o usuário escolher a versão interativa e aceitar que exige hospedagem.
- **Sem:** framework, build, CDN em tempo de execução, widget de avaliações, pixel/analytics (só com pedido; aí entra página de privacidade).

**Riscos técnicos**
- ScrollSmoother x elementos fixos: header, menu, FAB e barra precisam ficar fora do wrapper (marcação já prevista em `estrutura.md`). Âncoras do menu precisam passar pelo `smoother.scrollTo`.
- Pin + scroll horizontal + imagens lazy: alturas mudam depois do carregamento; chamar `ScrollTrigger.refresh()` após `load` e após o filtro da vitrine.
- `file://`: módulos ES, `fetch`, GLTFLoader e decoders Draco/Meshopt de CDN não funcionam. A receita recomendada evita todos.
- Iframe do Google Maps é o único terceiro e pesa: entra só no clique.
- Fontes auto-hospedadas por `file://`: testar no Firefox (política de origem de arquivo local) além do Chrome.
- SplitText depende das fontes carregadas: disparar a abertura em `document.fonts.ready` para não quebrar linha errada.

## 8. Perfil de nicho e restrições (confirmar com o cliente)
Perfil mais próximo: **Loja local / serviços**, com cuidados do perfil **Saúde** porque óculos de grau tocam em visão. Ótica não tem a regulação de publicidade de médicos, mas:
- **Exame de vista:** a loja declara que não realiza. Não usar "exame", "consulta", "avaliação da visão", "teste de vista" em nenhum texto. Confirmar com o cliente.
- **Receita:** óculos de grau são feitos a partir da receita do profissional que o cliente traz. Escrever assim, sem orientar o cliente sobre grau. Confirmar com o cliente.
- **Promessas de saúde:** nada de "protege sua visão", "lente que corrige", "100% proteção UV", "reduz cansaço" sem o cliente fornecer a especificação do produto. Confirmar com o cliente.
- **Depoimentos:** só reais, com permissão; nada que sugira resultado de saúde. Confirmar com o cliente.
- **LGPD:** sem formulário, os dados vão pelo WhatsApp; se entrar analytics, avisar e criar política de privacidade. Confirmar com o cliente.
- **Marcas de terceiros:** logotipo de grife só com permissão ou material oficial do fornecedor. Confirmar com o cliente.
- **Schema:** `Optician` (subtipo de `MedicalBusiness` no schema.org) descreve ótica que vende óculos; se o cliente preferir não ser associado a negócio médico, usar `Store`. Confirmar com o cliente.

## 9. Decisões que o usuário precisa confirmar
1. **Peça 3D (adicional):** incluir o óculos girando no scroll? Recomendação: sim, na versão por sequência de imagens (abre por `file://`, ~2 MB sob demanda), com um modelo real da marca própria; a versão three.js interativa só se o site for hospedado.
2. **Sessão de fotos profissional** (hero, fachada, loja, 6-10 produtos): fazer antes da entrega ou lançar com placeholders/fotos atuais? Recomendação: agendar a sessão; a primeira versão sai com as fotos atuais boas (categorias) e placeholders marcados no lugar das ruins.
3. **Vitrine de grife:** listar marcas pelo nome, com logotipo ou não mostrar grife? Recomendação: nomes em texto Cormorant (sem logotipo) até haver permissão, e só as grifes que o cliente confirmar na call.
4. **Avaliações:** copiar 3 avaliações reais do Google para o site (texto estático) ou só mostrar nota + link? Recomendação: 3 textos reais com nome como aparece no Google e link "Ver todas no Google"; sem widget.
5. **Escopo de páginas:** uma página só (como hoje) + FAQ opcional, ou páginas separadas por coleção? Recomendação: uma página com âncoras; FAQ só se o cliente mandar as respostas. FALTA DADO (call).

## 10. Riscos
- **Briefing incompleto:** pacote, prazos, o que o cliente não quer e conteúdo da vitrine vêm da call. Seções novas podem sair cheias de placeholder; nesse caso cortar a vitrine e as avaliações vence mostrar caixa vazia.
- **Fotografia:** sem sessão nova, o upgrade de código não esconde o hero de celular. É o risco nº 1 para "parecer premium".
- **Dados desatualizados:** nota/quantidade de avaliações, horário e Instagram precisam de conferência no dia da entrega.
- **Peso do 3D no celular:** mesmo sob demanda, 1 MB extra em 4G; desligar a sequência em `saveData`/conexão lenta e mostrar o poster.
- **Identidade:** dourado escuro (`gold-deep`) em textos muda um pouco a leitura do itálico do H1; o cliente precisa ver e aprovar.
- **Movimento demais:** pin + horizontal + 3D na mesma página pode cansar; a etapa 3 segue a ordem de prioridade de `movimento.md` e corta do fim.
- **Direitos:** logotipos de grife e fotos de categoria de origem incerta (INCERTO 3).

## 11. Primeira versão pronta significa
1. `index.html` abre por `file://` (Chrome e Firefox) sem erro no console e sem nenhum recurso de CDN em tempo de execução.
2. As 13 seções/blocos de `estrutura.md` existem na ordem, e os 6 links do menu levam à seção certa sem o título ficar escondido atrás do header (`scroll-margin-top` 88px).
3. Todos os valores de cor, fonte, raio e espaçamento vêm de variáveis CSS geradas de `tokens.json`; nenhum hex solto fora delas.
4. Todo texto sobre creme bate >= 4,5:1 de contraste (dourado em texto usa `gold-deep`); conferido em 375, 768 e 1440 px.
5. Todo botão e link de WhatsApp abre `wa.me/5562998472767` com mensagem própria do contexto; o botão de `#loja` tem o mesmo texto em todas as larguras.
6. Menu mobile abre e fecha com clique, Esc e clique em link; `aria-expanded` e `aria-label` alternam; foco visível em todos os interativos via Tab.
7. Sem JavaScript, nenhum conteúdo fica invisível (zero `opacity:0` inline no HTML).
8. Com `prefers-reduced-motion: reduce`, não há pin, scroll horizontal, scroll suave nem parallax; a vitrine vira trilho nativo com `scroll-snap`.
9. Todas as imagens em WebP com `srcset`, `width/height` e `alt`; foto do hero com `fetchpriority="high"`; nenhuma imagem acima de 300 KB.
10. `<head>` tem title, description nova, canonical, `og:image` 1200x630, `twitter:card=summary_large_image` e JSON-LD `Optician` válido (sem `aggregateRating`).
11. Todo item "FALTA DADO (call)" aparece como placeholder visível e marcado (nunca texto inventado) e está listado em `handoff.md` como pendência do cliente.
12. Página sem rolagem horizontal em 375 px e alvos de toque com no mínimo 44x44 px.

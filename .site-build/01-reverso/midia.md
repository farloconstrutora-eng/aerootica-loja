# Mídia: o que o site atual usa x o que o site novo precisa

Regra: só imagem do cliente (ou produzida para ele). O que faltar vira **placeholder** (bloco `cream-2` com proporção certa, rótulo "foto a definir: <descrição>" e `alt` final já escrito). Nada de banco de imagem sem decisão do usuário. Formato de entrega: WebP (qualidade ~80) + `srcset` 640/1024/1600 + `width/height` no HTML; JPG só como fallback se necessário. Hoje: 8 JPG + 2 PNG, 0 srcset, 0 WebP.

## 1. Inventário do site atual
| Arquivo | Onde aparece | Proporção usada | Qualidade (shots) | Decisão no site novo |
|---|---|---|---|---|
| logo PNG 220x76 (header) | header | — | ok, mas raster | Reaproveitar provisório; **pedir vetor (SVG)** |
| logo PNG (rodapé) | rodapé, em caixa `ink` | — | idem | idem |
| `loja-interior.jpg` | hero + faixa larga 21/9 (repetida) | 5/4, 4/5, 21/9 | celular, grande-angular, perspectiva torta, pilares brancos cortando, luz mista | **Refazer profissionalmente.** Não usar no hero do site novo; aceitável só como placeholder temporário |
| `cat-grau.jpg` | cartão Óculos de grau | 3/4 | aparência de estúdio, mármore, luz suave | Reaproveitar (converter WebP + srcset). INCERTO a origem: foto própria ou banco de imagem; confirmar licença com o cliente |
| `cat-sol.jpg` | cartão Óculos de sol | 3/4 | idem | idem |
| `cat-armacoes.jpg` | cartão Armações | 3/4 | idem | idem |
| `vitrine.jpg` | `#loja`, foto 4/5 | 4/5 | foto de loja, celular | **Refazer** (mesma sessão da loja) |
| `oculos-sol.jpg` | `#loja`, foto quadrada sobreposta | 1/1 | razoável | Reaproveitar se tiver resolução >= 800px; senão refazer como produto |
| `fachada.jpg` | `#localizacao` | 4/3, 5/4 | carro vermelho na frente, cartazes de preço, luz chapada | **Refazer profissionalmente** (sem carro, sem cartazes, fim de tarde ou luz suave) |
| 12 SVG inline | selos (3), diferenciais (4), contato, WhatsApp, menu | — | ok | Manter; redesenhar no mesmo traço fino, viewBox 24, `stroke` 1.25 dourado |
| `iframe` Google Maps | rodapé | 180/200px | — | Vira fachada clicável em `#localizacao` (imagem estática + "Carregar mapa") |
| Vídeo | nenhum | — | — | Opcional (ver item 3) |

Peso e resolução reais dos arquivos de `/fotos/`: não medidos (não estão no material coletado). A etapa 2 baixa os originais do site atual, mede e converte.

## 2. O que falta (vira placeholder até chegar)
| # | Mídia | Uso | Especificação | Status |
|---|---|---|---|---|
| 1 | Foto de hero da loja (interior ou atendimento) | hero | vertical 4/5, >= 1600px no lado maior, lente 35-50mm (sem grande-angular), luz quente, profundidade de campo, sem pilar no quadro | **placeholder** + sessão profissional |
| 2 | Foto larga de ambiente | seção 5 (se sem 3D) | 21/9 e 16/9, >= 2400px de largura | **placeholder** + sessão profissional |
| 3 | Fachada nova | `#localizacao` | 5/4, rua limpa | **placeholder** + sessão profissional |
| 4 | Fotos de produto da marca própria (6-10 modelos) | `#vitrine` | 4/5, fundo neutro `cream-2` ou mármore igual às categorias (manter a linguagem das 3 fotos boas), mesma luz e ângulo em todas | **placeholder**. FALTA DADO (call): modelos e nomes |
| 5 | Fotos de produto de grife | `#vitrine` aba Grife | idem; logotipos de grife só com autorização/arquivo oficial | **placeholder**. FALTA DADO (call): quais grifes |
| 6 | Detalhe de ajuste/manutenção (mãos, ferramentas) | `#diferenciais` ou `#loja` | 4/5 | **placeholder** (opcional) |
| 7 | Equipe | só se houver seção de equipe | retrato com mesma luz/fundo | FALTA DADO (call). Sem foto, sem seção |
| 8 | Logo em SVG + versão monocromática | header, rodapé, favicon, og:image | vetor | pedir ao cliente |
| 9 | `og:image` | compartilhamento (WhatsApp, Instagram) | 1200x630 JPG < 200 KB: logo + foto da loja + "Aero Ótica · Vila Rosa, Goiânia" | gerar na etapa 2 com o que existir |
| 10 | Favicon / apple-touch-icon | aba, atalho | 32, 180, 512 px a partir do "A" do logo | gerar na etapa 2 |
| 11 | Mapa estático | fachada do mapa em `#localizacao` | captura do mapa 16/9 ou ilustração simples | gerar na etapa 2 |
| 12 | Peça 3D: óculos (ADICIONAL) | `#peca` | ver item 3 | decisão do usuário |
| 13 | Prints/textos de avaliações do Google | seção Avaliações | texto, não imagem | FALTA DADO (call) |

## 3. Peça 3D (ADICIONAL FARLO, decisão do usuário)
- Modelo: um óculos da **marca própria** da loja (FALTA DADO (call): qual modelo; fotos de frente, perfil, 3/4 e medidas para modelar no Blender). Modelar um óculos genérico é plano B e precisa de OK do usuário (não pode parecer produto de grife real).
- Entrega recomendada (abre por `file://`): sequência de 72 quadros WebP renderizados no Blender (giro de 200°, fundo `ink` liso), 1200px desktop (~25-35 KB cada, total ~1,8-2,5 MB) e 720px mobile (~12-18 KB cada, ~1-1,3 MB). Carrega sob demanda (IntersectionObserver a 1 tela de distância), primeiro quadro = poster.
- Alternativa interativa (só hospedado, não roda em `file://`): `oculos.glb` <= 1,5 MB (<= 30k triângulos, 1-2 materiais, texturas 1k-2k WebP; lente com material simples, sem `transmission` no mobile) + three.js local (~600 KB min, ~150 KB gzip) + GLTFLoader.
- Sempre: `assets/3d/oculos-poster.webp` (1600px, <= 120 KB) e `alt` "Óculos da marca própria Aero Ótica girando" (ajustar ao modelo real).

## 4. Fotos que precisam ser refeitas profissionalmente (prioridade)
1. Interior da loja para o hero (`loja-interior.jpg` hoje).
2. Fachada (`fachada.jpg`).
3. Vitrine/balcão da seção `#loja` (`vitrine.jpg`).
4. Produtos da marca própria para a vitrine (não existem hoje).
5. (Se houver seção de equipe) retratos.
Direção de foto para a sessão: luz quente e suave, tons creme/madeira/dourado da marca, lente normal (35-50mm), câmera nivelada, nada de cartaz de preço ou carro no quadro, mesma edição de cor em todas. As 3 fotos de categoria atuais são a referência de qualidade.

## 5. Vídeo (opcional, não existe hoje)
- Um loop curto de 6-8 s (mãos ajustando uma armação, reflexo na lente) poderia substituir a foto larga. Só com material real filmado; MP4 H.264 + WebM, <= 2,5 MB, sem som, `muted playsinline`, poster. Não planejado na primeira versão.

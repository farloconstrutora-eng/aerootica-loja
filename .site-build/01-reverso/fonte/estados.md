# Estados observados no navegador (27/11, 390 px)

- `html{scroll-behavior:smooth}`: as âncoras do menu rolam com suavidade (lido no computed style).
- Botões: `.btn-gold` transition `background .2s, transform .15s`; `.btn-outline` `background .2s, color .2s, transform .15s`.
- Fotos de cartão: `object-cover transition duration-700 group-hover:scale-[1.04]` (zoom de 4% em 700 ms, easing cubic-bezier(.4,0,.2,1)).
- Link dentro do cartão: `text-cream/85 → group-hover:text-gold`, 150 ms.
- Mobile: header escuro com logo e ícone de hambúrguer; no hero a foto vem antes do texto; botões em largura total (`w-full sm:w-auto`). O botão do menu tem aria-label "Fechar menu" mesmo fechado (bug de acessibilidade). Não consegui medir o painel do menu aberto.
- Botão flutuante verde de WhatsApp fixo no canto inferior direito em todas as larguras.

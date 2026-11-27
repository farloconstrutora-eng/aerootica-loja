# Aero Ótica — dois modelos para 30/11 (segunda)

Fonte: call de venda de 27/11 (D:\FARLO\Reuniões\2026-11-27-call-venda-aero-otica\, Resumo seções 3, 5 e 6) e pedido do Pedro (sócio). Tarefa do painel 541f7a6c.

## O que é "modelo" aqui
Modelo visual navegável para a cliente escolher. Abre no navegador (também por file://), funciona no celular. Carrinho, formulário e WhatsApp funcionam na tela; o pagamento do modelo R$ 800 é SIMULADO (botão leva a uma tela "pagamento confirmado" de exemplo). Fotos, produtos, preços e avaliações são PROVISÓRIOS e marcados como exemplo até o material da cliente chegar (tarefa 78a67e38 do Alexandre).

## Pastas
- `modelo-500/` — catálogo + WhatsApp
- `modelo-800/` — loja com carrinho e checkout
- `assets/` compartilhado (fonte, ícones, fotos provisórias)

## Visual (da call, vale mais que o site atual)
- Sem logo: só o nome "Aero Ótica" em texto. A letra do Instagram dela ainda não chegou: usar uma serifada elegante livre provisória (ex.: Cormorant Garamond) e marcar como provisória.
- Cores: branco, cinza e preto. Página branca, nome e itens em preto, cinzas para apoio e bordas. Cor só nas fotos dos produtos e nos ícones (WhatsApp verde, Instagram).
- Moderno, leve, muito respiro, sem poluição visual: "ao olhar não pesa, gera leveza e desejo". Referência de ritmo: e-commerce de moda/ótica premium minimalista.
- Sem 3D (fica para depois).
- O site atual (spec em 01-reverso/) serve só para conteúdo real: Galeria One, Vila Rosa, Goiânia; marca própria, grife, assistência técnica; WhatsApp e Instagram @aerootica.

## Modelo R$ 500 — catálogo + compra pelo WhatsApp
1. Uma página. Topo com o nome, menu curto e botão do WhatsApp.
2. Chamada principal com foto e botão.
3. Vitrine com categorias (armações, óculos de sol, marca própria, grifes) e cerca de 12 produtos de exemplo: foto, nome, preço.
4. Foto ampliada do produto (modal).
5. Botão "Comprar pelo WhatsApp": formulário curto (nome, telefone obrigatório, data de nascimento, caixa de aceite LGPD com link para o aviso de privacidade) que abre o WhatsApp com a mensagem pronta (produto, preço, nome, telefone, nascimento).
6. Entrega: grátis em Goiânia e região; fora, pelo correio.
7. Grifes em texto (sem logotipos).
8. 3 avaliações (exemplo) com link para o Google.
9. A loja: fotos, endereço, mapa, horário (FALTA DADO), Instagram e WhatsApp.
10. Aviso de privacidade; SEO local (JSON-LD Optician, og:image); botão flutuante do WhatsApp.
11. Produtos num arquivo único (`data/produtos.js`) para a manutenção trocar.

## Modelo R$ 800 — loja com pagamento
Tudo do R$ 500, mais:
1. Página de produto (galeria, descrição, "você também pode gostar").
2. Filtros por categoria, grife e faixa de preço; cerca de 20 produtos de exemplo.
3. Carrinho com vários itens (gaveta lateral), quantidade, subtotal.
4. Checkout: nome, telefone obrigatório, data de nascimento, CEP (preenche endereço pelo ViaCEP), número, complemento; frete por regra (grátis para CEP de Goiânia e região, "calculado/combinado" fora); aceite LGPD.
5. Pagamento Pix ou cartão: SIMULADO no modelo (na versão final, checkout pronto de Mercado Pago ou Asaas, decisão dos sócios).
6. Tela "pedido confirmado" com resumo e botão que manda o pedido completo (produtos, endereço, telefone) ao WhatsApp da loja.
7. Página "trocas e entregas".

## Pronto significa
- Os dois modelos abrem por file:// e por servidor local, sem erro no console.
- 390 px e 1440 px sem rolagem lateral nem texto cortado.
- Só branco, cinza e preto na interface; cor só em fotos e ícones.
- R$ 500: o formulário bloqueia sem telefone e sem aceite e abre o WhatsApp com a mensagem certa.
- R$ 800: adicionar, remover e mudar quantidade no carrinho; CEP de Goiânia dá frete grátis; checkout bloqueia sem telefone/aceite; tela de confirmação manda o pedido ao WhatsApp.
- Todo texto, foto, produto, preço e avaliação de exemplo marcado como provisório no código e listado em `.site-build/provisorios.md`.
- Nenhum preço da FARLO no site. Nenhum dado de cliente real além do que já está público no site atual.

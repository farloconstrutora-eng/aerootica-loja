# Aero Ótica — textos dos dois modelos (30/11)

*Nami, 27/11. Só português. Duas partes: **Comum** (vale para os dois, escrito uma vez), **modelo-500** e **modelo-800**. Chaves entre `[ ]` são sugestão para o `content.js`; quem monta pode trocar. `{chaves}` são campos que o código preenche.*

**Marcas:**
- `FALTA DADO:` não existe em nenhuma fonte; a cliente precisa informar.
- `[EXEMPLO]` conteúdo provisório (produto, preço, avaliação) que sai quando o material dela chegar.
- `[REVISAR COM ADVOGADO]` texto jurídico (LGPD, trocas). **Não é parecer jurídico.**

**Tom:** leve, moderno, elegante, frase curta, sem exagero. Fonte dos fatos: call de 27/11 e site atual (aerootica.com.br). Não uso "exame de vista", promessa de saúde, anos, números, prêmios nem nome de grife.

---

# PARTE COMUM (modelo-500 e modelo-800)

## C1. Google (título e descrição)

| | modelo-500 | modelo-800 |
|---|---|---|
| Título (≤60) `[meta.title]` | Aero Ótica \| Óculos e armações em Goiânia | Aero Ótica \| Óculos e armações em Goiânia |
| Descrição (≤155) `[meta.desc]` | Armações, óculos de sol e lentes de grau, de marca própria e grife, na Vila Rosa, Goiânia. Escolha aqui e compre pelo WhatsApp. | Armações, óculos de sol e lentes de grau, de marca própria e grife, na Vila Rosa, Goiânia. Compre online e receba grátis em Goiânia e região. |

Contagem no fim do arquivo.

## C2. Topo (cabeçalho)

| Campo | Texto |
|---|---|
| Nome (texto, sem logo) `[brand]` | Aero Ótica |
| Menu `[nav.*]` | Início · Vitrine · A loja · Entrega · Contato |
| Botão do topo `[nav.cta]` | Chamar no WhatsApp |
| Abrir/fechar menu (acessibilidade) | Abrir menu / Fechar menu |
| Pular para o conteúdo | Pular para o conteúdo |

## C3. Chamada principal (hero)

| Campo | Texto |
|---|---|
| Linha pequena `[hero.eyebrow]` | Ótica na Vila Rosa, Goiânia |
| Título (h1) `[hero.title]` | Seu olhar. Seu estilo. Sua melhor versão. |
| Texto `[hero.text]` | Armações leves, óculos de sol e lentes de grau, de marca própria e de grife. Atendimento próximo na Galeria One, Vila Rosa. |
| Botão principal `[hero.cta]` | Ver a vitrine |
| Botão secundário `[hero.cta2]` | Falar no WhatsApp |
| Alt da foto `[hero.alt]` | Óculos sobre fundo claro [EXEMPLO: trocar pela foto da cliente] |

*(O título é o do site atual, mantido.)*

## C4. Categorias

| # | Nome `[cat.*]` | Frase |
|---|---|---|
| 1 | Armações | Para o dia a dia, leves e fáceis de combinar. |
| 2 | Óculos de sol | Para o sol forte e para o estilo. |
| 3 | Marca própria | Modelos da casa, pensados pela Aero Ótica. |
| 4 | Grife | Opções de marcas para quem quer mais presença. |

Título da seção `[cat.title]`: **Estilo em cada detalhe.**
Subtítulo `[cat.sub]`: Escolha por tipo ou por linha.
Filtro "todos" `[cat.all]`: Todos.

*(Armações e Óculos de sol são categorias; Marca própria e Grife são linhas. No modelo-500 os quatro entram como abas; no modelo-800, categoria e linha viram dois filtros.)*

## C5. Produtos de exemplo [EXEMPLO] — 20 itens

Todos provisórios: nome, preço e foto saem quando a cliente mandar o material. Grife: **FALTA DADO:** nomes das marcas que a loja pode mostrar; até lá, "Grife" sem marca. Os 12 primeiros servem ao modelo-500; os 20 ao modelo-800.

| Id | Nome [EXEMPLO] | Categoria | Linha | Preço [EXEMPLO] |
|---|---|---|---|---|
| p01 | Armação acetato redonda | Armações | Marca própria | R$ 189,00 |
| p02 | Armação metal retangular fina | Armações | Marca própria | R$ 199,00 |
| p03 | Armação acetato gatinho | Armações | Marca própria | R$ 209,00 |
| p04 | Armação acetato quadrada | Armações | Marca própria | R$ 189,00 |
| p05 | Solar aviador metal | Óculos de sol | Marca própria | R$ 229,00 |
| p06 | Solar acetato quadrado | Óculos de sol | Marca própria | R$ 219,00 |
| p07 | Solar redondo fino | Óculos de sol | Marca própria | R$ 209,00 |
| p08 | Solar gatinho oversized | Óculos de sol | Marca própria | R$ 239,00 |
| p09 | Armação acetato transparente | Armações | Grife | R$ 459,00 |
| p10 | Armação metal oval | Armações | Grife | R$ 489,00 |
| p11 | Solar retangular escuro | Óculos de sol | Grife | R$ 529,00 |
| p12 | Solar hexagonal dourado | Óculos de sol | Grife | R$ 549,00 |
| p13 | Armação acetato tartaruga | Armações | Marca própria | R$ 199,00 |
| p14 | Armação metal redonda fina | Armações | Marca própria | R$ 189,00 |
| p15 | Armação acetato retangular | Armações | Marca própria | R$ 209,00 |
| p16 | Solar quadrado fumê | Óculos de sol | Marca própria | R$ 219,00 |
| p17 | Solar redondo acetato | Óculos de sol | Marca própria | R$ 229,00 |
| p18 | Armação metal aviador | Armações | Grife | R$ 499,00 |
| p19 | Solar gatinho metal | Óculos de sol | Grife | R$ 559,00 |
| p20 | Armação acetato oval | Armações | Grife | R$ 479,00 |

Texto curto de cada produto (usar o mesmo molde, trocando o formato) `[produto.desc]`:
> {Formato} com acabamento leve, para o dia a dia. [EXEMPLO]

Etiqueta nos cartões `[produto.tag]`: Exemplo (some quando entrar o produto real).

## C6. Vitrine e ficha do produto

| Campo | Texto |
|---|---|
| Título `[vitrine.title]` | A vitrine |
| Frase `[vitrine.sub]` | Peças da casa e de grife, para olhar com calma. |
| Aviso de provisório `[vitrine.demo]` | Fotos, nomes e preços de exemplo, até chegarem os produtos da loja. |
| Ver o produto `[produto.ver]` | Ver detalhes |
| Ampliar foto `[produto.zoom]` | Ampliar foto |
| Fechar `[produto.fechar]` | Fechar |
| Foto anterior / próxima | Foto anterior / Próxima foto |
| Rótulos da ficha | Categoria · Linha · Preço |
| Sobre a peça `[produto.sobre]` | Sobre a peça |
| Medidas e material `[produto.medidas]` | FALTA DADO: medidas e material de cada peça. |
| Lentes `[produto.lentes]` | Para usar com lentes de grau, traga a sua receita. FALTA DADO: confirmar se a loja trabalha assim e quais lentes oferece. |
| Disponibilidade `[produto.disp]` | FALTA DADO: estoque e prazo. |

## C7. Entrega e trocas

**Entrega `[entrega.*]`**

| Campo | Texto |
|---|---|
| Título | Entrega |
| Em Goiânia e região | Entrega grátis em Goiânia e região. |
| Fora da região | Para outras cidades, o envio é pelo correio. |
| Quais cidades entram na "região" | FALTA DADO: lista de cidades ou faixa de CEP. |
| Prazo de entrega | FALTA DADO: prazo em Goiânia e pelo correio. |
| Retirar na loja | FALTA DADO: a loja permite retirar na Galeria One? |

**Trocas `[trocas.*]`** `[REVISAR COM ADVOGADO]`

| Campo | Texto |
|---|---|
| Título | Trocas e devoluções |
| Texto | Comprou e não gostou? Fale com a gente pelo WhatsApp que a gente resolve. |
| Prazo para pedir troca | FALTA DADO: prazo e condições da loja. Compra feita pela internet costuma ter direito de arrependimento previsto em lei (Código de Defesa do Consumidor). Confirmar o texto final com advogado. |
| Peças com lente de grau sob medida | FALTA DADO: regra de troca para lente feita sob receita. |
| Assistência técnica | Ajuste, troca de lentes e manutenção na loja, para manter os seus óculos em dia. |

*(A última linha vem do site atual.)*

## C8. A loja

| Campo | Texto |
|---|---|
| Linha pequena `[loja.eyebrow]` | A loja |
| Título `[loja.title]` | Marca própria e grife no mesmo lugar. |
| Texto `[loja.text]` | Na Aero Ótica você escolhe entre modelos da casa e opções de grife, com atendimento próximo para achar o par certo. O espaço é moderno, na Galeria One, e dá para experimentar com calma. |
| Item 01 | **Marca própria.** Modelos da casa, com estilo e preço acessível. |
| Item 02 | **Grife.** Armações e óculos de marcas para todos os gostos. |
| Item 03 | **Atendimento próximo.** Orientação para escolher armação e lente conforme o seu uso. |
| Item 04 | **Assistência técnica.** Ajuste, troca de lentes e cuidados depois da compra. |
| Aviso `[loja.aviso]` | Não realizamos exame de vista. Traga a sua receita. FALTA DADO: confirmar com a cliente (o site atual já diz que a loja não realiza). |
| Endereço `[loja.end]` | Galeria One, Av. Vitória esquina com Av. Padre Orlando Moraes, s/n, Qd 03, Lt 10, sala 1. Vila Rosa, Goiânia, GO, 74843-640. *(do site atual; confirmar)* |
| Horário `[loja.horario]` | FALTA DADO: horário de funcionamento. O site atual mostra segunda a sexta 08:00–18:00, sábado 08:00–12:00, domingo fechado; a cliente confirma antes de entrar. |
| Mapa `[loja.mapa]` | Ver no mapa |
| Como chegar `[loja.chegar]` | Como chegar |
| Botão `[loja.cta]` | Agendar uma visita |
| Instagram | @aerootica *(FALTA DADO: link do perfil; o do site atual é genérico)* |
| Fotos | FALTA DADO: fotos reais da loja e da fachada. |

## C9. Avaliações [EXEMPLO]

| Campo | Texto |
|---|---|
| Título `[aval.title]` | Quem já passou por aqui. |
| Aviso | Avaliações de exemplo. As reais do Google entram quando a cliente autorizar. |
| 1 | "Atendimento atencioso, escolhi minha armação sem pressa. Voltarei." — Cliente [EXEMPLO] |
| 2 | "Modelos bonitos e leves, e a entrega chegou rápido." — Cliente [EXEMPLO] |
| 3 | "Loja organizada e gente simpática. Recomendo." — Cliente [EXEMPLO] |
| Link `[aval.link]` | Ver todas no Google *(FALTA DADO: link do perfil)* |
| Nota e quantidade | FALTA DADO: nota e número de avaliações atualizados. O site atual mostra 5,0 e 44; conferir no dia. |

## C10. Formulário de compra, LGPD e privacidade (rótulos e erros comuns)

**Campos `[form.*]`**

| Campo | Rótulo | Ajuda | Erro |
|---|---|---|---|
| Nome | Seu nome | Como podemos chamar você? | Informe o seu nome. |
| Telefone (obrigatório) | Telefone com DDD | Usamos o seu telefone para falar sobre o seu pedido. | Informe o seu telefone com DDD, por exemplo (62) 90000-0000. |
| Nascimento | Data de nascimento | Para a gente lembrar de você no seu aniversário. | Informe uma data válida, como 25/03/1990. |
| Aceite (obrigatório) | Li e aceito o Aviso de Privacidade | — | Marque a caixa para continuar. |

**Caixa de aceite LGPD** `[REVISAR COM ADVOGADO]`

Texto da caixa (obrigatória):
> Concordo que a Aero Ótica use meu nome, telefone e data de nascimento para atender este pedido e falar comigo sobre ele. Li o [Aviso de Privacidade].

Caixa extra, opcional e desmarcada `[form.aceite.msg]`:
> Quero receber mensagens da Aero Ótica no WhatsApp, como novidades e datas especiais. Posso pedir para parar quando quiser.

*Por que separar:* a cliente quer mandar mensagens de aniversário e datas comemorativas. Esse uso é diferente de atender o pedido, e costuma pedir consentimento próprio. Se a cliente e o advogado preferirem uma caixa só, juntar as duas.

**Aviso de privacidade (curto)** `[REVISAR COM ADVOGADO, não é parecer jurídico]`

> **Aviso de Privacidade**
>
> **Quem cuida dos seus dados:** Aero Ótica, Galeria One, Vila Rosa, Goiânia, GO. FALTA DADO: razão social e CNPJ.
>
> **Quais dados pedimos:** nome, telefone, data de nascimento e, na compra com entrega, o endereço.
>
> **Para que usamos:** atender o seu pedido, combinar a entrega e falar com você sobre ele. Se você marcar a caixa de mensagens, também para enviar novidades e datas especiais.
>
> **Com quem compartilhamos:** os dados vão para o WhatsApp da loja. No modelo com pagamento, FALTA DADO: nome do meio de pagamento que receberá os dados do pagamento.
>
> **Por quanto tempo guardamos:** FALTA DADO: prazo de guarda definido pela loja.
>
> **Seus direitos:** você pode pedir para ver, corrigir ou apagar os seus dados, e retirar o seu consentimento, quando quiser.
>
> **Como falar com a gente:** contato@aerootica.com.br *(do site atual; confirmar se é o canal para este fim)*.
>
> Última atualização: FALTA DADO: data.

## C11. Rodapé

| Campo | Texto |
|---|---|
| Nome | Aero Ótica |
| Frase `[rodape.frase]` | Marca própria e grife, com atendimento próximo na Galeria One, Vila Rosa. |
| Links | Início · Vitrine · A loja · Entrega · Privacidade |
| Contato | WhatsApp (62) 99847-2767 · contato@aerootica.com.br · @aerootica *(do site atual; confirmar)* |
| Direitos | © 2026 Aero Ótica. Todos os direitos reservados. |
| CNPJ | FALTA DADO: CNPJ. |
| Crédito | Site feito pela FARLO *(confirmar se a FARLO quer o crédito; o site atual traz outro)* |
| Aviso do modelo `[rodape.demo]` | Modelo de demonstração. Fotos, produtos, preços e avaliações são exemplos. |

## C12. Botão flutuante do WhatsApp

Rótulo (acessibilidade) `[fab.label]`: Conversar no WhatsApp.
Mensagem padrão `[fab.msg]`: Olá! Vim pelo site da Aero Ótica e gostaria de atendimento.

---

# MODELO-500 — catálogo + compra pelo WhatsApp

## M5.1 Chamada e vitrine

Usa o hero e as categorias da parte comum (C3, C4). Botão do hero: **Ver a vitrine**. Cartão de produto: foto, nome, preço e o botão abaixo.

| Campo | Texto |
|---|---|
| Botão no cartão e na ficha `[buy.cta]` | Comprar pelo WhatsApp |
| Frase sob o botão `[buy.hint]` | Você preenche seus dados e a conversa abre no WhatsApp da loja, com o produto já indicado. |

## M5.2 Janela "Comprar pelo WhatsApp"

| Campo | Texto |
|---|---|
| Título `[buy.title]` | Quase lá |
| Frase `[buy.sub]` | Confirme seus dados e a gente continua a conversa no WhatsApp. |
| Produto escolhido `[buy.produto]` | Você escolheu: {produto} · {preço} |
| Campos | Seu nome · Telefone com DDD · Data de nascimento (rótulos, ajuda e erros em C10) |
| Aceite | Caixa obrigatória e caixa opcional de mensagens (C10) |
| Botão de enviar `[buy.send]` | Continuar no WhatsApp |
| Botão de cancelar `[buy.cancel]` | Voltar à vitrine |
| Erro geral `[buy.erro]` | Confira os campos em destaque para continuar. |
| Depois de enviar `[buy.ok]` | Abrimos o WhatsApp para você. Se não abrir, toque em "Continuar no WhatsApp" de novo. |

## M5.3 Mensagem pronta do WhatsApp (produto + dados) `[wa.compra]`

```
Olá, Aero Ótica! Quero comprar este produto:

• Produto: {produto}
• Preço: {preço}

Meus dados:
• Nome: {nome}
• Telefone: {telefone}
• Nascimento: {nascimento}

Vim pelo site.
```

## M5.4 Entrega (bloco da página)

Usa C7. Título do bloco: **Entrega e trocas**. Sem frete calculado no modelo-500: "Entrega grátis em Goiânia e região. Para outras cidades, o envio é pelo correio e a gente combina o valor pelo WhatsApp."

## M5.5 Loja, avaliações e rodapé

Usa C8, C9 e C11. Seção "Grifes em texto" `[grifes.title]`: **Marcas na loja.** Lista: FALTA DADO: nomes das grifes que a loja pode mostrar. Sem logotipo.

---

# MODELO-800 — loja com carrinho e pagamento

*Pagamento simulado no modelo. Na versão final entra o meio de pagamento que os sócios escolherem; a taxa dele é da loja e precisa estar clara para a cliente (aviso no resumo da call, análise crítica 1).*

## M8.1 Chamada e vitrine

Usa C3 e C4. Botão do hero: **Ver a vitrine**. Cartão de produto: foto, nome, preço e botão.

| Campo | Texto |
|---|---|
| Botão do cartão `[loja.add]` | Adicionar ao carrinho |
| Link do cartão `[loja.ver]` | Ver detalhes |
| Filtros `[filtro.*]` | Categoria · Linha · Faixa de preço |
| Faixas de preço | Até R$ 200 · R$ 200 a R$ 500 · Acima de R$ 500 *[EXEMPLO: ajustar aos preços reais]* |
| Limpar filtros | Limpar filtros |
| Resultado | {n} peças |
| Nada encontrado `[filtro.vazio]` | Nenhuma peça com esses filtros. Tente outra combinação. |

## M8.2 Página do produto

| Campo | Texto |
|---|---|
| Voltar | Voltar à vitrine |
| Botão principal `[prod.add]` | Adicionar ao carrinho |
| Botão extra | Comprar agora |
| Quantidade | Quantidade |
| Descrição | Ver C5 e C6 |
| Entrega no produto `[prod.entrega]` | Entrega grátis em Goiânia e região. |
| Trocas no produto | Dúvidas sobre trocas? Veja a página de entregas e trocas. |
| Mais peças `[prod.mais]` | Você também pode gostar |
| Foto | Foto {n} de {total} |

## M8.3 Carrinho (gaveta)

| Campo | Texto |
|---|---|
| Título `[cart.title]` | Seu carrinho |
| Vazio `[cart.vazio]` | Seu carrinho está vazio. Que tal dar uma olhada na vitrine? |
| Botão do vazio | Ver a vitrine |
| Item | {nome} · {preço} · Quantidade |
| Mais / menos | Aumentar quantidade / Diminuir quantidade |
| Remover `[cart.remover]` | Remover |
| Subtotal `[cart.subtotal]` | Subtotal |
| Frete `[cart.frete]` | Calculado no próximo passo |
| Botão `[cart.checkout]` | Finalizar compra |
| Continuar `[cart.continuar]` | Continuar comprando |
| Aviso de item adicionado `[cart.add.ok]` | Adicionado ao carrinho. |
| Fechar | Fechar carrinho |
| Etiqueta do ícone | Abrir carrinho, {n} itens |

## M8.4 Checkout

**Título** `[co.title]`: Finalizar compra. **Passos:** Seus dados · Entrega · Pagamento.

| Campo | Rótulo | Ajuda | Erro |
|---|---|---|---|
| Nome | Seu nome | — | Informe o seu nome. |
| Telefone (obrigatório) | Telefone com DDD | Usamos para falar sobre a entrega. | Informe o seu telefone com DDD, por exemplo (62) 90000-0000. |
| Nascimento | Data de nascimento | Para lembrarmos de você no seu aniversário. | Informe uma data válida, como 25/03/1990. |
| CEP | CEP | Preenchemos o endereço para você. | Informe um CEP com 8 números. |
| CEP não achado | — | — | Não achamos esse CEP. Confira os números ou preencha o endereço à mão. |
| Rua | Rua | — | Informe a rua. |
| Bairro | Bairro | — | Informe o bairro. |
| Cidade / UF | Cidade e estado | — | Informe a cidade e o estado. |
| Número | Número | Sem número? Escreva "s/n". | Informe o número da casa ou prédio. |
| Complemento | Complemento (opcional) | Apartamento, bloco, referência. | — |
| Aceite (obrigatório) | Caixa de aceite LGPD (C10) | — | Marque a caixa para continuar. |

**Frete `[co.frete.*]`**

| Situação | Texto |
|---|---|
| Em Goiânia e região | Frete grátis. Entrega em Goiânia e região. |
| Fora da região | Frete calculado no fechamento do pedido, para envio pelo correio. FALTA DADO: como a loja cobra o correio (valor fixo, tabela ou combinado pelo WhatsApp). |
| Sem CEP ainda | Informe o CEP para ver o frete. |
| Quais CEPs são "região" | FALTA DADO: faixas de CEP ou cidades com frete grátis. |

**Resumo** `[co.resumo]`: Resumo do pedido · Subtotal · Frete · Total.

**Pagamento (simulado) `[co.pag.*]`**

| Campo | Texto |
|---|---|
| Título | Como você quer pagar? |
| Pix | Pix |
| Cartão | Cartão de crédito |
| Aviso do modelo | Pagamento de demonstração: nenhuma cobrança é feita. |
| Cartão: campos | Número do cartão · Nome no cartão · Validade · Código *(só visual no modelo; nada é salvo ou enviado)* |
| Parcelas | FALTA DADO: parcelamento aceito e taxas. |
| Pix: instrução | Depois de confirmar, você recebe o código Pix. *(só visual no modelo)* |
| Botão `[co.pagar]` | Confirmar pedido |
| Erro geral `[co.erro]` | Confira os campos em destaque para continuar. |

## M8.5 Pedido confirmado

| Campo | Texto |
|---|---|
| Título `[ok.title]` | Pedido confirmado |
| Frase `[ok.sub]` | Obrigada pela compra. Falta só um passo: enviar o pedido para o WhatsApp da loja, para a gente combinar os detalhes. |
| Número `[ok.num]` | Pedido nº {número} |
| Aviso do modelo | Pedido de demonstração: nenhum pagamento foi feito. |
| Resumo | Itens · Entrega para · Telefone · Frete · Total |
| Botão `[ok.wa]` | Enviar pedido pelo WhatsApp |
| Link `[ok.voltar]` | Voltar à vitrine |
| O que acontece depois `[ok.depois]` | FALTA DADO: o que a loja faz depois (confirmação, prazo de envio, rastreio). |

*(Pronome "Obrigada": a cliente é Daniella e o texto fala em nome da loja; se a loja preferir neutro, trocar por "Obrigado pela compra" ou "Valeu pela compra".)*

## M8.6 Mensagem pronta do WhatsApp (pedido completo) `[wa.pedido]`

```
Olá, Aero Ótica! Fiz um pedido pelo site.

Pedido nº {número}

Itens:
• {quantidade}x {produto} — {preço}
• {quantidade}x {produto} — {preço}

Subtotal: {subtotal}
Frete: {frete}
Total: {total}
Pagamento: {Pix ou cartão}

Entrega:
{rua}, {número} {complemento}
{bairro}, {cidade} - {UF}, CEP {cep}

Meus dados:
• Nome: {nome}
• Telefone: {telefone}
• Nascimento: {nascimento}
```

## M8.7 Página "Trocas e entregas"

| Bloco | Texto |
|---|---|
| Título `[te.title]` | Entrega e trocas |
| Frase | Tudo o que você precisa saber antes e depois de comprar. |
| Entrega | Usa C7 (entrega). |
| Trocas e devoluções | Usa C7 (trocas). `[REVISAR COM ADVOGADO]` |
| Assistência técnica | Usa C7. |
| Pagamento | FALTA DADO: formas de pagamento aceitas na versão final. |
| Dúvidas | Fale com a gente pelo WhatsApp. |
| Botão | Falar no WhatsApp |

## M8.8 Loja, avaliações e rodapé

Usam C8, C9 e C11. Links extras do rodapé: Entrega e trocas · Privacidade.

---

# LISTAS DE CONTROLE

## FALTA DADO (a cliente ou os sócios respondem)

| # | O que falta | Onde entra |
|---|---|---|
| 1 | Horário de funcionamento (o site atual traz um; confirmar) | Loja, rodapé |
| 2 | Fotos reais: produtos, loja, fachada, hero | Tudo |
| 3 | Nomes e preços reais dos produtos; medidas e material | Vitrine, ficha |
| 4 | Grifes que a loja pode mostrar (só texto, sem logotipo) | Vitrine, modelo-500 |
| 5 | Lista de cidades ou CEPs com frete grátis ("região") | Entrega, checkout |
| 6 | Como cobra o correio fora da região | Checkout |
| 7 | Prazo de entrega; se retira na loja | Entrega |
| 8 | Regras de troca, devolução e lente sob medida | Trocas |
| 9 | Formas de pagamento, parcelas e taxas (modelo-800 final) | Pagamento |
| 10 | O que a loja faz depois do pedido (confirmação, rastreio) | Pedido confirmado |
| 11 | Razão social, CNPJ, canal de privacidade, prazo de guarda e data do aviso | Privacidade, rodapé |
| 12 | Link do Instagram e do perfil do Google; nota e número atualizados de avaliações | Loja, avaliações |
| 13 | Avaliações reais do Google com autorização | Avaliações |
| 14 | Lentes de grau: como a loja trabalha com a receita e o que oferece | Ficha, loja |
| 15 | Confirmar "Não realizamos exame de vista. Traga a sua receita." | Loja |
| 16 | Se a FARLO quer crédito no rodapé | Rodapé |
| 17 | Decisão: uma caixa de aceite ou duas (obrigatória e opcional de mensagens) | Formulário |

## [EXEMPLO] (sai quando o material chegar)

- 20 produtos com nome, categoria, linha, preço e descrição (C5).
- 3 avaliações (C9).
- Foto do hero (C3).
- Faixas de preço do filtro (M8.1).
- Pagamento simulado, campos do cartão e instrução do Pix (M8.4).
- Pedido nº e todo o conteúdo da tela "Pedido confirmado".

## [REVISAR COM ADVOGADO] (não é parecer jurídico)

- Caixa de aceite e caixa opcional de mensagens (C10).
- Aviso de privacidade (C10).
- Trocas e devoluções, incluindo o direito de arrependimento (C7).
- Uso de nome e telefone para mensagens de aniversário e datas especiais.

---

# Conferência

- Título: 41 caracteres (limite 60). Descrição modelo-500: 127; modelo-800: 141 (limite 155). Contados por script.
- Nenhum preço da FARLO no texto. Preços de produto são exemplos da loja, marcados.
- Sem anos, prêmios, números de avaliação, nome de grife ou cliente real.
- Sem "exame de vista", "proteção UV" ou promessa de saúde. O aviso da loja diz que não realiza exame.

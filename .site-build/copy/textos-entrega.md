# Aero Ótica — textos das telas novas (front de entrega)

*Nami, 04/12/2026. Issue FARLO-51, pacote FARLO-49. Complementa `textos.md` (demo v5): topo, vitrine, entrega, trocas, loja e rodapé continuam lá. Organizado como a spec §3 e §5. Os ids em `[ ]` são sugestão para quem aplica; `{chaves}` são campos que o código preenche.*

**Marcas:**
- `(provisório)`: depende da cliente ou de decisão dos sócios; o texto vale até a resposta chegar.
- `FALTA DADO:` não existe em nenhuma fonte.
- `[REVISAR COM ADVOGADO]` texto jurídico. Não é parecer jurídico.

**Tom:** o da demo. Frase curta, "você", a loja fala como "a gente". Sem exclamação em erro. Sem promessa que a loja não confirmou. Nenhum preço da FARLO. Nenhum dado de pessoa real.

**Regras que valem para todas as telas**
- Botão de envio em espera: o texto vira "Enviando…" e o botão fica desabilitado.
- Carregando: "Carregando…". Erro de rede ou 5xx: mensagem de E1 e botão "Tentar de novo".
- Erro por campo (`erro.campos`): a frase do servidor aparece sob o campo. Quando o campo não vier do servidor, use a frase da tabela da tela.
- Pronome: nada flexionado por gênero para a loja ou para quem compra. Evitei "obrigada", "bem-vinda", "cadastrada".

---

# 1. Conta do comprador

## 1.1 Entrar / Criar conta — `entrar.html`

| Campo | Texto |
|---|---|
| Título da página `[entrar.title]` | Entrar ou criar conta |
| Título do navegador (≤60) | Entrar | Aero Ótica |
| Descrição (≤155) | *(página sem indexação, `noindex`; sem descrição)* |
| Abas `[entrar.abas]` | Entrar · Criar conta |
| Frase sob o título (aba Entrar) | Acompanhe seus pedidos e compre mais rápido. |
| Frase sob o título (aba Criar conta) | Com a conta, você acompanha seus pedidos e não digita o endereço de novo. |
| Frase quando veio do checkout `[entrar.checkout]` | Seu carrinho continua guardado. Entre ou crie a conta para finalizar a compra. |
| Frase quando veio do painel | Entre com a conta da loja para abrir o painel. |

**Aba Entrar**

| Campo | Rótulo | Ajuda | Erro |
|---|---|---|---|
| E-mail | E-mail | — | Informe um e-mail válido, como nome@exemplo.com. |
| Senha | Senha | — | Informe a sua senha. |
| Mostrar senha | Mostrar senha / Ocultar senha | — | — |

| Campo | Texto |
|---|---|
| Botão `[entrar.btn]` | Entrar |
| Em espera | Entrando… |
| Link | Esqueci minha senha |
| Troca de aba | Ainda não tem conta? Criar conta |
| Erro `credenciais_invalidas` | E-mail ou senha incorretos. Confira e tente de novo. |

**Aba Criar conta**

| Campo | Rótulo | Ajuda | Erro |
|---|---|---|---|
| Nome | Seu nome | Como podemos chamar você? | Informe o seu nome. |
| E-mail | E-mail | Você usa para entrar e recebe o aviso do pedido. | Informe um e-mail válido, como nome@exemplo.com. |
| Telefone | Telefone com DDD | Usamos para falar sobre a entrega do seu pedido. | Informe o seu telefone com DDD, por exemplo (62) 90000-0000. |
| Nascimento (opcional) | Data de nascimento (opcional) | Se quiser informar, fica guardada na sua conta. | Informe uma data válida, como 25/03/1990. |
| Senha | Crie uma senha | Use pelo menos 8 caracteres. | Use pelo menos 8 caracteres. |
| Confirmar senha | Repita a senha | — | As senhas não são iguais. |

| Campo | Texto |
|---|---|
| Botão `[cadastro.btn]` | Criar conta |
| Em espera | Criando conta… |
| Troca de aba | Já tem conta? Entrar |
| Erro `email_em_uso` (geral) | Este e-mail já tem conta. |
| Erro `email_em_uso` (no campo) | Já existe uma conta com este e-mail. Tente entrar. |
| Erro geral de validação `validacao` | Confira os campos marcados. |

### Aceite de privacidade (LGPD) no cadastro `[REVISAR COM ADVOGADO]`

Caixa obrigatória `[cadastro.lgpd]`:
> Concordo que a Aero Ótica use meu nome, e-mail, telefone e, se eu informar, minha data de nascimento para criar a minha conta e atender os meus pedidos. Li o [Aviso de Privacidade].

Erro da caixa: **Marque a caixa para criar a conta.**

Caixa opcional, desmarcada `[cadastro.novidades]`:
> Quero receber novidades da Aero Ótica no WhatsApp. Posso pedir para parar quando quiser.

Aviso curto sob as caixas: **Você pode ver, corrigir ou apagar os seus dados quando quiser. Veja como no Aviso de Privacidade.**

*A caixa opcional grava `aceitaNovidades` (contrato: `Usuario` e `POST /auth/cadastro`). É desse campo que vem o selo "Aceita novidades" ou "Não recebe mensagens" da aba Clientes (FARLO-50). A frase da caixa não cita aniversário porque o Pedro ainda não decidiu esse uso.*

## 1.2 Esqueci a senha — `esqueci-senha.html`

| Campo | Texto |
|---|---|
| Título da página | Esqueci minha senha |
| Título do navegador (≤60) | Esqueci a senha | Aero Ótica |
| Frase | Informe o e-mail da sua conta. Se ele tiver conta, enviamos um link para criar uma senha nova. |
| Rótulo | E-mail |
| Erro do campo | Informe um e-mail válido, como nome@exemplo.com. |
| Botão | Enviar link |
| Em espera | Enviando… |
| Mensagem de sucesso (sempre a mesma, exista a conta ou não) `[esqueci.ok]` | Se o e-mail tiver conta, mandamos um link para ele. Confira também a caixa de spam. |
| Link | Voltar para entrar |
| Prazo do link no e-mail | FALTA DADO: por quanto tempo o link vale (back-end). Quando houver prazo, acrescentar: "O link vale por {prazo}." |

## 1.3 Nova senha — `redefinir-senha.html?token=`

| Campo | Texto |
|---|---|
| Título da página | Criar uma senha nova |
| Título do navegador (≤60) | Nova senha | Aero Ótica |
| Frase | Escolha uma senha com pelo menos 8 caracteres. |
| Rótulos | Senha nova · Repita a senha |
| Erros | Use pelo menos 8 caracteres. · As senhas não são iguais. |
| Botão | Salvar senha nova |
| Em espera | Salvando… |
| Sucesso `[redefinir.ok]` | Senha alterada. Agora você já pode entrar. |
| Botão do sucesso | Entrar |
| Link expirado ou inválido `token_invalido` | Este link expirou ou já foi usado. Peça um novo. |
| Botão do link expirado | Pedir novo link |
| Sem `token` no endereço | Este link está incompleto. Peça um novo. |

## 1.4 Minha conta — `conta.html`

| Campo | Texto |
|---|---|
| Título da página | Minha conta |
| Título do navegador (≤60) | Minha conta | Aero Ótica |
| Saudação | Olá, {primeiroNome}. |
| Menu das seções | Meus dados · Endereço · Meus pedidos · Sair |

**Meus dados**

| Campo | Rótulo | Ajuda | Erro |
|---|---|---|---|
| Nome | Nome | — | Informe o seu nome. |
| E-mail | E-mail | Para trocar o e-mail, fale com a gente pelo WhatsApp. | — |
| Telefone | Telefone com DDD | Usamos para falar sobre a entrega. | Informe o seu telefone com DDD, por exemplo (62) 90000-0000. |
| Nascimento | Data de nascimento (opcional) | — | Informe uma data válida, como 25/03/1990. |
| CPF | CPF | Pedimos só para gerar o pagamento. Não aparece para outras pessoas. | Informe um CPF válido, com 11 números. |

| Campo | Texto |
|---|---|
| Botão | Salvar dados |
| Em espera | Salvando… |
| Sucesso `[conta.salvo]` | Dados salvos. |
| Erro de rede ao salvar | Não deu para salvar agora. Seus dados continuam na tela, tente de novo. |

**Endereço**

| Campo | Rótulo | Ajuda | Erro |
|---|---|---|---|
| CEP | CEP | Preenchemos o endereço para você. | Informe um CEP com 8 números. |
| CEP não achado | — | — | Não achamos esse CEP. Confira os números ou preencha o endereço à mão. |
| Rua | Rua | — | Informe a rua. |
| Número | Número | Sem número? Escreva "s/n". | Informe o número da casa ou prédio. |
| Complemento | Complemento (opcional) | Apartamento, bloco, referência. | — |
| Bairro | Bairro | — | Informe o bairro. |
| Cidade / UF | Cidade e estado | — | Informe a cidade e o estado. |

| Campo | Texto |
|---|---|
| Frase do bloco | Este é o endereço que vem preenchido na sua próxima compra. |
| Botão | Salvar endereço |
| Sucesso | Endereço salvo. |
| Sem endereço ainda | Você ainda não salvou um endereço. Ele pode ser salvo na hora de comprar. |

**Meus pedidos (lista curta)**

| Campo | Texto |
|---|---|
| Título `[pedidos.title]` | Meus pedidos |
| Linha de cada pedido | Pedido nº {numero} · {data} · {total} |
| Selo de status | Veja a tabela 1.6 |
| Link de cada pedido | Ver pedido |
| Link da lista | Ver todos os pedidos |
| Vazio `[pedidos.vazio]` | Você ainda não comprou. Quando comprar, o pedido aparece aqui. |
| Botão do vazio | Ver a vitrine |
| Carregando | Carregando seus pedidos… |
| Erro | Não deu para carregar seus pedidos. |
| Botão do erro | Tentar de novo |
| Mais pedidos (paginação) | Ver mais pedidos |

**Sair**

| Campo | Texto |
|---|---|
| Botão `[conta.sair]` | Sair da conta |
| Em espera | Saindo… |
| Aviso depois de sair | Você saiu da conta. |

## 1.5 Detalhe do pedido — `pedido.html?id=`

| Campo | Texto |
|---|---|
| Título da página | Pedido nº {numero} |
| Título do navegador (≤60) | Pedido {numero} | Aero Ótica |
| Voltar | Voltar para meus pedidos |
| Data | Feito em {data} |
| Blocos | Andamento · Itens · Entrega · Pagamento · Total |
| Itens | {quantidade}x {nome} · {preço} |
| Resumo | Subtotal · Frete · Total |
| Frete `valor: 0` | Grátis |
| Frete `valor: null` | A combinar pelo WhatsApp |
| Entrega para | Entrega para {rua}, {numero}, {bairro}, {cidade} - {uf} |
| Forma de pagamento | Pix · Cartão de crédito em {n}x |
| Previsão `[pedido.prazo]` | Previsão de entrega: {data} *(provisório)* |
| Não encontrado `nao_encontrado` | Não achamos este pedido na sua conta. |
| Botão do não encontrado | Ver meus pedidos |
| Falar com a loja | Falar com a loja no WhatsApp |
| Mensagem do WhatsApp (dúvida) | Olá, Aero Ótica! Tenho uma dúvida sobre o pedido nº {numero}. |
| Carregando / erro | Carregando pedido… / Não deu para carregar este pedido. (botão: Tentar de novo) |

**Rastreio (só entrega pelo correio, depois de enviado)**

| Campo | Texto |
|---|---|
| Título | Rastreio |
| Código | Código: {rastreio} |
| Link `[pedido.rastrear]` | Rastrear nos Correios |
| Copiar | Copiar código / Código copiado. |
| Enquanto não há código, pedido `separado` pelo correio | O código de rastreio aparece aqui quando o pedido for enviado. |

**Pagar agora (só `aguardando_pagamento`)**

| Campo | Texto |
|---|---|
| Aviso | Este pedido ainda não foi pago. O estoque fica reservado por pouco tempo. *(provisório: o prazo da reserva é do back-end)* |
| Botão `[pedido.pagar]` | Pagar agora |

## 1.6 Status do pedido: selo e linha do tempo

Linha do tempo na ordem: Aguardando pagamento → Pago → Separado → Enviado. O passo atual vai em destaque; os já feitos mostram a data do `historico`.

| Status | Selo (lista, painel e detalhe) | Frase na linha do tempo (cliente) |
|---|---|---|
| `aguardando_pagamento` | Aguardando pagamento | Pedido feito. Falta o pagamento. |
| `pago` | Pago | Pagamento confirmado. Estamos preparando o seu pedido. |
| `separado` | Separado | Seu pedido está separado e embalado. *(provisório: confirmar se "embalado" é o passo real da loja)* |
| `enviado` (entrega `local`) | Enviado | Seu pedido saiu para entrega. |
| `enviado` (entrega `correio`) | Enviado | Seu pedido foi enviado pelo correio. Use o código para acompanhar. |
| `cancelado` | Cancelado | Pedido cancelado. Se foi um engano, fale com a gente no WhatsApp. |
| `pagamento_recusado` | Pagamento recusado | O pagamento não foi aprovado. Você pode tentar de novo com outro cartão ou pelo Pix. |
| `expirado` | Expirado | O tempo para pagar acabou e o pedido foi encerrado. Você pode fazer um novo. |

Texto para leitor de tela do passo atual: "Etapa atual".

---

# 2. Loja: checkout — `checkout.html`

*Os textos de carrinho, filtros e produto estão em `textos.md` (M8.1 a M8.3). Os textos abaixo substituem M8.4 a M8.6.*

| Campo | Texto |
|---|---|
| Título `[co.title]` | Finalizar compra |
| Título do navegador (≤60) | Finalizar compra | Aero Ótica |
| Passos `[co.passos]` | Conta · Entrega · Pagamento · Pix · Concluído *(o passo Pix só aparece quando a pessoa escolhe Pix)* |
| Texto para leitor de tela | Passo {n} de {total}: {nome} |
| Voltar | Voltar |
| Resumo (lateral) | Resumo do pedido · Subtotal · Frete · Total |
| Frete antes do CEP | Informe o CEP para ver o frete. |
| Carrinho vazio no checkout | Seu carrinho está vazio. Escolha uma peça na vitrine para começar. |
| Botão do vazio | Ver a vitrine |

## 2.1 Passo 1: Conta

| Situação | Texto |
|---|---|
| Título do passo | Sua conta |
| Sem sessão: frase | Entre ou crie a conta para finalizar. Seu carrinho continua guardado. |
| Botões | Entrar · Criar conta |
| Com sessão | Comprando como {nome} ({email}). |
| Link | Não é você? Sair |
| Botão | Continuar para a entrega |
| Verificando sessão | Verificando sua conta… |

*(Entrar e criar conta acontecem no próprio checkout, com os campos e erros de 1.1.)*

## 2.2 Passo 2: Entrega

| Campo | Texto |
|---|---|
| Título do passo | Entrega |
| Endereço salvo | Usar o endereço da minha conta: {rua}, {numero}, {bairro}, {cidade} - {uf} |
| Outro endereço | Entregar em outro endereço |
| Campos | CEP, rua, número, complemento, bairro, cidade e estado, com os rótulos, ajudas e erros de 1.4 |
| Salvar | Salvar este endereço na minha conta |
| Frete local `tipo: local` | Frete grátis. Entregamos em Goiânia e região. |
| Prazo local | Previsão: {prazoDias} dias úteis. *(provisório: prazo da loja)* |
| Frete por correio `valor: número` | Frete: {valor}. Envio pelo correio. |
| Prazo correio | Previsão: {prazoDias} dias úteis depois do envio. *(provisório: prazo da loja)* |
| Frete a combinar `valor: null` `[co.frete.combinar]` | Frete a combinar. Você paga as peças agora e a gente combina o envio com você pelo WhatsApp. *(provisório: depende da decisão do frete fora da região, contrato §2)* |
| Calculando | Calculando o frete… |
| Erro ao calcular | Não deu para calcular o frete agora. Tente de novo. |
| Botão | Continuar para o pagamento |
| Erro do CEP | Informe um CEP com 8 números. |

## 2.3 Passo 3: Pagamento

| Campo | Texto |
|---|---|
| Título do passo | Como você quer pagar? |
| Opções | Pix · Cartão de crédito |
| Frase do Pix | Você recebe um código na tela e paga pelo app do seu banco. |
| Frase do cartão | Pagamento à vista ou parcelado. |
| Aviso do Asaas `[co.asaas]` | O pagamento é processado pelo Asaas, uma empresa de pagamentos. A Aero Ótica não guarda os dados do seu cartão. *(provisório: vale se o cartão passar pelo Asaas sem ser gravado, decisão A DECIDIR do contrato §6)* |
| Botão Pix | Gerar código Pix |
| Botão cartão | Pagar {total} |
| Em espera | Processando… |
| Aviso de não fechar | Não feche esta página enquanto o pagamento é processado. |

**Cartão**

| Campo | Rótulo | Ajuda | Erro |
|---|---|---|---|
| Número | Número do cartão | — | Confira o número do cartão. |
| Nome | Nome como está no cartão | — | Informe o nome impresso no cartão. |
| Validade | Validade (MM/AA) | — | Informe a validade, como 08/29. |
| Código | Código de segurança | 3 ou 4 números, no verso do cartão. | Informe o código de segurança. |
| Parcelas | Parcelas | — | Escolha o número de parcelas. |

Opção de parcela: `{n}x de {valor} sem juros` *(provisório: até 6x sem juros, a cliente ainda confirma)*. À vista: `1x de {total}`.

**CPF (só quando a conta não tem) `[co.cpf]`**

| Campo | Texto |
|---|---|
| Título | Precisamos do seu CPF |
| Por que pedimos | O CPF é exigido pela empresa de pagamentos para gerar a cobrança. Ele fica guardado só na sua conta e não aparece para outras pessoas. |
| Rótulo | CPF |
| Erro | Informe um CPF válido, com 11 números. |
| Caixa | Salvar o CPF na minha conta para as próximas compras |

*(Texto do CPF `(provisório)`: vale enquanto o CPF for obrigatório só no checkout, contrato §2. Se a decisão mudar, ajustar.)*

**Erros do passo de pagamento**

| Situação | Texto |
|---|---|
| `402 pagamento_recusado` (título) | Pagamento recusado |
| `402` (mensagem) | O cartão foi recusado. Confira os dados ou escolha outro cartão ou o Pix. |
| `402` (botões) | Tentar de novo · Pagar com Pix |
| Se o servidor mandar mensagem própria | Mostrar a do servidor; se vier vazia, a frase acima. |
| `409 estoque_insuficiente` (título) | Algumas peças acabaram |
| `409` (mensagem) | Estas peças não têm mais estoque na quantidade pedida. Ajuste o carrinho para continuar. Seu pagamento não foi feito. |
| `409` (item) | {nome}: restam {n} · Esgotado *(quando restam 0)* |
| `409` (botão) | Ajustar carrinho |
| `422 validacao` | Confira os campos marcados. |
| Rede ou `5xx` | Não deu para concluir agora. Antes de tentar de novo, confira em "Meus pedidos" se o pagamento entrou. |

## 2.4 Pix: aguardando e expirado

| Situação | Texto |
|---|---|
| Título `[pix.title]` | Pague com Pix |
| Frase | Abra o app do seu banco, escolha Pix e leia o código ou cole o código abaixo. |
| QR (descrição para leitor de tela) | Código QR do Pix para o pedido nº {numero} |
| Rótulo do copia e cola | Pix copia e cola |
| Botão | Copiar código |
| Depois de copiar | Código copiado. |
| Falha ao copiar | Não deu para copiar. Selecione o código e copie à mão. |
| Valor | Valor: {total} |
| Aguardando `[pix.aguardando]` | Aguardando o pagamento. Esta tela confirma sozinha quando o Pix cair. |
| Validade | O código vale até {horaExpira}. |
| Quando o Pix cai | Pagamento confirmado. |
| Fechei a página | Se você fechar esta página, o pedido continua em "Meus pedidos" e dá para pagar de lá. |
| Expirado título `[pix.expirado]` | O código Pix venceu |
| Expirado frase | O tempo para pagar acabou e nada foi cobrado. Gere um novo código para continuar. |
| Botão | Gerar novo código |
| Erro ao gerar | Não deu para gerar o código agora. Tente de novo. |
| Falha de rede ao conferir | Não deu para conferir o pagamento agora. Vamos tentar de novo. |

## 2.5 Concluído

| Campo | Texto |
|---|---|
| Título `[ok.title]` | Pedido confirmado |
| Título do navegador (≤60) | Pedido confirmado | Aero Ótica |
| Frase `[ok.sub]` | Recebemos o pagamento do pedido nº {numero}. Para a gente combinar os detalhes, envie o pedido para o WhatsApp da loja. |
| Botão `[ok.wa]` | Enviar pedido no WhatsApp |
| Frase sob o botão | A conversa abre no WhatsApp da Aero Ótica, com o seu pedido já escrito. |
| Se o WhatsApp não abrir | Se não abriu, toque no botão de novo. Seu pedido já está confirmado e aparece em "Meus pedidos". |
| Resumo | Itens · Entrega para · Telefone · Frete · Forma de pagamento · Total |
| Previsão | Previsão de entrega: {data} *(provisório)* |
| Frete a combinar | Frete a combinar pelo WhatsApp |
| Link | Ver meus pedidos |
| Link | Voltar à vitrine |
| O que acontece depois `[ok.depois]` | Vamos separar o seu pedido e avisar quando ele sair para entrega. FALTA DADO: como a loja avisa o cliente (WhatsApp, e-mail) e em quanto tempo. |
| Cartão aprovado, mesma tela | Pagamento aprovado no cartão em {n}x. |

### Mensagem do WhatsApp para a Daniella `[wa.pedido]`

Montada com os dados do `Pedido`. Cada linha sem dado (complemento, frete) é omitida.

```
Olá, Aero Ótica! Acabei de pagar um pedido pelo site.

Pedido nº {numero}

Itens:
• {quantidade}x {produto} — {preço}
• {quantidade}x {produto} — {preço}

Subtotal: {subtotal}
Frete: {frete}
Total: {total}
Pagamento: {Pix | Cartão em {n}x}

Entrega:
{rua}, {numero} {complemento}
{bairro}, {cidade} - {uf}, CEP {cep}

Meus dados:
• Nome: {nome}
• Telefone: {telefone}
```

- `{frete}` vale "Grátis", o valor, ou "a combinar" quando `valor: null`.
- A mensagem não leva CPF, e-mail, senha nem dado de cartão.
- A data de nascimento deixou de ir na mensagem (a demo mandava). Ela já está na conta, que a loja vê no painel.

### Pedido sem pagamento (WhatsApp para dúvida)

Quando o pedido ainda está `aguardando_pagamento` e a pessoa pede ajuda:
```
Olá, Aero Ótica! Preciso de ajuda com o pagamento do pedido nº {numero}.
```

---

# 3. Painel — `painel.html`

## 3.1 Porta de entrada (avisos de acesso)

| Situação | Título | Texto | Botão / link |
|---|---|---|---|
| Verificando `[painel.verificando]` | — | Verificando o seu acesso… | — |
| Sem login (`401`) `[painel.semlogin]` | Entre para abrir o painel | Entre com a conta da loja para ver pedidos, produtos e clientes. | Entrar *(vai para `entrar.html?volta=painel.html`)* |
| Sem permissão (`403`) `[painel.semacesso]` | Esta conta não tem acesso ao painel | O painel é só para a conta da loja. Você está logado com {email}. | Voltar para a loja · Sair desta conta |
| Sessão expirou `[painel.expirou]` | Sua sessão acabou | Por segurança, o painel fecha depois de um tempo sem uso. Entre de novo para continuar. O que você estava fazendo não foi enviado. | Entrar de novo |
| Erro de rede ao verificar | Não deu para abrir o painel | Confira a conexão e tente de novo. | Tentar de novo |
| Sair | — | — | Sair |
| Depois de sair | — | Você saiu do painel. | *(volta à loja)* |

*(Frase da sessão `(provisório)`: o tempo de sessão é definido pelo back-end.)*

## 3.2 Abas

Nomes das abas `[painel.abas]`: Entregas · Histórico · Produtos · Clientes · Notificações. Com notificações novas: `Notificações ({n})`. Título da página com novas: `({n}) Painel | Aero Ótica`. Leitor de tela: "{n} notificações não lidas".

*Entregas e Histórico mantêm os textos da demo v5. Os textos novos do modal do pedido estão em 3.3.*

## 3.3 Modal do pedido

| Campo | Texto |
|---|---|
| Título | Pedido nº {numero} |
| Avançar para Separado | Marcar como separado |
| Avançar para Enviado | Marcar como enviado |
| Rastreio (correio) | Código de rastreio |
| Ajuda do rastreio | Obrigatório para marcar como enviado. Formato: AA123456789BR. |
| Erro do rastreio | Informe o código de rastreio, como AA123456789BR. |
| Aviso: pedido local enviado | Entrega em Goiânia e região: não precisa de código. |
| Salvo | Pedido atualizado. |
| `409 transicao_invalida` | Este pedido já mudou de status. A tela foi atualizada. Confira e tente de novo. |
| WhatsApp do comprador | Falar com {primeiroNome} no WhatsApp |
| Cancelar (botão) | Cancelar pedido |
| Confirmação (título) | Cancelar o pedido nº {numero}? |
| Confirmação (texto) | O pedido sai da fila de entregas. Se já foi pago, o estorno é feito à parte, no Asaas. *(provisório: depende de como o back-end trata o estorno)* |
| Confirmação (botões) | Cancelar pedido · Voltar |
| Depois de cancelar | Pedido cancelado. |
| Não dá para cancelar pedido enviado | Pedido enviado não pode ser cancelado por aqui. |

## 3.4 Aba Produtos

| Campo | Texto |
|---|---|
| Título `[prod.title]` | Produtos |
| Ajuda | Cadastre as peças da loja, ajuste o estoque e escolha o que aparece no site. |
| Botão | Novo produto |
| Busca (rótulo e dica) | Buscar produto · Nome ou marca |
| Filtros | Todos · Ativos · Inativos · Esgotados · Acabando |
| Acabando (ajuda do filtro) | Peças com 1 ou 2 no estoque. *(provisório: limite escolhido pelo sistema; a loja pode mudar)* |
| Colunas / cartão | Peça · Categoria · Preço · Estoque · Situação |
| Situação | Ativo · Inativo · Esgotado · Acabando |
| Vazio (sem produto nenhum) `[prod.vazio]` | Nenhum produto ainda. Clique em "Novo produto" para cadastrar o primeiro. |
| Vazio da busca | Nenhum produto com esses filtros. Tente outra busca. |
| Carregando / erro | Carregando produtos… / Não deu para carregar os produtos. (botão: Tentar de novo) |

**Formulário criar e editar**

| Campo | Rótulo | Ajuda | Erro |
|---|---|---|---|
| Título do formulário | Novo produto / Editar produto | — | — |
| Nome | Nome | Como aparece no site. | Informe o nome do produto. |
| Categoria | Categoria | Armações ou Óculos de sol. | Escolha a categoria. |
| Linha | Linha | Marca própria ou Grife. | Escolha a linha. |
| Marca | Marca | Só para a linha Grife. | Informe a marca da grife. |
| Preço | Preço (R$) | Valor de venda, em reais. | Informe um preço maior que zero. |
| Descrição | Descrição | Texto curto sobre a peça. | — |
| Estoque | Estoque | Quantas peças tem agora. | Informe um número inteiro, de 0 para cima. |
| Ativo | Mostrar no site | Desmarque para esconder a peça sem apagar. | — |
| Botões | Salvar produto · Cancelar | — | — |
| Em espera | Salvando… | — | — |
| Sucesso | Produto salvo. / Produto criado. | — | — |

**Fotos**

| Campo | Texto |
|---|---|
| Título | Fotos |
| Ajuda | JPG, PNG ou WebP, até 5 MB. A primeira é a foto principal. |
| Botão | Enviar foto |
| Remover | Remover foto |
| Confirmar remoção | Remover esta foto? Ela sai do site. / Remover · Voltar |
| Sem foto | O site mostra "Espaço para imagem" até você enviar uma foto. |
| Erros do servidor | Use JPG, PNG ou WebP. · A foto passa de 5 MB. · Não deu para ler o arquivo. |
| Sucesso | Foto enviada. / Foto removida. |

**Estoque**

| Campo | Texto |
|---|---|
| Botão `[prod.vendi]` | Vendi na loja |
| Ajuda do botão | Tira 1 do estoque. Use quando vender uma peça no balcão. |
| Confirmação rápida | Estoque de {nome}: {n}. |
| Botão `[prod.entrada]` | Entrada de estoque |
| Campo da entrada | Quantas peças chegaram? |
| Erro da entrada | Informe um número inteiro maior que zero. |
| Salvo | Entrada registrada. Estoque de {nome}: {n}. |
| Já está em zero | Este produto já está sem estoque. |

**Apagar**

| Campo | Texto |
|---|---|
| Botão | Apagar produto |
| Confirmação (título) | Apagar "{nome}"? |
| Confirmação (texto) | O produto some do painel e do site e não dá para desfazer. Se você só quer esconder, desmarque "Mostrar no site". |
| Confirmação (botões) | Apagar produto · Voltar |
| Se já tem pedido | Este produto já aparece em pedidos. Em vez de apagar, ele será desativado e some do site. *(provisório: depende da regra do back-end, contrato §7)* |
| Depois de apagar | Produto apagado. |

**Tela Criar produto / Editar produto, com prévia (FARLO-70, 06/12/2026)**

*Substitui o formulário da gaveta lateral. Os textos entre aspas no pedido do Chrollo estão iguais; os outros a Frieren escreveu no tom da demo e ficam para a Nami revisar. As tabelas "Formulário", "Fotos" e "Apagar" acima continuam valendo, com as mudanças daqui.*

| Campo | Texto |
|---|---|
| Títulos da tela | Criar produto / Editar produto |
| Voltar | ← Voltar para Produtos |
| Subtítulo (criar) | Preencha os dados da peça. A prévia mostra como ela vai aparecer na loja. |
| Subtítulo (editar) | Mude o que precisar. A prévia mostra como a peça aparece na loja. |
| Seções do formulário | Fotos · Sobre a peça · Preço · Estoque e loja |
| Sair sem salvar (título) | Sair sem salvar? |
| Sair sem salvar (texto) | As mudanças deste produto vão se perder. |
| Sair sem salvar (botões) | Sair sem salvar · Voltar |
| Salvo, visível | Produto salvo. Já está na loja. |
| Salvo, escondido | Produto salvo e escondido da loja. |
| Erro no meio do salvar (produto novo) | {erro} O produto ficou guardado escondido da loja; clique em Salvar produto para tentar de novo. |

**Fotos (foto obrigatória)**

| Campo | Texto |
|---|---|
| Ajuda | Pelo menos 1 foto, até 8. JPG, PNG ou WebP, até 5 MB cada. A primeira é a capa, a que aparece na vitrine. |
| Botão | Adicionar fotos / Adicionar mais fotos / Limite de 8 fotos |
| Erro sem foto | Adicione pelo menos uma foto. |
| Sem foto (produto antigo) | A loja mostra o espaço para imagem até a peça ter foto. Para salvar, adicione pelo menos uma. |
| Selo da primeira | Capa · Capa da vitrine |
| Ações de cada foto | Usar como capa · Remover · (setas) Mover foto {n} para a esquerda / para a direita |
| Avisos | Foto adicionada. / {n} fotos adicionadas. Elas vão para a loja quando você salvar. · Essa foto agora é a capa. · Foto {n} agora é a {m}ª. · Foto removida. Ela sai da loja quando você salvar. |
| Erros de arquivo | {arquivo}: use JPG, PNG ou WebP. · {arquivo}: a foto passa de 5 MB. · Limite de 8 fotos. · Sem espaço no navegador para guardar as fotos da demonstração. Use fotos menores ou menos fotos. *(só no modo demo)* |

**Preço promocional**

| Campo | Rótulo | Ajuda | Erro |
|---|---|---|---|
| Preço promocional | Preço promocional (R$) | Opcional. Na loja, o preço normal aparece riscado. | O preço promocional precisa ser maior que zero e menor que o preço normal. |
| Promoção até | Promoção até | Opcional. No dia seguinte volta o preço normal. · Vencida: A promoção venceu em {dd/mm/aaaa}. Troque ou apague a data. | Escolha hoje ou uma data depois de hoje. · Preencha o preço promocional ou apague a data. |

Na loja (vitrine, página do produto e carrinho): preço normal riscado, preço promocional, selo **"{n}% OFF"** e, no cartão da vitrine, selo **"Promoção"** na foto. Leitor de tela: "De R$ {normal} por R$ {promocional}, {n}% de desconto". Na lista do painel: selo **"Promoção"** e o preço promocional embaixo do normal riscado.

**Prévia**

| Campo | Texto |
|---|---|
| Título | Prévia na loja |
| Abas | Na vitrine · Na página do produto |
| Escondido | Escondido da loja |
| Nota | A prévia se atualiza enquanto você digita. Nada vai para a loja antes de salvar. |
| Sem nome ainda | Nome do produto |
| Estoque (página) | {n} peças em estoque *(com 1 ou 2, os textos de "Acabando" da loja)* |
| Celular | Ver prévia · Voltar ao formulário |

**Galeria da página do produto (loja)**

| Campo | Texto |
|---|---|
| Setas | Foto anterior · Próxima foto |
| Contador | {n} / {total} |

## 3.5 Aba Clientes

*Sem aniversariantes, sem mensagem de aniversário e sem filtro por nascimento (FARLO-50: o Pedro ainda vai decidir). Sem exportar planilha, sem CPF na tela.*

| Campo | Texto |
|---|---|
| Título `[cli.title]` | Clientes |
| Ajuda | Quem criou conta na loja. Esses dados são pessoais: use só para atender pedidos e não compartilhe. |
| Números do topo | Clientes · Novos no mês · Compraram mais de uma vez |
| Busca (rótulo e dica) | Buscar cliente · Nome, e-mail ou telefone |
| Filtros | Todos · Goiânia e região · Fora da região · Compraram nos últimos 30 dias · Compraram nos últimos 90 dias · Sem comprar há mais de 6 meses |
| Ordenar | Último pedido · Maior total gasto · Nome |
| Colunas / cartão | Nome · Telefone · Cidade · Pedidos · Total gasto · Último pedido |
| Sem pedido | Ainda não comprou |
| Etiqueta (filtro) | Etiqueta: {nome} · Todas as etiquetas |
| Vazio `[cli.vazio]` | Nenhum cliente ainda. Quando alguém criar uma conta no site, ela aparece aqui. |
| Busca sem resultado | Nenhum cliente encontrado. Tente outro nome, e-mail ou telefone. |
| Carregando / erro | Carregando clientes… / Não deu para carregar os clientes. (botão: Tentar de novo) |

**Ficha do cliente**

| Campo | Texto |
|---|---|
| Título | {nome} |
| Blocos | Contato · Endereço · Pedidos · Observações internas · Etiquetas |
| WhatsApp | Abrir WhatsApp |
| Nascimento | Nascimento: {data} *(só dado de ficha, sem destaque)* |
| Pedidos | Pedido nº {numero} · {data} · {total} · {status} *(link: Ver pedido)* |
| Sem pedidos | Este cliente ainda não fez pedidos. |
| Selo | Aceita novidades · Não recebe mensagens |
| Observações (rótulo) | Observações internas |
| Aviso do campo `[cli.obs]` | Não anote dados de saúde, como receita de grau. |
| Ajuda | Só a loja vê. O cliente não tem acesso a este campo. |
| Botão | Salvar observações |
| Salvo | Observações salvas. |
| Etiquetas (ajuda) | Marque o cliente como VIP, atacado, influenciadora ou o que fizer sentido. |
| Adicionar etiqueta | Nova etiqueta · Adicionar |
| Remover etiqueta | Remover etiqueta {nome} |
| Erro | Informe o nome da etiqueta. |
| Fechar | Fechar ficha |

## 3.6 Aba Notificações

| Campo | Texto |
|---|---|
| Título `[not.title]` | Notificações |
| Ajuda | Avisos de pedido pago e de estoque baixo. Esta lista se atualiza sozinha. |
| Botão | Marcar todas como lidas |
| Botão de cada aviso | Marcar como lida |
| Link | Abrir pedido |
| Selo | Nova |
| Título de `pedido_pago` | Pedido nº {numero} pago |
| Texto de `pedido_pago` | {nome} · {total} · {Pix | Cartão em {n}x} |
| Título de `estoque_baixo` | Estoque baixo: {produto} |
| Texto de `estoque_baixo` | Resta {n} no estoque. |
| Filtro | Todas · Não lidas |
| Vazio `[not.vazio]` | Nenhuma notificação por enquanto. Quando um pedido for pago, o aviso aparece aqui. |
| Vazio (só não lidas) | Tudo lido. Nenhuma notificação nova. |
| Carregando / erro | Carregando notificações… / Não deu para carregar as notificações. (botão: Tentar de novo) |
| Depois de marcar todas | Todas as notificações foram marcadas como lidas. |

---

# 4. Erros (contrato §8 e §9), em linguagem de gente

Regra: se o servidor mandar `erro.mensagem`, o front mostra essa frase (o back-end deve usar estas). Se vier vazia ou o código for desconhecido, vale a frase da tabela.

| Código (status) | Frase `[erro.*]` | Onde aparece |
|---|---|---|
| `nao_autenticado` (401) | Entre na sua conta para continuar. | Conta e checkout (leva ao login) |
| `sem_permissao` (403) | Esta conta não tem acesso ao painel. | Painel |
| `credenciais_invalidas` (401) | E-mail ou senha incorretos. Confira e tente de novo. | Entrar |
| `email_em_uso` (422) | Este e-mail já tem conta. | Criar conta |
| `validacao` (422) | Confira os campos marcados. | Qualquer formulário |
| `nao_encontrado` (404) | Não encontramos o que você procurou. | Genérico |
| `nao_encontrado` em pedido | Não achamos este pedido na sua conta. | Detalhe do pedido |
| `nao_encontrado` em produto | Esta peça não está mais na vitrine. | Produto |
| `estoque_insuficiente` (409) | Algumas peças não têm estoque suficiente. Ajuste o carrinho para continuar. | Carrinho e checkout |
| `transicao_invalida` (409) | Este pedido já mudou de status. A tela foi atualizada. | Painel |
| `pagamento_recusado` (402) | O cartão foi recusado. Confira os dados ou escolha outro cartão ou o Pix. | Checkout |
| `token_invalido` (400) | Este link expirou ou já foi usado. Peça um novo. | Nova senha |
| `erro_interno` (500) | Algo deu errado do nosso lado. Tente de novo em instantes. | Qualquer tela |
| Sem internet / rede | Sem conexão com o servidor. Confira a internet e tente de novo. | Qualquer tela |
| Lento (espera longa) | Está demorando mais que o normal. Aguarde um instante. | Qualquer tela |
| Sem espaço no navegador (demo) | Sem espaço no navegador para guardar a foto. | Só no modo demo |

Botão padrão de erro: **Tentar de novo**. Nada do carrinho se perde em erro de rede; quando couber, dizer: "Seu carrinho continua guardado."

---

# 5. Espaço de imagem por tipo (spec §4)

Formato fixo (aria-label): `Espaço para imagem: {descrição}, {proporção}`. No corpo do componente: linha 1 "Espaço para imagem", linha 2 em letra menor `{Descrição} · {proporção}`.

| Tipo | Linha 2 (visível) | `aria-label` | Proporção |
|---|---|---|---|
| Produto (cartão e galeria) | Foto do produto · 4:5 | Espaço para imagem: foto do produto, 4:5 | 4:5 |
| Hero, computador | Foto principal · 4:5 | Espaço para imagem: foto principal da loja, 4:5 | 4:5 |
| Hero, celular | Foto principal · 5:4 | Espaço para imagem: foto principal da loja, 5:4 | 5:4 |
| Loja | Foto da loja · 4:5 | Espaço para imagem: foto da loja, 4:5 | 4:5 |
| Categoria | Foto da categoria {nome} · 4:5 | Espaço para imagem: foto da categoria {nome}, 4:5 | 4:5 |
| Zoom da foto do produto | Foto do produto ampliada · 4:5 | Espaço para imagem: foto do produto ampliada, 4:5 | 4:5 |
| Painel, produto sem foto | Sem foto ainda · 4:5 | Espaço para imagem: este produto ainda não tem foto, 4:5 | 4:5 |

Texto de apoio no painel, sob o espaço de imagem de um produto: **O site mostra este espaço até você enviar uma foto.** Botão do zoom com espaço de imagem: o botão "Ampliar foto" fica desligado (sem foto, nada para ampliar).

---

# 6. Outros textos de apoio

| Campo | Texto |
|---|---|
| Topo, sem sessão | Entrar |
| Topo, com sessão | Minha conta |
| Topo, botão para admin | Painel |
| Aviso de sessão expirada no meio da compra | Sua sessão acabou. Entre de novo para continuar. Seu carrinho continua guardado. |
| Página 404 | Página não encontrada. Volte para o início ou veja a vitrine. |
| Privacidade e trocas (ajuste pedido na FARLO-53) | Ver a seção 7, "Pontos para quem aplica". |

---

# 7. Pontos para quem aplica (Frieren, Pedro Júnior)

**Privacidade (`privacidade.html`)** `[REVISAR COM ADVOGADO]`: trocar no aviso curto de `textos.md` (C10):
- Dados pedidos: nome, e-mail, telefone, endereço, CPF (só na compra) e data de nascimento (opcional).
- Para que usamos: criar e manter a sua conta, atender os pedidos, combinar a entrega e falar sobre eles. Com a caixa marcada, também para enviar novidades.
- Com quem compartilhamos: o Asaas, que processa Pix e cartão, recebe o necessário para gerar a cobrança (inclui o CPF). Os dados do pedido vão ao WhatsApp da loja quando você os envia.
- Seus direitos: ver, corrigir ou apagar a conta; retirar o consentimento.
- FALTA DADO: razão social e CNPJ, prazo de guarda, canal de privacidade confirmado, data do aviso. Os mesmos de `textos.md`.

**Trocas (`trocas.html`)** `[REVISAR COM ADVOGADO]`: o texto de C7 continua. Acrescentar uma linha de pagamento: "Pagamentos por Pix ou cartão de crédito, processados pelo Asaas." e, em reembolso, FALTA DADO: como e em quanto tempo a loja devolve o dinheiro.

**Contrato:** a caixa opcional "novidades" grava `aceitaNovidades`, que já está em `Usuario` e no `POST /auth/cadastro` (ver 1.1). A ficha do cliente no painel não mostra CPF (contrato §7).

---

# Controle

## (provisório): o que depende da cliente ou dos sócios

| # | O que | Onde |
|---|---|---|
| 1 | Prazo de entrega (2 dias úteis local, 7 correio) | Entrega, concluído, detalhe do pedido |
| 2 | Região de entrega grátis (lista de cidades ou CEPs) | Frete local |
| 3 | Frete fora da região (cálculo, tabela ou "a combinar") | Frete a combinar |
| 4 | Parcelas (até 6x sem juros) | Pagamento |
| 5 | CPF no checkout, e o texto do porquê | CPF |
| 6 | Cartão pelo servidor ou link hospedado do Asaas (muda o aviso do Asaas) | Pagamento |
| 7 | Tempo de reserva do estoque e de validade do Pix e do link de senha | Pagar agora, Pix, nova senha |
| 8 | Tempo de sessão do painel | Sessão expirou |
| 9 | Estorno de pedido cancelado e reembolso | Cancelar, trocas |
| 10 | Regra de apagar produto com pedido | Apagar produto |
| 11 | Limite de "acabando" (1 ou 2 peças) | Filtro de produtos |
| 12 | Como a loja avisa o cliente depois da compra | Concluído |
| 13 | "Separado e embalado" é mesmo o passo da loja | Linha do tempo |
| 14 | Uso de nome e telefone para novidades (aniversário fora até o Pedro decidir) | Cadastro, Clientes |

## FALTA DADO (nenhuma fonte)

Prazo do link de senha · como a loja avisa o cliente depois da compra · razão social, CNPJ, prazo de guarda, canal de privacidade e data do aviso · como e em quanto tempo a loja devolve o dinheiro.

## Conferência

- Todos os títulos de navegador têm até 60 caracteres (o maior tem 33). Páginas de conta e painel levam `noindex`, então não têm descrição para o Google.
- Nenhum preço da FARLO, nenhum número de cliente real, nenhum depoimento.
- Contas de teste do modo demo (`cliente@exemplo.com`, `admin@exemplo.com`) não aparecem em nenhum texto.
- Sem aniversariantes, sem filtro por nascimento, sem CPF na tela do painel, sem exportar planilha.
- Passei pelo `humanizer`: sem "não é X, é Y", sem fecho genérico, sem exclamação em erro, sem palavra de IA.

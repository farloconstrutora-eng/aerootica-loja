// Envio de e-mail (confirmar conta, redefinir senha). DESLIGADO por decisão do Alexandre (16/12/2026):
// o fluxo grava os tokens, mas nada sai. Com EMAIL_ATIVO=false o servidor também não exige e-mail confirmado na 2ª compra.
// Para ligar: implementar o envio aqui (SMTP da Hostinger ou um serviço de e-mail) e pôr EMAIL_ATIVO=true no Railway.
export async function enviarEmail(cfg, { para, tipo }) {
  if (!cfg.emailAtivo) {
    // sem o link no log: ele vale como senha temporária
    console.log(`[email] envio desligado: "${tipo}" para ${para.replace(/(^.).*(@.*$)/, "$1***$2")} não foi enviado`);
    return false;
  }
  throw new Error("EMAIL_ATIVO=true, mas o envio de e-mail ainda não foi implementado em server/email.js");
}

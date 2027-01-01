// Envio de e-mail (confirmar conta, redefinir senha) pelo SMTP da Hostinger.
// Liga com EMAIL_ATIVO=true + SMTP_USER e SMTP_SENHA no Railway. Com EMAIL_ATIVO=false nada sai e
// o servidor também não exige e-mail confirmado na 2ª compra.
// Cadastro e "esqueci a senha" chamam enviarEmail sem await: o SMTP lento não segura a resposta nem revela se a conta existe.
// O texto não leva o nome da pessoa: qualquer um cadastra o e-mail de outro e o nome viraria um recado (golpe) da loja.
import nodemailer from "nodemailer";

const TEXTOS = {
  confirmar_email: {
    assunto: "Confirme seu e-mail na Aero Ótica",
    corpo: "Para confirmar seu e-mail, abra o link abaixo:",
  },
  redefinir_senha: {
    assunto: "Crie uma nova senha na Aero Ótica",
    corpo: "Recebemos um pedido para criar uma nova senha. Abra o link abaixo (vale por pouco tempo e só uma vez):",
  },
};

let transporte;
function smtp(env = process.env) {
  transporte ??= nodemailer.createTransport({
    host: env.SMTP_HOST || "smtp.hostinger.com",
    port: Number(env.SMTP_PORT || 465),
    secure: Number(env.SMTP_PORT || 465) === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_SENHA },
    // curto: o envio roda fora da resposta, mas não pode ficar 2 min pendurado
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transporte;
}

export const mascarar = (e) => e.replace(/(^.).*(@.*$)/, "$1***$2");

/* aoFalhar: chamado quando o problema é do envio (SMTP fora, senha trocada), e não do endereço de quem recebe. */
export async function enviarEmail(cfg, { para, tipo, link, aoFalhar }, env = process.env) {
  if (!cfg.emailAtivo) {
    // sem o link no log: ele vale como senha temporária
    console.log(`[email] envio desligado: "${tipo}" para ${mascarar(para)} não foi enviado`);
    return false;
  }
  const t = TEXTOS[tipo];
  const texto = `Olá!\n\n${t.corpo}\n${link}\n\nSe não foi você, ignore este e-mail.\n\nAero Ótica`;
  try {
    await smtp(env).sendMail({
      from: `"Aero Ótica" <${env.EMAIL_REMETENTE || env.SMTP_USER}>`,
      to: para,
      subject: t.assunto,
      text: texto,
      html: `<p>Olá!</p><p>${t.corpo}</p><p><a href="${link}">${link}</a></p><p>Se não foi você, ignore este e-mail.</p><p>Aero Ótica</p>`,
    });
    console.log(`[email] "${tipo}" enviado para ${mascarar(para)}`);
    return true;
  } catch (e) {
    // a rota segue (não revela nem quebra o cadastro); o erro fica no log
    console.error(`[email] falha ao enviar "${tipo}" para ${mascarar(para)}: ${e.message}`);
    if (e.command !== "RCPT TO") await aoFalhar?.();
    return false;
  }
}

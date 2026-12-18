// Envio de e-mail (confirmar conta, redefinir senha) pelo SMTP da Hostinger.
// Liga com EMAIL_ATIVO=true + SMTP_USER e SMTP_SENHA no Railway. Com EMAIL_ATIVO=false nada sai e
// o servidor também não exige e-mail confirmado na 2ª compra.
// As rotas chamam enviarEmail sem await: o SMTP lento não segura a resposta nem revela se a conta existe.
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

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const mascarar = (e) => e.replace(/(^.).*(@.*$)/, "$1***$2");

export async function enviarEmail(cfg, { para, tipo, link, nome }, env = process.env) {
  if (!cfg.emailAtivo) {
    // sem o link no log: ele vale como senha temporária
    console.log(`[email] envio desligado: "${tipo}" para ${mascarar(para)} não foi enviado`);
    return false;
  }
  const t = TEXTOS[tipo];
  const ola = nome ? `Olá, ${nome}!` : "Olá!";
  const texto = `${ola}\n\n${t.corpo}\n${link}\n\nSe não foi você, ignore este e-mail.\n\nAero Ótica`;
  try {
    await smtp(env).sendMail({
      from: `"Aero Ótica" <${env.EMAIL_REMETENTE || env.SMTP_USER}>`,
      to: para,
      subject: t.assunto,
      text: texto,
      html: `<p>${esc(ola)}</p><p>${t.corpo}</p><p><a href="${link}">${link}</a></p><p>Se não foi você, ignore este e-mail.</p><p>Aero Ótica</p>`,
    });
    console.log(`[email] "${tipo}" enviado para ${mascarar(para)}`);
    return true;
  } catch (e) {
    // a rota segue (não revela nem quebra o cadastro); o erro fica no log
    console.error(`[email] falha ao enviar "${tipo}" para ${mascarar(para)}: ${e.message}`);
    return false;
  }
}

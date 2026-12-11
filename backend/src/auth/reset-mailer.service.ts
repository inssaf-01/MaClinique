import { Injectable } from "@nestjs/common";
import { isEmail } from "class-validator";
import { createTransport } from "nodemailer";

@Injectable()
export class ResetMailer {
  async sendCode(accountEmail: string, code: string): Promise<void> {
    const sender = process.env.GMAIL_SMTP_USER?.trim();
    const password = process.env.GMAIL_SMTP_APP_PASSWORD?.replace(/\s/g, "");
    if (!sender || !isEmail(sender) || !password) {
      throw new Error("L’envoi des codes par Gmail n’est pas configuré.");
    }

    const demoAccount = process.env.PASSWORD_RESET_DEMO_ACCOUNT?.trim().toLowerCase();
    const recipient = process.env.NODE_ENV === "development" && accountEmail.toLowerCase() === demoAccount
      ? sender
      : accountEmail;
    if (!isEmail(recipient) || !/^\d{6}$/.test(code)) {
      throw new Error("Le message de réinitialisation est invalide.");
    }

    const transport = createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: sender, pass: password },
      forceAuth: true,
      tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
      dnsTimeout: 5_000,
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    const from = { name: "MaClinique", address: sender };
    const to = { name: "", address: recipient };
    const result = await transport.sendMail({
      from,
      to,
      envelope: { from, to: [to] },
      signal: AbortSignal.timeout(15_000),
      subject: "Code de réinitialisation MaClinique",
      text: `Votre code de réinitialisation MaClinique est ${code}.\n\nIl expire dans les 10 minutes suivant sa génération. Ne communiquez ce code à personne.\n\nSi vous n’avez rien demandé, ignorez ce message.`,
    });
    if (result.accepted?.length !== 1) {
      throw new Error("Gmail n’a pas accepté le message de réinitialisation.");
    }
  }
}

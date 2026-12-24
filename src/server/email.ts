import "server-only";
import { createTranslator } from "next-intl";
import { createTransport, type Transporter } from "nodemailer";
import { product } from "@/config/product";
import { type Locale, messagesFor } from "@/i18n/locales";
import { env } from "./env";
import { takeMail } from "./rate-limit";

let transport: Transporter | null = null;

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function sendLinkEmail(
  kind: "verify" | "reset",
  to: string,
  url: string,
  locale: Locale,
): Promise<void> {
  if (!(await takeMail())) throw new Error("The mails of today are used up");
  const t = createTranslator({ locale, messages: messagesFor(locale), namespace: "email" });
  const values = { product: product.name };
  const paragraphs = [t(`${kind}.body`, values), t(`${kind}.ignore`)];
  transport ??= createTransport(env().SMTP_URL);
  await transport.sendMail({
    from: env().MAIL_FROM,
    to,
    subject: t(`${kind}.subject`, values),
    text: `${paragraphs[0]}\n\n${url}\n\n${paragraphs[1]}`,
    html: `<div style="font:16px/1.5 sans-serif;color:#16201c;max-width:32em">
<p>${escapeHtml(paragraphs[0]!)}</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#16201c;color:#fff;padding:12px 20px;text-decoration:none">${escapeHtml(t(`${kind}.button`))}</a></p>
<p style="color:#55605a">${escapeHtml(paragraphs[1]!)}</p></div>`,
  });
}

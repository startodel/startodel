import { env } from "node:process";
import { channel } from "node:diagnostics_channel";
import nodemailer from "nodemailer";

const HOSTNAME_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_ADDRESS = /^(?:\d{1,3}\.){3}\d{1,3}$/;

export function mailTransportMode() {
  if (env.NODE_ENV === "test" || env.NODE_ENV === "development" || env.MAIL_TRANSPORT === "capture")
    return "capture";
  return env.SMTP_HOST ? "smtp" : "unavailable";
}

export function smtpHeloName(heloName: string | undefined, from: string | undefined) {
  const explicit = heloName?.trim().replace(/\.$/, "").toLowerCase();
  if (explicit && isHostname(explicit)) return explicit;
  return hostnameFromMailbox(from);
}

export async function sendMail(message: {
  to: string;
  subject: string;
  text: string;
  html: string;
}) {
  const mode = mailTransportMode();
  if (mode === "unavailable") throw new Error("SMTP_HOST is required");
  const from = env.MAIL_FROM;
  if (mode === "capture") {
    const captured = { ...message, from: from || "Startodel <test@example.invalid>" };
    await nodemailer.createTransport({ jsonTransport: true }).sendMail(captured);
    channel("startodel.test.mail").publish(captured);
    return;
  }
  if (!from) throw new Error("MAIL_FROM is required");
  const name = smtpHeloName(env.SMTP_HELO_NAME, from);
  await nodemailer
    .createTransport({
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT || 465),
      secure: env.SMTP_SECURE === "true",
      ...(env.SMTP_USER && { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }),
      ...(name ? { name } : {}),
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 10000,
    })
    .sendMail({ ...message, from });
}

function hostnameFromMailbox(from: string | undefined) {
  if (!from) return undefined;
  const address = mailboxAddress(from);
  if (!address) return undefined;
  const at = address.lastIndexOf("@");
  if (at <= 0 || at === address.length - 1) return undefined;
  const domain = address
    .slice(at + 1)
    .replace(/\.$/, "")
    .toLowerCase();
  if (!isHostname(domain)) return undefined;
  return domain;
}

function mailboxAddress(from: string) {
  const trimmed = from.trim();
  const open = trimmed.lastIndexOf("<");
  const close = open === -1 ? -1 : trimmed.indexOf(">", open + 1);
  const address = (open !== -1 && close > open ? trimmed.slice(open + 1, close) : trimmed)
    .trim()
    .replace(/\s*\([^)]*\)\s*$/, "");
  if (!address || /[\s<>]/.test(address)) return undefined;
  return address;
}

function isHostname(domain: string) {
  if (domain.length > 253 || IPV4_ADDRESS.test(domain)) return false;
  return domain.split(".").every((label) => HOSTNAME_LABEL.test(label));
}

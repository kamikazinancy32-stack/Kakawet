/**
 * Email delivery. If SMTP is configured (see .env), emails are sent with
 * Nodemailer. Otherwise they are written to the server log so you can still
 * see invitation links during development.
 *
 * PRIVACY RULE: emails never contain who someone is gifting - only an invitation
 * to open Kakawet and look privately.
 */
import nodemailer, { type Transporter } from 'nodemailer';
import { env, isTest } from '../config/env.js';
import { logger } from '../lib/logger.js';

let transporter: Transporter | null = null;
if (env.SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
  });
}

export const emailEnabled = () => transporter !== null;

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  if (isTest) return;
  if (!transporter) {
    logger.info({ to: message.to, subject: message.subject, text: message.text }, '📧 Email (SMTP not configured - logged only)');
    return;
  }
  try {
    await transporter.sendMail({ from: env.EMAIL_FROM, ...message });
  } catch (err) {
    // Email failures must not break the app; the in-app notification still exists.
    logger.error({ err, subject: message.subject }, 'Failed to send email');
  }
}

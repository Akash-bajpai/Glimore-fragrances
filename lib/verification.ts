import crypto from "crypto";
import type { VerificationChannel } from "@prisma/client";
import { prisma } from "./db";
import { sendEmail, verificationOtpEmailHtml } from "./email";
import { sendOtpSms } from "./sms";

export const OTP_TTL_MINUTES = 10;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;

function getOtpSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 16) return secret;
  return "dev-only-otp-fallback-secret";
}

export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashOtpCode(channel: VerificationChannel, target: string, code: string): string {
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(`${channel}:${target}:${code}`)
    .digest("hex");
}

export function verifyOtpHash(
  channel: VerificationChannel,
  target: string,
  code: string,
  expectedHash: string
): boolean {
  const computed = hashOtpCode(channel, target, code);
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface IssueOtpResult {
  sent: boolean;
  provider: string;
  target: string;
  expiresInSeconds: number;
  devCode?: string;
  error?: string;
}

export async function issueAndSendOtp(params: {
  userId: string;
  userName: string;
  channel: VerificationChannel;
  target: string;
}): Promise<IssueOtpResult> {
  const { userId, userName, channel, target } = params;

  // Enforce a 60-second resend cooldown per user+channel.
  const latest = await prisma.verificationCode.findFirst({
    where: { userId, channel, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (latest) {
    const elapsedSec = (Date.now() - latest.createdAt.getTime()) / 1000;
    if (elapsedSec < OTP_RESEND_COOLDOWN_SECONDS) {
      const wait = Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - elapsedSec);
      throw new OtpCooldownError(`Please wait ${wait} seconds before requesting another code.`, wait);
    }
  }

  const code = generateOtpCode();
  const codeHash = hashOtpCode(channel, target, code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

  await prisma.$transaction([
    prisma.verificationCode.updateMany({
      where: { userId, channel, consumedAt: null },
      data: { consumedAt: new Date() },
    }),
    prisma.verificationCode.create({
      data: { userId, channel, target, codeHash, expiresAt },
    }),
  ]);

  const delivery =
    channel === "EMAIL"
      ? await sendEmail({
          to: target,
          subject: `${code} is your Glimoré verification code`,
          html: verificationOtpEmailHtml(userName, code),
        })
      : await sendOtpSms(target, code);

  return {
    sent: delivery.sent,
    provider: delivery.provider,
    target,
    expiresInSeconds: OTP_TTL_MINUTES * 60,
    ...(process.env.NODE_ENV !== "production" && !delivery.sent ? { devCode: code } : {}),
    ...(delivery.error ? { error: delivery.error } : {}),
  };
}

export class OtpCooldownError extends Error {
  retryAfterSeconds: number;
  constructor(message: string, retryAfterSeconds: number) {
    super(message);
    this.name = "OtpCooldownError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

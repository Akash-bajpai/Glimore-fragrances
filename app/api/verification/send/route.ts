import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { phoneSchemaRequired } from "@/lib/validation";
import { issueAndSendOtp, OtpCooldownError } from "@/lib/verification";
import { ok, fail, unauthorized, fromZodError, serverError, tooManyRequests } from "@/lib/api-response";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

const schema = z.object({
  channel: z.enum(["EMAIL", "PHONE"]),
  phone: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return unauthorized();

    const ip = getClientIp(request);
    const limit = rateLimit(`otp-send:${session.userId}:${ip}`, 8, 15 * 60 * 1000);
    if (!limit.success) return tooManyRequests("Too many OTP requests. Please wait a few minutes.");

    const body = await request.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) return fromZodError(parsed.error);

    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!user) return unauthorized();

    if (parsed.data.channel === "EMAIL") {
      if (user.emailVerified) {
        return ok({ channel: "EMAIL", alreadyVerified: true, message: "Your email is already verified." });
      }
      const result = await issueAndSendOtp({
        userId: user.id,
        userName: user.name,
        channel: "EMAIL",
        target: user.email,
      });
      return ok({
        channel: "EMAIL",
        target: user.email,
        sent: result.sent,
        provider: result.provider,
        expiresInSeconds: result.expiresInSeconds,
        message: result.sent
          ? `Verification code sent to ${user.email}.`
          : "Email provider is not configured yet. A verification code was generated (check server logs in dev).",
        ...(result.devCode ? { devCode: result.devCode } : {}),
      });
    }

    // PHONE verification
    let targetPhone = user.phone;
    if (parsed.data.phone && parsed.data.phone.trim()) {
      const phoneParsed = phoneSchemaRequired.safeParse(parsed.data.phone);
      if (!phoneParsed.success) return fromZodError(phoneParsed.error);
      targetPhone = phoneParsed.data;

      if (targetPhone !== user.phone) {
        const conflict = await prisma.user.findFirst({
          where: { phone: targetPhone, NOT: { id: user.id } },
        });
        if (conflict) {
          return fail("This phone number is already registered to another account.", 409);
        }
        await prisma.user.update({
          where: { id: user.id },
          data: { phone: targetPhone, phoneVerified: false, phoneVerifiedAt: null },
        });
      }
    }

    if (!targetPhone) {
      return fail("Please enter your 10-digit Indian mobile number first.", 422);
    }

    if (user.phoneVerified && targetPhone === user.phone) {
      return ok({ channel: "PHONE", alreadyVerified: true, message: "Your phone number is already verified." });
    }

    const result = await issueAndSendOtp({
      userId: user.id,
      userName: user.name,
      channel: "PHONE",
      target: targetPhone,
    });

    return ok({
      channel: "PHONE",
      target: targetPhone,
      sent: result.sent,
      provider: result.provider,
      expiresInSeconds: result.expiresInSeconds,
      message: result.sent
        ? `Verification code sent via SMS to +91 ${targetPhone}.`
        : "SMS provider is not configured yet. A verification code was generated (check server logs in dev).",
      ...(result.devCode ? { devCode: result.devCode } : {}),
    });
  } catch (err) {
    if (err instanceof OtpCooldownError) {
      return tooManyRequests(err.message);
    }
    return serverError(err);
  }
}

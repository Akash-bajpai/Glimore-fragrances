import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { OTP_MAX_ATTEMPTS, verifyOtpHash } from "@/lib/verification";
import { ok, fail, unauthorized, fromZodError, serverError, tooManyRequests } from "@/lib/api-response";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

const schema = z.object({
  channel: z.enum(["EMAIL", "PHONE"]),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit verification code."),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return unauthorized();

    const ip = getClientIp(request);
    const limit = rateLimit(`otp-verify:${session.userId}:${ip}`, 15, 15 * 60 * 1000);
    if (!limit.success) return tooManyRequests("Too many verification attempts. Please wait a bit.");

    const body = await request.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) return fromZodError(parsed.error);

    const { channel, code } = parsed.data;

    const record = await prisma.verificationCode.findFirst({
      where: { userId: session.userId, channel, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (!record) {
      return fail("No active verification code found. Please request a new code.", 404);
    }

    if (record.expiresAt.getTime() < Date.now()) {
      await prisma.verificationCode.update({
        where: { id: record.id },
        data: { consumedAt: new Date() },
      });
      return fail("This verification code has expired. Please request a new code.", 400);
    }

    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      await prisma.verificationCode.update({
        where: { id: record.id },
        data: { consumedAt: new Date() },
      });
      return fail("Too many incorrect attempts. Please request a new verification code.", 429);
    }

    const valid = verifyOtpHash(channel, record.target, code, record.codeHash);
    if (!valid) {
      await prisma.verificationCode.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - (record.attempts + 1));
      return fail(
        remaining > 0
          ? `Incorrect code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
          : "Too many incorrect attempts. Please request a new code.",
        400
      );
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      const claim = await tx.verificationCode.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (claim.count === 0) return null;

      return tx.user.update({
        where: { id: session.userId },
        data:
          channel === "EMAIL"
            ? { emailVerified: true, emailVerifiedAt: new Date() }
            : { phone: record.target, phoneVerified: true, phoneVerifiedAt: new Date() },
      });
    });

    if (!updatedUser) {
      return fail("This verification code has already been used.", 409);
    }

    const { passwordHash: _omit, ...safeUser } = updatedUser;
    return ok({
      verified: true,
      channel,
      user: safeUser,
      message: channel === "EMAIL" ? "Email verified successfully." : "Phone number verified successfully.",
    });
  } catch (err) {
    return serverError(err);
  }
}

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, signSessionToken, sessionCookieOptions } from "@/lib/auth";
import { signupSchema } from "@/lib/validation";
import { ok, fail, fromZodError, serverError, tooManyRequests } from "@/lib/api-response";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { sendEmail, welcomeEmailHtml } from "@/lib/email";
import { generateOtpCode, hashOtpCode, OTP_TTL_MINUTES } from "@/lib/verification";

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = rateLimit(`signup:${ip}`, 10, 60 * 60 * 1000);
    if (!limit.success) return tooManyRequests();

    const body = await request.json().catch(() => null);
    if (!body) return fail("Invalid request body.", 400);

    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) return fromZodError(parsed.error);
    const { name, email, password, phone } = parsed.data;

    const existingEmail = await prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      return fail("Email is already registered. Please sign in or use a different email.", 409);
    }

    if (phone) {
      const existingPhone = await prisma.user.findFirst({ where: { phone } });
      if (existingPhone) {
        return fail("Phone number is already registered to another account.", 409);
      }
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: { name, email, passwordHash, phone: phone ?? null },
    });

    const token = await signSessionToken({ userId: user.id, role: user.role });

    // Issue an initial email verification OTP right away so the user can verify immediately on /account.
    const otpCode = generateOtpCode();
    const otpHash = hashOtpCode("EMAIL", user.email, otpCode);
    await prisma.verificationCode.create({
      data: {
        userId: user.id,
        channel: "EMAIL",
        target: user.email,
        codeHash: otpHash,
        expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000),
      },
    });

    sendEmail({
      to: user.email,
      subject: `Welcome to Glimoré Fragrances — Verify your email (${otpCode})`,
      html: welcomeEmailHtml(user.name, otpCode),
    }).catch(() => {});

    const { passwordHash: _omit, ...safeUser } = user;
    const response = ok(
      {
        ...safeUser,
        ...(process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY
          ? { devEmailOtp: otpCode }
          : {}),
      },
      201
    );
    response.cookies.set(sessionCookieOptions.name, token, sessionCookieOptions);
    return response;
  } catch (err) {
    return serverError(err);
  }
}

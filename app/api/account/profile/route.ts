import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { phoneSchema } from "@/lib/validation";
import { ok, fail, unauthorized, fromZodError, serverError } from "@/lib/api-response";

const schema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  phone: phoneSchema,
});

export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return unauthorized();

    const body = await request.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) return fromZodError(parsed.error);

    const existing = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!existing) return unauthorized();

    const nextPhone = parsed.data.phone ?? null;

    if (nextPhone && nextPhone !== existing.phone) {
      const conflict = await prisma.user.findFirst({
        where: { phone: nextPhone, NOT: { id: session.userId } },
      });
      if (conflict) {
        return fail("Phone number is already registered to another account.", 409);
      }
    }

    const phoneChanged = nextPhone !== existing.phone;

    const user = await prisma.user.update({
      where: { id: session.userId },
      data: {
        name: parsed.data.name,
        phone: nextPhone,
        ...(phoneChanged ? { phoneVerified: false, phoneVerifiedAt: null } : {}),
      },
    });

    const { passwordHash: _omit, ...safeUser } = user;
    return ok(safeUser);
  } catch (err) {
    return serverError(err);
  }
}

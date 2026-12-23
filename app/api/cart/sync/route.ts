import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, unauthorized, fromZodError, serverError } from "@/lib/api-response";

const schema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(20),
        fragrance: z.string().optional().nullable(),
        color: z.string().optional().nullable(),
        variant: z.string().optional().nullable(),
      })
    )
    .max(50),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return unauthorized();

    const body = await request.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) return fromZodError(parsed.error);

    const productKeys = parsed.data.items.map((i) => i.productId);
    const validProducts = await prisma.product.findMany({
      where: {
        OR: [{ id: { in: productKeys } }, { slug: { in: productKeys } }],
        isActive: true,
      },
      select: { id: true, slug: true },
    });
    const resolveProductId = new Map<string, string>();
    for (const p of validProducts) {
      resolveProductId.set(p.id, p.id);
      resolveProductId.set(p.slug, p.id);
    }

    const rows = parsed.data.items
      .map((i) => {
        const resolvedId = resolveProductId.get(i.productId);
        if (!resolvedId) return null;
        return {
          userId: session.userId,
          productId: resolvedId,
          quantity: i.quantity,
          fragrance: i.fragrance || null,
          color: i.color || null,
          variant: i.variant || null,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    await prisma.$transaction([
      prisma.cartItem.deleteMany({ where: { userId: session.userId } }),
      ...(rows.length > 0 ? [prisma.cartItem.createMany({ data: rows })] : []),
    ]);

    return ok({ synced: true });
  } catch (err) {
    return serverError(err);
  }
}

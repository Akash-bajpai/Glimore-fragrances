import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail, unauthorized, notFound, serverError } from "@/lib/api-response";

const CANCELLABLE_STATUSES = ["PENDING", "CONFIRMED"] as const;

export async function POST(_request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return unauthorized();

    const order = await prisma.order.findUnique({
      where: { id: params.id },
      include: { items: true, payment: true },
    });

    if (!order || order.userId !== session.userId) {
      return notFound("Order not found.");
    }

    if (!CANCELLABLE_STATUSES.includes(order.status as (typeof CANCELLABLE_STATUSES)[number])) {
      return fail(
        `Orders that are already ${order.status.toLowerCase()} cannot be cancelled online. Please contact support.`,
        409
      );
    }

    const stockWasDecremented = order.status === "CONFIRMED";

    const updated = await prisma.$transaction(async (tx) => {
      const claim = await tx.order.updateMany({
        where: { id: order.id, status: { in: [...CANCELLABLE_STATUSES] } },
        data: { status: "CANCELLED" },
      });
      if (claim.count === 0) return null;

      if (stockWasDecremented) {
        for (const item of order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
          await tx.inventoryLog.create({
            data: {
              productId: item.productId,
              change: item.quantity,
              reason: "ORDER_CANCELLED",
              orderId: order.id,
            },
          });
        }
      }

      if (order.payment && order.payment.status === "PAID") {
        await tx.payment.update({
          where: { id: order.payment.id },
          data: { status: "REFUNDED" },
        });
      } else if (order.payment && order.payment.status === "PENDING") {
        await tx.payment.update({
          where: { id: order.payment.id },
          data: { status: "FAILED", failureReason: "Cancelled by customer" },
        });
      }

      return tx.order.findUnique({
        where: { id: order.id },
        include: { items: true, payment: true },
      });
    });

    if (!updated) {
      return fail("Order could not be cancelled because its status changed.", 409);
    }

    return ok({ order: updated, message: "Order cancelled successfully." });
  } catch (err) {
    return serverError(err);
  }
}

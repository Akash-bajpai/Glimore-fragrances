import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { calculateOrderPricing, validatePincode, estimatedDeliveryDate } from "@/lib/pricing";
import { createRazorpayOrder } from "@/lib/razorpay";
import { sendOrderReceiptOnce } from "@/lib/receipt";
import { ok, fail, unauthorized, fromZodError, serverError, tooManyRequests } from "@/lib/api-response";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

const schema = z.object({
  shippingAddressId: z.string().min(1),
  billingAddressId: z.string().min(1),
  paymentMethod: z.enum(["CARD", "UPI", "NETBANKING", "WALLET", "COD"]),
  notes: z.string().trim().max(500).optional(),
  couponCode: z.string().trim().optional(),
});

function generateOrderNumber() {
  const date = new Date();
  const stamp = `${date.getFullYear().toString().slice(2)}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const random = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `GLM-${stamp}-${random}`;
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return unauthorized();

    const ip = getClientIp(request);
    const limit = rateLimit(`order-create:${session.userId}:${ip}`, 10, 10 * 60 * 1000);
    if (!limit.success) return tooManyRequests("Too many order attempts. Please wait a moment.");

    const body = await request.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) return fromZodError(parsed.error);
    const { shippingAddressId, billingAddressId, paymentMethod, notes, couponCode } = parsed.data;

    const [shippingAddress, billingAddress] = await Promise.all([
      prisma.address.findUnique({ where: { id: shippingAddressId } }),
      prisma.address.findUnique({ where: { id: billingAddressId } }),
    ]);

    if (!shippingAddress || shippingAddress.userId !== session.userId) {
      return fail("Shipping address not found.", 404);
    }
    if (!billingAddress || billingAddress.userId !== session.userId) {
      return fail("Billing address not found.", 404);
    }

    const pin = validatePincode(shippingAddress.pincode);
    if (!pin.valid || !pin.serviceable) {
      return fail("We currently can't deliver to this PIN code.", 422);
    }

    const cartItems = await prisma.cartItem.findMany({
      where: { userId: session.userId },
      include: { product: true },
    });
    if (cartItems.length === 0) return fail("Your cart is empty.", 400);

    const unavailable = cartItems.filter((c) => !c.product.isActive || c.product.stock < c.quantity);
    if (unavailable.length > 0) {
      return fail(
        `Some items are no longer available in the requested quantity: ${unavailable
          .map((u) => u.product.name)
          .join(", ")}`,
        409
      );
    }

    let coupon = couponCode
      ? await prisma.coupon.findUnique({ where: { code: couponCode.toUpperCase() } })
      : null;

    if (couponCode && !coupon) {
      return fail("The coupon code you applied is invalid.", 404);
    }
    if (coupon) {
      if (!coupon.isActive) return fail("This coupon code is no longer active.", 400);
      if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
        return fail("This coupon has expired.", 400);
      }
      if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
        return fail("This coupon has reached its usage limit.", 400);
      }
    }

    const lines = cartItems.map((c) => ({
      productId: c.productId,
      name: c.product.name,
      image: c.product.image,
      price: c.product.price,
      quantity: c.quantity,
      variant: c.variant,
      fragrance: c.fragrance,
      color: c.color,
    }));

    const pricing = calculateOrderPricing(lines, coupon, pin.serviceable);
    if (coupon && pricing.subtotal < coupon.minOrderValue) {
      return fail(`This coupon requires a minimum order of ₹${coupon.minOrderValue}.`, 400);
    }
    const orderNumber = generateOrderNumber();
    const estimatedDelivery = estimatedDeliveryDate(shippingAddress.pincode);

    const isCod = paymentMethod === "COD";

    if (
      !isCod &&
      (!process.env.RAZORPAY_KEY_ID ||
        !process.env.RAZORPAY_KEY_SECRET ||
        !process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID)
    ) {
      return fail("Online payments are not configured yet. Please choose Cash on Delivery or contact support.", 503);
    }

    const order = await prisma.$transaction(async (tx) => {
      if (coupon) {
        const couponClaim = await tx.coupon.updateMany({
          where: {
            id: coupon.id,
            isActive: true,
            ...(coupon.usageLimit !== null ? { usedCount: { lt: coupon.usageLimit } } : {}),
          },
          data: { usedCount: { increment: 1 } },
        });
        if (couponClaim.count === 0) {
          throw new OrderConflictError("This coupon is no longer available.");
        }
      }

      const created = await tx.order.create({
        data: {
          orderNumber,
          userId: session.userId,
          shippingAddressId,
          billingAddressId,
          subtotal: pricing.subtotal,
          shippingCharge: pricing.shippingCharge,
          taxAmount: pricing.taxAmount,
          discountAmount: pricing.discountAmount,
          total: pricing.total,
          couponId: coupon?.id,
          notes,
          status: isCod ? "CONFIRMED" : "PENDING",
          paymentMethod,
          estimatedDelivery,
          items: {
            create: lines.map((l) => ({
              productId: l.productId,
              name: l.name,
              image: l.image,
              price: l.price,
              quantity: l.quantity,
              variant: l.variant,
              fragrance: l.fragrance,
              color: l.color,
            })),
          },
          payment: {
            create: {
              amount: pricing.total,
              method: paymentMethod,
              status: "PENDING",
            },
          },
        },
        include: { items: true, payment: true },
      });

      // COD orders are confirmed immediately — atomically decrement stock now.
      // Online-payment orders decrement stock only once payment is verified
      // (see /api/payment/verify and /api/payment/webhook) so an abandoned
      // checkout doesn't lock up inventory indefinitely.
      if (isCod) {
        for (const line of lines) {
          const decremented = await tx.product.updateMany({
            where: { id: line.productId, isActive: true, stock: { gte: line.quantity } },
            data: { stock: { decrement: line.quantity } },
          });
          if (decremented.count === 0) {
            throw new OrderConflictError(`${line.name} is out of stock in the requested quantity.`);
          }
          await tx.inventoryLog.create({
            data: {
              productId: line.productId,
              change: -line.quantity,
              reason: "ORDER_PLACED",
              orderId: created.id,
            },
          });
        }
        await tx.cartItem.deleteMany({ where: { userId: session.userId } });
      }

      return created;
    });

    if (isCod) {
      await sendOrderReceiptOnce(order.id).catch((err) => {
        console.error("[receipt] COD receipt dispatch failed:", err);
      });

      return ok({ order, razorpay: null }, 201);
    }

    // Online payment: create the matching Razorpay order and hand the client
    // what it needs to open Razorpay Checkout. Nothing is confirmed yet —
    // /api/payment/verify (or the webhook) is what actually flips this to PAID.
    const razorpayOrder = await createRazorpayOrder({
      amountRupees: pricing.total,
      receipt: order.orderNumber,
      notes: { orderId: order.id, userId: session.userId },
    });

    await prisma.payment.update({
      where: { orderId: order.id },
      data: { providerOrderId: razorpayOrder.id },
    });

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { name: true, email: true, phone: true },
    });

    return ok(
      {
        order,
        razorpay: {
          orderId: razorpayOrder.id,
          amount: razorpayOrder.amount,
          currency: razorpayOrder.currency,
          keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
          prefill: {
            name: user?.name ?? shippingAddress.fullName,
            email: user?.email ?? "",
            contact: user?.phone ?? shippingAddress.phone,
          },
        },
      },
      201
    );
  } catch (err) {
    if (err instanceof OrderConflictError) {
      return fail(err.message, 409);
    }
    return serverError(err);
  }
}

class OrderConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderConflictError";
  }
}

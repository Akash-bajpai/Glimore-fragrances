import { prisma } from "./db";
import { sendEmail, orderReceiptEmailHtml, type SendEmailResult } from "./email";

export interface ReceiptPayload {
  orderId: string;
  orderNumber: string;
  issuedTo: {
    name: string;
    email: string;
    phone: string | null;
  };
  orderDate: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  providerPaymentId: string | null;
  providerOrderId: string | null;
  subtotal: number;
  discountAmount: number;
  couponCode: string | null;
  shippingCharge: number;
  taxAmount: number;
  total: number;
  estimatedDelivery: string | null;
  notes: string | null;
  receiptSentAt: string | null;
  items: {
    id: string;
    productId: string;
    name: string;
    image: string;
    price: number;
    quantity: number;
    lineTotal: number;
    fragrance: string | null;
    color: string | null;
    variant: string | null;
  }[];
  shippingAddress: {
    fullName: string;
    phone: string;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    pincode: string;
    country: string;
  };
  billingAddress: {
    fullName: string;
    phone: string;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    pincode: string;
    country: string;
  };
  seller: {
    name: string;
    tagline: string;
    email: string;
    phone: string;
    address: string;
  };
}

export async function loadOrderReceipt(orderId: string): Promise<{
  userId: string;
  receipt: ReceiptPayload;
} | null> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true } },
      items: true,
      payment: {
        select: {
          status: true,
          providerPaymentId: true,
          providerOrderId: true,
        },
      },
      shippingAddress: true,
      billingAddress: true,
      coupon: { select: { code: true } },
    },
  });

  if (!order) return null;

  return {
    userId: order.userId,
    receipt: {
      orderId: order.id,
      orderNumber: order.orderNumber,
      issuedTo: {
        name: order.user.name,
        email: order.user.email,
        phone: order.user.phone,
      },
      orderDate: order.createdAt.toISOString(),
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.payment?.status ?? "PENDING",
      providerPaymentId: order.payment?.providerPaymentId ?? null,
      providerOrderId: order.payment?.providerOrderId ?? null,
      subtotal: order.subtotal,
      discountAmount: order.discountAmount,
      couponCode: order.coupon?.code ?? null,
      shippingCharge: order.shippingCharge,
      taxAmount: order.taxAmount,
      total: order.total,
      estimatedDelivery: order.estimatedDelivery ? order.estimatedDelivery.toISOString() : null,
      notes: order.notes,
      receiptSentAt: order.receiptSentAt ? order.receiptSentAt.toISOString() : null,
      items: order.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        name: item.name,
        image: item.image,
        price: item.price,
        quantity: item.quantity,
        lineTotal: item.price * item.quantity,
        fragrance: item.fragrance,
        color: item.color,
        variant: item.variant,
      })),
      shippingAddress: {
        fullName: order.shippingAddress.fullName,
        phone: order.shippingAddress.phone,
        line1: order.shippingAddress.line1,
        line2: order.shippingAddress.line2,
        city: order.shippingAddress.city,
        state: order.shippingAddress.state,
        pincode: order.shippingAddress.pincode,
        country: order.shippingAddress.country,
      },
      billingAddress: {
        fullName: order.billingAddress.fullName,
        phone: order.billingAddress.phone,
        line1: order.billingAddress.line1,
        line2: order.billingAddress.line2,
        city: order.billingAddress.city,
        state: order.billingAddress.state,
        pincode: order.billingAddress.pincode,
        country: order.billingAddress.country,
      },
      seller: {
        name: "Glimoré Fragrances",
        tagline: "Illuminated Living",
        email: "glimorefragnances@gmail.com",
        phone: "+91 81305 35057",
        address: "Sohna, Gurgaon, Haryana — 122103, India",
      },
    },
  };
}

function getReceiptEmailUrl(orderId: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://glimore-fragrances-ten.vercel.app";
  return `${base.replace(/\/$/, "")}/account/orders/${orderId}/receipt`;
}

export async function dispatchOrderReceiptEmail(receipt: ReceiptPayload): Promise<SendEmailResult> {
  const orderDate = new Date(receipt.orderDate).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const estimatedDelivery = receipt.estimatedDelivery
    ? new Date(receipt.estimatedDelivery).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;

  // Sent strictly to the single owning customer's verified account email (no CC/BCC).
  return sendEmail({
    to: receipt.issuedTo.email,
    subject: `Your Glimoré receipt — ${receipt.orderNumber}`,
    html: orderReceiptEmailHtml({
      customerName: receipt.issuedTo.name,
      customerEmail: receipt.issuedTo.email,
      orderId: receipt.orderId,
      orderNumber: receipt.orderNumber,
      orderDate,
      status: receipt.status,
      paymentMethod: receipt.paymentMethod,
      paymentStatus: receipt.paymentStatus,
      providerPaymentId: receipt.providerPaymentId,
      subtotal: receipt.subtotal,
      discountAmount: receipt.discountAmount,
      couponCode: receipt.couponCode,
      shippingCharge: receipt.shippingCharge,
      taxAmount: receipt.taxAmount,
      total: receipt.total,
      estimatedDelivery,
      items: receipt.items,
      shippingAddress: receipt.shippingAddress,
      receiptUrl: getReceiptEmailUrl(receipt.orderId),
    }),
  });
}

/**
 * Sends the private order receipt email at most ONCE per order (idempotent across
 * /api/orders/create, /api/payment/verify, and /api/payment/webhook races).
 */
export async function sendOrderReceiptOnce(orderId: string): Promise<SendEmailResult | null> {
  const claimed = await prisma.order.updateMany({
    where: { id: orderId, receiptSentAt: null },
    data: { receiptSentAt: new Date() },
  });
  if (claimed.count === 0) return null;

  const loaded = await loadOrderReceipt(orderId);
  if (!loaded) return null;

  const result = await dispatchOrderReceiptEmail(loaded.receipt);
  return result;
}

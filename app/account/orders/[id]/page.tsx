"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { FileText, Mail, Loader2, ArrowLeft, XCircle, Check } from "lucide-react";
import { formatINR } from "@/lib/utils";

interface OrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  total: number;
  subtotal: number;
  shippingCharge: number;
  taxAmount: number;
  discountAmount: number;
  createdAt: string;
  estimatedDelivery: string | null;
  receiptSentAt: string | null;
  notes: string | null;
  items: {
    id?: string;
    productId: string;
    name: string;
    image: string;
    price: number;
    quantity: number;
    fragrance?: string | null;
    color?: string | null;
    variant?: string | null;
  }[];
  shippingAddress: {
    fullName: string;
    phone: string;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    pincode: string;
  };
  billingAddress?: {
    fullName: string;
    phone: string;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    pincode: string;
  };
  coupon?: { code: string } | null;
  payment: { status: string; providerPaymentId?: string | null } | null;
}

const TIMELINE_STEPS = ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"];

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [emailing, setEmailing] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    fetch(`/api/orders/${id}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setOrder(d.data);
        else setError("Order not found.");
      })
      .catch(() => setError("Could not load order details."));
  }, [id]);

  async function handleEmailReceipt() {
    if (!order) return;
    setEmailing(true);
    setActionMsg(null);
    setActionError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/receipt`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Could not email receipt.");
        return;
      }
      setActionMsg(data.data?.message ?? "Receipt emailed to your registered address.");
    } catch {
      setActionError("Network error while sending receipt.");
    } finally {
      setEmailing(false);
    }
  }

  async function handleCancelOrder() {
    if (!order) return;
    if (!window.confirm("Are you sure you want to cancel this order?")) return;
    setCancelling(true);
    setActionMsg(null);
    setActionError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/cancel`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Could not cancel this order.");
        return;
      }
      setOrder((prev) => (prev ? { ...prev, status: data.data.order.status, payment: data.data.order.payment } : prev));
      setActionMsg("Order cancelled successfully.");
    } catch {
      setActionError("Network error while cancelling order.");
    } finally {
      setCancelling(false);
    }
  }

  if (error) return <p className="py-10 font-body text-sm text-fg/50">{error}</p>;
  if (!order) {
    return (
      <div className="flex items-center gap-2 py-10 font-body text-sm text-fg/45">
        <Loader2 size={16} className="animate-spin text-gold" /> Loading order…
      </div>
    );
  }

  const currentStepIdx = TIMELINE_STEPS.indexOf(order.status);
  const canCancel = order.status === "PENDING" || order.status === "CONFIRMED";

  return (
    <div className="flex flex-col gap-6">
      <Link href="/account/orders" className="flex items-center gap-1.5 self-start font-body text-xs uppercase tracking-widest text-fg/50 hover:text-gold">
        <ArrowLeft size={13} /> Back to Orders
      </Link>

      <div className="flex flex-col gap-4 rounded-sm border border-edge/10 bg-surface p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl">{order.orderNumber}</h2>
          <p className="mt-1 font-body text-xs uppercase tracking-widest text-gold">{order.status}</p>
          <p className="mt-1 font-body text-xs text-fg/45">
            Placed on{" "}
            {new Date(order.createdAt).toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link href={`/account/orders/${order.id}/receipt`} className="btn-gold px-4 py-2.5 text-xs">
            <FileText size={14} /> View Receipt
          </Link>
          <button
            onClick={handleEmailReceipt}
            disabled={emailing}
            className="btn-outline px-4 py-2.5 text-xs disabled:opacity-60"
          >
            {emailing ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
            Email Receipt
          </button>
          {canCancel && (
            <button
              onClick={handleCancelOrder}
              disabled={cancelling}
              className="flex items-center gap-1.5 rounded-full border border-red-500/35 px-4 py-2.5 font-body text-xs uppercase tracking-widest text-red-400 transition-colors hover:bg-red-500/10 disabled:opacity-60"
            >
              {cancelling ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
              Cancel
            </button>
          )}
        </div>
      </div>

      {actionMsg && (
        <p className="rounded-sm border border-gold/25 bg-gold/10 px-4 py-3 font-body text-xs text-gold">
          {actionMsg}
        </p>
      )}
      {actionError && (
        <p className="rounded-sm border border-red-500/30 bg-red-500/10 px-4 py-3 font-body text-xs text-red-400">
          {actionError}
        </p>
      )}

      {/* Status Timeline */}
      {order.status !== "CANCELLED" && order.status !== "REFUNDED" && (
        <div className="grid grid-cols-4 gap-2 rounded-sm border border-edge/10 bg-surface p-5">
          {TIMELINE_STEPS.map((step, idx) => {
            const done = currentStepIdx >= idx;
            return (
              <div key={step} className="flex flex-col items-center gap-2 text-center">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs ${
                    done ? "border-gold bg-gold text-ink" : "border-edge/20 text-fg/35"
                  }`}
                >
                  {done ? <Check size={13} /> : idx + 1}
                </div>
                <span className={`font-body text-[10px] uppercase tracking-wider sm:text-xs ${done ? "text-gold" : "text-fg/40"}`}>
                  {step}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Items */}
      <div className="flex flex-col gap-3">
        {order.items.map((item, idx) => {
          const attrs = [item.fragrance, item.color, item.variant].filter(Boolean);
          return (
            <div
              key={item.id ?? `${item.productId}-${idx}`}
              className="flex items-center gap-4 rounded-sm border border-edge/10 bg-surface p-4"
            >
              <div className="relative h-16 w-14 shrink-0 overflow-hidden rounded-sm bg-bg">
                <Image src={item.image} alt={item.name} fill className="object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-body text-sm font-medium">{item.name}</p>
                {attrs.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {attrs.map((a) => (
                      <span key={a} className="rounded bg-gold/10 px-1.5 py-0.5 font-body text-[10px] text-gold">
                        {a}
                      </span>
                    ))}
                  </div>
                )}
                <p className="mt-1 font-body text-xs text-fg/45">
                  Qty {item.quantity} × {formatINR(item.price)}
                </p>
              </div>
              <span className="font-body text-sm font-medium">{formatINR(item.price * item.quantity)}</span>
            </div>
          );
        })}
      </div>

      {/* Addresses & Payment */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div className="rounded-sm border border-edge/10 bg-surface p-5">
          <h3 className="mb-3 font-body text-xs uppercase tracking-widest text-fg/45">Shipping Address</h3>
          <p className="font-body text-sm font-medium">{order.shippingAddress.fullName}</p>
          <p className="mt-1 font-body text-xs text-fg/55">
            {order.shippingAddress.line1}
            {order.shippingAddress.line2 ? `, ${order.shippingAddress.line2}` : ""}, {order.shippingAddress.city},{" "}
            {order.shippingAddress.state} - {order.shippingAddress.pincode}
          </p>
          <p className="mt-1 font-body text-xs text-fg/55">{order.shippingAddress.phone}</p>
        </div>

        <div className="rounded-sm border border-edge/10 bg-surface p-5">
          <h3 className="mb-3 font-body text-xs uppercase tracking-widest text-fg/45">Payment Summary</h3>
          <SummaryRow label="Subtotal" value={formatINR(order.subtotal)} />
          {order.discountAmount > 0 && (
            <SummaryRow
              label={`Discount${order.coupon?.code ? ` (${order.coupon.code})` : ""}`}
              value={`- ${formatINR(order.discountAmount)}`}
            />
          )}
          <SummaryRow
            label="Shipping"
            value={order.shippingCharge === 0 ? "Free" : formatINR(order.shippingCharge)}
          />
          <SummaryRow label="GST (18%)" value={formatINR(order.taxAmount)} />
          <div className="my-1.5 h-px bg-edge/10" />
          <SummaryRow label="Total" value={formatINR(order.total)} bold />
          <p className="mt-3 font-body text-xs text-fg/45">
            {order.paymentMethod} — {order.payment?.status ?? "PENDING"}
            {order.payment?.providerPaymentId ? ` • ID: ${order.payment.providerPaymentId}` : ""}
          </p>
        </div>
      </div>

      {order.notes && (
        <div className="rounded-sm border border-edge/10 bg-surface p-5">
          <h3 className="mb-2 font-body text-xs uppercase tracking-widest text-fg/45">Order Notes</h3>
          <p className="font-body text-sm text-fg/70">{order.notes}</p>
        </div>
      )}
    </div>
  );
}

function SummaryRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1 font-body text-sm">
      <span className={bold ? "font-medium" : "text-fg/55"}>{label}</span>
      <span className={bold ? "font-medium text-gold" : ""}>{value}</span>
    </div>
  );
}

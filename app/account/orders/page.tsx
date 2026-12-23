"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Package, FileText, ArrowRight, Loader2 } from "lucide-react";
import { formatINR } from "@/lib/utils";

interface Order {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  total: number;
  estimatedDelivery: string | null;
  createdAt: string;
  items: { id: string; name: string; quantity: number }[];
  payment: { status: string } | null;
}

const STATUS_COLORS: Record<string, string> = {
  PENDING: "text-amber-300",
  CONFIRMED: "text-gold",
  PROCESSING: "text-gold",
  SHIPPED: "text-blue-400",
  DELIVERED: "text-green-400",
  CANCELLED: "text-red-400",
  REFUNDED: "text-red-400",
};

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/orders")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setOrders(d.data);
        else setError(d.error ?? "Could not load orders.");
      })
      .catch(() => setError("Network error while loading orders."));
  }, []);

  if (error) {
    return (
      <div className="rounded-sm border border-red-500/30 bg-red-500/10 p-6 font-body text-sm text-red-400">
        {error}
      </div>
    );
  }

  if (!orders) {
    return (
      <div className="flex items-center gap-2 py-10 font-body text-sm text-fg/45">
        <Loader2 size={16} className="animate-spin text-gold" /> Loading orders…
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-sm border border-edge/10 bg-surface py-16 text-center">
        <Package size={28} className="text-fg/30" />
        <p className="font-body text-sm text-fg/55">You haven&rsquo;t placed any orders yet.</p>
        <Link href="/shop" className="btn-gold">
          Start Shopping
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {orders.map((order) => (
        <div
          key={order.id}
          className="flex flex-col gap-4 rounded-sm border border-edge/10 bg-surface p-5 transition-colors hover:border-gold/30 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link href={`/account/orders/${order.id}`} className="font-display text-lg hover:text-gold">
                {order.orderNumber}
              </Link>
              <span
                className={`rounded-full border border-edge/15 px-2.5 py-0.5 font-body text-[10px] uppercase tracking-widest ${
                  STATUS_COLORS[order.status] ?? "text-fg/50"
                }`}
              >
                {order.status}
              </span>
              <span className="font-body text-[10px] uppercase tracking-wider text-fg/40">
                {order.paymentMethod} • {order.payment?.status ?? "PENDING"}
              </span>
            </div>
            <p className="mt-1.5 truncate font-body text-xs text-fg/55">
              {order.items.map((i) => `${i.name} × ${i.quantity}`).join(", ")}
            </p>
            <p className="mt-1 font-body text-xs text-fg/40">
              Ordered{" "}
              {new Date(order.createdAt).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
              {order.estimatedDelivery && order.status !== "CANCELLED" && order.status !== "DELIVERED"
                ? ` • Est. delivery ${new Date(order.estimatedDelivery).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                  })}`
                : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:flex-col sm:items-end sm:gap-2">
            <span className="font-display text-xl text-gold">{formatINR(order.total)}</span>
            <div className="flex items-center gap-3">
              <Link
                href={`/account/orders/${order.id}/receipt`}
                className="flex items-center gap-1 font-body text-xs uppercase tracking-wider text-fg/65 transition-colors hover:text-gold"
              >
                <FileText size={13} /> Receipt
              </Link>
              <Link
                href={`/account/orders/${order.id}`}
                className="flex items-center gap-1 font-body text-xs uppercase tracking-wider text-gold hover:underline"
              >
                Details <ArrowRight size={12} />
              </Link>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

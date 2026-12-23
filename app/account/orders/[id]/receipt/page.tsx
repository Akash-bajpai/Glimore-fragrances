"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Printer, Mail, Loader2, ShieldCheck } from "lucide-react";
import { FlameMark } from "@/components/ui/FlameMark";
import { formatINR } from "@/lib/utils";
import type { ReceiptPayload } from "@/lib/receipt";

export default function OrderReceiptPage() {
  const { id } = useParams<{ id: string }>();
  const [receipt, setReceipt] = useState<ReceiptPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [emailing, setEmailing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/orders/${id}/receipt`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setReceipt(d.data);
        else setError(d.error ?? "Receipt not found or you don't have access.");
      })
      .catch(() => setError("Could not load receipt."));
  }, [id]);

  async function handleEmailReceipt() {
    if (!receipt) return;
    setEmailing(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/orders/${receipt.orderId}/receipt`, { method: "POST" });
      const data = await res.json();
      setNotice(data.data?.message ?? data.error ?? "Done.");
    } catch {
      setNotice("Network error while sending receipt email.");
    } finally {
      setEmailing(false);
    }
  }

  if (error) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-sm border border-edge/10 bg-surface p-8">
        <p className="font-body text-sm text-fg/65">{error}</p>
        <Link href="/account/orders" className="btn-outline text-xs">
          Back to Orders
        </Link>
      </div>
    );
  }

  if (!receipt) {
    return (
      <div className="flex items-center gap-2 py-12 font-body text-sm text-fg/45">
        <Loader2 size={16} className="animate-spin text-gold" /> Loading private receipt…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar (hidden when printing / saving PDF) */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/account/orders/${receipt.orderId}`}
          className="flex items-center gap-1.5 font-body text-xs uppercase tracking-widest text-fg/55 hover:text-gold"
        >
          <ArrowLeft size={13} /> Back to Order
        </Link>
        <div className="flex flex-wrap gap-2.5">
          <button onClick={handleEmailReceipt} disabled={emailing} className="btn-outline px-4 py-2 text-xs disabled:opacity-60">
            {emailing ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
            Email to {receipt.issuedTo.email}
          </button>
          <button onClick={() => window.print()} className="btn-gold px-4 py-2 text-xs">
            <Printer size={14} /> Print / Save PDF
          </button>
        </div>
      </div>

      {notice && (
        <p className="rounded-sm border border-gold/25 bg-gold/10 px-4 py-3 font-body text-xs text-gold print:hidden">
          {notice}
        </p>
      )}

      {/* Printable Private Invoice Sheet */}
      <article className="rounded-sm border border-edge/15 bg-surface p-6 sm:p-10 print:border-black/20 print:bg-white print:p-6 print:text-black">
        <header className="flex flex-col justify-between gap-4 border-b border-edge/15 pb-6 sm:flex-row sm:items-start print:border-black/20">
          <div>
            <div className="flex items-center gap-2.5">
              <FlameMark className="h-7 w-auto" animated={false} />
              <div>
                <p className="font-display text-2xl leading-none">{receipt.seller.name}</p>
                <p className="mt-1 font-body text-[10px] uppercase tracking-[0.2em] text-gold print:text-neutral-600">
                  {receipt.seller.tagline}
                </p>
              </div>
            </div>
            <p className="mt-3 font-body text-xs text-fg/55 print:text-neutral-600">{receipt.seller.address}</p>
            <p className="font-body text-xs text-fg/55 print:text-neutral-600">
              {receipt.seller.email} • {receipt.seller.phone}
            </p>
          </div>

          <div className="sm:text-right">
            <p className="font-body text-[10px] uppercase tracking-[0.2em] text-gold print:text-neutral-600">
              Private Order Receipt
            </p>
            <p className="mt-1 font-display text-2xl">{receipt.orderNumber}</p>
            <p className="mt-1 font-body text-xs text-fg/55 print:text-neutral-600">
              Issued{" "}
              {new Date(receipt.orderDate).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </p>
            <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-gold/10 px-2.5 py-0.5 font-body text-[10px] text-gold print:bg-neutral-100 print:text-neutral-700">
              <ShieldCheck size={11} /> Exclusively for {receipt.issuedTo.email}
            </p>
          </div>
        </header>

        {/* Customer / Billing / Shipping Metadata */}
        <section className="grid grid-cols-1 gap-6 border-b border-edge/15 py-6 text-xs sm:grid-cols-3 print:border-black/20">
          <div>
            <p className="mb-1.5 font-body text-[10px] uppercase tracking-widest text-fg/45 print:text-neutral-500">
              Billed To
            </p>
            <p className="font-body font-medium">{receipt.billingAddress.fullName}</p>
            <p className="mt-1 font-body text-fg/60 print:text-neutral-600">
              {receipt.billingAddress.line1}
              {receipt.billingAddress.line2 ? `, ${receipt.billingAddress.line2}` : ""}
            </p>
            <p className="font-body text-fg/60 print:text-neutral-600">
              {receipt.billingAddress.city}, {receipt.billingAddress.state} - {receipt.billingAddress.pincode}
            </p>
            <p className="mt-1 font-body text-fg/60 print:text-neutral-600">{receipt.billingAddress.phone}</p>
          </div>

          <div>
            <p className="mb-1.5 font-body text-[10px] uppercase tracking-widest text-fg/45 print:text-neutral-500">
              Shipped To
            </p>
            <p className="font-body font-medium">{receipt.shippingAddress.fullName}</p>
            <p className="mt-1 font-body text-fg/60 print:text-neutral-600">
              {receipt.shippingAddress.line1}
              {receipt.shippingAddress.line2 ? `, ${receipt.shippingAddress.line2}` : ""}
            </p>
            <p className="font-body text-fg/60 print:text-neutral-600">
              {receipt.shippingAddress.city}, {receipt.shippingAddress.state} - {receipt.shippingAddress.pincode}
            </p>
            <p className="mt-1 font-body text-fg/60 print:text-neutral-600">{receipt.shippingAddress.phone}</p>
          </div>

          <div>
            <p className="mb-1.5 font-body text-[10px] uppercase tracking-widest text-fg/45 print:text-neutral-500">
              Payment Details
            </p>
            <p className="font-body">
              Method: <span className="font-medium">{receipt.paymentMethod}</span>
            </p>
            <p className="mt-1 font-body">
              Status: <span className="font-medium">{receipt.paymentStatus}</span>
            </p>
            <p className="mt-1 font-body">
              Order: <span className="font-medium">{receipt.status}</span>
            </p>
            {receipt.providerPaymentId && (
              <p className="mt-1 break-all font-mono text-[11px] text-fg/60 print:text-neutral-600">
                Txn: {receipt.providerPaymentId}
              </p>
            )}
          </div>
        </section>

        {/* Line Items */}
        <section className="overflow-x-auto py-6">
          <table className="w-full min-w-[420px] border-collapse font-body text-sm">
            <thead>
              <tr className="border-b border-edge/15 text-[10px] uppercase tracking-widest text-fg/45 print:border-black/20 print:text-neutral-500">
                <th className="pb-3 text-left font-medium">Item</th>
                <th className="pb-3 text-right font-medium">Unit Price</th>
                <th className="pb-3 text-center font-medium">Qty</th>
                <th className="pb-3 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {receipt.items.map((item) => {
                const attrs = [item.fragrance, item.color, item.variant].filter(Boolean).join(" • ");
                return (
                  <tr key={item.id} className="border-b border-edge/10 print:border-black/10">
                    <td className="py-3.5 pr-4">
                      <p className="font-medium">{item.name}</p>
                      {attrs && <p className="mt-0.5 text-xs text-fg/50 print:text-neutral-500">{attrs}</p>}
                    </td>
                    <td className="py-3.5 text-right text-fg/70 print:text-neutral-700">{formatINR(item.price)}</td>
                    <td className="py-3.5 text-center text-fg/70 print:text-neutral-700">{item.quantity}</td>
                    <td className="py-3.5 text-right font-medium">{formatINR(item.lineTotal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* Totals */}
        <section className="ml-auto flex w-full max-w-xs flex-col gap-2 font-body text-sm">
          <div className="flex justify-between text-fg/65 print:text-neutral-700">
            <span>Subtotal</span>
            <span>{formatINR(receipt.subtotal)}</span>
          </div>
          {receipt.discountAmount > 0 && (
            <div className="flex justify-between text-gold print:text-neutral-800">
              <span>Discount{receipt.couponCode ? ` (${receipt.couponCode})` : ""}</span>
              <span>- {formatINR(receipt.discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-fg/65 print:text-neutral-700">
            <span>Shipping</span>
            <span>{receipt.shippingCharge === 0 ? "Free" : formatINR(receipt.shippingCharge)}</span>
          </div>
          <div className="flex justify-between text-fg/65 print:text-neutral-700">
            <span>GST (18%)</span>
            <span>{formatINR(receipt.taxAmount)}</span>
          </div>
          <div className="my-1 h-px bg-edge/15 print:bg-black/20" />
          <div className="flex justify-between text-base font-semibold">
            <span>Grand Total</span>
            <span className="font-display text-xl text-gold print:text-black">{formatINR(receipt.total)}</span>
          </div>
        </section>

        <footer className="mt-8 border-t border-edge/10 pt-5 text-center font-body text-[11px] text-fg/45 print:border-black/15 print:text-neutral-500">
          Thank you for shopping with Glimoré Fragrances. This is a computer-generated private receipt issued solely to{" "}
          {receipt.issuedTo.email}.
        </footer>
      </article>
    </div>
  );
}

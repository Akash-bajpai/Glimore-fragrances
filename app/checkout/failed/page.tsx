"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Script from "next/script";
import Link from "next/link";
import { motion } from "framer-motion";
import { X, Loader2 } from "lucide-react";
import { FlameMark } from "@/components/ui/FlameMark";

declare global {
  interface Window {
    Razorpay: any;
  }
}

function FailedContent() {
  const orderId = useSearchParams().get("orderId");
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ensureRazorpaySdk(): Promise<boolean> {
    if (typeof window.Razorpay === "function") return true;
    try {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("SDK load failed"));
        document.body.appendChild(script);
      });
      return typeof window.Razorpay === "function";
    } catch {
      return false;
    }
  }

  async function retryPayment() {
    if (!orderId) {
      setError("Missing order reference. Please return to checkout.");
      return;
    }
    setRetrying(true);
    setError(null);

    try {
      const sdkLoaded = await ensureRazorpaySdk();
      if (!sdkLoaded) {
        setError("Could not load Razorpay Checkout. Please check your internet connection.");
        return;
      }

      const res = await fetch(`/api/orders/${orderId}`);
      const data = await res.json();
      if (!data.success) {
        setError("Could not find this order.");
        return;
      }
      const order = data.data;
      if (!order.payment?.providerOrderId) {
        setError("This order doesn't have an active online payment session. Please place a new order.");
        return;
      }

      const options = {
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
        amount: Math.round(order.total * 100),
        currency: "INR",
        name: "Glimoré Fragrances",
        description: `Order ${order.orderNumber}`,
        order_id: order.payment.providerOrderId,
        theme: { color: "#C8A96A" },
        handler: async function (response: any) {
          const verifyRes = await fetch("/api/payment/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderId: order.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }),
          });
          if (verifyRes.ok) router.push(`/checkout/success?orderId=${order.id}`);
          else setError("Payment could not be verified. Please contact support.");
        },
        modal: {
          ondismiss: function () {
            setRetrying(false);
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", () => {
        setError("Payment was declined. Please try another method or retry.");
        setRetrying(false);
      });
      rzp.open();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setRetrying(false);
    }
  }

  return (
    <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      <div className="section-px flex min-h-[85vh] flex-col items-center justify-center py-24 text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center gap-6"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-500/10 text-red-400">
            <X size={28} />
          </div>
          <FlameMark className="h-8 w-auto" animated={false} />
          <h1 className="font-display text-3xl sm:text-4xl">Payment Didn&rsquo;t Go Through</h1>
          <p className="max-w-md font-body text-sm leading-relaxed text-fg/60">
            Your order wasn&rsquo;t charged. You can retry the payment, or head back to your
            bag and try a different method.
          </p>

          {error && <p className="font-body text-sm text-red-400">{error}</p>}

          <div className="mt-4 flex flex-wrap justify-center gap-4">
            <button onClick={retryPayment} disabled={retrying} className="btn-gold disabled:opacity-60">
              {retrying && <Loader2 size={16} className="animate-spin" />}
              Retry Payment
            </button>
            <Link href="/checkout" className="btn-outline">
              Back to Checkout
            </Link>
          </div>
        </motion.div>
      </div>
    </>
  );
}

export default function CheckoutFailedPage() {
  return (
    <Suspense fallback={null}>
      <FailedContent />
    </Suspense>
  );
}

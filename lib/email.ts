/**
 * Transactional email via Resend (https://resend.com — 100 emails/day free,
 * single REST call, zero extra SDK dependency).
 *
 * When RESEND_API_KEY is not configured, emails are logged to the server
 * console and the caller receives `{ sent: false, provider: "console-fallback" }`
 * so local development stays testable while production never falsely claims
 * delivery occurred.
 */

export interface SendEmailResult {
  sent: boolean;
  provider: "resend" | "console-fallback";
  error?: string;
}

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
}

export async function sendEmail({ to, subject, html }: SendEmailParams): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "Glimoré Fragrances <onboarding@resend.dev>";

  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`[email:dev-fallback] To: ${to} | Subject: ${subject}\n${stripHtml(html)}`);
    } else {
      console.warn(`[email] RESEND_API_KEY missing — email not delivered to ${to} (${subject})`);
    }
    return { sent: false, provider: "console-fallback", error: "RESEND_API_KEY is not configured." };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });

    if (!res.ok) {
      const body = await res.text();
      console.error(`[email] Resend API error (${res.status}): ${body}`);
      return { sent: false, provider: "resend", error: `Email provider returned ${res.status}` };
    }

    return { sent: true, provider: "resend" };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to send email.";
    console.error("[email] Failed to send:", err);
    return { sent: false, provider: "resend", error: message };
  }
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function escapeHtml(str: string): string {
  return str.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c] as string
  );
}

function formatINRPlain(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function passwordResetEmailHtml(name: string, resetLink: string): string {
  return `
    <div style="background:#0f0f0f;padding:36px 20px;font-family:Georgia,serif;color:#f7f3ee">
      <div style="max-width:520px;margin:0 auto;background:#1c1c1c;border:1px solid rgba(200,169,106,0.28);padding:36px 28px">
        <p style="margin:0 0 8px;color:#c8a96a;font-family:sans-serif;font-size:11px;letter-spacing:0.22em;text-transform:uppercase">Glimoré Fragrances</p>
        <h2 style="margin:0 0 16px;font-weight:400;font-size:26px">Reset your password</h2>
        <p style="font-family:sans-serif;font-size:14px;line-height:1.6;color:#d6cfc6">
          Hi ${escapeHtml(name)}, we received a request to reset your Glimoré Fragrances account password.
        </p>
        <p style="margin:26px 0">
          <a href="${escapeHtml(resetLink)}" style="display:inline-block;background:#c8a96a;color:#0f0f0f;padding:12px 28px;border-radius:999px;text-decoration:none;font-family:sans-serif;font-size:13px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase">
            Reset Password
          </a>
        </p>
        <p style="font-family:sans-serif;color:#9b9288;font-size:12px;line-height:1.6">
          This link expires in 1 hour. If you didn&rsquo;t request this, you can safely ignore this email.
        </p>
      </div>
    </div>`;
}

export function verificationOtpEmailHtml(name: string, code: string): string {
  return `
    <div style="background:#0f0f0f;padding:36px 20px;font-family:Georgia,serif;color:#f7f3ee">
      <div style="max-width:520px;margin:0 auto;background:#1c1c1c;border:1px solid rgba(200,169,106,0.28);padding:36px 28px">
        <p style="margin:0 0 8px;color:#c8a96a;font-family:sans-serif;font-size:11px;letter-spacing:0.22em;text-transform:uppercase">Glimoré Fragrances</p>
        <h2 style="margin:0 0 14px;font-weight:400;font-size:26px">Verify your email address</h2>
        <p style="font-family:sans-serif;font-size:14px;line-height:1.6;color:#d6cfc6">
          Hi ${escapeHtml(name)}, enter the 6-digit verification code below to verify your email address and unlock secure order receipts.
        </p>
        <div style="margin:26px 0;padding:18px;text-align:center;background:#121212;border:1px solid rgba(200,169,106,0.35);font-family:monospace;font-size:32px;letter-spacing:0.35em;color:#c8a96a;font-weight:700">
          ${escapeHtml(code)}
        </div>
        <p style="font-family:sans-serif;color:#9b9288;font-size:12px;line-height:1.6">
          This code expires in 10 minutes. Never share this code with anyone.
        </p>
      </div>
    </div>`;
}

export function welcomeEmailHtml(name: string, verificationCode?: string): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://glimore-fragrances-ten.vercel.app";
  const otpBlock = verificationCode
    ? `
      <p style="font-family:sans-serif;font-size:14px;line-height:1.6;color:#d6cfc6;margin-top:18px">
        Your email verification code is:
      </p>
      <div style="margin:14px 0 22px;padding:16px;text-align:center;background:#121212;border:1px solid rgba(200,169,106,0.35);font-family:monospace;font-size:30px;letter-spacing:0.32em;color:#c8a96a;font-weight:700">
        ${escapeHtml(verificationCode)}
      </div>
      <p style="font-family:sans-serif;color:#9b9288;font-size:12px">This code expires in 10 minutes.</p>
    `
    : "";

  return `
    <div style="background:#0f0f0f;padding:36px 20px;font-family:Georgia,serif;color:#f7f3ee">
      <div style="max-width:520px;margin:0 auto;background:#1c1c1c;border:1px solid rgba(200,169,106,0.28);padding:36px 28px">
        <p style="margin:0 0 8px;color:#c8a96a;font-family:sans-serif;font-size:11px;letter-spacing:0.22em;text-transform:uppercase">Glimoré Fragrances • Illuminated Living</p>
        <h2 style="margin:0 0 14px;font-weight:400;font-size:28px">Welcome, ${escapeHtml(name)}</h2>
        <p style="font-family:sans-serif;font-size:14px;line-height:1.6;color:#d6cfc6">
          Thank you for joining Glimoré Fragrances. Manage your orders, saved addresses, wishlist, and private digital receipts anytime from your personal dashboard.
        </p>
        ${otpBlock}
        <p style="margin:26px 0 0">
          <a href="${escapeHtml(appUrl)}/account" style="display:inline-block;background:#c8a96a;color:#0f0f0f;padding:12px 28px;border-radius:999px;text-decoration:none;font-family:sans-serif;font-size:13px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase">
            Open My Dashboard
          </a>
        </p>
      </div>
    </div>`;
}

export interface OrderReceiptEmailParams {
  customerName: string;
  customerEmail: string;
  orderId: string;
  orderNumber: string;
  orderDate: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  providerPaymentId?: string | null;
  subtotal: number;
  discountAmount: number;
  couponCode?: string | null;
  shippingCharge: number;
  taxAmount: number;
  total: number;
  estimatedDelivery?: string | null;
  items: {
    name: string;
    quantity: number;
    price: number;
    fragrance?: string | null;
    color?: string | null;
    variant?: string | null;
  }[];
  shippingAddress: {
    fullName: string;
    phone: string;
    line1: string;
    line2?: string | null;
    city: string;
    state: string;
    pincode: string;
  };
  receiptUrl: string;
}

export function orderReceiptEmailHtml(p: OrderReceiptEmailParams): string {
  const itemRows = p.items
    .map((item) => {
      const attrs = [item.fragrance, item.color, item.variant].filter(Boolean).join(" • ");
      return `
        <tr>
          <td style="padding:12px 8px 12px 0;border-bottom:1px solid rgba(255,255,255,0.08);font-family:sans-serif;font-size:13px;color:#f7f3ee">
            <div style="font-weight:600">${escapeHtml(item.name)}</div>
            ${attrs ? `<div style="font-size:11px;color:#b8afa3;margin-top:2px">${escapeHtml(attrs)}</div>` : ""}
          </td>
          <td style="padding:12px 8px;border-bottom:1px solid rgba(255,255,255,0.08);font-family:sans-serif;font-size:13px;color:#d6cfc6;text-align:center">${item.quantity}</td>
          <td style="padding:12px 0 12px 8px;border-bottom:1px solid rgba(255,255,255,0.08);font-family:sans-serif;font-size:13px;color:#f7f3ee;text-align:right;white-space:nowrap">${formatINRPlain(item.price * item.quantity)}</td>
        </tr>`;
    })
    .join("");

  return `
    <div style="background:#0f0f0f;padding:32px 16px;font-family:Georgia,serif;color:#f7f3ee">
      <div style="max-width:600px;margin:0 auto;background:#1a1a1a;border:1px solid rgba(200,169,106,0.3);padding:32px 24px">
        <div style="border-bottom:1px solid rgba(200,169,106,0.22);padding-bottom:18px;margin-bottom:22px">
          <p style="margin:0 0 6px;color:#c8a96a;font-family:sans-serif;font-size:11px;letter-spacing:0.22em;text-transform:uppercase">Glimoré Fragrances • Private Order Receipt</p>
          <h2 style="margin:0;font-weight:400;font-size:26px">Thank you for your order, ${escapeHtml(p.customerName)}</h2>
          <p style="margin:8px 0 0;font-family:sans-serif;font-size:12px;color:#a99f93">
            Issued exclusively to ${escapeHtml(p.customerEmail)}
          </p>
        </div>

        <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-family:sans-serif;font-size:12px">
          <tr>
            <td style="padding:4px 0;color:#9b9288">Order Number</td>
            <td style="padding:4px 0;text-align:right;color:#c8a96a;font-weight:700">${escapeHtml(p.orderNumber)}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#9b9288">Order Date</td>
            <td style="padding:4px 0;text-align:right;color:#f7f3ee">${escapeHtml(p.orderDate)}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#9b9288">Order Status</td>
            <td style="padding:4px 0;text-align:right;color:#f7f3ee">${escapeHtml(p.status)}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#9b9288">Payment</td>
            <td style="padding:4px 0;text-align:right;color:#f7f3ee">${escapeHtml(p.paymentMethod)} — ${escapeHtml(p.paymentStatus)}</td>
          </tr>
          ${
            p.providerPaymentId
              ? `<tr>
                  <td style="padding:4px 0;color:#9b9288">Payment ID</td>
                  <td style="padding:4px 0;text-align:right;color:#d6cfc6;font-family:monospace">${escapeHtml(p.providerPaymentId)}</td>
                </tr>`
              : ""
          }
          ${
            p.estimatedDelivery
              ? `<tr>
                  <td style="padding:4px 0;color:#9b9288">Estimated Delivery</td>
                  <td style="padding:4px 0;text-align:right;color:#f7f3ee">${escapeHtml(p.estimatedDelivery)}</td>
                </tr>`
              : ""
          }
        </table>

        <table style="width:100%;border-collapse:collapse;margin-bottom:18px">
          <thead>
            <tr>
              <th style="text-align:left;padding:0 8px 8px 0;border-bottom:1px solid rgba(200,169,106,0.3);font-family:sans-serif;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#c8a96a">Item</th>
              <th style="text-align:center;padding:0 8px 8px;border-bottom:1px solid rgba(200,169,106,0.3);font-family:sans-serif;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#c8a96a">Qty</th>
              <th style="text-align:right;padding:0 0 8px 8px;border-bottom:1px solid rgba(200,169,106,0.3);font-family:sans-serif;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#c8a96a">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRows}
          </tbody>
        </table>

        <table style="width:100%;border-collapse:collapse;font-family:sans-serif;font-size:13px;margin-bottom:22px">
          <tr>
            <td style="padding:5px 0;color:#b8afa3">Subtotal</td>
            <td style="padding:5px 0;text-align:right;color:#f7f3ee">${formatINRPlain(p.subtotal)}</td>
          </tr>
          ${
            p.discountAmount > 0
              ? `<tr>
                  <td style="padding:5px 0;color:#c8a96a">Discount${p.couponCode ? ` (${escapeHtml(p.couponCode)})` : ""}</td>
                  <td style="padding:5px 0;text-align:right;color:#c8a96a">- ${formatINRPlain(p.discountAmount)}</td>
                </tr>`
              : ""
          }
          <tr>
            <td style="padding:5px 0;color:#b8afa3">Shipping</td>
            <td style="padding:5px 0;text-align:right;color:#f7f3ee">${p.shippingCharge === 0 ? "Free" : formatINRPlain(p.shippingCharge)}</td>
          </tr>
          <tr>
            <td style="padding:5px 0;color:#b8afa3">GST (18%)</td>
            <td style="padding:5px 0;text-align:right;color:#f7f3ee">${formatINRPlain(p.taxAmount)}</td>
          </tr>
          <tr>
            <td style="padding:12px 0 0;border-top:1px solid rgba(200,169,106,0.3);font-size:16px;font-weight:700;color:#f7f3ee">Total</td>
            <td style="padding:12px 0 0;border-top:1px solid rgba(200,169,106,0.3);font-size:18px;font-weight:700;color:#c8a96a;text-align:right">${formatINRPlain(p.total)}</td>
          </tr>
        </table>

        <div style="background:#121212;border:1px solid rgba(255,255,255,0.08);padding:14px 16px;margin-bottom:24px;font-family:sans-serif;font-size:12px;line-height:1.6;color:#d6cfc6">
          <div style="color:#c8a96a;font-size:10px;letter-spacing:0.16em;text-transform:uppercase;margin-bottom:6px">Shipping To</div>
          <div><strong>${escapeHtml(p.shippingAddress.fullName)}</strong></div>
          <div>${escapeHtml(p.shippingAddress.line1)}${p.shippingAddress.line2 ? `, ${escapeHtml(p.shippingAddress.line2)}` : ""}</div>
          <div>${escapeHtml(p.shippingAddress.city)}, ${escapeHtml(p.shippingAddress.state)} - ${escapeHtml(p.shippingAddress.pincode)}</div>
          <div>Phone: ${escapeHtml(p.shippingAddress.phone)}</div>
        </div>

        <p style="margin:0 0 18px;text-align:center">
          <a href="${escapeHtml(p.receiptUrl)}" style="display:inline-block;background:#c8a96a;color:#0f0f0f;padding:12px 28px;border-radius:999px;text-decoration:none;font-family:sans-serif;font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase">
            View / Download Receipt
          </a>
        </p>

        <p style="margin:0;font-family:sans-serif;font-size:11px;color:#8a8279;line-height:1.5;text-align:center">
          This receipt is private and accessible only when signed in to your Glimoré account.<br/>
          Questions? Reach us at glimorefragnances@gmail.com or +91 81305 35057.
        </p>
      </div>
    </div>`;
}

export function orderConfirmationEmailHtml(params: {
  name: string;
  orderNumber: string;
  total: number;
}): string {
  return `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#1c1c1c">
      <h2 style="font-weight:600">Thank you for your order, ${escapeHtml(params.name)}</h2>
      <p>Your order <strong>${escapeHtml(params.orderNumber)}</strong> has been confirmed.</p>
      <p style="font-size:20px">Total: ₹${params.total.toLocaleString("en-IN")}</p>
      <p style="color:#777;font-size:13px">We'll notify you again once your candles ship.</p>
    </div>`;
}

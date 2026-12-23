import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { loadOrderReceipt, dispatchOrderReceiptEmail } from "@/lib/receipt";
import { ok, unauthorized, notFound, serverError, tooManyRequests } from "@/lib/api-response";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

function withPrivateHeaders(response: Response) {
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

/**
 * Returns the full tax invoice / order receipt STRICTLY to the owning customer
 * (or an ADMIN). Returns 404 for non-owners so order IDs cannot be enumerated.
 */
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return withPrivateHeaders(unauthorized());

    const loaded = await loadOrderReceipt(params.id);
    if (!loaded) return withPrivateHeaders(notFound("Receipt not found."));
    if (loaded.userId !== session.userId && session.role !== "ADMIN") {
      return withPrivateHeaders(notFound("Receipt not found."));
    }

    return withPrivateHeaders(ok(loaded.receipt));
  } catch (err) {
    return withPrivateHeaders(serverError(err));
  }
}

/**
 * Resends the private receipt email STRICTLY to the order owner's registered
 * account email. Never accepts a client-supplied email address.
 */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return withPrivateHeaders(unauthorized());

    const ip = getClientIp(request);
    const limit = rateLimit(`receipt-email:${params.id}:${session.userId}:${ip}`, 3, 15 * 60 * 1000);
    if (!limit.success) {
      return withPrivateHeaders(tooManyRequests("Receipt was just emailed. Please wait a few minutes before resending."));
    }

    const loaded = await loadOrderReceipt(params.id);
    if (!loaded) return withPrivateHeaders(notFound("Receipt not found."));
    if (loaded.userId !== session.userId && session.role !== "ADMIN") {
      return withPrivateHeaders(notFound("Receipt not found."));
    }

    const delivery = await dispatchOrderReceiptEmail(loaded.receipt);

    return withPrivateHeaders(
      ok({
        sent: delivery.sent,
        provider: delivery.provider,
        recipient: loaded.receipt.issuedTo.email,
        message: delivery.sent
          ? `Receipt sent privately to ${loaded.receipt.issuedTo.email}.`
          : "Email provider is not configured yet. You can still view or print/save this receipt as PDF right here.",
      })
    );
  } catch (err) {
    return withPrivateHeaders(serverError(err));
  }
}

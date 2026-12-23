/**
 * SMS OTP delivery helper supporting Indian & global providers with zero SDK bloat.
 * Priority order (whichever env credentials are configured first):
 *   1. Fast2SMS (FAST2SMS_API_KEY) — popular for Indian OTPs
 *   2. MSG91 (MSG91_AUTH_KEY + MSG91_TEMPLATE_ID)
 *   3. Twilio (TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER)
 *
 * When no provider is configured, we NEVER silently claim the SMS was sent.
 * We return `{ sent: false, provider: "console-fallback" }` and log only in
 * non-production environments so local dev stays fully testable.
 */

export interface SendSmsResult {
  sent: boolean;
  provider: "fast2sms" | "msg91" | "twilio" | "console-fallback";
  error?: string;
}

export async function sendOtpSms(phone10Digits: string, code: string): Promise<SendSmsResult> {
  const message = `Your Glimore Fragrances verification code is ${code}. Valid for 10 minutes. Do not share it.`;

  // 1. Fast2SMS (India)
  const fast2smsKey = process.env.FAST2SMS_API_KEY;
  if (fast2smsKey) {
    try {
      const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
        method: "POST",
        headers: {
          authorization: fast2smsKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          route: "otp",
          variables_values: code,
          numbers: phone10Digits,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        console.error(`[sms:fast2sms] Error (${res.status}): ${body}`);
        return { sent: false, provider: "fast2sms", error: `SMS provider returned ${res.status}` };
      }
      return { sent: true, provider: "fast2sms" };
    } catch (err) {
      console.error("[sms:fast2sms] Failed:", err);
      return { sent: false, provider: "fast2sms", error: "Failed to reach SMS provider." };
    }
  }

  // 2. MSG91 (India)
  const msg91Key = process.env.MSG91_AUTH_KEY;
  const msg91TemplateId = process.env.MSG91_TEMPLATE_ID;
  if (msg91Key && msg91TemplateId) {
    try {
      const url = new URL("https://control.msg91.com/api/v5/otp");
      url.searchParams.set("template_id", msg91TemplateId);
      url.searchParams.set("mobile", `91${phone10Digits}`);
      url.searchParams.set("otp", code);
      const res = await fetch(url.toString(), {
        method: "POST",
        headers: {
          authkey: msg91Key,
          "Content-Type": "application/json",
        },
      });
      if (!res.ok) {
        const body = await res.text();
        console.error(`[sms:msg91] Error (${res.status}): ${body}`);
        return { sent: false, provider: "msg91", error: `SMS provider returned ${res.status}` };
      }
      return { sent: true, provider: "msg91" };
    } catch (err) {
      console.error("[sms:msg91] Failed:", err);
      return { sent: false, provider: "msg91", error: "Failed to reach SMS provider." };
    }
  }

  // 3. Twilio
  const twilioSid = process.env.TWILIO_ACCOUNT_SID;
  const twilioToken = process.env.TWILIO_AUTH_TOKEN;
  const twilioFrom = process.env.TWILIO_FROM_NUMBER;
  if (twilioSid && twilioToken && twilioFrom) {
    try {
      const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64");
      const params = new URLSearchParams({
        To: `+91${phone10Digits}`,
        From: twilioFrom,
        Body: message,
      });
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: params.toString(),
        }
      );
      if (!res.ok) {
        const body = await res.text();
        console.error(`[sms:twilio] Error (${res.status}): ${body}`);
        return { sent: false, provider: "twilio", error: `SMS provider returned ${res.status}` };
      }
      return { sent: true, provider: "twilio" };
    } catch (err) {
      console.error("[sms:twilio] Failed:", err);
      return { sent: false, provider: "twilio", error: "Failed to reach SMS provider." };
    }
  }

  if (process.env.NODE_ENV !== "production") {
    console.log(`[sms:dev-fallback] To: +91${phone10Digits} | OTP: ${code}`);
  } else {
    console.warn(`[sms] No SMS provider configured — OTP not delivered to +91${phone10Digits}`);
  }

  return {
    sent: false,
    provider: "console-fallback",
    error: "SMS provider is not configured (set FAST2SMS_API_KEY, MSG91_*, or TWILIO_*).",
  };
}

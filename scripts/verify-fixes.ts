import assert from "node:assert/strict";
import fs from "node:fs";
import { signupSchema, phoneSchema, phoneSchemaRequired } from "../lib/validation";
import { paiseToRupees, rupeesToPaise } from "../lib/razorpay";
import { hashOtpCode, verifyOtpHash, generateOtpCode } from "../lib/verification";
import { products } from "../data/products";

// 1. Phone normalization & validation
assert.equal(phoneSchema.parse("+91 73938 06011"), "7393806011");
assert.equal(phoneSchema.parse("919876543210"), "9876543210");
assert.equal(phoneSchema.parse("98765-43210"), "9876543210");
assert.equal(phoneSchema.parse("09876543210"), "9876543210");
assert.equal(phoneSchema.parse(""), undefined);
assert.equal(phoneSchema.safeParse("+91 12345 67890").success, false);
assert.equal(phoneSchemaRequired.safeParse("").success, false);

// 2. Signup schema (including confirmPassword + password strength)
assert.equal(
  signupSchema.safeParse({
    name: "Akash Bajpai",
    email: "  AKASH@EXAMPLE.COM  ",
    phone: "+91 73938 06011",
    password: "glimore123",
    confirmPassword: "glimore123",
  }).success,
  true
);
assert.equal(
  signupSchema.safeParse({
    name: "Akash Bajpai",
    email: "akash@example.com",
    password: "onlyletters",
    confirmPassword: "onlyletters",
  }).success,
  false
);
assert.equal(
  signupSchema.safeParse({
    name: "Akash Bajpai",
    email: "akash@example.com",
    password: "glimore123",
    confirmPassword: "different123",
  }).success,
  false
);

// 3. OTP generation & HMAC hash verification
const otp = generateOtpCode();
assert.match(otp, /^\d{6}$/);
const emailHash = hashOtpCode("EMAIL", "akash@example.com", otp);
assert.equal(verifyOtpHash("EMAIL", "akash@example.com", otp, emailHash), true);
assert.equal(verifyOtpHash("EMAIL", "other@example.com", otp, emailHash), false);
assert.equal(verifyOtpHash("PHONE", "akash@example.com", otp, emailHash), false);
assert.equal(verifyOtpHash("EMAIL", "akash@example.com", "000000", emailHash), otp === "000000");

// 4. Product catalog image existence & uniqueness
const primaryImages = new Set<string>();
for (const p of products) {
  assert.equal(fs.existsSync(`public${p.image}`), true, `Missing product asset: ${p.image}`);
  assert.equal(primaryImages.has(p.image), false, `Duplicate primary image: ${p.image}`);
  primaryImages.add(p.image);
}

// 5. Currency boundary conversion
assert.equal(rupeesToPaise(250), 25000);
assert.equal(paiseToRupees(25000), 250);

// 6. Security invariants on payment & private receipt routes
const orderRoute = fs.readFileSync("app/api/orders/create/route.ts", "utf8");
const verifyRoute = fs.readFileSync("app/api/payment/verify/route.ts", "utf8");
const webhookRoute = fs.readFileSync("app/api/payment/webhook/route.ts", "utf8");
const receiptRoute = fs.readFileSync("app/api/orders/[id]/receipt/route.ts", "utf8");
assert.match(orderRoute, /RAZORPAY_KEY_SECRET/);
assert.match(orderRoute, /NEXT_PUBLIC_RAZORPAY_KEY_ID/);
assert.match(orderRoute, /sendOrderReceiptOnce/);
assert.match(verifyRoute, /verifyPaymentSignature/);
assert.match(verifyRoute, /status: "PENDING"/);
assert.match(verifyRoute, /sendOrderReceiptOnce/);
assert.match(webhookRoute, /verifyWebhookSignature/);
assert.match(webhookRoute, /status: "PENDING"/);
assert.match(webhookRoute, /sendOrderReceiptOnce/);
assert.match(receiptRoute, /private, no-store/);
assert.match(receiptRoute, /loaded\.userId !== session\.userId/);

console.log(
  `Verified ${primaryImages.size}/${products.length} unique catalog images, signup/phone validation, OTP HMAC security, payment safeguards, and private receipt gating.`
);

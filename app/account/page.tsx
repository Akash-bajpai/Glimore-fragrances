"use client";

import { useEffect, useState, FormEvent, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Loader2,
  Check,
  ShieldCheck,
  ShieldAlert,
  Mail,
  Smartphone,
  Package,
  MapPin,
  Heart,
  ShoppingBag,
  KeyRound,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { useCart } from "@/components/providers/CartProvider";

interface Me {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  phoneVerified: boolean;
  phoneVerifiedAt: string | null;
  createdAt: string;
}

interface DashboardStats {
  orders: number;
  addresses: number;
  wishlist: number;
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const isWelcome = searchParams.get("welcome") === "1";
  const { cartCount, openDrawer } = useCart();

  const [user, setUser] = useState<Me | null>(null);
  const [stats, setStats] = useState<DashboardStats>({ orders: 0, addresses: 0, wishlist: 0 });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Verification states
  const [emailOtp, setEmailOtp] = useState("");
  const [emailSentMsg, setEmailSentMsg] = useState<string | null>(null);
  const [emailDevCode, setEmailDevCode] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailStep, setEmailStep] = useState<"idle" | "sent">("idle");

  const [phoneInput, setPhoneInput] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [phoneSentMsg, setPhoneSentMsg] = useState<string | null>(null);
  const [phoneDevCode, setPhoneDevCode] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneStep, setPhoneStep] = useState<"idle" | "sent">("idle");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d?.data?.user) {
          setUser(d.data.user);
          setPhoneInput(d.data.user.phone ?? "");
        }
      });

    Promise.all([
      fetch("/api/orders").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/addresses").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/wishlist").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([ordersRes, addrRes, wishRes]) => {
        setStats({
          orders: Array.isArray(ordersRes?.data) ? ordersRes.data.length : 0,
          addresses: Array.isArray(addrRes?.data) ? addrRes.data.length : 0,
          wishlist: Array.isArray(wishRes?.data) ? wishRes.data.length : 0,
        });
      })
      .catch(() => {});

    if (typeof window !== "undefined") {
      const devOtp = window.sessionStorage.getItem("glimore_dev_email_otp");
      if (devOtp) {
        setEmailDevCode(devOtp);
        setEmailStep("sent");
        setEmailSentMsg("A verification code was generated when you signed up.");
        window.sessionStorage.removeItem("glimore_dev_email_otp");
      }
    }
  }, []);

  async function handleProfileSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setProfileError(null);
    setSaved(false);

    const form = new FormData(e.currentTarget);
    const payload = {
      name: String(form.get("name") || "").trim(),
      phone: String(form.get("phone") || "").trim(),
    };

    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileError(data.error ?? "Could not save changes.");
        return;
      }
      setUser(data.data);
      setPhoneInput(data.data.phone ?? "");
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch {
      setProfileError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function sendOtp(channel: "EMAIL" | "PHONE") {
    const isEmail = channel === "EMAIL";
    if (isEmail) {
      setEmailBusy(true);
      setEmailError(null);
      setEmailSentMsg(null);
    } else {
      setPhoneBusy(true);
      setPhoneError(null);
      setPhoneSentMsg(null);
    }

    try {
      const res = await fetch("/api/verification/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isEmail ? { channel } : { channel, phone: phoneInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error ?? "Could not send verification code.";
        if (isEmail) setEmailError(msg);
        else setPhoneError(msg);
        return;
      }

      if (data.data?.alreadyVerified) {
        if (isEmail) {
          setUser((u) => (u ? { ...u, emailVerified: true } : u));
          setEmailSentMsg(data.data.message);
        } else {
          setUser((u) => (u ? { ...u, phoneVerified: true } : u));
          setPhoneSentMsg(data.data.message);
        }
        return;
      }

      if (isEmail) {
        setEmailStep("sent");
        setEmailSentMsg(data.data?.message ?? "Verification code sent.");
        if (data.data?.devCode) setEmailDevCode(data.data.devCode);
      } else {
        setPhoneStep("sent");
        setPhoneSentMsg(data.data?.message ?? "Verification code sent.");
        if (data.data?.devCode) setPhoneDevCode(data.data.devCode);
        if (data.data?.target) {
          setPhoneInput(data.data.target);
          setUser((u) => (u ? { ...u, phone: data.data.target } : u));
        }
      }
    } catch {
      const msg = "Network error. Please try again.";
      if (isEmail) setEmailError(msg);
      else setPhoneError(msg);
    } finally {
      if (isEmail) setEmailBusy(false);
      else setPhoneBusy(false);
    }
  }

  async function verifyOtp(channel: "EMAIL" | "PHONE") {
    const isEmail = channel === "EMAIL";
    const code = (isEmail ? emailOtp : phoneOtp).trim();
    if (!/^\d{6}$/.test(code)) {
      const msg = "Enter the 6-digit code.";
      if (isEmail) setEmailError(msg);
      else setPhoneError(msg);
      return;
    }

    if (isEmail) {
      setEmailBusy(true);
      setEmailError(null);
    } else {
      setPhoneBusy(true);
      setPhoneError(null);
    }

    try {
      const res = await fetch("/api/verification/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, code }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error ?? "Verification failed.";
        if (isEmail) setEmailError(msg);
        else setPhoneError(msg);
        return;
      }

      if (data.data?.user) setUser(data.data.user);
      if (isEmail) {
        setEmailStep("idle");
        setEmailOtp("");
        setEmailDevCode(null);
        setEmailSentMsg("Email verified! Order receipts will be sent securely to your inbox.");
      } else {
        setPhoneStep("idle");
        setPhoneOtp("");
        setPhoneDevCode(null);
        setPhoneSentMsg("Phone number verified for delivery alerts and order updates.");
      }
    } catch {
      const msg = "Network error. Please try again.";
      if (isEmail) setEmailError(msg);
      else setPhoneError(msg);
    } finally {
      if (isEmail) setEmailBusy(false);
      else setPhoneBusy(false);
    }
  }

  if (!user) {
    return (
      <div className="flex items-center gap-2 py-12 font-body text-sm text-fg/45">
        <Loader2 size={16} className="animate-spin text-gold" /> Loading your dashboard…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Welcome Banner after Signup */}
      {isWelcome && (
        <div className="rounded-sm border border-gold/30 bg-gold/10 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <Sparkles size={20} className="mt-0.5 shrink-0 text-gold" />
            <div>
              <h2 className="font-display text-xl text-gold">Welcome to Glimoré, {user.name.split(" ")[0]}</h2>
              <p className="mt-1 font-body text-sm text-fg/75">
                Your personal dashboard is ready. Verify your email and mobile number below to receive
                private order receipts and smooth delivery updates, then add your shipping address or explore our collection.
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <Link href="/shop" className="btn-gold px-5 py-2 text-xs">
                  Explore Collection
                </Link>
                <Link href="/account/addresses" className="btn-outline px-5 py-2 text-xs">
                  Add Address
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Dashboard Tiles (Amazon/Flipkart-style) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Link
          href="/account/orders"
          className="group flex flex-col gap-2 rounded-sm border border-edge/10 bg-surface p-4 transition-colors hover:border-gold/40 sm:p-5"
        >
          <Package size={18} className="text-gold" />
          <span className="font-display text-2xl">{stats.orders}</span>
          <span className="flex items-center justify-between font-body text-xs text-fg/55 group-hover:text-fg">
            Your Orders <ArrowRight size={12} />
          </span>
        </Link>

        <button
          onClick={() => openDrawer("cart")}
          className="group flex flex-col gap-2 rounded-sm border border-edge/10 bg-surface p-4 text-left transition-colors hover:border-gold/40 sm:p-5"
        >
          <ShoppingBag size={18} className="text-gold" />
          <span className="font-display text-2xl">{cartCount}</span>
          <span className="flex items-center justify-between font-body text-xs text-fg/55 group-hover:text-fg">
            Bag Items <ArrowRight size={12} />
          </span>
        </button>

        <Link
          href="/account/addresses"
          className="group flex flex-col gap-2 rounded-sm border border-edge/10 bg-surface p-4 transition-colors hover:border-gold/40 sm:p-5"
        >
          <MapPin size={18} className="text-gold" />
          <span className="font-display text-2xl">{stats.addresses}</span>
          <span className="flex items-center justify-between font-body text-xs text-fg/55 group-hover:text-fg">
            Saved Addresses <ArrowRight size={12} />
          </span>
        </Link>

        <Link
          href="/account/wishlist"
          className="group flex flex-col gap-2 rounded-sm border border-edge/10 bg-surface p-4 transition-colors hover:border-gold/40 sm:p-5"
        >
          <Heart size={18} className="text-gold" />
          <span className="font-display text-2xl">{stats.wishlist}</span>
          <span className="flex items-center justify-between font-body text-xs text-fg/55 group-hover:text-fg">
            Wishlist <ArrowRight size={12} />
          </span>
        </Link>
      </div>

      {/* Email & Phone Verification Section */}
      <div className="rounded-sm border border-edge/10 bg-surface p-6 sm:p-8">
        <div className="mb-6">
          <h2 className="font-display text-2xl">Account Verification</h2>
          <p className="mt-1 font-body text-xs text-fg/55">
            Verifying your email and mobile number protects your account and ensures purchase receipts reach only you.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Email Verification */}
          <div className="flex flex-col gap-3 rounded-sm border border-edge/10 bg-bg/50 p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-body text-sm font-medium">
                <Mail size={16} className="text-gold" /> Email
              </div>
              {user.emailVerified ? (
                <span className="flex items-center gap-1 rounded-full bg-green-500/15 px-2.5 py-0.5 font-body text-[11px] font-medium text-green-400">
                  <ShieldCheck size={12} /> Verified
                </span>
              ) : (
                <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-body text-[11px] font-medium text-amber-300">
                  <ShieldAlert size={12} /> Unverified
                </span>
              )}
            </div>
            <p className="truncate font-body text-xs text-fg/60">{user.email}</p>

            {!user.emailVerified && (
              <>
                {emailStep === "sent" && (
                  <div className="mt-1 flex gap-2">
                    <input
                      value={emailOtp}
                      onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      inputMode="numeric"
                      placeholder="6-digit OTP"
                      aria-label="Email verification OTP"
                      className="w-full rounded-sm border border-edge/20 bg-transparent px-3 py-2 font-mono text-sm tracking-widest focus:border-gold focus:outline-none"
                    />
                    <button
                      onClick={() => verifyOtp("EMAIL")}
                      disabled={emailBusy}
                      className="btn-gold shrink-0 px-4 py-2 text-xs disabled:opacity-60"
                    >
                      {emailBusy ? <Loader2 size={14} className="animate-spin" /> : "Verify"}
                    </button>
                  </div>
                )}
                <button
                  onClick={() => sendOtp("EMAIL")}
                  disabled={emailBusy}
                  className="self-start font-body text-xs uppercase tracking-widest text-gold link-underline disabled:opacity-60"
                >
                  {emailStep === "sent" ? "Resend Email OTP" : "Send Email OTP"}
                </button>
              </>
            )}

            {emailDevCode && !user.emailVerified && (
              <p className="rounded-sm border border-gold/25 bg-gold/5 px-3 py-2 font-body text-[11px] text-gold">
                Dev mode code (no email API key set): <strong className="font-mono">{emailDevCode}</strong>
              </p>
            )}
            {emailSentMsg && <p className="font-body text-xs text-fg/65">{emailSentMsg}</p>}
            {emailError && <p className="font-body text-xs text-red-400">{emailError}</p>}
          </div>

          {/* Phone Verification */}
          <div className="flex flex-col gap-3 rounded-sm border border-edge/10 bg-bg/50 p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-body text-sm font-medium">
                <Smartphone size={16} className="text-gold" /> Mobile Number
              </div>
              {user.phoneVerified ? (
                <span className="flex items-center gap-1 rounded-full bg-green-500/15 px-2.5 py-0.5 font-body text-[11px] font-medium text-green-400">
                  <ShieldCheck size={12} /> Verified
                </span>
              ) : (
                <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-body text-[11px] font-medium text-amber-300">
                  <ShieldAlert size={12} /> Unverified
                </span>
              )}
            </div>

            {!user.phoneVerified ? (
              <>
                <input
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  type="tel"
                  inputMode="tel"
                  placeholder="+91 98765 43210"
                  aria-label="Mobile number to verify"
                  className="w-full border-b border-edge/20 bg-transparent py-1.5 font-body text-xs text-fg focus:border-gold focus:outline-none"
                />
                {phoneStep === "sent" && (
                  <div className="flex gap-2">
                    <input
                      value={phoneOtp}
                      onChange={(e) => setPhoneOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      inputMode="numeric"
                      placeholder="6-digit OTP"
                      aria-label="Phone verification OTP"
                      className="w-full rounded-sm border border-edge/20 bg-transparent px-3 py-2 font-mono text-sm tracking-widest focus:border-gold focus:outline-none"
                    />
                    <button
                      onClick={() => verifyOtp("PHONE")}
                      disabled={phoneBusy}
                      className="btn-gold shrink-0 px-4 py-2 text-xs disabled:opacity-60"
                    >
                      {phoneBusy ? <Loader2 size={14} className="animate-spin" /> : "Verify"}
                    </button>
                  </div>
                )}
                <button
                  onClick={() => sendOtp("PHONE")}
                  disabled={phoneBusy}
                  className="self-start font-body text-xs uppercase tracking-widest text-gold link-underline disabled:opacity-60"
                >
                  {phoneStep === "sent" ? "Resend SMS OTP" : "Send SMS OTP"}
                </button>
              </>
            ) : (
              <p className="font-body text-xs text-fg/60">+91 {user.phone}</p>
            )}

            {phoneDevCode && !user.phoneVerified && (
              <p className="rounded-sm border border-gold/25 bg-gold/5 px-3 py-2 font-body text-[11px] text-gold">
                Dev mode code (no SMS API key set): <strong className="font-mono">{phoneDevCode}</strong>
              </p>
            )}
            {phoneSentMsg && <p className="font-body text-xs text-fg/65">{phoneSentMsg}</p>}
            {phoneError && <p className="font-body text-xs text-red-400">{phoneError}</p>}
          </div>
        </div>
      </div>

      {/* Profile Editor & Security */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-sm border border-edge/10 bg-surface p-6 sm:p-8">
          <h2 className="mb-6 font-display text-2xl">Profile Details</h2>
          <form onSubmit={handleProfileSave} className="flex flex-col gap-5">
            <div>
              <label className="font-body text-xs uppercase tracking-widest text-fg/45">Full Name</label>
              <input
                name="name"
                defaultValue={user.name}
                required
                className="mt-1 w-full border-b border-edge/20 bg-transparent py-2.5 font-body text-sm focus:border-gold focus:outline-none"
              />
            </div>
            <div>
              <label className="font-body text-xs uppercase tracking-widest text-fg/45">Email</label>
              <input
                value={user.email}
                disabled
                className="mt-1 w-full border-b border-edge/10 bg-transparent py-2.5 font-body text-sm text-fg/40"
              />
            </div>
            <div>
              <label className="font-body text-xs uppercase tracking-widest text-fg/45">Phone</label>
              <input
                name="phone"
                type="tel"
                defaultValue={user.phone ?? ""}
                placeholder="+91 98765 43210"
                className="mt-1 w-full border-b border-edge/20 bg-transparent py-2.5 font-body text-sm focus:border-gold focus:outline-none"
              />
              <p className="mt-1 font-body text-[11px] text-fg/35">
                Changing your phone number requires re-verification.
              </p>
            </div>

            {profileError && <p className="font-body text-sm text-red-400">{profileError}</p>}

            <button type="submit" disabled={saving} className="btn-gold flex items-center gap-2 self-start disabled:opacity-60">
              {saving && <Loader2 size={16} className="animate-spin" />}
              {saved && <Check size={16} />}
              {saving ? "Saving…" : saved ? "Saved" : "Save Changes"}
            </button>
          </form>
        </div>

        <div className="flex flex-col justify-between gap-6 rounded-sm border border-edge/10 bg-surface p-6 sm:p-8">
          <div>
            <div className="mb-3 flex items-center gap-2 text-gold">
              <KeyRound size={18} />
              <h2 className="font-display text-2xl text-fg">Security</h2>
            </div>
            <p className="font-body text-sm leading-relaxed text-fg/60">
              Member since{" "}
              {new Date(user.createdAt).toLocaleDateString("en-IN", {
                month: "long",
                year: "numeric",
              })}
              . Your password is encrypted with bcrypt and sessions use HTTP-only signed cookies.
            </p>
          </div>
          <Link href="/forgot-password" className="btn-outline self-start text-xs">
            Reset / Change Password
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="py-10 text-fg/40">Loading…</div>}>
      <DashboardContent />
    </Suspense>
  );
}

"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { Loader2, Eye, EyeOff, CheckCircle2, Circle } from "lucide-react";
import { FlameMark } from "@/components/ui/FlameMark";
import { useCart } from "@/components/providers/CartProvider";

type FieldName = "name" | "email" | "phone" | "password" | "confirmPassword";
type FieldErrors = Partial<Record<FieldName, string>>;

function normalizePhoneClient(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  let s = trimmed.replace(/[^\d+]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.length === 12 && s.startsWith("91")) s = s.slice(2);
  else if (s.length === 11 && s.startsWith("0")) s = s.slice(1);
  return s;
}

export default function SignupPage() {
  const router = useRouter();
  const { syncWithServer } = useCart();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [passwordValue, setPasswordValue] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const hasLength = passwordValue.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(passwordValue);
  const hasNumber = /[0-9]/.test(passwordValue);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") || "").trim();
    const email = String(form.get("email") || "").trim().toLowerCase();
    const rawPhone = String(form.get("phone") || "").trim();
    const normalizedPhone = normalizePhoneClient(rawPhone);
    const password = String(form.get("password") || "");
    const confirmPassword = String(form.get("confirmPassword") || "");

    const clientErrors: FieldErrors = {};
    if (name.length < 2) clientErrors.name = "Please enter your full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      clientErrors.email = "Enter a valid email address.";
    }
    if (normalizedPhone && !/^[6-9][0-9]{9}$/.test(normalizedPhone)) {
      clientErrors.phone = "Enter a valid 10-digit Indian mobile number (e.g. 9876543210 or +91 98765 43210).";
    }
    if (password.length < 8) {
      clientErrors.password = "Password must be at least 8 characters.";
    } else if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      clientErrors.password = "Password must include at least one letter and one number.";
    }
    if (password !== confirmPassword) {
      clientErrors.confirmPassword = "Passwords do not match.";
    }

    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setError(Object.values(clientErrors)[0] ?? "Please check the highlighted fields.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone: normalizedPhone,
          password,
          confirmPassword,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (Array.isArray(data.details)) {
          const mapped: FieldErrors = {};
          for (const d of data.details) {
            if (d?.path && d?.message) {
              mapped[d.path as FieldName] = d.message;
            }
          }
          setFieldErrors(mapped);
        } else if (typeof data.error === "string") {
          if (/email/i.test(data.error)) setFieldErrors({ email: data.error });
          else if (/phone/i.test(data.error)) setFieldErrors({ phone: data.error });
        }
        setError(data.error ?? "Could not create account. Please try again.");
        return;
      }

      if (data.data?.devEmailOtp && typeof window !== "undefined") {
        window.sessionStorage.setItem("glimore_dev_email_otp", String(data.data.devEmailOtp));
      }

      await syncWithServer().catch(() => {});
      router.push("/account?welcome=1");
      router.refresh();
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const inputClass = (field: FieldName) =>
    `mt-2 w-full border-b bg-transparent pb-3 pt-1 font-body text-sm text-fg placeholder:text-fg/30 transition-colors focus:outline-none ${
      fieldErrors[field] ? "border-red-500/80 focus:border-red-400" : "border-edge/20 focus:border-gold"
    }`;

  return (
    <div className="section-px flex min-h-[90vh] items-center justify-center py-24">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md"
      >
        <div className="mb-10 flex flex-col items-center text-center">
          <FlameMark className="mb-5 h-9 w-auto" />
          <h1 className="font-display text-4xl">Create Account</h1>
          <p className="mt-2 font-body text-sm text-fg/55">
            Join Glimoré for order tracking, saved bag, and private digital receipts.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-5"
          noValidate
          aria-label="Create account form"
        >
          {/* Full Name */}
          <div>
            <label htmlFor="name" className="font-body text-xs uppercase tracking-widest text-fg/45">
              Full Name
            </label>
            <input
              id="name"
              name="name"
              type="text"
              required
              autoComplete="name"
              placeholder="Aarav Sharma"
              aria-invalid={Boolean(fieldErrors.name)}
              onChange={() => fieldErrors.name && setFieldErrors((p) => ({ ...p, name: undefined }))}
              className={inputClass("name")}
            />
            {fieldErrors.name && <p className="mt-1.5 font-body text-xs text-red-400">{fieldErrors.name}</p>}
          </div>

          {/* Email */}
          <div>
            <label htmlFor="email" className="font-body text-xs uppercase tracking-widest text-fg/45">
              Email Address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              aria-invalid={Boolean(fieldErrors.email)}
              onChange={() => fieldErrors.email && setFieldErrors((p) => ({ ...p, email: undefined }))}
              className={inputClass("email")}
            />
            {fieldErrors.email && <p className="mt-1.5 font-body text-xs text-red-400">{fieldErrors.email}</p>}
          </div>

          {/* Phone */}
          <div>
            <label htmlFor="phone" className="font-body text-xs uppercase tracking-widest text-fg/45">
              Mobile Number{" "}
              <span className="normal-case tracking-normal text-fg/30">(optional — for SMS OTP &amp; delivery)</span>
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+91 98765 43210"
              aria-invalid={Boolean(fieldErrors.phone)}
              onChange={() => fieldErrors.phone && setFieldErrors((p) => ({ ...p, phone: undefined }))}
              className={inputClass("phone")}
            />
            {fieldErrors.phone ? (
              <p className="mt-1.5 font-body text-xs text-red-400">{fieldErrors.phone}</p>
            ) : (
              <p className="mt-1 font-body text-[11px] text-fg/35">
                Accepts 10-digit Indian numbers or +91 prefix.
              </p>
            )}
          </div>

          {/* Password */}
          <div>
            <label htmlFor="password" className="font-body text-xs uppercase tracking-widest text-fg/45">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                placeholder="Min. 8 chars with letter & number"
                value={passwordValue}
                aria-invalid={Boolean(fieldErrors.password)}
                onChange={(e) => {
                  setPasswordValue(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                }}
                className={`${inputClass("password")} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-0 top-3 text-fg/40 transition-colors hover:text-gold"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 font-body text-[11px]">
              <PasswordRule met={hasLength} label="8+ chars" />
              <PasswordRule met={hasLetter} label="Letter" />
              <PasswordRule met={hasNumber} label="Number" />
            </div>
            {fieldErrors.password && <p className="mt-1.5 font-body text-xs text-red-400">{fieldErrors.password}</p>}
          </div>

          {/* Confirm Password */}
          <div>
            <label htmlFor="confirmPassword" className="font-body text-xs uppercase tracking-widest text-fg/45">
              Confirm Password
            </label>
            <div className="relative">
              <input
                id="confirmPassword"
                name="confirmPassword"
                type={showConfirm ? "text" : "password"}
                required
                autoComplete="new-password"
                placeholder="Repeat password"
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                onChange={() =>
                  fieldErrors.confirmPassword && setFieldErrors((p) => ({ ...p, confirmPassword: undefined }))
                }
                className={`${inputClass("confirmPassword")} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((p) => !p)}
                aria-label={showConfirm ? "Hide password" : "Show password"}
                className="absolute right-0 top-3 text-fg/40 transition-colors hover:text-gold"
              >
                {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {fieldErrors.confirmPassword && (
              <p className="mt-1.5 font-body text-xs text-red-400">{fieldErrors.confirmPassword}</p>
            )}
          </div>

          {/* Error Banner */}
          {error && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-sm border border-red-500/30 bg-red-500/10 px-4 py-3 font-body text-sm text-red-400"
            >
              {error}
            </motion.p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn-gold mt-3 flex w-full items-center justify-center gap-2 py-4 disabled:opacity-70"
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            {loading ? "Creating Account…" : "Create Account"}
          </button>
        </form>

        <div className="my-8 flex items-center gap-4">
          <span className="h-px flex-1 bg-edge/15" />
          <span className="font-body text-xs uppercase tracking-widest text-fg/30">or</span>
          <span className="h-px flex-1 bg-edge/15" />
        </div>

        <p className="text-center font-body text-sm text-fg/55">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-gold hover:underline">
            Sign in
          </Link>
        </p>
      </motion.div>
    </div>
  );
}

function PasswordRule({ met, label }: { met: boolean; label: string }) {
  return (
    <span className={`flex items-center gap-1 ${met ? "text-gold" : "text-fg/35"}`}>
      {met ? <CheckCircle2 size={12} /> : <Circle size={12} />}
      {label}
    </span>
  );
}

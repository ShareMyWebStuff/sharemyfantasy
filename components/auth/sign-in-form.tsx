"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signInErrorDestination, type SignInDestination } from "@/lib/auth-destination";

const COOLDOWN_KEY = "sharemyfantasy.email-code-request";
const RESEND_DELAY_MS = 60_000;

type RequestState = { email: string; resendAt: number };
type AuthError = { code?: string; status?: number };

function savedRequest(): RequestState | null {
  try {
    const stored = sessionStorage.getItem(COOLDOWN_KEY);
    if (!stored) return null;
    const value: unknown = JSON.parse(stored);
    if (
      typeof value === "object" &&
      value !== null &&
      "email" in value &&
      typeof value.email === "string" &&
      "resendAt" in value &&
      typeof value.resendAt === "number" &&
      Number.isFinite(value.resendAt)
    ) {
      return { email: value.email, resendAt: value.resendAt };
    }
  } catch {
    // Storage may be unavailable in private browsing. Server limits still apply.
  }
  return null;
}

function rememberRequest(value: RequestState | null) {
  try {
    if (value) sessionStorage.setItem(COOLDOWN_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(COOLDOWN_KEY);
  } catch {
    // The server also enforces expiry, attempts and request limits.
  }
}

function feedback(error: AuthError, sending: boolean) {
  if (error.status === 429 || error.code === "TOO_MANY_REQUESTS") {
    return "Please wait before trying again. Requests are temporarily limited.";
  }
  if (error.code === "TOO_MANY_ATTEMPTS") {
    return "Too many incorrect attempts. Request a new code when the resend button is available.";
  }
  if (
    error.code === "INVALID_OTP" ||
    error.code === "OTP_EXPIRED" ||
    error.code === "OTP_NOT_FOUND"
  ) {
    return "That code is invalid or has expired. Check it or request a new one.";
  }
  return sending
    ? "We couldn't send a code right now. Please try again shortly."
    : "We couldn't verify that code. Try again or request a new one.";
}

export function SignInForm({ callbackFailed, destination = "/dashboard" }: {
  callbackFailed: boolean;
  destination?: SignInDestination;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(
    callbackFailed ? "We couldn't complete sign-in. Please try again." : "",
  );
  const [notice, setNotice] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [secondsRemaining, setSecondsRemaining] = useState(0);

  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => {
      setSecondsRemaining(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  function startCooldown(address: string, until: number) {
    setResendAt(until);
    setSecondsRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    rememberRequest({ email: address, resendAt: until });
  }

  async function sendCode() {
    const address = email.trim().toLowerCase();
    setError("");
    setNotice("");

    // Resume only after an explicit click. Mounting or refreshing never sends.
    const previous = savedRequest();
    if (previous?.email === address && previous.resendAt > Date.now()) {
      startCooldown(address, previous.resendAt);
      setStep("code");
      setNotice("Enter the code you recently requested, or wait to request another.");
      return;
    }

    setPending(true);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: address,
        type: "sign-in",
      });
      if (result.error) {
        if (result.error.status === 429) {
          setResendAt(Date.now() + RESEND_DELAY_MS);
          setSecondsRemaining(60);
        }
        setError(feedback(result.error, true));
        return;
      }
      setEmail(address);
      setOtp("");
      setStep("code");
      startCooldown(address, Date.now() + RESEND_DELAY_MS);
      setNotice("Check your email for a six-digit code. It expires in five minutes.");
    } catch {
      setError("We couldn't send a code right now. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || (step === "email" && secondsRemaining > 0)) return;
    if (step === "email") {
      await sendCode();
      return;
    }
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await authClient.signIn.emailOtp({
        email: email.trim().toLowerCase(),
        otp,
      });
      if (result.error) {
        setError(feedback(result.error, false));
        return;
      }
      rememberRequest(null);
      router.replace(destination);
      router.refresh();
    } catch {
      setError("We couldn't complete sign-in. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  async function googleSignIn() {
    if (pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: destination,
        errorCallbackURL: signInErrorDestination(destination),
      });
      if (result.error) {
        setError("Google sign-in is unavailable right now. Try again or continue with email.");
      }
    } catch {
      setError("Google sign-in is unavailable right now. Try again or continue with email.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-4">
        {step === "email" ? (
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium">
              Email address
            </label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={pending}
              aria-describedby="email-help sign-in-feedback"
            />
            <p id="email-help" className="text-xs leading-5 text-muted-foreground">
              We&apos;ll email a sign-in code. No password needed.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <label htmlFor="otp" className="text-sm font-medium">
              Six-digit email code
            </label>
            <Input
              id="otp"
              name="otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              minLength={6}
              maxLength={6}
              required
              value={otp}
              onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
              disabled={pending}
              className="text-center font-mono text-xl tracking-[0.3em]"
              aria-describedby="code-help sign-in-feedback"
            />
            <p id="code-help" className="text-xs leading-5 text-muted-foreground">
              Codes expire after five minutes and allow three attempts. Use the most recent code.
            </p>
          </div>
        )}

        <div id="sign-in-feedback" aria-live="polite" aria-atomic="true">
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          {notice ? <p role="status" className="text-sm text-muted-foreground">{notice}</p> : null}
        </div>

        <Button type="submit" disabled={pending || (step === "email" && secondsRemaining > 0)} className="h-11 w-full">
          {pending ? "Please wait…" : step === "email" ? "Continue with email" : "Verify code and sign in"}
        </Button>
        {step === "email" && secondsRemaining > 0 ? (
          <p role="status" className="text-xs text-muted-foreground">
            Try again in {secondsRemaining} seconds.
          </p>
        ) : null}

        {step === "code" ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="link"
              disabled={pending || secondsRemaining > 0}
              onClick={sendCode}
              className="px-0 text-xs"
            >
              {secondsRemaining > 0 ? `Resend in ${secondsRemaining}s` : "Resend code"}
            </Button>
            <Button
              type="button"
              variant="link"
              disabled={pending}
              className="px-0 text-xs"
              onClick={() => {
                setStep("email");
                setOtp("");
                setError("");
                setNotice("");
              }}
            >
              Use a different email
            </Button>
          </div>
        ) : null}
      </form>

      <div className="flex items-center gap-3" aria-hidden="true">
        <div className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted-foreground">or</span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={googleSignIn}
        className="h-11 w-full"
      >
        Continue with Google
      </Button>
      <p className="text-xs leading-5 text-muted-foreground">
        Your login details stay private. You&apos;ll choose a separate public username after signing in.
      </p>
    </div>
  );
}

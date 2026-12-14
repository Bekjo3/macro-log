"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "This Google account is not authorized to access this MacroLog instance.",
  oauth_denied: "Google sign-in was cancelled.",
  oauth_state: "Invalid or expired sign-in state. Please try again.",
  oauth_token: "Could not exchange Google authorization code.",
  oauth_userinfo: "Could not verify Google account profile.",
  oauth_not_configured: "Google sign-in is not configured on the server yet.",
  oauth_failed: "Google sign-in failed. Please try again.",
};

export default function LoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextPath, setNextPath] = useState("/");
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [loadedMethods, setLoadedMethods] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextParam = params.get("next");
    if (nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")) {
      setNextPath(nextParam);
    }
    const errParam = params.get("error");
    if (errParam) {
      setError(OAUTH_ERROR_MESSAGES[errParam] || "Sign-in failed.");
    }

    fetch("/api/auth/login")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setGoogleEnabled(Boolean(data.googleEnabled));
          setPasswordEnabled(Boolean(data.passwordEnabled));
        }
      })
      .catch(() => {})
      .finally(() => setLoadedMethods(true));
  }, []);

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password) return;

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Sign in failed.");
      }

      router.push(nextPath);
      router.refresh();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const googleHref = `/api/auth/google?next=${encodeURIComponent(nextPath)}`;

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4">
      <div className="w-full max-w-sm border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 bg-white dark:bg-zinc-900 space-y-5">
        <div className="flex items-center gap-2.5">
          <svg
            viewBox="0 0 256 256"
            width="24"
            height="24"
            className="shrink-0"
            aria-hidden="true"
          >
            <g className="fill-zinc-950 dark:fill-zinc-50">
              <path d="M18 76 V18 H76 V40 H40 V76 Z" />
              <path d="M180 18 H238 V76 H216 V40 H180 Z" />
              <path d="M238 180 V238 H180 V216 H216 V180 Z" />
              <path d="M76 238 H18 V180 H40 V216 H76 Z" />
              <path d="M62 190 V66 H90 L127 103 L108 122 L90 104 V190 Z" />
            </g>
            <path
              className="fill-emerald-600 dark:fill-emerald-500"
              d="M119 134 L166 87 V66 H194 V190 H166 V125 L138 153 Z"
            />
          </svg>
          <div>
            <h1 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
              MacroLog
            </h1>
            <p className="text-xs text-zinc-500">Private workspace sign in</p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {!loadedMethods ? (
          <div className="py-4 text-center text-xs text-zinc-500">Loading...</div>
        ) : (
          <div className="space-y-4">
            {googleEnabled && (
              <a
                href={googleHref}
                className="w-full py-2.5 px-4 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-sm font-medium transition-colors flex items-center justify-center gap-2.5"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.09.73-2.49 1.16-4.225 1.16-3.24 0-5.99-2.19-6.97-5.13H1.02v3.14C3.04 21.18 7.21 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.03 14.02A7.2 7.2 0 0 1 4.65 12c0-.7.13-1.38.38-2.02V6.84H1.02A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.02 5.16l4.01-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.04 2.82 1.02 6.84l4.01 3.14c.98-2.94 3.73-5.23 6.97-5.23Z"
                  />
                </svg>
                Continue with Google
              </a>
            )}

            {googleEnabled && passwordEnabled && (
              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
                <span className="shrink mx-3 text-[11px] text-zinc-400">or</span>
                <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
              </div>
            )}

            {passwordEnabled && (
              <form onSubmit={handlePasswordSubmit} className="space-y-3">
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Access passcode"
                  autoFocus={!googleEnabled}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-zinc-400"
                />

                <button
                  type="submit"
                  disabled={isSubmitting || !password}
                  className="w-full py-2 px-4 rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {isSubmitting ? "Unlocking..." : "Unlock"}
                </button>
              </form>
            )}

            {!googleEnabled && !passwordEnabled && (
              <p className="text-xs text-zinc-500 text-center">
                No sign-in provider is configured on the server yet.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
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

      const params = new URLSearchParams(window.location.search);
      const nextPath = params.get("next");
      const safeTarget =
        nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : "/";
      router.push(safeTarget);
      router.refresh();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  }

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
            <p className="text-xs text-zinc-500">Enter your access passcode</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Passcode"
            autoFocus
            className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-zinc-400"
          />

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !password}
            className="w-full py-2 px-4 rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white text-sm font-medium transition-colors disabled:opacity-50"
          >
            {isSubmitting ? "Unlocking..." : "Unlock"}
          </button>
        </form>
      </div>
    </div>
  );
}

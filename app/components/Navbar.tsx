"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Navbar() {
  const pathname = usePathname();
  const [tsomMode, setTsomMode] = useState(false);
  const [isToggling, setIsToggling] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadProfile() {
      try {
        const res = await fetch("/api/profile");
        if (res.ok && !cancelled) {
          const data = await res.json();
          setTsomMode(Boolean(data.profile?.tsomMode));
        }
      } catch (err) {
        console.error("Failed to fetch Tsom mode status:", err);
      }
    }
    loadProfile();
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggleTsomMode() {
    setIsToggling(true);
    const nextValue = !tsomMode;
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tsomMode: nextValue }),
      });
      if (res.ok) {
        setTsomMode(nextValue);
        window.dispatchEvent(
          new CustomEvent("tsom-mode-changed", { detail: { tsomMode: nextValue } })
        );
      }
    } catch (err) {
      console.error("Failed to toggle Tsom mode:", err);
    } finally {
      setIsToggling(false);
    }
  }

  const navLinks = [
    { href: "/", label: "Dashboard" },
    { href: "/training", label: "Training" },
    { href: "/workouts", label: "Workouts" },
    { href: "/recovery", label: "Recovery" },
    { href: "/foods", label: "Foods" },
  ];

  return (
    <header className="border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95 sticky top-0 z-50">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 sm:gap-8">
          <Link href="/" className="flex items-center gap-2 py-1">
            <svg
              viewBox="0 0 256 256"
              width="22"
              height="22"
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
            <span className="font-semibold text-base tracking-tight text-zinc-950 dark:text-zinc-50">
              MacroLog
            </span>
          </Link>

          <nav className="flex items-center gap-0.5 sm:gap-1">
            {navLinks.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm transition-colors rounded-md touch-manipulation ${
                    isActive
                      ? "text-zinc-950 font-medium bg-zinc-100 dark:bg-zinc-900 dark:text-zinc-100"
                      : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <button
          onClick={toggleTsomMode}
          disabled={isToggling}
          type="button"
          className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors touch-manipulation flex items-center gap-1.5 ${
            tsomMode
              ? "bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300"
              : "bg-zinc-50 border-zinc-200 text-zinc-600 hover:text-zinc-900 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400"
          }`}
          title="Toggle Orthodox Fasting (Tsom Mode) food filter"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              tsomMode ? "bg-emerald-500" : "bg-zinc-400"
            }`}
          />
          <span>Tsom: {tsomMode ? "On" : "Off"}</span>
        </button>
      </div>

      {tsomMode && (
        <div className="bg-emerald-50 border-t border-emerald-200 text-emerald-900 dark:bg-emerald-950/50 dark:border-emerald-900/60 dark:text-emerald-200 px-4 py-1.5 text-center text-xs">
          <strong>Tsom Mode Active</strong> &mdash; Food library and meal recommendations are filtered to fasting-compliant foods only.
        </div>
      )}
    </header>
  );
}

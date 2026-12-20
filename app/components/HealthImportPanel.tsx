"use client";

import { useState, useRef } from "react";

interface HealthImportPanelProps {
  onImported: (message: string) => void;
}

export default function HealthImportPanel({
  onImported,
}: HealthImportPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [jsonInput, setJsonInput] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleXmlUpload(file: File) {
    setIsImporting(true);
    setError(null);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/workouts/import-health", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to import Apple Health file.");
      }
      const skipped = Number(data.skippedCount || 0);
      onImported(
        `Imported ${data.importedCount} workout(s) from Apple Health${
          skipped > 0 ? ` (${skipped} already synced)` : ""
        }.`
      );
      setIsOpen(false);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setIsImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleJsonImport(e: React.FormEvent) {
    e.preventDefault();
    if (!jsonInput.trim()) return;
    setIsImporting(true);
    setError(null);

    try {
      const parsed = JSON.parse(jsonInput);
      const res = await fetch("/api/workouts/import-health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to import JSON payload.");
      }
      setJsonInput("");
      const skipped = Number(data.skippedCount || 0);
      onImported(
        `Imported ${data.importedCount} workout(s) via Health JSON${
          skipped > 0 ? ` (${skipped} already synced)` : ""
        }.`
      );
      setIsOpen(false);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-900 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
      >
        <div>
          <span className="text-xs sm:text-sm font-medium text-zinc-950 dark:text-zinc-50 block">
            Apple Health / Watch Import (Swim Laps &amp; Run Splits)
          </span>
          <span className="text-[11px] text-zinc-500">
            Upload export.xml or send JSON from Health Auto Export / Apple Shortcuts
          </span>
        </div>
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
          {isOpen ? "Hide" : "Open"}
        </span>
      </button>

      {isOpen && (
        <div className="p-5 border-t border-zinc-200 dark:border-zinc-800 space-y-4 text-xs">
          {error && (
            <p className="text-red-600 dark:text-red-400 font-medium">{error}</p>
          )}

          {/* How to Export Guide */}
          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
              How to export from Apple Health (iPhone)
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
              <div>
                <p className="font-medium text-zinc-800 dark:text-zinc-200 mb-1">
                  Manual file export (full lap &amp; split history)
                </p>
                <ol className="list-decimal list-inside space-y-0.5">
                  <li>Open the <strong>Health</strong> app on iPhone and tap your profile photo (top right).</li>
                  <li>Scroll to the bottom and tap <strong>Export All Health Data</strong> &rarr; <strong>Export</strong>.</li>
                  <li>Save or AirDrop <code className="font-mono text-zinc-800 dark:text-zinc-200">export.zip</code>, unzip it, open <code className="font-mono text-zinc-800 dark:text-zinc-200">apple_health_export/</code>, and upload <code className="font-mono text-zinc-800 dark:text-zinc-200">export.xml</code> below.</li>
                </ol>
              </div>
              <div>
                <p className="font-medium text-zinc-800 dark:text-zinc-200 mb-1">
                  iPhone Sync App (free via Xcode)
                </p>
                <ul className="list-disc list-inside space-y-0.5">
                  <li>Open <code className="font-mono break-all text-zinc-800 dark:text-zinc-200">ios/MacroLogSync/MacroLogSync.xcodeproj</code> in Xcode on your Mac to install the 1-tap HealthKit sync app onto your iPhone.</li>
                  <li>Set the webhook header <code className="font-mono break-all text-zinc-800 dark:text-zinc-200">x-webhook-secret</code> to match <code className="font-mono break-all text-zinc-800 dark:text-zinc-200">HEALTH_WEBHOOK_SECRET</code>.</li>
                </ul>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* XML / File upload */}
            <div className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 block">
                1. Upload Apple Health export.xml (or .json)
              </span>
              <p className="text-zinc-500 leading-relaxed">
                Parses recent workouts including swim lap strokes (`HKSwimmingStrokeStyle`), pool lengths, and running elevation.
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".xml,.json,text/xml,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleXmlUpload(file);
                }}
                disabled={isImporting}
                className="block w-full text-xs text-zinc-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-zinc-900 file:text-white dark:file:bg-zinc-100 dark:file:text-zinc-950"
              />
            </div>

            {/* Webhook / JSON paste */}
            <form
              onSubmit={handleJsonImport}
              className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2.5"
            >
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 block">
                2. Shortcuts / Health Auto Export JSON Webhook
              </span>
              <p className="text-zinc-500 font-mono text-[11px] bg-white dark:bg-zinc-900 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800">
                POST /api/workouts/import-health
              </p>
              <textarea
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                rows={3}
                placeholder='{"workoutType":"Pool Swim","durationMinutes":45,"activeCalories":380,"laps":[{"lapNumber":1,"strokeType":"breaststroke","durationSec":42,"distanceM":25,"strokeCount":14}]}'
                className="w-full p-2 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-[11px]"
              />
              <button
                type="submit"
                disabled={isImporting || !jsonInput.trim()}
                className="px-3 py-1.5 rounded bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950 font-medium disabled:opacity-50"
              >
                {isImporting ? "Importing..." : "Import JSON"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

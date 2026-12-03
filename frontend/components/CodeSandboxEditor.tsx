"use client";

import { Loader2, Play, Terminal } from "lucide-react";
import type { CodeExecutionResult } from "@/lib/types";

interface CodeSandboxEditorProps {
  language: "python" | "typescript";
  code: string;
  result: CodeExecutionResult | null;
  running: boolean;
  onLanguageChange: (language: "python" | "typescript") => void;
  onCodeChange: (code: string) => void;
  onRun: () => void;
}

export function CodeSandboxEditor({
  language,
  code,
  result,
  running,
  onLanguageChange,
  onCodeChange,
  onRun,
}: CodeSandboxEditorProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-950">
          <Terminal className="h-4 w-4 text-slate-600" />
          Code scratchpad (optional)
        </div>
        <div className="flex items-center gap-2">
          <select
            value={language}
            onChange={(e) =>
              onLanguageChange(e.target.value as "python" | "typescript")
            }
            aria-label="Sandbox language"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
          >
            <option value="python">Python 3.12</option>
            <option value="typescript">TypeScript</option>
          </select>
          <button
            type="button"
            onClick={onRun}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Run check
          </button>
        </div>
      </div>

      <textarea
        rows={5}
        value={code}
        onChange={(e) => onCodeChange(e.target.value)}
        spellCheck={false}
        className="w-full rounded-md border border-slate-800 bg-slate-900 p-3.5 font-mono text-xs leading-relaxed text-slate-100 focus:border-blue-600 focus:outline-none"
      />

      {result && (
        <div
          className={`rounded-md border p-3 font-mono text-xs ${
            result.syntax_valid && result.exit_code === 0
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <p className="text-[11px] font-medium opacity-80">
            Mode: {result.execution_mode}
          </p>
          <pre className="mt-1 whitespace-pre-wrap">
            {result.stderr || result.stdout}
          </pre>
        </div>
      )}
    </div>
  );
}

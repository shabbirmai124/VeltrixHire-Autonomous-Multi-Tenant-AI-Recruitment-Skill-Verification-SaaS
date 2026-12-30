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
    <div className="rounded-lg border border-hairline bg-surface p-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Terminal className="h-4 w-4 text-ink-secondary" />
          Code scratchpad (optional)
        </div>
        <div className="flex items-center gap-2">
          <select
            value={language}
            onChange={(e) =>
              onLanguageChange(e.target.value as "python" | "typescript")
            }
            aria-label="Sandbox language"
            className="rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
          >
            <option value="python">Python 3.12</option>
            <option value="typescript">TypeScript</option>
          </select>
          <button
            type="button"
            onClick={onRun}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-60"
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
        className="w-full rounded-md border border-hairline-strong bg-field p-3.5 font-mono text-xs leading-relaxed text-ink focus:border-brand focus:outline-none"
      />

      {result && (
        <div
          className={`rounded-md border p-3 font-mono text-xs ${
            result.syntax_valid && result.exit_code === 0
              ? "border-positive-line bg-positive-tint text-positive"
              : "border-danger-line bg-danger-tint text-danger"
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

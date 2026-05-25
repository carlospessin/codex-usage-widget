import { invoke } from "@tauri-apps/api/core";
import type { CodexUsageStatus, UsageWindow } from "../types/codex";

const CACHE_KEY = "codex-usage-cache-v1";

const defaultWindow = (limit: number): UsageWindow => ({
  limit,
  used: 0,
  remaining: limit,
  percentUsed: 0
});

export const disconnectedState = (message?: string): CodexUsageStatus => ({
  connected: false,
  status: "disconnected",
  fiveHour: defaultWindow(5),
  weekly: defaultWindow(7),
  lastUpdated: new Date().toISOString(),
  errorMessage: message
});

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const parseDate = (input: string): string | undefined => {
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  const date = new Date(trimmed);
  if (!Number.isNaN(date.getTime())) return date.toISOString();
  return trimmed;
};

const normalizeUsageWindow = (used: number, limit: number, resetAt?: string): UsageWindow => {
  const safeLimit = limit > 0 ? limit : 1;
  const safeUsed = clamp(used, 0, safeLimit);
  const percent = clamp((safeUsed / safeLimit) * 100, 0, 100);
  return {
    limit: safeLimit,
    used: safeUsed,
    remaining: clamp(safeLimit - safeUsed, 0, safeLimit),
    resetAt: parseDate(resetAt ?? ""),
    percentUsed: percent
  };
};

const parseHoursPair = (line: string): { used: number; limit: number } | null => {
  const pair = line.match(/(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/i);
  if (!pair) return null;
  return {
    used: Number(pair[1].replace(",", ".")),
    limit: Number(pair[2].replace(",", "."))
  };
};

const parsePercentage = (line: string): number | undefined => {
  const match = line.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (!match) return undefined;
  return Number(match[1].replace(",", "."));
};

const parseLeftPercentage = (line: string): number | undefined => {
  const match = line.match(/(\d+(?:[.,]\d+)?)\s*%\s*(left|restante|disponiveis)/i);
  if (!match) return undefined;
  return Number(match[1].replace(",", "."));
};

const isLeftPercentage = (line: string): boolean => {
  const lower = line.toLowerCase();
  return lower.includes("% left") || lower.includes("% restante") || lower.includes("% disponiveis");
};

const parseNumber = (line: string): number | undefined => {
  const match = line.match(/(-?\d+(?:[.,]\d+)?)/);
  if (!match) return undefined;
  return Number(match[1].replace(",", "."));
};

const extractResetAt = (line: string): string | undefined => {
  const lower = line.toLowerCase();
  const inParens = line.match(/\(([^)]*(?:reset|resets|redef|renova)[^)]*)\)/i);
  const raw = inParens?.[1] ?? line.slice(Math.max(0, lower.indexOf("reset")));
  if (!raw) return undefined;
  return raw
    .replace(/^\s*(resets?|redef\w*|renova\w*)\s*/i, "")
    .trim();
};

export const parseCodexStatusText = (rawText: string): CodexUsageStatus => {
  const sanitizedText = rawText.replace(/\x1B\[[0-9;?]*[ -/]*[@-~]/g, "");
  console.info("[codex-usage] parse raw preview", sanitizedText.slice(0, 1200));
  const lines = sanitizedText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let fiveUsed: number | undefined;
  let fiveLimit: number | undefined;
  let fivePercent: number | undefined;
  let fiveResetAt: string | undefined;

  let weeklyUsed: number | undefined;
  let weeklyLimit: number | undefined;
  let weeklyPercent: number | undefined;
  let weeklyResetAt: string | undefined;

  let creditsRemaining: number | undefined;
  let account: string | undefined;

  for (const line of lines) {
    const lower = line.toLowerCase();

    if (lower.includes("5h") || lower.includes("5 horas") || lower.includes("5-hour")) {
      console.info("[codex-usage] matched 5h line", line);
      const pair = parseHoursPair(line);
      if (pair) {
        fiveUsed = pair.used;
        fiveLimit = pair.limit;
        console.info("[codex-usage] parsed 5h pair", pair);
      }
      const leftPct = parseLeftPercentage(line);
      if (leftPct !== undefined) {
        fivePercent = 100 - leftPct;
      } else {
        const pct = parsePercentage(line);
        if (pct !== undefined) {
          fivePercent = isLeftPercentage(line) ? 100 - pct : pct;
        }
      }
      if (lower.includes("reset") || lower.includes("redef") || lower.includes("renova")) {
        fiveResetAt = extractResetAt(line) ?? fiveResetAt;
      }
    }

    if (lower.includes("seman") || lower.includes("weekly")) {
      console.info("[codex-usage] matched weekly line", line);
      const pair = parseHoursPair(line);
      if (pair) {
        weeklyUsed = pair.used;
        weeklyLimit = pair.limit;
        console.info("[codex-usage] parsed weekly pair", pair);
      }
      const leftPct = parseLeftPercentage(line);
      if (leftPct !== undefined) {
        weeklyPercent = 100 - leftPct;
      } else {
        const pct = parsePercentage(line);
        if (pct !== undefined) {
          weeklyPercent = isLeftPercentage(line) ? 100 - pct : pct;
        }
      }
      if (lower.includes("reset") || lower.includes("redef") || lower.includes("renova")) {
        weeklyResetAt = extractResetAt(line) ?? weeklyResetAt;
      }
    }

    if (lower.includes("credito") || lower.includes("credit")) {
      const n = parseNumber(line);
      if (n !== undefined) creditsRemaining = n;
    }

    if (
      lower.startsWith("account:") ||
      lower.startsWith("connected as:") ||
      lower.startsWith("logged in as:") ||
      lower.startsWith("conta:") ||
      lower.startsWith("conectado como:")
    ) {
      const parsedAccount = line.split(":").slice(1).join(":").trim();
      if (parsedAccount) account = parsedAccount;
    }
  }

  const five = normalizeUsageWindow(fiveUsed ?? 0, fiveLimit ?? 5, fiveResetAt);
  const weekly = normalizeUsageWindow(weeklyUsed ?? 0, weeklyLimit ?? 7, weeklyResetAt);

  if (fivePercent !== undefined) five.percentUsed = clamp(fivePercent, 0, 100);
  if (weeklyPercent !== undefined) weekly.percentUsed = clamp(weeklyPercent, 0, 100);
  console.info("[codex-usage] parse summary", {
    fiveUsed,
    fiveLimit,
    fivePercent,
    fiveResetAt,
    weeklyUsed,
    weeklyLimit,
    weeklyPercent,
    weeklyResetAt,
    creditsRemaining,
    account
  });

  const maxPercent = Math.max(five.percentUsed, weekly.percentUsed);
  let status: CodexUsageStatus["status"] = "ok";
  if (maxPercent >= 100) status = "exhausted";
  else if (maxPercent >= 80) status = "attention";

  return {
    connected: true,
    status,
    fiveHour: five,
    weekly,
    account,
    creditsRemaining,
    lastUpdated: new Date().toISOString(),
    rawStatus: rawText
  };
};

export const saveUsageCache = (value: CodexUsageStatus): void => {
  localStorage.setItem(CACHE_KEY, JSON.stringify(value));
};

export const loadUsageCache = (): CodexUsageStatus | null => {
  const raw = localStorage.getItem(CACHE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CodexUsageStatus;
  } catch {
    return null;
  }
};

export const fetchCodexStatusFromCli = async (): Promise<CodexUsageStatus> => {
  try {
    console.info("[codex-usage] invoking read_codex_status");
    const output = await invoke<string | null>("read_codex_status");
    console.info("[codex-usage] read_codex_status returned", {
      hasOutput: Boolean(output && output.trim()),
      outputLength: output?.length ?? 0,
      outputPreview: (output ?? "").slice(0, 1200)
    });
    if (!output || !output.trim()) {
      return disconnectedState("Codex CLI returned empty status output.");
    }
    return parseCodexStatusText(output);
  } catch (error) {
    console.error("[codex-usage] read_codex_status failed", error);
    const message = error instanceof Error ? error.message : "Unknown error while reading Codex CLI status.";
    return disconnectedState(message);
  }
};

export type CodexHealthStatus = "ok" | "attention" | "exhausted" | "disconnected";

export interface UsageWindow {
  limit: number;
  used: number;
  remaining: number;
  resetAt?: string;
  percentUsed: number;
}

export interface CodexUsageStatus {
  connected: boolean;
  account?: string;
  status: CodexHealthStatus;
  fiveHour: UsageWindow;
  weekly: UsageWindow;
  creditsRemaining?: number;
  lastUpdated: string;
  rawStatus?: string;
  errorMessage?: string;
}

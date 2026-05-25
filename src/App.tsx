import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import UsageCard from "./components/UsageCard";
import { disconnectedState, fetchCodexStatusFromCli, loadUsageCache, saveUsageCache } from "./services/codexUsage";
import type { CodexUsageStatus } from "./types/codex";

type Locale = "en" | "pt-BR";
type Theme = "default" | "terminal" | "graphite";

const LANG_KEY = "codex-usage-lang";
const THEME_KEY = "codex-usage-theme";

const translations: Record<Locale, Record<string, string>> = {
  en: {
    title: "Codex Usage",
    subtitle: "Real-time Codex CLI monitoring",
    statusOk: "OK",
    statusAttention: "Attention",
    statusExhausted: "Exhausted",
    statusDisconnected: "Disconnected",
    fiveHour: "5-hour limit",
    weekly: "Weekly limit",
    percentage: "Percentage",
    remaining: "remaining",
    reset: "Reset",
    credits: "Remaining credits",
    updated: "Last update",
    refresh: "Refresh now",
    refreshing: "Refreshing...",
    alwaysOnTopOn: "Always on top: ON",
    alwaysOnTopOff: "Always on top: OFF",
    language: "Language",
    theme: "Theme",
    themeDefault: "Default",
    themeTerminal: "Terminal+",
    themeGraphite: "Graphite",
    lastRefresh: "Last refresh"
  },
  "pt-BR": {
    title: "Uso do Codex",
    subtitle: "Monitoramento em tempo real do Codex CLI",
    statusOk: "OK",
    statusAttention: "Atenção",
    statusExhausted: "Esgotado",
    statusDisconnected: "Não conectado",
    fiveHour: "Limite 5 horas",
    weekly: "Limite semanal",
    percentage: "Porcentagem",
    remaining: "restante",
    reset: "Reset",
    credits: "Créditos restantes",
    updated: "Última atualização",
    refresh: "Atualizar agora",
    refreshing: "Atualizando...",
    alwaysOnTopOn: "Sempre visível: ON",
    alwaysOnTopOff: "Sempre visível: OFF",
    language: "Idioma",
    theme: "Tema",
    themeDefault: "Padrão",
    themeTerminal: "Terminal+",
    themeGraphite: "Grafite",
    lastRefresh: "Última atualização"
  }
};

const formatDate = (value: string | undefined, locale: Locale): string => {
  if (!value) return locale === "en" ? "Not informed" : "Não informado";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(locale);
};

const cleanResetText = (value: string | undefined): string | undefined => {
  if (!value) return value;
  return value
    .replace(/\[[^\]]*]/g, "")
    .replace(/[█░▌▐▖▗▘▙▚▛▜▝▞▟]/g, "")
    .replace(/^\s*[:\-–—]?\s*/, "")
    .trim();
};

const formatNumber = (value: number | undefined, locale: Locale): string =>
  (value ?? 0).toLocaleString(locale);

const percentRemaining = (percentUsed: number): number => Math.max(0, 100 - percentUsed);

export default function App() {
  const [usage, setUsage] = useState<CodexUsageStatus>(() => loadUsageCache() ?? disconnectedState());
  const [loading, setLoading] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [locale, setLocale] = useState<Locale>(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return saved === "pt-BR" ? "pt-BR" : "en";
  });
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "graphite") return "graphite";
    return saved === "terminal" ? "terminal" : "default";
  });

  const t = translations[locale];

  const refreshFromCli = async () => {
    const startedAt = new Date().toISOString();
    console.info(`[codex-usage] refresh start ${startedAt}`);
    setLoading(true);
    try {
      const data = await fetchCodexStatusFromCli();
      console.info("[codex-usage] refresh result", {
        connected: data.connected,
        status: data.status,
        account: data.account ?? null,
        lastUpdated: data.lastUpdated
      });
      setUsage((prev) => {
        if (!data.connected && prev.connected) {
          const now = new Date().toISOString();
          console.warn("[codex-usage] refresh disconnected, keeping previous usage snapshot", {
            previousLastUpdated: prev.lastUpdated,
            refreshAttemptAt: now,
            errorMessage: data.errorMessage ?? null
          });
          return {
            ...prev,
            lastUpdated: now,
            errorMessage: data.errorMessage
          };
        }
        return data;
      });
      if (data.connected) {
        saveUsageCache(data);
      }
    } finally {
      console.info(`[codex-usage] refresh end ${new Date().toISOString()}`);
      setLoading(false);
    }
  };

  const toggleAlwaysOnTop = async () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    await getCurrentWindow().setAlwaysOnTop(next);
  };

  const handleLocaleChange = (next: Locale) => {
    setLocale(next);
    localStorage.setItem(LANG_KEY, next);
  };

  const handleThemeChange = (next: Theme) => {
    setTheme(next);
    localStorage.setItem(THEME_KEY, next);
  };

  useEffect(() => {
    refreshFromCli();
    const id = window.setInterval(refreshFromCli, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("body-graphite", theme === "graphite");
    return () => document.body.classList.remove("body-graphite");
  }, [theme]);

  return (
    <main className={`widget-root theme-${theme}`}>
      <header className="widget-header">
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
          <p>{t.lastRefresh}: {formatDate(usage.lastUpdated, locale)}</p>
        </div>
        <div className="header-controls">
          <label className="lang-select">
            <span>{t.language}</span>
            <select value={locale} onChange={(e) => handleLocaleChange(e.target.value as Locale)} disabled={loading}>
              <option value="en">English</option>
              <option value="pt-BR">Português</option>
            </select>
          </label>
          <label className="lang-select">
            <span>{t.theme}</span>
            <select value={theme} onChange={(e) => handleThemeChange(e.target.value as Theme)} disabled={loading}>
              <option value="default">{t.themeDefault}</option>
              <option value="terminal">{t.themeTerminal}</option>
              <option value="graphite">{t.themeGraphite}</option>
            </select>
          </label>
        </div>
      </header>

      <section className="cards-grid">
        <UsageCard
          title={t.fiveHour}
          value={`${percentRemaining(usage.fiveHour.percentUsed).toFixed(1)}% ${t.remaining}`}
          footer={
            <>
              <span>{t.percentage}: {percentRemaining(usage.fiveHour.percentUsed).toFixed(1)}%</span>
              <span>{t.reset}: {formatDate(cleanResetText(usage.fiveHour.resetAt), locale)}</span>
            </>
          }
        />

        <UsageCard
          title={t.weekly}
          value={`${percentRemaining(usage.weekly.percentUsed).toFixed(1)}% ${t.remaining}`}
          footer={
            <>
              <span>{t.percentage}: {percentRemaining(usage.weekly.percentUsed).toFixed(1)}%</span>
              <span>{t.reset}: {formatDate(cleanResetText(usage.weekly.resetAt), locale)}</span>
            </>
          }
        />

        <UsageCard
          title={t.credits}
          value={formatNumber(usage.creditsRemaining, locale)}
          subtitle={`${t.updated}: ${formatDate(usage.lastUpdated, locale)}`}
        />
      </section>

      <section className="actions">
        <button onClick={refreshFromCli} disabled={loading}>
          {loading ? t.refreshing : t.refresh}
        </button>
        <button className="secondary" onClick={toggleAlwaysOnTop} disabled={loading}>
          {alwaysOnTop ? t.alwaysOnTopOn : t.alwaysOnTopOff}
        </button>
      </section>
    </main>
  );
}

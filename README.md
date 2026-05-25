# Codex Usage Widget

A Windows desktop application built with **Tauri + React + TypeScript** to monitor Codex CLI usage in near real time.

![Screenshot do Codex Usage Widget](docs/images/screenshot.png)

## Overview

Codex Usage Widget displays usage metrics and operational status from Codex CLI in a compact interface, with automatic refresh and manual fallback when direct CLI reading is unavailable.

## Key Features

- 5-hour usage limit monitoring (used, percentage, and reset)
- Weekly usage limit monitoring (used, percentage, and reset)
- Remaining credits display
- Status indicator: `OK`, `Attention`, `Exhausted`, or `Disconnected`
- Automatic refresh every 60 seconds
- Manual refresh button
- Optional `always-on-top` window mode
- Local cache of the last valid result
- Manual input mode by pasting `/status` command output

## Tech Stack

- **Frontend:** React + TypeScript + Vite
- **Desktop Shell:** Tauri
- **Native Backend:** Rust

## Prerequisites

Before running, install:

- **Node.js** (LTS recomendado)
- **Rust toolchain** (`rustup`)
- **Tauri prerequisites for Windows** (WebView2 + Visual Studio C++ Build Tools)

Official reference:
<https://tauri.app/start/prerequisites/>

## Installation

```bash
npm install
```

## Run in Development

```bash
npm run tauri dev
```

This command starts:

- Vite development server (frontend)
- Tauri desktop window

## Production Build

```bash
npm run build
npm run tauri build
```

Final artifacts are generated in output directories under `src-tauri/target`.

## How to Use

1. Open the application.
2. Click **Refresh now** to load data.
3. If CLI reading is available, cards are automatically updated every 60 seconds.
4. If reading fails, the status is shown as **Disconnected**.
5. In that case, run `/status` in Codex CLI, copy the output, paste it into the app, and click **Parse pasted output**.

## Data Collection Strategy

The application attempts to read status through the Tauri command `read_codex_status` (Rust backend). The flow first tries an experimental interactive capture (`codex --no-alt-screen` + `/status`) and then falls back to calls such as:

- `codex status`
- `codex /status`
- `codex --status`

When no valid output is returned, the interface enters disconnected mode and enables the manual flow.

## Cache

The most recent successfully parsed status is saved in browser local storage:

- Chave: `codex-usage-cache-v1`

At startup, the app loads the cache first and then fetches a fresh update.

## Project Structure

```text
src/
  App.tsx
  main.tsx
  styles.css
  components/
    UsageCard.tsx
  services/
    codexUsage.ts
  types/
    codex.ts

src-tauri/
  src/
    main.rs
  capabilities/
    default.json
  tauri.conf.json

docs/
  images/
    screenshot.png
```

## Troubleshooting

- **The window opens, but no data appears**
  Ensure Codex CLI is installed and available in `PATH`, then test manual mode.

- **Status remains Disconnected**
  Run `/status` in Codex CLI and paste the full output into the application.

- **Tauri build fails on Windows**
  Recheck Tauri prerequisites (WebView2 and C++ Build Tools).

## License

Define the project license here (for example: MIT) when applicable.

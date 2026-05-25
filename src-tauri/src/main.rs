#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use std::io::{Read, Write};
use std::process::Command;
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

fn candidate_codex_bins() -> Vec<String> {
  let mut bins = vec!["codex".to_string()];

  #[cfg(target_os = "windows")]
  {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
      bins.push(format!(
        r"{}\Programs\OpenAI\Codex\bin\codex.exe",
        local_app_data
      ));
    }
  }

  bins
}

fn run_interactive_status_with_pty(bin: &str) -> Option<String> {
  eprintln!("[codex-usage][tauri] pty status attempt: bin='{}'", bin);
  let pty_system = native_pty_system();
  let pty_pair = pty_system
    .openpty(PtySize {
      rows: 30,
      cols: 120,
      pixel_width: 0,
      pixel_height: 0,
    })
    .ok()?;

  let mut cmd = CommandBuilder::new(bin);
  cmd.arg("--no-alt-screen");
  cmd.arg("--dangerously-bypass-hook-trust");
  let mut child = pty_pair.slave.spawn_command(cmd).ok()?;
  drop(pty_pair.slave);

  let mut reader = pty_pair.master.try_clone_reader().ok()?;
  let mut writer = pty_pair.master.take_writer().ok()?;

  let (tx, rx) = mpsc::channel::<String>();
  let reader_handle = thread::spawn(move || {
    let mut buf = [0u8; 4096];
    loop {
      match reader.read(&mut buf) {
        Ok(0) => break,
        Ok(n) => {
          let chunk = String::from_utf8_lossy(&buf[..n]).to_string();
          if tx.send(chunk).is_err() {
            break;
          }
        }
        Err(_) => break,
      }
    }
  });

  thread::sleep(Duration::from_millis(300));
  let deadline = Instant::now() + Duration::from_secs(18);
  let started_at = Instant::now();
  let mut output = String::new();
  let mut sent_exit = false;
  let mut trust_prompt_acknowledged = false;
  let mut sent_status = false;
  let mut sent_boot_enter = false;
  let mut sent_status_plain = false;

  loop {
    while let Ok(chunk) = rx.try_recv() {
      output.push_str(&chunk);
    }

    let lower = output.to_lowercase();
    let elapsed = started_at.elapsed();
    if !sent_boot_enter && elapsed >= Duration::from_millis(700) {
      eprintln!("[codex-usage][tauri] sending bootstrap Enter");
      let _ = writer.write_all(b"\r");
      let _ = writer.flush();
      sent_boot_enter = true;
    }

    if !trust_prompt_acknowledged
      && (lower.contains("do you trust the contents of this directory")
        || lower.contains("press enter to continue"))
    {
      eprintln!("[codex-usage][tauri] detected trust prompt, sending option 1");
      let _ = writer.write_all(b"1\n");
      let _ = writer.flush();
      trust_prompt_acknowledged = true;
    }

    if !sent_status
      && (lower.contains("openai codex")
        || lower.contains("use /status")
        || lower.contains("enter to continue")
        || trust_prompt_acknowledged)
    {
      eprintln!("[codex-usage][tauri] sending /status");
      let _ = writer.write_all(b"/status\r");
      let _ = writer.flush();
      sent_status = true;
    }

    if !sent_status && Instant::now() >= deadline - Duration::from_secs(12) {
      eprintln!("[codex-usage][tauri] sending /status (fallback timing)");
      let _ = writer.write_all(b"/status\r");
      let _ = writer.flush();
      sent_status = true;
    }

    if sent_status && !sent_status_plain && elapsed >= Duration::from_secs(4) {
      eprintln!("[codex-usage][tauri] sending plain status fallback");
      let _ = writer.write_all(b"status\r");
      let _ = writer.flush();
      sent_status_plain = true;
    }

    if !sent_exit
      && (lower.contains("5h limit:")
        || lower.contains("weekly limit:")
        || lower.contains("context window:")
        || lower.contains("remaining credits"))
    {
      let _ = writer.write_all(b"/exit\n");
      let _ = writer.flush();
      sent_exit = true;
    }

    match child.try_wait() {
      Ok(Some(_)) => break,
      Ok(None) => {
        if Instant::now() >= deadline {
          eprintln!("[codex-usage][tauri] pty status timeout: bin='{}'", bin);
          let _ = child.kill();
          let _ = child.wait();
          break;
        }
        thread::sleep(Duration::from_millis(120));
      }
      Err(_) => break,
    }
  }

  while let Ok(chunk) = rx.recv_timeout(Duration::from_millis(120)) {
    output.push_str(&chunk);
  }
  drop(writer);
  drop(pty_pair.master);
  let _ = reader_handle.join();

  if output.trim().is_empty() {
    eprintln!("[codex-usage][tauri] pty status empty output");
    return None;
  }

  eprintln!(
    "[codex-usage][tauri] pty output preview: {}",
    output.chars().take(1000).collect::<String>().replace('\n', "\\n")
  );
  Some(output)
}

fn read_codex_status_legacy() -> Option<String> {
  let attempts: Vec<(String, Vec<&str>)> = vec![
    ("codex".to_string(), vec!["status"]),
    ("codex".to_string(), vec!["/status"]),
  ];

  for (bin, args) in attempts {
    eprintln!("[codex-usage][tauri] legacy status attempt: bin='{}' args={:?}", bin, args);
    let output = Command::new(&bin).args(args).output();
    if let Ok(result) = output {
      if result.status.success() {
        if let Ok(stdout) = String::from_utf8(result.stdout) {
          if !stdout.trim().is_empty() {
            return Some(stdout);
          }
        }
      }
    }
  }
  None
}

#[tauri::command]
fn read_codex_status() -> Option<String> {
  eprintln!("[codex-usage][tauri] read_codex_status called");
  for bin in candidate_codex_bins() {
    if let Some(output) = run_interactive_status_with_pty(&bin) {
      let lower = output.to_lowercase();
      if lower.contains("5h limit:")
        || lower.contains("weekly limit:")
        || lower.contains("context window:")
        || lower.contains("remaining credits")
      {
        return Some(output);
      }
    }
  }

  eprintln!("[codex-usage][tauri] pty flow failed, falling back to legacy status");
  read_codex_status_legacy()
}

fn main() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![read_codex_status])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}

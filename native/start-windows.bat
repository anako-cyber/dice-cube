@echo off
cd /d "%~dp0"
where cargo >nul 2>&1
if errorlevel 1 (
  echo Rust belum terpasang. Install Rust dari https://rustup.rs, lalu restart terminal.
  pause
  exit /b 1
)
echo Building and starting DICE-CUBE V8...
echo Setelah server siap, buka http://localhost:8080 di browser.
cargo run --release --locked
pause

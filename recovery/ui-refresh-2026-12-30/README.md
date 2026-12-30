# UI refresh candidate — 30 Dec 2026

Open preview.html in a modern browser for an offline interactive preview.
No game rooms/requests are sent to production. Do not use these assets with
old backend without compatibility validation.

Changes: two-column compact Home, mobile-first layout, accessible buttons,
three-dot loading, reward receipt sequencing after old card closes, server
deadline display, preview-only mouse hover/drag, touch swipe, arrow keys and
reset across all five dice shapes. No new runtime dependencies.

References: https://github.com/emilkowalski/sonner,
https://github.com/tobiasahlin/SpinKit,
https://github.com/IanLunn/Hover,
https://github.com/matinmonshizadeh/animation-handbook.
Patterns used as guidance; no React migration.

Local QA with Playwright and Chromium: eight viewport sizes 320–1920 px;
map/profile/preset navigation, loading geometry/errors; synthetic server
reward receipt sequence, timeout label, failed decision; five dice forms,
mouse/touch/accessibility and no network mutation.

Reproduce from qa/ with installed Python Playwright and Chromium. Start
`python preview_server.py ../web 8769` in terminal 1; in terminal 2 run
`CHROMIUM_EXECUTABLE=/path/to/chromium python verify.py`. Use 8770 and
`gesture_qa.py` for pointer tests. These are local presentation tests;
backend live contract and production deploy require separate validation.

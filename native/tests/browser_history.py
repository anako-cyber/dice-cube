"""Verify chronological history starts at top, follows overflow and respects readers."""
from home_setup_navigation import setup_players
import os
from pathlib import Path
from urllib.parse import urlparse
import sys
from playwright.sync_api import sync_playwright

base = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8783"
assert urlparse(base).hostname in ("127.0.0.1", "localhost", "::1"), "Local QA only"
chrome = os.getenv("CHROMIUM_EXECUTABLE")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=chrome, headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for width, height in ((1440, 900), (820, 1000), (390, 844)):
        page = browser.new_page(viewport={"width": width, "height": height}, has_touch=width < 900)
        page.goto(base, wait_until="networkidle")
        page.wait_for_selector("#home-board .cell")
        page.locator("#mode-classic").click()
        setup_players(page).locator("#max-players").select_option("2")
        page.locator("#bots").select_option("1")
        page.locator("#create").click()
        page.locator("#start").wait_for()
        page.locator("#start").click()
        page.wait_for_selector("body.game-active")
        # Isolate only this view model; no fake player actions or production data.
        page.evaluate("""() => {
            busy=true; stopLive(); const f=$('activity-log');
            f.dataset.room='fixture-reset'; state.log=[]; renderActivityLog();
        }""")
        measure = """() => {
            const f=$('activity-log'), first=f.firstElementChild, last=f.lastElementChild;
            const r=f.getBoundingClientRect();
            return {gap:first?first.getBoundingClientRect().top-r.top:null,
              height:f.clientHeight, card:f.parentElement.clientHeight,
              top:f.scrollTop, overflow:f.scrollHeight-f.clientHeight,
              first:first?.textContent,last:last?.textContent,
              bottom:last?last.getBoundingClientRect().bottom-r.bottom:null};
        }"""
        empty = page.evaluate(measure)
        page.evaluate("()=>{state.log=['First chronological event'];renderActivityLog()}")
        small = page.evaluate(measure)
        assert small["gap"] <= 4 and small["gap"] >= -1, (width, "first event not at top", small)
        assert small["overflow"] == 0 and small["top"] == 0, small
        assert small["card"] == empty["card"], (width, empty, small)
        page.evaluate("()=>{state.log=Array.from({length:80},(_,i)=>'Event '+(i+1));renderActivityLog()}")
        full = page.evaluate(measure)
        assert full["overflow"]>0 and abs(full["top"]-full["overflow"])<=2, (width, full)
        assert full["last"]=="Event 80" and abs(full["bottom"])<=2, full
        assert full["card"]==small["card"], (width, full, small)
        page.evaluate("()=>{const f=$('activity-log');f.scrollTop=40}")
        page.wait_for_timeout(100)
        read = page.evaluate(measure)
        page.evaluate("()=>{state.log.push('Event 81');renderActivityLog()}")
        updated = page.evaluate(measure)
        assert abs(updated["top"]-read["top"])<=2, (width, "scrolled reader moved", read, updated)
        page.evaluate("()=>{const f=$('activity-log');f.scrollTop=f.scrollHeight}")
        page.wait_for_timeout(100)
        page.evaluate("()=>{state.log.push('Event 82');renderActivityLog()}")
        followed = page.evaluate(measure)
        assert abs(followed["top"]-followed["overflow"])<=2 and followed["last"]=="Event 82", (width, followed)
        icons = page.evaluate("""()=>{
            const events=['Robby roll 4','Robby: 43 → 91 (Swap)','Robby: 91 → 43 (Ular)','Robby: 30 → 89 (Tangga)','Robby: 43 → 33 (Land Mine)','Giliran Robby',...Object.keys(names).map(id=>'Robby menggunakan '+id)];
            state.log=events;renderActivityLog();
            const rows=[...$('activity-log').children];
            return {icons:rows.map(r=>r.querySelector('.history-icon')?.textContent),bold:rows.slice(0,5).every(r=>r.querySelector('.history-name')&&r.querySelector('.history-number')),raw:rows.every((r,i)=>r.dataset.eventText===events[i]),overflow:rows.some(r=>r.scrollWidth>r.clientWidth+1),latest:$('latest-log').querySelector('.history-icon')?.textContent};
        }""")
        assert icons['icons'][:6]==['🎲','🔀','🐍','🪜','💥','⏳'],icons
        assert len(icons['icons'])==22 and all(icons['icons']) and icons['bold'] and icons['raw'] and not icons['overflow'] and icons['latest'],icons
        print(f"PASS {width}px: starts at top, stable card, overflow follows, older-log reader preserved; icons for roll/movement/turn/all 16 items")
        page.close()
    browser.close()

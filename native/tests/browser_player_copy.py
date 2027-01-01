"""Player-facing guide, item descriptions, and connection status on the real UI."""
import os, re, sys
from playwright.sync_api import sync_playwright, expect
from home_setup_navigation import setup_players
base=sys.argv[1]
forbidden=re.compile(r'\b(?:Rust|WebSocket|HTTP API|Weight|charge|pending Freeze|50:50|75%|poin persentase)\b',re.I)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in (320,390,1440):
        page=browser.new_page(viewport={'width':width,'height':844},has_touch=width<900)
        errors=[]; page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(base);page.wait_for_selector('#home-board .cell')
        expect(page.locator('#server-status')).to_have_text('Server online')
        page.locator('nav button[data-tab="codex"]').click()
        expect(page.locator('#codex-grid .codex-card')).to_have_count(16)
        assert not forbidden.search(page.locator('#codex-screen').inner_text())
        descriptions=page.locator('#codex-grid .codex-card p').all_inner_texts()
        assert len(descriptions)==16 and all(15<len(t)<155 for t in descriptions)
        assert page.locator('#codex-grid .codex-card .pill').count()==0
        page.locator('nav button[data-tab="guide"]').click()
        for detail in page.locator('.guide-faq details summary').all():detail.click()
        assert not forbidden.search(page.locator('#guide-screen').inner_text())
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        page.locator('#guide-back').click()
        page.locator('#nickname').fill('Haru');page.locator('#mode-powerups').click()
        setup_players(page).locator('#max-players').select_option('2');page.locator('#bots').select_option('1')
        page.locator('#create').click()
        page.wait_for_function("()=>state?.phase==='lobby'")
        expect(page.locator('#server-status')).to_have_text('Server online')
        expect(page.locator('#server-status')).to_have_attribute('title','Status koneksi permainan')
        page.locator('#start').click();page.wait_for_function("()=>state?.phase==='pre_roll'")
        page.evaluate("""()=>{stopLive();motionPreference='reduced';syncMotionPreference();const n=structuredClone(state);n.phase='pre_roll';n.motionUntilMs=0;n.openingUntilMs=0;n.currentId=session.playerId;n.pending=null;let me=n.players.find(p=>p.id===session.playerId);me.position=32;me.locked=false;me.shield=2;me.inventory=['freeze'];n.inventoryUseProblems=[null];n.version++;applyState(n);busy=false}""")
        # Exercise each real inventory item detail with controlled snapshots.
        for item in page.evaluate('Object.keys(names)'):
            page.evaluate("""item=>{const n=structuredClone(state);n.players.find(p=>p.id===session.playerId).inventory=[item];n.inventoryUseProblems=[null];n.version++;applyState(n);openInventoryDetail(0)}""",item)
            expect(page.locator('#item-dialog')).to_be_visible()
            actual=page.locator('#item-detail-desc').inner_text()
            assert actual==page.evaluate('id=>names[id][2]',item) and not forbidden.search(actual)
            page.locator('#item-close').click()
        assert page.evaluate("historyEvent('Shield Haru: tersisa 1 charge').innerText.includes('1 perlindungan')")
        assert page.evaluate("historyEvent('Shield Haru: tersisa 1 charge').dataset.eventText.endsWith('1 charge')")
        assert not errors,errors
        print(f'PASS {width}px: 16 power-ups, FAQ, all item dialogs, status, unchanged history keys',flush=True)
        page.close()
    browser.close()

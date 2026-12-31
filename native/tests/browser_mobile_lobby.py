"""Real local host/guest lobby, bot slots, drawers, phase/resize transitions.
Tests the same UI entry paths used by Android; Chromium viewport emulation."""
from home_setup_navigation import setup_players
import os,sys,time,pathlib
from playwright.sync_api import sync_playwright
base=sys.argv[1]
assert base.startswith('http://127.0.0.1:')
def wait(p,expr,timeout=12000):
    p.wait_for_function("()=>Boolean("+expr+")",timeout=timeout,polling=25)
def visible(p,selector):
    return p.locator(selector).is_visible()
def verify_disabled_visuals(p):
    controls=p.evaluate("""()=>[...document.querySelectorAll('button:disabled:not(#dice)')].filter(el=>{const r=el.getBoundingClientRect();return r.width&&r.height&&getComputedStyle(el).visibility==='visible'}).map(el=>({id:el.id||el.className,bg:getComputedStyle(el).backgroundColor,image:getComputedStyle(el).backgroundImage,shadow:getComputedStyle(el).boxShadow}))""")
    assert controls, 'expected disabled controls'
    assert all(c['bg']=='rgb(69, 76, 87)' and c['image']=='none' and c['shadow']=='none' for c in controls),controls
def verify_pinned(p):
    dock=p.locator('.mobile-dock').bounding_box()
    assert dock and abs((dock['y']+dock['height'])-p.viewport_size['height'])<=2,dock
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    a=b.new_page(viewport={'width':390,'height':844},has_touch=True)
    g=b.new_page(viewport={'width':320,'height':640},has_touch=True)
    errors=[]
    for p,nick in [(a,'Ayu'),(g,'Bima')]:
        p.on('pageerror',lambda err:errors.append(str(err)))
        p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill(nick)
    a.locator('#mode-powerups').click();setup_players(a).locator('#max-players').select_option('6');a.locator('#bots').select_option('4');a.locator('#create').click()
    wait(a,"state?.phase==='lobby'")
    g.locator('#join-code').fill(a.evaluate('session.code'));g.locator('#join').click()
    wait(g,"state?.phase==='lobby'");wait(a,"state.players.length===6")
    for p in [a,g]:
        verify_pinned(p);verify_disabled_visuals(p)
        for sel in ['#player-panel','#history-panel','.rank-panel','#chat-panel','#inventory-panel','.turn-panel','#mobile-roll','#mobile-inventory']:
            assert not visible(p,sel),sel
        assert visible(p,'#mobile-players') and visible(p,'#mobile-chat')
        assert '6/6' in p.locator('#mobile-players').inner_text()
        # Room top + board + small lobby banner fit a short page, no stacked panels.
        assert p.evaluate('document.documentElement.scrollHeight<=innerHeight+75'),p.evaluate('document.documentElement.scrollHeight')
    assert visible(a,'#mobile-lobby-actions #start') and a.locator('#start').is_disabled()
    assert visible(g,'#mobile-lobby-actions #ready') and g.locator('#ready').is_enabled()
    folder=pathlib.Path(os.environ['QA_OUTPUT']);folder.mkdir(parents=True,exist_ok=True)
    # No room-created toast can ever overlap the fixed action dock.
    for p in [a,g]:
        if visible(p,'#toast'):
            assert p.locator('#toast').bounding_box()['y']+p.locator('#toast').bounding_box()['height']<=p.locator('.mobile-dock').bounding_box()['y']+1
        wait(p,"$('toast').classList.contains('hidden')")
    a.screenshot(path=str(folder/'Dice-Cube-lobby-mobile-host.png'))
    g.screenshot(path=str(folder/'Dice-Cube-lobby-mobile-guest.png'))
    # Players drawer reveals actual six identities, host can kick, history
    # remains reachable without adding a fourth dock button.
    a.locator('#mobile-players').click();assert visible(a,'#player-panel') and a.locator('#players .player-card').count()==6
    assert a.locator('#players .player-card button').count()==5
    assert not visible(a,'#chat-panel') and not visible(a,'#history-panel')
    assert a.locator('#mobile-players').get_attribute('aria-expanded')=='true'
    a.wait_for_timeout(300);a.screenshot(path=str(folder/'Dice-Cube-lobby-mobile-players.png'))
    a.locator('#mobile-lobby-history').click();assert visible(a,'#history-panel') and not visible(a,'#player-panel')
    assert a.locator('#activity-log').inner_text()
    a.locator('#mobile-history-back').click();assert visible(a,'#player-panel') and not visible(a,'#history-panel')
    a.locator('#mobile-chat').click();assert visible(a,'#chat-panel') and not visible(a,'#player-panel')
    g.locator('#mobile-chat').click();assert visible(g,'#chat-panel')
    g.locator('#chat-input').fill('Siap mabar');g.locator('#send-chat').click()
    wait(a,"$('chat-feed').innerText.includes('Siap mabar')")
    a.wait_for_timeout(300);a.screenshot(path=str(folder/'Dice-Cube-lobby-mobile-chat.png'))
    # Original controls move back to desktop, not duplicated; player and chat
    # sidebars return. Resizing back reuses the same actions.
    a.set_viewport_size({'width':1440,'height':900});wait(a,"$('start').parentElement.id==='lobby-banner'")
    assert visible(a,'#player-panel') and visible(a,'#chat-panel') and not visible(a,'.mobile-dock')
    a.set_viewport_size({'width':390,'height':844});wait(a,"$('start').parentElement.id==='mobile-lobby-actions'")
    assert not visible(a,'#chat-panel') and a.locator('#start').count()==1
    # Guest can ready while drawer open; host starts from dock and match UI
    # replaces the lobby actions cleanly on both devices.
    g.locator('#ready').click();wait(a,"state.players.every(x=>x.ready||x.id===state.hostId)")
    assert g.locator('#ready').is_disabled()
    wait(a,"!$('start').disabled")
    a.locator('#mobile-players').click();assert visible(a,'#player-panel')
    a.locator('#start').click();wait(a,"state.phase==='pre_roll'");wait(g,"state.phase==='pre_roll'")
    for p in [a,g]:
        assert visible(p,'#mobile-roll') and visible(p,'#mobile-inventory') and visible(p,'#mobile-chat')
        assert not visible(p,'#mobile-players') and not visible(p,'#start') and not visible(p,'#ready')
        assert p.evaluate("!['drawer-chat','drawer-inventory','drawer-players','drawer-history'].some(cls=>document.body.classList.contains(cls))")
        assert visible(p,'#player-panel')
        verify_pinned(p);verify_disabled_visuals(p)
    a.screenshot(path=str(folder/'Dice-Cube-mobile-playing-after-lobby.png'))
    assert not errors,errors
    print('PASS real host/guest six seats, fixed dock, private player/chat/history drawers, chat across clients, Ready/Start, resize and match transition; mobile 320/390 + desktop 1440',flush=True)
    b.close()

"""Readable first-visit names and authoritative room-specific duplicate suffixes."""
import os, sys, re
from playwright.sync_api import sync_playwright
base=sys.argv[1]

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    clients=[]
    for i in range(6):
        p=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,reduced_motion='reduce')
        p.goto(base)
        p.wait_for_selector('#home-board .cell')
        name=p.locator('#nickname').input_value()
        assert re.fullmatch('[A-Z][a-z]{1,8}',name),name
        assert p.locator('#home-quick-name').inner_text()==name
        p.reload();p.wait_for_selector('#home-board .cell')
        assert p.locator('#nickname').input_value()==name
        p.locator('#nickname').fill('Mochi')
        p.reload();p.wait_for_selector('#home-board .cell')
        assert p.locator('#nickname').input_value()=='Mochi'
        if i==0:
            p.locator('#home-quick-create').click()
            p.locator('#setup-tab-players').click()
            p.locator('#max-players').select_option('6')
            p.locator('#bots').select_option('0')
            p.locator('#create').click()
            p.wait_for_function("()=>state?.phase==='lobby'")
            code=p.evaluate('session.code')
        else:
            p.locator('#home-quick-join').click()
            p.locator('#join-code').fill(code)
            p.locator('#join').click()
            p.wait_for_function("()=>state?.phase==='lobby'")
        expected='Mochi' if i==0 else f'Mochi {i+1}'
        assert p.evaluate("state.players.find(x=>x.id===session.playerId).profile.nickname")==expected
        assert p.evaluate("JSON.parse(localStorage.getItem('rung-profile')).nickname")=='Mochi'
        clients.append(p)
    expected=['Mochi','Mochi 2','Mochi 3','Mochi 4','Mochi 5','Mochi 6']
    for p in clients:
        p.wait_for_function("(names)=>state?.players.map(q=>q.profile.nickname).join('|')===names.join('|')",arg=expected)
    guest=clients[-1]
    player_id=guest.evaluate('session.playerId')
    guest.reload();guest.wait_for_function("()=>state?.phase==='lobby'")
    assert guest.evaluate("state.players.find(x=>x.id===session.playerId).profile.nickname")=='Mochi 6'
    assert guest.evaluate('session.playerId')==player_id
    # Editing only the avatar must not turn a room alias into the saved home name.
    guest.locator('#edit-profile').click()
    options=guest.locator('#edit-avatar option').all()
    previous=guest.locator('#edit-avatar').input_value()
    new_avatar=next(x.get_attribute('value') or x.inner_text() for x in options if (x.get_attribute('value') or x.inner_text())!=previous)
    guest.locator('#edit-avatar').select_option(new_avatar)
    guest.locator('#profile-save').click()
    guest.wait_for_function("()=>!$('profile-dialog').open")
    assert guest.evaluate("state.players.find(x=>x.id===session.playerId).profile.nickname")=='Mochi 6'
    assert guest.evaluate("JSON.parse(localStorage.getItem('rung-profile')).nickname")=='Mochi'
    # Editing to a conflicting name gets a server-assigned unique alias.
    guest.locator('#edit-profile').click()
    guest.locator('#edit-name').fill('Mochi 2')
    guest.locator('#profile-save').click()
    guest.wait_for_function("()=>!$('profile-dialog').open")
    for p in clients:
        p.wait_for_function("(id)=>state.players.find(x=>x.id===id).profile.nickname==='Mochi 2 2'",arg=player_id)
    assert guest.evaluate("JSON.parse(localStorage.getItem('rung-profile')).nickname")=='Mochi 2'
    print('PASS readable names, reload persistence, 6 duplicate joins, all views consistent, reconnect and duplicate profile edit',flush=True)
    for p in clients:p.close()
    browser.close()

"""V16 home concept: verify visible entry points, existing forms, and responsive capture."""
import os, sys, pathlib
from playwright.sync_api import sync_playwright

base=sys.argv[1]
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width,height,label in [(320,640,'phone-small'),(390,844,'phone'),(768,1024,'tablet'),(1440,900,'desktop')]:
        page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<900, reduced_motion='reduce')
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base)
        page.wait_for_selector('#home-board .cell')
        page.locator('#nickname').fill('Ayu')
        page.evaluate("profile.avatar=config.avatars[0];profile.color='#fb7185';$('shape').value='circle';updateProfile()")
        page.evaluate('window.scrollTo(0,0)')
        page.wait_for_timeout(150)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),label
        for sel in ['#home-quick-solo','#home-quick-create','#home-quick-join','#home-quick-profile','#home-quick-dice','#home-quick-guide']:
            r=page.locator(sel).bounding_box()
            assert r and r['y']>=0 and r['y']+r['height']<=height,(label,sel,r)
        assert page.locator('#home-quick-name').inner_text()=='Ayu'
        assert page.locator('#home-cover-board .cell').count()==100
        assert page.locator('#home-cover-board [data-snake]').count()==8
        # No decorative layer may obscure the large primary button.
        assert page.locator('#home-quick-solo').evaluate("el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return el.contains(hit)}")
        if width<=740:
            art=page.locator('.home-cover-art').bounding_box()
            action=page.locator('#home-quick-solo').bounding_box()
            assert art['y']+art['height']<=action['y']+1,(label,art,action)
        page.screenshot(path=str(out/f'01-home-{label}.png'))
        page.locator('#home-quick-solo').click()
        assert page.locator('#bots').input_value()==str(int(page.locator('#max-players').input_value())-1)
        page.wait_for_timeout(150)
        assert page.locator('#home-game-setup').bounding_box()['y']>=0
        if label=='phone':
            page.locator('#home-game-setup').screenshot(path=str(out/'02-config-phone.png'))
            page.locator('#home-stage' if page.locator('#home-stage').count() else '.home-stage').screenshot(path=str(out/'03-arena-phone.png'))
        page.evaluate('window.scrollTo(0,0)')
        page.locator('#home-quick-create').click()
        assert page.locator('#bots').input_value()=='0'
        page.evaluate('window.scrollTo(0,0)')
        page.locator('#home-quick-join').click()
        assert page.locator('#join-code').evaluate('el=>document.activeElement===el')
        if label=='phone':page.locator('#home-join-panel').screenshot(path=str(out/'04-join-phone.png'))
        page.evaluate('window.scrollTo(0,0)')
        page.locator('#home-quick-profile').click()
        assert page.locator('#nickname').evaluate('el=>document.activeElement===el')
        if label=='phone':
            page.locator('#home-profile-panel details summary').click()
            page.locator('#home-profile-panel').screenshot(path=str(out/'05-profile-phone.png'))
        page.evaluate('window.scrollTo(0,0)')
        page.locator('#home-quick-dice').click()
        assert page.locator('#dice-settings-dialog').is_visible()
        if label=='phone':page.screenshot(path=str(out/'06-dice-phone.png'))
        page.locator('#dice-settings-close').click()
        page.evaluate('window.scrollTo(0,0)')
        page.locator('#home-quick-guide').click()
        assert page.locator('#guide-screen').is_visible()
        page.locator('#guide-back').click()
        assert page.locator('#home').is_visible()
        page.locator('#home-quick-solo').click()
        page.locator('#create').click()
        page.wait_for_function("()=>state?.phase==='lobby'")
        assert page.evaluate("state.players.length===4 && state.players.filter(p=>p.isBot||p.bot).length===3"),label
        assert page.locator('#home').is_hidden()
        if label=='phone':page.screenshot(path=str(out/'07-solo-lobby-phone.png'))
        assert not errors,(label,errors)
        print('PASS',label,'entry controls, profile, dice, guide, config and real solo room',flush=True)
        page.close()
    browser.close()

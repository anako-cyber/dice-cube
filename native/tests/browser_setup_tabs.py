"""Tabbed setup preview: real controls, persistence, preset, fixed CTA, join and solo."""
import os,sys,pathlib
from playwright.sync_api import sync_playwright
base=sys.argv[1]
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def show(p,key):
    p.locator('#setup-tab-'+key).click()
    assert p.locator('#setup-pane-'+key).is_visible()
    assert p.locator('#setup-tab-'+key).get_attribute('aria-selected')=='true'
    assert sum(p.locator('#setup-pane-'+k).is_visible() for k in ('arena','players','advanced'))==1

def check(p,w,h):
    r=p.locator('#create').bounding_box()
    assert r and r['y']>=0 and r['y']+r['height']<=h+1,(w,r)
    assert p.locator('#create').is_enabled()
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    # The middle panel can scroll; controls outside it cannot shift.
    before=p.locator('#create').bounding_box()
    p.locator('#setup-tab-body').evaluate('(el)=>{el.scrollTop=el.scrollHeight}')
    assert p.locator('#create').bounding_box()==before
    p.locator('#setup-tab-body').evaluate('(el)=>{el.scrollTop=0}')

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for w,h,label in [(320,640,'small'),(390,844,'phone'),(768,1024,'tablet'),(1440,900,'desktop')]:
        p=browser.new_page(viewport={'width':w,'height':h},has_touch=w<900,reduced_motion='reduce')
        errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('Ayu')
        p.evaluate('window.scrollTo(0,0)')
        p.locator('#home-quick-create').click()
        p.wait_for_timeout(150)
        for tab in ('arena','players','advanced'):
            show(p,tab);check(p,w,h)
            p.screenshot(path=str(out/f'{label}-{tab}.png'))
        show(p,'arena')
        p.locator('#home-random-details summary').click()
        assert p.locator('#random-map').is_visible()
        p.locator('#map-level').select_option('hard')
        p.wait_for_function("()=>selectedMap().difficulty==='hard'&&selectedMap().id.startsWith('random-')")
        if label=='phone':
            p.locator('#setup-tab-body').evaluate('(el)=>el.scrollTop=el.scrollHeight')
            p.wait_for_function("()=>$('toast').classList.contains('hidden')")
            p.screenshot(path=str(out/'phone-random-expanded.png'))
        p.locator('#home-random-details summary').click()
        assert not p.locator('#random-map').is_visible()
        p.locator('#mode-classic').click();p.locator('#map-preset-list button').nth(1).click()
        selected=p.locator('#map-select').input_value()
        show(p,'advanced')
        assert not p.locator('#inventory-opt').is_visible()
        p.locator('#hardcore').check()
        show(p,'players');p.locator('#max-players').select_option('3');p.locator('#bots').select_option('1');p.locator('#turn-order-select').select_option('join');p.locator('#tempo-select').select_option('fast')
        assert '3 pemain' in p.locator('#setup-summary-rules').inner_text()
        show(p,'arena');assert p.locator('#map-select').input_value()==selected
        p.locator('#mode-powerups').click()
        show(p,'advanced');p.locator('#inventory-opt').uncheck();p.locator('#bomb-opt').check();assert p.locator('#bomb-limit-label').is_visible()
        p.locator('#bomb-limit').fill('12');p.locator('#save-preset').click();assert p.locator('#preset-select option').count()==2
        show(p,'players');p.locator('#max-players').select_option('5')
        show(p,'advanced');p.locator('#preset-select').select_option('0')
        p.wait_for_function("()=>$('max-players').value==='3'&&$('bots').value==='1'")
        assert p.locator('#bomb-limit').input_value()=='12'
        # Keyboard tab navigation
        p.locator('#setup-tab-advanced').focus();p.keyboard.press('ArrowRight');assert p.locator('#setup-tab-arena').get_attribute('aria-selected')=='true'
        assert p.locator('#map-select').input_value()==selected
        check(p,w,h)
        # Create the actual configured room and join from a second screen.
        p.locator('#create').click();p.wait_for_function("()=>state?.phase==='lobby'")
        assert p.evaluate("state.players.length===2&&state.players.filter(x=>x.bot).length===1")
        assert p.evaluate("state.settings.maxPlayers===3&&state.settings.hardcore&&state.settings.bombLanding&&state.settings.bombLandingLimit===12&&!state.settings.tacticalInventory")
        g=browser.new_page(viewport={'width':390,'height':844},has_touch=True,reduced_motion='reduce')
        g.goto(base);g.wait_for_selector('#home-board .cell');g.locator('#nickname').fill('Bima')
        g.evaluate('window.scrollTo(0,0)');g.locator('#home-quick-join').click();g.locator('#join-code').fill(p.evaluate('session.code'));g.locator('#join').click();g.wait_for_function("()=>state?.phase==='lobby'")
        p.wait_for_function("()=>state.players.length===3")
        assert not errs,errs
        print('PASS',label,'all tabs + pinned CTA, keyboard, preset/state, real configured room + guest',flush=True)
        g.close();p.close()
    browser.close()

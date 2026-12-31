"""V12 real room start, six seats, shared order and opening lock, mobile & desktop.
GIFs are captured from actual Chromium pages, not fabricated states."""
from home_setup_navigation import setup_players
import os,sys,time,pathlib,base64,io
from PIL import Image
from playwright.sync_api import sync_playwright
base=sys.argv[1]; assert base.startswith('http://127.0.0.1:')
folder=pathlib.Path(os.environ['QA_OUTPUT']);folder.mkdir(exist_ok=True,parents=True)
def wait(p,expr,timeout=12000):p.wait_for_function('()=>Boolean('+expr+')',timeout=timeout,polling=25)
def open_page(browser,w,h,name):
    p=browser.new_page(viewport={'width':w,'height':h},has_touch=w<900)
    p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill(name)
    return p
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for mode,w,h in [('join',390,844),('random',320,640),('join',1440,900)]:
        a=open_page(b,w,h,'Ayu');g=open_page(b,390,844,'Bima'); errors=[]
        for p in [a,g]:p.on('pageerror',lambda e:errors.append(str(e)))
        a.locator('#mode-classic').click();setup_players(a).locator('#max-players').select_option('6');a.locator('#bots').select_option('4');a.locator('#turn-order-select').select_option(mode)
        if w==390:a.locator('#turn-order-select').scroll_into_view_if_needed();a.screenshot(path=str(folder/'Dice-Cube-v12-turn-order-settings.png'))
        a.locator('#create').click();wait(a,"state?.phase==='lobby'")
        g.locator('#join-code').fill(a.evaluate('session.code'));g.locator('#join').click();wait(g,"state?.phase==='lobby'");wait(a,"state.players.length===6")
        g.locator('#ready').click();wait(a,"!$('start').disabled")
        assert a.evaluate('state.settings.turnOrder')==mode
        # Capture the actual opening animation directly; desktop uses screenshot only.
        images=[];raw=[];cdp=None
        if w<900:
            cdp=a.context.new_cdp_session(a)
            def collect(event):
                raw.append((event['metadata'].get('timestamp',time.monotonic()),event['data']))
                cdp.send('Page.screencastFrameAck',{'sessionId':event['sessionId']})
            cdp.on('Page.screencastFrame',collect)
            cdp.send('Page.startScreencast',{'format':'jpeg','quality':86,'maxWidth':w,'maxHeight':h,'everyNthFrame':1})
        a.locator('#start').click();wait(a,"state?.phase==='pre_roll'&&openingActive()");wait(g,"state?.phase==='pre_roll'&&openingActive()")
        order=a.evaluate('state.players.map(p=>({id:p.id,name:p.profile.nickname,bot:p.bot}))');ids=[p['id'] for p in order]
        assert g.evaluate('state.players.map(p=>p.id)')==ids
        assert a.evaluate('state.currentId')==ids[0]
        if mode=='join':assert order[0]['name']=='Ayu' and order[1]['name']=='Bima' and all(x['bot'] for x in order[2:]),order
        for p in [a,g]:
            assert p.locator('#turn-opening').is_visible()
            assert p.locator('#turn-opening .opening-player').count()==6
            assert p.evaluate("[...$('turn-opening-list').children].map(x=>x.dataset.playerId)")==ids
            assert p.evaluate("[...$('players').querySelectorAll('.seat-number')].map(x=>x.title)")==['Giliran ke-'+str(i) for i in range(1,7)]
            assert p.locator('#roll').is_disabled() and p.locator('#mobile-roll').is_disabled()
            for button in ['#roll','#mobile-roll']:
                assert p.locator(button).evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(69, 76, 87)'
                assert p.locator(button).evaluate('e=>getComputedStyle(e).backgroundImage')=='none'
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        # No duplicate/restart while another snapshot is delivered.
        a.evaluate("window.testOpeningNode=$('turn-opening-list').firstElementChild")
        # At ~1.15s all cards are revealed and can be read together.
        a.wait_for_timeout(1150)
        assert a.locator('#turn-opening').is_visible()
        box=a.locator('#turn-opening').bounding_box();board=a.locator('#game-board').bounding_box()
        assert box['x']>=board['x']-5 and box['x']+box['width']<=board['x']+board['width']+5,(box,board)
        a.screenshot(path=str(folder/f'Dice-Cube-v12-{mode}-{w}.png'))
        assert a.evaluate("testOpeningNode===$('turn-opening-list').firstElementChild")
        wait(a,"!openingActive()&&!sharedMotionLocked()&&$('turn-opening').classList.contains('hidden')")
        wait(g,"!openingActive()&&!sharedMotionLocked()&&$('turn-opening').classList.contains('hidden')")
        assert not a.locator('#turn-opening').is_visible() and not g.locator('#turn-opening').is_visible()
        if cdp:
            cdp.send('Page.stopScreencast');cdp.detach()
            assert len(raw)>=6,len(raw)
        # Measure and use the first turn BEFORE encoding media.
        if mode=='join':
            wait(a,"!$('roll').disabled");assert g.locator('#roll').is_disabled();assert a.evaluate('state.deadline-Math.floor(serverNowMs()/1000)')>=28
            for button in ['#roll','#mobile-roll']:
                assert a.locator(button).is_enabled(),button
                assert a.locator(button).evaluate("e=>getComputedStyle(e).backgroundColor!=='rgb(69, 76, 87)'||getComputedStyle(e).backgroundImage!=='none'"),button
                assert g.locator(button).is_disabled() and g.locator(button).evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(69, 76, 87)'
            if w==390:
                for p in [a,g]:
                    wait(p,"$('toast').classList.contains('hidden')")
                a.screenshot(path=str(folder/'Dice-Cube-v12-roll-enabled.png'));g.screenshot(path=str(folder/'Dice-Cube-v12-roll-disabled.png'))
            (a.locator('#mobile-roll') if w<900 else a.locator('#roll')).click();wait(a,"state.rollNumber===1");wait(g,"state.rollNumber===1")
        if cdp:
            # Select compositor frames near 12fps, keeping real timing; this
            # prevents giant GIFs and does not slow the actual game clock.
            selected=[]
            for t,data in raw:
                if not selected or t-selected[-1][0]>=.075:selected.append((t,data))
            for t,data in selected:images.append(Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB').quantize(colors=96))
            durations=[max(50,min(650,round((selected[i+1][0]-selected[i][0])*1000))) for i in range(len(selected)-1)]+[400]
            images[0].save(folder/f'Dice-Cube-v12-{mode}-{w}.gif',save_all=True,append_images=images[1:],duration=durations,loop=0,optimize=False)
        assert not errors,errors
        print(f'PASS {mode} {w}px: 6 members, exact shared revealed order, controls locked through opening, no overflow, first turn usable after reveal',flush=True)
        a.close();g.close()
    b.close()

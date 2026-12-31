"""Local browser regression: instant visual roll, delayed authority, rejection & wait cue."""
from home_setup_navigation import setup_players
import os, sys, time
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8783'
assert urlparse(base).hostname in ('127.0.0.1','localhost','::1'), 'Local QA only'
chrome=os.environ.get('CHROMIUM_EXECUTABLE')

def wait(page, expression, timeout=10000):
    until=time.monotonic()+timeout/1000
    while time.monotonic()<until:
        if page.evaluate('()=>Boolean('+expression+')'):return
        page.wait_for_timeout(50)
    raise AssertionError(expression)

def show(page):
    return page.evaluate("""()=>({
      label:$('roll-help').textContent,title:$('turn-label').textContent,
      pending:!!rollAnticipation,value:$('dice').dataset.value,
      transform:getComputedStyle($('dice').querySelector('.die-cube')).transform,
      disabled:$('roll').disabled,rolls:state.rollNumber,
      aria:$('dice').getAttribute('aria-busy'),running:!!boardCache.get($('game-board'))?.running
    })""")

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    for width,kind,motion in [(1440,'button','full'),(390,'die','full'),(1024,'space','reduced')]:
        p=browser.new_page(viewport={'width':width,'height':900 if width>700 else 844},has_touch=width<700)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base,wait_until='networkidle');p.wait_for_selector('#home-board .cell')
        p.locator('#mode-classic').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1')
        p.locator('#create').click();wait(p,"session!==null&&state?.phase==='lobby'")
        p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
        # If the bot starts, let it auto-roll. This is a real local server.
        wait(p,"state.currentId===session.playerId&&!$('roll').disabled",25000)
        p.evaluate("(m)=>{motionPreference=m;syncMotionPreference()}",motion)
        p.evaluate("()=>{window.testInitialValue=$('dice').dataset.value;window.testInitialRoll=state.rollNumber}")
        prior=show(p); held=[]
        def capture(route):
            body=route.request.post_data_json
            if body and body.get('action',{}).get('type')=='roll':
                held.append(route)
            else:route.continue_()
        p.route('**/api/action/**',capture)
        def click():
            if kind=='button':p.locator('#roll').click()
            elif kind=='die':p.locator('#dice').click()
            else:p.locator('body').click(position={'x':5,'y':5});p.keyboard.press('Space')
        click()
        wait(p,"!!rollAnticipation")
        p.wait_for_timeout(80)
        pending=show(p)
        assert len(held)==1,(width,kind,len(held))
        assert pending['pending'] and pending['disabled'] and pending['aria']=='true',pending
        assert pending['rolls']==prior['rolls'] and pending['value']==prior['value'],(prior,pending)
        assert (pending['transform']!=prior['transform']) if motion=='full' else (pending['transform']==prior['transform']), ('local-only anticipation',prior,pending)
        assert p.locator('#dice').evaluate("e=>e.classList.contains('roll-awaiting')"), pending
        assert p.locator('#roll').evaluate("el=>el.classList.contains('action-pending')&&getComputedStyle(el).backgroundColor==='rgb(52, 78, 105)'"), 'distinct blue processing state'
        # All input methods share the same outstanding server action.
        p.evaluate("()=>{requestRoll();requestRoll();requestRoll()}")
        p.wait_for_timeout(100)
        assert len(held)==1
        # Actual HTTP rejection: abort the visual prelude and restore the control.
        held.pop(0).fulfill(status=409,content_type='application/json',body='{"error":"QA reject"}')
        wait(p,"!rollAnticipation&&!busy&&!$('roll').disabled")
        rejected=show(p)
        assert rejected['value']==prior['value'] and rejected['rolls']==prior['rolls'] and rejected['aria'] is None and rejected['transform']==prior['transform'],rejected
        click();wait(p,"!!rollAnticipation");p.wait_for_timeout(180)
        assert len(held)==1
        # Slow network simulation -- no fake dice result during the wait.
        p.wait_for_timeout(800);slow=show(p)
        assert slow['pending'] and 'server' in slow['label'] and slow['rolls']==prior['rolls'],slow
        assert p.locator('#roll').evaluate("e=>e.classList.contains('action-slow')")
        held.pop(0).continue_()
        wait(p,f"state.rollNumber>{prior['rolls']}",10000)
        wait(p,"!rollAnticipation&&!busy&&!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running",15000)
        final=show(p)
        assert final['rolls']>=prior['rolls']+1 and not final['pending'] and final['aria'] is None,final
        assert p.evaluate("Number($('dice').dataset.value)===([...(state.recentFrames||[])].reverse().find(f=>f.dice!=null)?.dice??state.dice)"),final
        # Read-only presentation fixture, independent of server action, tests non-owner reward explanation.
        p.evaluate("()=>{busy=true;stopLive();const other=state.players.find(x=>x.id!==session.playerId);state.phase='decision';state.pending={kind:'reward',playerId:other.id,item:null};busy=false;refreshMotionControls()}")
        # Disable background state reads for the remainder of this fixture.
        p.evaluate("()=>{polling=true;stopLive()}")
        cue=show(p)
        assert 'pilih hadiah' in cue['label'] and 'Bot' in cue['label'],cue
        if width<900:assert 'pilih hadiah' in cue['title'],cue
        assert not errors,errors
        print(f'PASS {width}px {kind} ({motion}): immediate press before server, local-only early movement, rejected action recovers, one roll, server face, reward waiting cue',flush=True)
        p.close()
    browser.close()

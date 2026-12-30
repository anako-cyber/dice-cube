"""Two real clients see a server-scheduled effect introduction before consequences."""
import os,sys,time
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8783'
assert base.startswith('http://127.0.0.1:')
def wait(p,expr,timeout=20000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(25)
    raise AssertionError(expr)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    pages=[browser.new_page(viewport={'width':w,'height':844}) for w in (1440,390)]
    a,b=pages;errors=[]
    for i,p in enumerate(pages):
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('Effects'+str(i))
        p.evaluate("()=>{motionPreference='reduced';syncMotionPreference()}")
    a.locator('#mode-powerups').click();a.locator('#max-players').select_option('2');a.locator('#tempo-select').select_option('fast');a.locator('#create').click()
    wait(a,"state?.phase==='lobby'")
    b.locator('#join-code').fill(a.evaluate('session.code'));b.locator('#join').click();wait(b,"state?.phase==='lobby'")
    b.locator('#ready').click();wait(a,"state.players.every(x=>x.ready||x.id===state.hostId)")
    a.locator('#start').click()
    for p in pages:wait(p,"state.phase==='pre_roll'&&realtime.ready")
    for _ in range(40):
        wait(a,"!sharedMotionLocked()&&['pre_roll','decision','game_over'].includes(state.phase)")
        phase=a.evaluate('state.phase')
        if phase=='decision':break
        assert phase!='game_over'
        actor=next(p for p in pages if p.evaluate('state.currentId===session.playerId'))
        wait(actor,"!$('roll').disabled")
        old=a.evaluate('state.rollNumber');actor.evaluate('requestRoll()');wait(a,f'state.rollNumber>{old}')
    else:raise AssertionError('No mystery box in bounded rolls')
    owner=next(p for p in pages if p.evaluate('state.pending?.playerId===session.playerId'))
    wait(owner,"$('reward-dialog').open")
    for p in pages:
        p.evaluate("""()=>{
          motionPreference='full';syncMotionPreference();window.effectTrace=[];
          const animate=Element.prototype.animate;
          Element.prototype.animate=function(frames,options){
            const a=animate.call(this,frames,options),kind=this.id==='motion-notice'?'notice':this.classList.contains('motion-token')?'move':null;
            if(kind){let at=Date.now();let title=kind==='notice'?this.querySelector('b')?.textContent:'';queueMicrotask(()=>window.effectTrace.push({kind,at,title,end:Date.now()+options.duration-(Number(a.currentTime)||0)}))}
            return a;
          }
        }""")
    owner.locator('#reward-actions [data-choice=use]').click()
    for p in pages:wait(p,"window.effectTrace.some(e=>e.kind==='notice')")
    for p in pages:wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running")
    traces=[p.evaluate('window.effectTrace') for p in pages];notices=[next(e for e in t if e['kind']=='notice') for t in traces]
    assert notices[0]['title']==notices[1]['title'] and abs(notices[0]['end']-notices[1]['end'])<200,traces
    for t in traces:
        first=next(e for e in t if e['kind']=='notice')
        for move in [e for e in t if e['kind']=='move']:
            assert move['at']>=first['end']-70,t
    wait(owner,"!$('reward-feedback').classList.contains('hidden')")
    assert owner.evaluate("$('motion-notice').classList.contains('hidden')&&!$('reward-dialog').open")
    assert not errors,errors
    print('PASS actual reward effect, both clients same notice/end, movement after notice if applicable, private receipt after effect:',notices,traces,flush=True)
    browser.close()

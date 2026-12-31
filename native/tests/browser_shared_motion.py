"""Two real clients, one authoritative timeline and immediate non-authoritative feedback."""
from home_setup_navigation import setup_players
import os,sys,time
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8783'
assert urlparse(base).hostname in ('127.0.0.1','localhost','::1')
chrome=os.getenv('CHROMIUM_EXECUTABLE','/usr/bin/chromium')
def wait(p,expr,timeout=10000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(30)
    raise AssertionError(expr)
def trace(p):
    return p.evaluate("()=>window.motionTrace")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    for extra_delay in (0,460):
        pages=[]; errors=[]
        for width,n in ((1440,'SyncDesk'),(390,'SyncPhone')):
            page=browser.new_page(viewport={'width':width,'height':900 if width>700 else 844},has_touch=width<700)
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(base,wait_until='networkidle');page.wait_for_selector('#home-board .cell')
            page.locator('#nickname').fill(n)
            page.evaluate("""()=>{
              motionPreference='full';syncMotionPreference();window.motionTrace=[];
              const original=Element.prototype.animate;
              Element.prototype.animate=function(frames,opts){
                const a=original.call(this,frames,opts);
                const kind=this.classList.contains('die-cube')?($('dice').classList.contains('roll-awaiting')?'anticipation':'dice'):this.classList.contains('motion-token')?'pawn':null;
                if(kind){const at=Date.now();queueMicrotask(()=>window.motionTrace.push({kind,at,duration:opts.duration,seek:Number(a.currentTime)||0,end:Date.now()+opts.duration-(Number(a.currentTime)||0)}))}
                if(kind==='pawn'&&window.chatDuringStart){window.chatDuringStart=false;queueMicrotask(()=>act({type:'chat',text:'QA during start hop'}))}
                return a;
              };
            }""")
            pages.append(page)
        a,b=pages
        a.locator('#mode-classic').click();setup_players(a).locator('#max-players').select_option('2');a.locator('#create').click()
        wait(a,"session!==null&&state.phase==='lobby'")
        code=a.evaluate('session.code')
        b.locator('#join-code').fill(code);b.locator('#join').click();wait(b,"session!==null&&state.phase==='lobby'")
        for p in pages:wait(p,"realtime.ready")
        b.locator('#ready').click();wait(a,"state.players.every(x=>x.ready||x.id===state.hostId)")
        a.locator('#start').click()
        for p in pages:wait(p,"state.phase==='pre_roll'&&realtime.ready")
        actor=next(p for p in pages if p.evaluate('state.currentId===session.playerId'))
        watcher=next(p for p in pages if p is not actor)
        watcher.evaluate('window.chatDuringStart=true')
        for p in pages:assert p.locator('#start-tokens .start-pawn').count()==2
        if extra_delay:
            watcher.evaluate("""(delay)=>{const receive=applyLiveState;applyLiveState=next=>{
              if(next.rollNumber===1)setTimeout(()=>receive(next),delay);else receive(next)
            }}""",extra_delay)
        held=[]
        def hold(route):
            js=route.request.post_data_json
            if js and js.get('action',{}).get('type')=='roll':held.append(route)
            else:route.continue_()
        actor.route('**/api/action/**',hold)
        roll='#roll' if actor.viewport_size['width']>=900 else '#mobile-roll'
        actor.locator(roll).click();wait(actor,"!!rollAnticipation")
        actor.wait_for_timeout(100)
        assert len(held)==1 and any(e['kind']=='anticipation' for e in trace(actor)) and not any(e['kind']=='dice' for e in trace(actor)) and not trace(watcher), ('local-only anticipation',trace(actor),trace(watcher))
        assert actor.evaluate("state.rollNumber===0&&$('roll').disabled&&$('dice').classList.contains('roll-awaiting')")
        assert actor.locator('#start-tokens .start-pawn').count()==2
        actor.evaluate("()=>{requestRoll();requestRoll();requestRoll()}")
        assert len(held)==1
        # Send the real REST mutation but delay its response; WSS acknowledgement should already animate actor.
        response=held[0].fetch()
        assert response.ok,(response.status,response.text())
        wait(actor,"pendingAction?.confirmed&&state.rollNumber===1")
        wait(watcher,"state.rollNumber===1")
        schedules=[p.evaluate("state.recentFrames.filter(f=>f.motion).map(f=>({seq:f.seq,motion:f.motion}))") for p in pages]
        assert schedules[0]==schedules[1] and schedules[0],schedules
        # No forged next turn before the room-wide motion deadline.
        nextp=next(p for p in pages if p.evaluate('state.currentId===session.playerId'))
        denied=nextp.evaluate("""async()=>{const r=await fetch('/api/action/'+session.code,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.token},body:JSON.stringify({actionId:crypto.randomUUID(),matchId:state.matchId,version:state.version,action:{type:'roll'}})});return r.status}""")
        assert denied==409,denied
        for p in pages:wait(p,"window.motionTrace.some(e=>e.kind==='dice')")
        observed=[next(e for e in trace(p) if e['kind']=='dice') for p in pages]
        assert observed[0]['duration']==observed[1]['duration'],observed
        assert abs(observed[0]['end']-observed[1]['end'])<180,(extra_delay,observed)
        if not extra_delay:assert abs(observed[0]['at']-observed[1]['at'])<180,observed
        else:assert next(e for e in trace(watcher) if e['kind']=='dice')['seek']>90,observed
        # The initiating browser got WSS before REST resolved, not a duplicate roll.
        actor.wait_for_timeout(800);held.pop(0).fulfill(response=response)
        for p in pages:
            wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running",15000)
            assert p.evaluate("state.rollNumber===1&&Number($('dice').dataset.value)===([...(state.recentFrames||[])].reverse().find(f=>f.dice!=null)?.dice??state.dice)")
            assert p.evaluate("$('latest-log').getBoundingClientRect().top<$('game-board').getBoundingClientRect().top")
            assert p.locator(".history-roll .history-number").count()>0
        for p in pages:
            wait(p,"state.chat.some(c=>c.text==='QA during start hop')")
            assert p.locator('#start-tokens .start-pawn').count()==1 and p.locator('#game-board.start-flight').count()==0
        pawn=[next(e for e in trace(p) if e['kind']=='pawn') for p in pages]
        assert abs(pawn[0]['end']-pawn[1]['end'])<200,pawn
        print(f'PASS two-player shared timeline delay={extra_delay}ms: dice start Δ={abs(observed[0]["at"]-observed[1]["at"])}ms, end Δ={abs(observed[0]["end"]-observed[1]["end"])}ms, pawn end Δ={abs(pawn[0]["end"]-pawn[1]["end"])}ms; early roll rejected',flush=True)
        # Non-gameplay chat has a locally queued row, then one reconciled server message.
        sender=a; chat_routes=[]
        def hold_chat(route):
            js=route.request.post_data_json
            if js and js.get('action',{}).get('type')=='chat':chat_routes.append(route)
            else:route.continue_()
        sender.unroute('**/api/action/**');sender.route('**/api/action/**',hold_chat)
        sender.locator('#chat-input').fill('QA immediate message');sender.locator('#send-chat').click()
        wait(sender,"!!document.querySelector('.chat-pending')")
        assert sender.locator('.chat-pending').inner_text().find('QA immediate message')>=0
        assert not sender.locator('#send-chat').evaluate("e=>e.classList.contains('action-slow')")
        assert not b.evaluate("state.chat.some(c=>c.text==='QA immediate message')")
        sender.wait_for_timeout(650);assert sender.locator('#send-chat').evaluate("e=>e.classList.contains('action-slow')")
        assert len(chat_routes)==1
        chat_routes.pop(0).continue_()
        for p in pages:wait(p,"state.chat.filter(c=>c.text==='QA immediate message').length===1")
        wait(sender,"!document.querySelector('.chat-pending')")
        assert sender.locator('.chat-item').filter(has_text='QA immediate message').count()==1
        assert not errors,errors
        print('PASS optimistic pending chat, delayed loader, exact confirmed message; history colored and Live Events above board',flush=True)
        for p in pages:p.close()
    browser.close()

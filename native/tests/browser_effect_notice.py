"""Two real clients see one actor-anchored in-map notice, no duplicate Use toast."""
from home_setup_navigation import setup_players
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
    a.locator('#mode-powerups').click();setup_players(a).locator('#max-players').select_option('2');a.locator('#tempo-select').select_option('fast');a.locator('#create').click()
    wait(a,"state?.phase==='lobby'")
    b.locator('#join-code').fill(a.evaluate('session.code'));b.locator('#join').click();wait(b,"state?.phase==='lobby'")
    b.locator('#ready').click();wait(a,"state.players.every(x=>x.ready||x.id===state.hostId)")
    a.locator('#start').click()
    for p in pages:wait(p,"state.phase==='pre_roll'&&realtime.ready")
    # The real reward draw is blind. Dice modifiers intentionally activate on
    # a later turn, and a mine on an invalid tile must remain a sealed saved
    # item. Neither should emit an immediate Use notice. Observe the actual
    # private ACK, validate these outcomes, and continue to an immediate item
    # instead of mistaking a correct deferred action for a UI regression.
    for p in pages:
        p.evaluate("""()=>{
          window.effectTrace=[];window.duplicateUseToast=false;window.effectReceipt=null;window.useReveals=[];
          new MutationObserver(entries=>{for(const entry of entries)for(const el of entry.addedNodes)if(el.nodeType===1&&el.matches('.reward-use-reveal,.reward-use-private'))window.useReveals.push({item:el.dataset.item,kind:el.classList.contains('reward-use-private')?'private':'flight',title:el.getAttribute('aria-label')})}).observe(document.body,{childList:true,subtree:true});
          const receipt=beginRewardReceipt;
          beginRewardReceipt=function(r,n){window.effectReceipt=structuredClone(r);return receipt(r,n)};
          new MutationObserver(()=>{if(!$('reward-feedback').classList.contains('hidden')&&$('reward-feedback').dataset.outcome==='used')window.duplicateUseToast=true}).observe($('reward-feedback'),{attributes:true,attributeFilter:['class','data-outcome']});
          const animate=Element.prototype.animate;
          Element.prototype.animate=function(frames,options){
            const a=animate.call(this,frames,options),kind=this.id==='motion-notice'?'notice':this.classList.contains('motion-token')?'move':null;
            if(kind){let at=Date.now();let title=kind==='notice'?this.querySelector('b')?.textContent:'';queueMicrotask(()=>window.effectTrace.push({kind,at,title,end:Date.now()+options.duration-(Number(a.currentTime)||0)}))}
            return a;
          }
        }""")
    immediate=False
    for _ in range(6):
        for p in pages:
            p.evaluate("()=>{motionPreference='reduced';syncMotionPreference()}")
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
        observer=next(p for p in pages if p is not owner)
        wait(owner,"$('reward-dialog').open")
        before=owner.evaluate("state.recentFrames.at(-1)?.seq||0")
        for p in pages:
            p.evaluate("()=>{motionPreference='full';syncMotionPreference();window.effectTrace=[];window.duplicateUseToast=false;window.effectReceipt=null;window.useReveals=[]}")
        owner.locator('#reward-actions [data-choice=use]').click()
        wait(owner,"window.effectReceipt!==null&&!busy")
        receipt=owner.evaluate("window.effectReceipt")
        if receipt['outcome']=='used':
            reveals=owner.evaluate("window.useReveals")
            assert all(x['item']==receipt['item'] and x['title'] for x in reveals),reveals
            assert sum(x['kind']=='flight' for x in reveals)<=1 and sum(x['kind']=='private' for x in reveals)<=1,reveals
            # A late frame may skip the private flight, but immediate items
            # must still use the unchanged shared map cue below.
            if receipt['item'] in ('double-dice','reverse-dice','heavy-dice'):
                assert any(x['kind']=='private' for x in reveals),reveals
        else:assert owner.evaluate("window.useReveals.length===0")
        assert observer.evaluate("window.useReveals.length===0")
        if receipt['outcome']=='used' and receipt['item'] not in ('double-dice','reverse-dice','heavy-dice'):
            immediate=True
            break
        # These are specific legal exceptions, not a generic retry on failure.
        if receipt['outcome']=='kept':
            assert receipt['item']=='sealed' and 'Petak tidak valid' in receipt['detail'],receipt
        else:
            assert receipt['outcome']=='used' and receipt['item'] in ('double-dice','reverse-dice','heavy-dice'),receipt
            frames=owner.evaluate("(seq)=>state.recentFrames.filter(f=>f.seq>seq).map(f=>f.text)",before)
            assert any('menyiapkan' in t and ('Double Dice' in t or 'Reverse Dice' in t or 'Heavy Dice' in t) for t in frames),frames
            assert not any(t.endswith(' menggunakan '+receipt['item']) for t in frames),frames
        for p in pages:
            wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running")
            assert not p.evaluate("window.duplicateUseToast")
        print('PASS deferred/retained reward; no premature Use notice:',receipt['item'],receipt['outcome'],flush=True)
    assert immediate,'No immediate reward effect after six legal decisions'
    for p in pages:
        wait(p,"window.effectTrace.some(e=>e.kind==='notice')")
        assert p.evaluate("""()=>{const n=$('motion-notice'),b=$('game-board'),r=n.getBoundingClientRect(),v=b.getBoundingClientRect();return n.parentElement===b.parentElement&&r.left>=v.left-1&&r.right<=v.right+1&&r.top>=v.top-1&&r.bottom<=v.bottom+1}""")
    for p in pages:wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running")
    traces=[p.evaluate('window.effectTrace') for p in pages];notices=[next(e for e in t if e['kind']=='notice') for t in traces]
    assert notices[0]['title']==notices[1]['title'] and abs(notices[0]['end']-notices[1]['end'])<200,traces
    for t in traces:
        first=next(e for e in t if e['kind']=='notice')
        for move in [e for e in t if e['kind']=='move']:
            assert move['at']>=first['end']-70,t
    assert owner.evaluate("$('motion-notice').classList.contains('hidden')&&!$('reward-dialog').open&&$('reward-feedback').classList.contains('hidden')&&!window.duplicateUseToast")
    assert observer.evaluate("$('reward-feedback').classList.contains('hidden')")
    # Reduced-motion snapshot fixture: action appears once as a static balloon.
    # An unrelated chat snapshot must not cancel it. Use cannot show a top toast.
    owner.evaluate("""()=>{
      busy=true;stopLive();motionPreference='reduced';syncMotionPreference();
      const n=structuredClone(state),me=n.players.find(x=>x.id===session.playerId),record=boardCache.get($('game-board'));
      n.phase='pre_roll';n.pending=null;n.motionUntilMs=0;n.version++;
      n.recentFrames=[...n.recentFrames,{seq:record.lastSeq+1,turn:n.turn,currentId:me.id,rollNumber:n.rollNumber,text:me.profile.nickname+' menggunakan gravity',motion:{startAtMs:serverNowMs(),durationMs:900}}].slice(-48);
      applyState(n);showRewardFeedback({outcome:'used',item:'gravity',detail:'Test'});
      const newer=structuredClone(state);newer.version++;applyState(newer);
    }""")
    assert owner.evaluate("!$('motion-notice').classList.contains('hidden')&&$('motion-notice').textContent.includes('Gravity')&&$('reward-feedback').classList.contains('hidden')")
    wait(owner,"$('motion-notice').classList.contains('hidden')")
    # Keep/Discard deliberately remain private receipts.
    owner.evaluate("showRewardFeedback({outcome:'discarded',item:'gravity',detail:'Hadiah dibuang.'})")
    assert owner.evaluate("!$('reward-feedback').classList.contains('hidden')&&$('reward-feedback').dataset.outcome==='discarded'")
    assert not errors,errors
    print('PASS actual reward effect, both clients same on-map notice/end, no duplicate Use toast, static reduced-motion notice, Discard receipt preserved:',notices,traces,flush=True)
    browser.close()

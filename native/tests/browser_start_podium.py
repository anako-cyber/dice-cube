"""Local visual fixture: a middle Hardcore pawn hops off the start podium,
remaining podium identities hop into the vacancy, and the rail survives other
snapshot updates. A returning pawn reserves its original seat until landing."""
import os,time,sys,pathlib
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8788'
assert base.startswith('http://127.0.0.1:')
def wait(p,expr,timeout=10000):
    stop=time.monotonic()+timeout/1000
    while time.monotonic()<stop:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(20)
    raise AssertionError(expr)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in (1440,390,320):
        p=browser.new_page(viewport={'width':width,'height':900},has_touch=width<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('Podium QA');p.locator('#mode-classic').click()
        p.locator('#max-players').select_option('6');p.locator('#bots').select_option('5');p.locator('#create').click()
        wait(p,"state?.phase==='lobby'")
        p.locator('#start').click();wait(p,"state.phase!=='lobby'")
        p.evaluate("""()=>{
          busy=true;stopLive();motionPreference='reduced';syncMotionPreference();
          let n=structuredClone(state);n.players.forEach((x,i)=>{x.position=0;x.locked=true;x.profile.nickname='P'+(i+1);x.winner=false;x.departed=false;x.forfeited=false});
          n.phase='pre_roll';n.motionUntilMs=0;n.pending=null;n.version++;applyState(n);
          motionPreference='full';syncMotionPreference();
          window.railBefore=[...$('start-tokens').querySelectorAll('.start-pawn')].map(x=>x.dataset.playerId);window.middle=railBefore[2];
          window.startTrace=[];const original=Element.prototype.animate;
          Element.prototype.animate=function(frames,opts){
            const r=original.call(this,frames,opts);
            if(this.classList.contains('mine-burst-ring'))window.startTrace.push({kind:'burst',at:Date.now()});
            if(this.closest('.bomb')&&this.classList.contains('board-item-symbol'))window.startTrace.push({kind:'blink',at:Date.now()});
            if(this.classList.contains('start-pawn')||this.classList.contains('motion-token'))window.startTrace.push({kind:this.classList.contains('start-pawn')?'rail':'pawn',id:this.dataset.playerId,at:Date.now(),first:frames[0]?.transform,mid:frames[1]?.transform});
            return r;
          }
          const n2=structuredClone(state),record=boardCache.get($('game-board')),actor=n2.players.find(x=>x.id===middle);actor.position=1;actor.locked=false;
          const start=serverNowMs()+300,seq=Math.max(record.lastSeq,...n2.recentFrames.map(f=>f.seq))+1;
          n2.rollNumber++;n2.dice=1;n2.version++;n2.motionUntilMs=start+1000;
          n2.recentFrames=[...n2.recentFrames,{seq,turn:n2.turn,currentId:actor.id,rollNumber:n2.rollNumber,dice:1,text:'P3 roll 1',motion:{startAtMs:start,durationMs:450}},{seq:seq+1,turn:n2.turn,currentId:actor.id,rollNumber:n2.rollNumber,dice:1,text:'P3: 0 → 1 (dice)',movement:{playerId:actor.id,from:0,to:1,source:'dice'},motion:{startAtMs:start+450,durationMs:550}}].slice(-48);
          applyState(n2)
        }""")
        assert p.locator('#start-tokens .start-pawn').count()==6,(width,'premature START removal')
        if width<=390:assert p.evaluate("$('start-tokens').scrollWidth<=$('start-tokens').clientWidth+2"),(width,'six empty podiums should fit')
        wait(p,"!!document.querySelector('#game-board .motion-token.motion-moving')")
        info=p.evaluate("""()=>{
          const layer=$('game-board').querySelector('.motion-token-layer').getBoundingClientRect(),entries=[...$('start-tokens').querySelectorAll('.start-pawn')].map(x=>x.dataset.playerId);
          const pawn=startTrace.find(x=>x.kind==='pawn'),moved=startTrace.filter(x=>x.kind==='rail');
          return{entries,expected:railBefore.filter(x=>x!==middle),head:railBefore[0],pawn,moved,flight:$('game-board').classList.contains('start-flight'),h:layer.height}
        }""")
        assert info['entries']==info['expected'] and info['head'] in info['entries'] and info['flight'],(width,info)
        # First keyframe is below the board (actual podium coordinate).
        import re
        y=float(re.search(r'translate3d\([^,]+,([-\d.]+)px',info['pawn']['first'])[1])
        assert y>info['h'],(width,y,info['h'])
        assert info['moved'] and all(x['id'] in info['entries'] and '-4px' in x['mid'] for x in info['moved']),info
        # An unrelated snapshot update mid-flight must preserve the rail nodes.
        same=p.evaluate("""()=>{
          const old=[...$('start-tokens').querySelectorAll('.start-pawn')],n=structuredClone(state);
          n.version++;n.chat=[...n.chat,{id:999,sender:'QA',avatar:'🐸',kind:'text',text:'during hop',time:0}];applyState(n);
          return old.every((el,i)=>el===$('start-tokens').querySelectorAll('.start-pawn')[i])
        }""")
        assert same,(width,'chat rebuilt podium queue')
        wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running")
        assert p.locator('#start-tokens .start-pawn').count()==5
        assert p.locator('#game-board.start-flight').count()==0
        assert p.evaluate("document.querySelector('#game-board .motion-token[data-player-id=\"'+middle+'\"]').dataset.position==='1'")
        # A mine at tile 1 announces/blinks, bursts, then sends the pawn
        # to its own podium. The trap remains visible until motion ends.
        p.evaluate("""()=>{
          const prior=structuredClone(state);prior.bombs={1:{armed:true,remainingHits:1,ownerId:'other'}};prior.version++;applyState(prior);
          const n=structuredClone(state),record=boardCache.get($('game-board')),actor=n.players.find(x=>x.id===middle),start=serverNowMs()+200;
          actor.position=0;delete n.bombs[1];n.version++;n.motionUntilMs=start+1550;
          n.recentFrames=[...n.recentFrames,{seq:record.lastSeq+1,turn:n.turn,currentId:actor.id,rollNumber:n.rollNumber,text:'Land Mine meledak di petak 1',motion:{startAtMs:start,durationMs:900}},{seq:record.lastSeq+2,turn:n.turn,currentId:actor.id,rollNumber:n.rollNumber,text:'P3: 1 → 0 (Land Mine)',movement:{playerId:actor.id,from:1,to:0,source:'Land Mine'},motion:{startAtMs:start+900,durationMs:650}}].slice(-48);
          applyState(n)
        }""")
        wait(p,"startTrace.some(x=>x.kind==='blink')")
        assert p.locator('#game-board .cell[data-pos="1"] .bomb').count()==1
        assert p.locator('#start-tokens .start-flight-placeholder').count()==0
        wait(p,"startTrace.some(x=>x.kind==='burst')")
        assert p.locator('#start-tokens .start-flight-placeholder').count()==1
        assert p.locator('#start-tokens .start-pawn').count()==6
        trace=p.evaluate("startTrace.filter(x=>['blink','burst'].includes(x.kind))")
        assert trace[1]['at']-trace[0]['at']>=825,trace
        wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running")
        assert p.locator('#start-tokens .start-flight-placeholder').count()==0
        assert p.locator('#start-tokens .start-pawn').count()==6
        assert p.locator('#game-board .mine-burst').count()==0
        wait(p,"!document.querySelector('#game-board .board-item.visual-fading')")
        assert p.locator('#game-board .cell[data-pos="1"] .bomb').count()==0
        assert p.evaluate("Array.from($('start-tokens').querySelectorAll('.start-pawn')).map(x=>x.dataset.playerId).join(',')===railBefore.join(',')")
        if width in (1440,390):
            folder=pathlib.Path(os.environ.get('QA_OUTPUT','/tmp'));folder.mkdir(exist_ok=True,parents=True)
            p.locator('#start-tokens').screenshot(path=str(folder/f'podium-{width}.png'))
        assert not errors,errors
        print(f'PASS {width}px: middle locked queue, from real podium coordinate, neighboring hop, mid-flight chat preserved DOM, mine blink→burst→bounce and return-to-zero podium restored',flush=True)
        p.close()
    browser.close()

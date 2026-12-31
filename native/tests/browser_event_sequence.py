"""Local browser fixtures for synchronized Live Events, first-hop trap arming,
fade-out status/tiles, attached labels, and single-file start podiums.
Uses real local game UI and isolated public snapshot fixtures, no test endpoint.
"""
from home_setup_navigation import setup_players
import os,sys,time,pathlib
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8783'
assert base.startswith('http://127.0.0.1:')
def wait(p,expr,timeout=12000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(25)
    raise AssertionError(expr)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in (1440,390,320):
        p=browser.new_page(viewport={'width':width,'height':900 if width>=900 else 844},has_touch=width<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('QA sequence');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('6');p.locator('#bots').select_option('5');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
        p.evaluate("""()=>{
          busy=true;stopLive();motionPreference='reduced';syncMotionPreference();const n=structuredClone(state);
          n.players.forEach((x,i)=>Object.assign(x,{position:10+i*2,locked:false,winner:false,departed:false,forfeited:false,shield:i===0?1:0,trapShield:0,freeze:0,extra:0,extraNext:0}));
          window.actor=n.players[0].id;window.foot=Number(Object.keys(n.map.ladders)[0]);window.ladderTop=n.map.ladders[foot];n.players[0].position=foot+10;
          n.bombs={};n.freezeTraps={};n.boxes=[];n.motionUntilMs=0;n.version++;applyState(n);motionPreference='full';syncMotionPreference();
          window.inject=(movements,items=null)=>{const next=structuredClone(state),record=boardCache.get($('game-board'));let at=serverNowMs()+320,seq=record.lastSeq+1;const frames=[];
            for(const [from,to,source,duration,boardItems] of movements){const text='QA: '+from+' → '+to+' ('+source+')';frames.push({seq:seq++,turn:next.turn,currentId:actor,rollNumber:next.rollNumber,text,movement:{playerId:actor,from,to,source},motion:{startAtMs:at,durationMs:duration},...(boardItems?{boardItems}:{})});at+=duration;next.players.find(x=>x.id===actor).position=to}
            if(items)Object.assign(next,items);next.motionUntilMs=at;next.recentFrames=[...next.recentFrames,...frames].slice(-48);next.log=[...next.log,...frames.map(x=>x.text)].slice(-75);next.version+=frames.length+1;applyState(next)};
          inject([[foot+10,foot,'Gravity',720],[foot,ladderTop,'Tangga',850]]);
        }""")
        # Authoritative state already points at the ladder top, but Live Events cannot jump there.
        wait(p,"document.querySelector('.motion-token[data-motion-source=Gravity]')")
        assert 'Gravity' in p.locator('#latest-log .latest-highlight').inner_text()
        assert 'Tangga' not in p.locator('#latest-log .latest-highlight').inner_text()
        wait(p,"document.querySelector('.motion-token[data-motion-source=Tangga]')")
        assert 'Tangga' in p.locator('#latest-log .latest-highlight').inner_text()
        assert p.evaluate("boardCache.get($('game-board')).visual.get(actor)===foot")
        wait(p,"!boardCache.get($('game-board')).running&&!sharedMotionLocked()")
        # Arm both trap kinds at first landing, not when snapshot arrives.
        p.evaluate("""()=>{motionPreference='reduced';syncMotionPreference();let n=structuredClone(state);n.players.find(x=>x.id===actor).position=30;n.bombs={30:{ownerId:actor,armed:false,remainingHits:2}};n.freezeTraps={30:{ownerId:actor,armed:false,remainingHits:1}};n.boxes=[];n.motionUntilMs=0;n.version++;applyState(n);motionPreference='full';syncMotionPreference();let items={boxes:[],bombs:{30:{ownerId:actor,armed:true,remainingHits:2}},freezeTraps:{30:{ownerId:actor,armed:true,remainingHits:1}}};inject([[30,33,'dice',1500,items]],items)}""")
        loc=p.locator('#game-board .cell[data-pos="30"] .bomb')
        assert loc.get_attribute('data-armed')=='false' and loc.locator('.trap-arm-lock').count()==0
        wait(p,"document.querySelector('.motion-token[data-motion-source=dice]')")
        assert loc.get_attribute('data-armed')=='false'
        wait(p,"Array.from(document.querySelectorAll('.bomb[data-armed=true]')).some(x=>x.closest('.cell').dataset.pos==='30')")
        assert p.evaluate("boardCache.get($('game-board')).running")
        assert p.locator('#game-board .cell[data-pos="30"] .freeze').get_attribute('data-armed')=='true'
        wait(p,"!boardCache.get($('game-board')).running&&!sharedMotionLocked()")
        p.evaluate("""()=>{const n=structuredClone(state);n.bombs={};n.freezeTraps={};n.players.find(x=>x.id===actor).shield=0;n.version++;applyState(n)}""")
        assert loc.count()==1 and 'visual-fading' in loc.get_attribute('class')
        assert p.locator('.motion-token [data-effect="shield"].visual-fading').count()==1
        wait(p,"!document.querySelector('#game-board .board-item.visual-fading')&&!document.querySelector('#game-board .pawn-effect-badge.visual-fading')")
        assert loc.count()==0
        # Permanent fixed podium and strictly non-overlapping queue animations.
        p.evaluate("""()=>{motionPreference='reduced';syncMotionPreference();let n=structuredClone(state);n.players.forEach(x=>x.position=0);n.motionUntilMs=0;n.version++;applyState(n);motionPreference='full';syncMotionPreference();window.fixed=$('start-tokens').querySelector('.start-podium-fixed');window.railMoves=[];const orig=Element.prototype.animate;Element.prototype.animate=function(frames,opts){if(this.classList.contains('start-pawn'))railMoves.push({id:this.dataset.playerId,delay:opts.delay,duration:opts.duration});return orig.call(this,frames,opts)};window.actor=n.players[0].id;inject([[0,3,'dice',1800]])}""")
        wait(p,"railMoves.length>=4")
        seq=p.evaluate('railMoves')
        assert all(b['delay']>=a['delay']+a['duration'] for a,b in zip(seq,seq[1:])),seq
        assert p.evaluate("fixed===$('start-tokens').querySelector('.start-podium-fixed')")
        wait(p,"!boardCache.get($('game-board')).running&&!sharedMotionLocked()")
        assert p.locator('.pawn-tether').count()==0
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        assert not errors,errors
        print(f'PASS {width}px: Gravity then ladder event, first-hop trap activation, trap/shield fade, fixed start podium and staggered queue ({len(seq)} moves)',flush=True)
        p.close()
    browser.close()

"""Local UI fixture: a stationary overshoot arms both map traps after the die settles."""
from home_setup_navigation import setup_players
import os, sys, pathlib, time
from playwright.sync_api import sync_playwright
base=sys.argv[1]
assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT'])
out.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=12000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(25)
    raise AssertionError(expr)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for w,h in ((320,640),(390,844),(1440,900)):
        p=b.new_page(viewport={'width':w,'height':h},has_touch=w<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('Overshoot QA')
        p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#turn-order-select').select_option('join')
        p.locator('#create').click();wait(p,"state?.phase==='lobby'")
        p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
        p.evaluate("""()=>{
          busy=true;stopLive();motionPreference='reduced';syncMotionPreference();
          const n=structuredClone(state);
          const actor=n.players.find(x=>x.id===session.playerId);
          actor.position=99;actor.locked=false;actor.freeze=0;actor.trapShield=0;
          n.players.find(x=>x.id!==actor.id).position=95;
          n.boxes=[];n.bombs={99:{ownerId:actor.id,armed:false,remainingHits:1,initialHits:1}};
          n.freezeTraps={99:{ownerId:actor.id,armed:false,remainingHits:1,initialHits:1}};
          n.motionUntilMs=0;n.openingUntilMs=0;n.version++;applyState(n);
          motionPreference='full';syncMotionPreference();
          window.actor=actor.id;
          window.overshoot=(d,first)=>{const next=structuredClone(state),r=boardCache.get($('game-board')),at=serverNowMs()+400,seq=r.lastSeq+1;
            const count=next.rollNumber+1;
            const unarmed={boxes:[],bombs:structuredClone(next.bombs),freezeTraps:structuredClone(next.freezeTraps)};
            const armed=structuredClone(unarmed);armed.bombs[99].armed=true;armed.freezeTraps[99].armed=true;
            const roll={seq,turn:next.turn,currentId:actor.id,rollNumber:count,dice:d,text:actor.profile.nickname+' roll '+d,motion:{startAtMs:at,durationMs:900,settleMs:0}};
            // The server contract: boardItems changes on the overshoot resolution
            // frame, not on the preceding dice frame. No Movement is emitted.
            const resolve={seq:seq+1,turn:next.turn,currentId:actor.id,rollNumber:count,dice:d,text:'Overshoot: posisi tidak berubah',...(first?{boardItems:armed}:{})};
            Object.assign(next,armed,{rollNumber:count,dice:d,motionUntilMs:at+900,version:next.version+2});
            next.recentFrames=[...next.recentFrames,roll,resolve].slice(-48);
            next.log=[...next.log,roll.text,resolve.text].slice(-75);
            applyState(next);
          };
        }""")
        bomb=p.locator('#game-board .cell[data-pos="99"] .bomb')
        ice=p.locator('#game-board .cell[data-pos="99"] .freeze')
        assert all(x.get_attribute('data-armed')=='false' for x in (bomb,ice))
        p.screenshot(path=str(out/f'{w}-before.png'))
        p.evaluate('overshoot(2,true)')
        assert all(x.get_attribute('data-armed')=='false' for x in (bomb,ice))
        wait(p,"boardCache.get($('game-board')).running")
        assert all(x.get_attribute('data-armed')=='false' for x in (bomb,ice))
        wait(p,"!boardCache.get($('game-board')).running")
        assert all(x.get_attribute('data-armed')=='true' and x.locator('.trap-hit-count').inner_text()=='1' for x in (bomb,ice))
        assert p.evaluate("boardCache.get($('game-board')).visual.get(actor)===99")
        p.screenshot(path=str(out/f'{w}-after.png'))
        # Additional overshoots remain stationary and never consume the active trap.
        p.evaluate('overshoot(6,false)')
        wait(p,"!boardCache.get($('game-board')).running")
        assert all(x.get_attribute('data-armed')=='true' and x.locator('.trap-hit-count').inner_text()=='1' for x in (bomb,ice))
        assert p.evaluate("boardCache.get($('game-board')).visual.get(actor)===99")
        assert not errors,errors
        print('PASS',w,'overshoot resolves both traps, no pawn move, counters preserved',flush=True)
        p.close()
    b.close()

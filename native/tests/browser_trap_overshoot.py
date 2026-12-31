"""Local UI fixtures: first stationary roll arms a trap; second triggers its visual."""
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
          busy=true;stopLive();
          window.setupTrap=({tile,kind})=>{
            motionPreference='reduced';syncMotionPreference();
            const n=structuredClone(state),actor=n.players.find(x=>x.id===session.playerId);
            actor.position=tile;actor.locked=false;actor.freeze=0;actor.trapShield=0;
            n.players.find(x=>x.id!==actor.id).position=94;
            const trap={ownerId:actor.id,armed:false,remainingHits:1,initialHits:1};
            n.boxes=[];n.bombs=kind==='bomb'?{[tile]:trap}:{};
            n.freezeTraps=kind==='freeze'?{[tile]:trap}:{};
            n.motionUntilMs=0;n.openingUntilMs=0;n.version++;applyState(n);
            motionPreference='full';syncMotionPreference();window.actor=actor.id;
          };
          window.overshoot=({tile,kind,first})=>{const next=structuredClone(state),r=boardCache.get($('game-board')),at=serverNowMs()+400,seq=r.lastSeq+1;
            const d=6,count=next.rollNumber+1,a=next.players.find(x=>x.id===actor);
            const armed={boxes:[],bombs:structuredClone(next.bombs),freezeTraps:structuredClone(next.freezeTraps)};
            const field=kind==='bomb'?'bombs':'freezeTraps';armed[field][tile].armed=true;
            const roll={seq,turn:next.turn,currentId:actor,rollNumber:count,dice:d,text:a.profile.nickname+' roll '+d,motion:{startAtMs:at,durationMs:900,settleMs:0}};
            const resolve={seq:seq+1,turn:next.turn,currentId:actor,rollNumber:count,dice:d,text:'Overshoot: posisi tidak berubah',...(first?{boardItems:armed}:{})};
            const frames=[roll,resolve];
            let finalItems=armed,end=at+900;
            if(!first){
              finalItems=structuredClone(armed);delete finalItems[field][tile];
              const fx={seq:seq+2,turn:next.turn,currentId:actor,rollNumber:count,dice:d,
                effectCue:{item:kind==='bomb'?'land-mine':'freeze',playerId:actor,position:tile,origin:'trap'},
                text:kind==='bomb'?'Land Mine meledak di petak '+tile:'Freeze Trap aktif',
                boardItems:finalItems,motion:{startAtMs:end,durationMs:kind==='bomb'?0:750,settleMs:0}};
              if(kind==='freeze'){a.freeze=1;fx.effectState={players:structuredClone(next.players),friendlyFire:next.friendlyFire};end+=750}
              frames.push(fx);
              if(kind==='bomb'){frames.push({seq:seq+3,turn:next.turn,currentId:actor,rollNumber:count,dice:d,text:a.profile.nickname+': '+tile+' → '+(tile-10)+' (Land Mine)',movement:{playerId:actor,from:tile,to:tile-10,source:'Land Mine'},motion:{startAtMs:end,durationMs:820,settleMs:340}});a.position=tile-10;end+=1160}
            }
            Object.assign(next,finalItems,{rollNumber:count,dice:d,motionUntilMs:end,version:next.version+frames.length});
            next.recentFrames=[...next.recentFrames,...frames].slice(-48);
            next.log=[...next.log,...frames.map(x=>x.text)].slice(-75);
            applyState(next);
          };
        }""")
        for tile,kind in ((99,'bomb'),(97,'freeze')):
            p.evaluate('setupTrap',{'tile':tile,'kind':kind})
            trap=p.locator(f'#game-board .cell[data-pos="{tile}"] .{kind}')
            assert trap.get_attribute('data-armed')=='false'
            p.screenshot(path=str(out/f'{w}-{kind}-before.png'))
            p.evaluate('overshoot',{'tile':tile,'kind':kind,'first':True})
            assert trap.get_attribute('data-armed')=='false'
            wait(p,"boardCache.get($('game-board')).running")
            assert trap.get_attribute('data-armed')=='false'
            wait(p,"!boardCache.get($('game-board')).running")
            assert trap.get_attribute('data-armed')=='true' and trap.locator('.trap-hit-count').inner_text()=='1'
            assert p.evaluate('tile=>boardCache.get($("game-board")).visual.get(actor)===tile',tile)
            p.screenshot(path=str(out/f'{w}-{kind}-armed.png'))
            # Second roll stops in place, then the trap consumes and acts.
            p.evaluate('overshoot',{'tile':tile,'kind':kind,'first':False})
            if kind=='bomb':
                wait(p,"!!document.querySelector('.mine-burst')")
                p.locator('.motion-token[data-motion-source="Land Mine"]').wait_for(state='visible')
            else:
                p.locator('.pawn-effect-badge[data-effect="freeze"]').wait_for(state='visible')
            wait(p,"!boardCache.get($('game-board')).running")
            trap.wait_for(state='detached')
            expected=tile-10 if kind=='bomb' else tile
            assert p.evaluate('pos=>boardCache.get($("game-board")).visual.get(actor)===pos',expected)
            p.screenshot(path=str(out/f'{w}-{kind}-triggered.png'))
            print('PASS',w,kind,tile,'first stationary roll arms, second triggers',flush=True)
        assert not errors,errors
        p.close()
    b.close()

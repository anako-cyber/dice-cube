"""Hardcore queue timeline: failed first actor stays locked, cycles, next unlocks."""
from home_setup_navigation import setup_players
import os, pathlib, sys, time
from playwright.sync_api import sync_playwright
base=sys.argv[1]
assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=12000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(20)
    raise AssertionError(expr)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for w,h,nplayers in [(320,640,2),(390,844,6),(1440,900,6)]:
        p=b.new_page(viewport={'width':w,'height':h},has_touch=w<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('Hardcore QA')
        p.locator('#mode-classic').click();setup_players(p).locator('#max-players').select_option(str(nplayers));p.locator('#bots').select_option(str(nplayers-1));p.locator('#turn-order-select').select_option('join')
        p.locator('#setup-tab-advanced').click();p.locator('#hardcore').check();p.locator('#create').click()
        wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
        p.evaluate("""()=>{
          busy=true;stopLive();motionPreference='reduced';syncMotionPreference();
          let n=structuredClone(state);
          n.players.forEach((x,i)=>{x.position=0;x.locked=true;x.profile.nickname='P'+(i+1);x.winner=false;x.departed=false;x.forfeited=false});
          n.phase='pre_roll';n.currentId=n.players[0].id;n.openingUntilMs=0;n.motionUntilMs=0;n.pending=null;n.version++;applyState(n);
          motionPreference='full';syncMotionPreference();
          window.order=n.players.map(x=>x.id);window.fixed=$('start-tokens').querySelector('.start-podium-fixed');
          window.trace=[];const original=Element.prototype.animate;
          Element.prototype.animate=function(frames,opts){
            if(this.classList.contains('start-pawn'))trace.push({id:this.dataset.playerId,rotation:this.classList.contains('rail-rotating'),delay:opts.delay||0,duration:opts.duration,keys:frames.map(f=>f.transform)});
            return original.call(this,frames,opts);
          };
          window.railOrder=()=>[...$('start-tokens').querySelectorAll('.start-pawn')].map(x=>x.dataset.playerId);
          window.railLocked=id=>!!$('start-tokens').querySelector('.start-pawn[data-player-id="'+id+'"].hardcore-locked');
          window.fail=()=>{
            let next=structuredClone(state),r=boardCache.get($('game-board')),seq=r.lastSeq+1,at=serverNowMs()+350,count=next.rollNumber+1;
            const actor=next.players[0],target=next.players[1],t=next.turn;
            const fx={players:structuredClone(next.players),friendlyFire:next.friendlyFire};
            const duration=70+2*220+(next.players.length-1)*(250+90);
            const frames=[
             {seq,turn:t,currentId:actor.id,rollNumber:count,dice:3,text:actor.profile.nickname+' roll 3',motion:{startAtMs:at,durationMs:650,settleMs:0},effectState:fx},
             {seq:seq+1,turn:t,currentId:actor.id,rollNumber:count,dice:3,text:'Hardcore: perlu angka 1',effectState:fx},
             {seq:seq+2,turn:t+1,currentId:target.id,rollNumber:count,dice:null,text:'Giliran '+target.profile.nickname,motion:{startAtMs:at+650,durationMs:duration,settleMs:0},effectState:fx}
            ];
            next.currentId=target.id;next.turn=t+1;next.rollNumber=count;next.dice=null;next.motionUntilMs=at+650+duration;
            next.recentFrames=[...next.recentFrames,...frames].slice(-48);next.log=[...next.log,...frames.map(f=>f.text)].slice(-75);next.version+=4;applyState(next)
          };
          window.pass=()=>{
            let next=structuredClone(state),r=boardCache.get($('game-board')),seq=r.lastSeq+1,at=serverNowMs()+350,count=next.rollNumber+1;
            const actor=next.players[1],target=next.players[2]||next.players[0],t=next.turn;
            const before={players:structuredClone(next.players),friendlyFire:next.friendlyFire};
            actor.locked=false;actor.position=1;
            const after={players:structuredClone(next.players),friendlyFire:next.friendlyFire};
            const duration=270,settle=70+(next.players.length-1)*340;
            const frames=[
             {seq,turn:t,currentId:actor.id,rollNumber:count,dice:1,text:actor.profile.nickname+' roll 1',motion:{startAtMs:at,durationMs:650,settleMs:0},effectState:before},
             {seq:seq+1,turn:t,currentId:actor.id,rollNumber:count,dice:1,text:actor.profile.nickname+' membuka Hardcore Lock',effectState:after},
             {seq:seq+2,turn:t,currentId:actor.id,rollNumber:count,dice:1,text:actor.profile.nickname+': 0 → 1 (dice)',motion:{startAtMs:at+650,durationMs:duration,settleMs:settle},movement:{playerId:actor.id,from:0,to:1,source:'dice'},effectState:after},
             {seq:seq+3,turn:t+1,currentId:target.id,rollNumber:count,dice:null,text:'Giliran '+target.profile.nickname,effectState:after}
            ];
            next.currentId=target.id;next.turn=t+1;next.rollNumber=count;next.dice=null;next.motionUntilMs=at+650+duration+settle;
            next.recentFrames=[...next.recentFrames,...frames].slice(-48);next.log=[...next.log,...frames.map(f=>f.text)].slice(-75);next.version+=5;applyState(next)
          };
        }""")
        assert p.evaluate("railOrder().join()===order.join()&&order.every(railLocked)")
        p.locator('#start-tokens').screenshot(path=str(out/f'{w}-before.png'))
        p.evaluate('fail()')
        # Future server actor isn't allowed to jump the visual queue before die settles.
        assert p.evaluate("railOrder().join()===order.join()&&order.every(railLocked)")
        wait(p,"trace.some(x=>x.rotation)")
        assert p.evaluate("railOrder().join()===[...order.slice(1),order[0]].join()")
        assert p.evaluate("railLocked(order[0])&&railLocked(order[1])")
        waits=p.evaluate("trace.filter(x=>!x.rotation)")
        assert len(waits)==nplayers-1,waits
        assert all(b['delay']>=a['delay']+a['duration']+80 for a,b in zip(waits,waits[1:])),waits
        assert waits[0]['delay']>=240,waits
        wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board')).running")
        assert p.evaluate("railOrder().join()===[...order.slice(1),order[0]].join()&&order.every(railLocked)")
        assert p.evaluate("fixed===$('start-tokens').querySelector('.start-podium-fixed')")
        p.locator('#start-tokens').screenshot(path=str(out/f'{w}-after-failed.png'))
        p.evaluate('pass()')
        assert p.evaluate("railLocked(order[1])")
        wait(p,"document.querySelector('#game-board .motion-token.motion-moving')")
        assert p.evaluate("!document.querySelector('#game-board .motion-token[data-player-id=\"'+order[1]+'\"]').classList.contains('hardcore-locked')")
        wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board')).running")
        assert p.evaluate("railOrder().join()===[...order.slice(2),order[0]].join()&&railLocked(order[0])")
        assert p.evaluate("boardCache.get($('game-board')).visual.get(order[1])===1&&fixed===$('start-tokens').querySelector('.start-podium-fixed')")
        p.locator('#start-tokens').screenshot(path=str(out/f'{w}-after-pass.png'))
        assert not errors,errors
        print('PASS',w,nplayers,'first failed stays locked in rear, sequential queue, second unlocks and lands on 1',flush=True)
        p.close()
    b.close()

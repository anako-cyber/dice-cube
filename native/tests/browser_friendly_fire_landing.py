"""Native UI timing: global and pawn FF counters update at initial dice contact.
The same published frontend is used by Edge. Test public frames on loopback.
"""
import os, sys, time, pathlib
from playwright.sync_api import sync_playwright
from home_setup_navigation import setup_players
base=sys.argv[1];assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=12000):
    p.wait_for_function('()=>Boolean('+expr+')',timeout=timeout,polling=16)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in (320,390,1440):
        p=b.new_page(viewport={'width':width,'height':900},has_touch=width<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#turn-order-select').select_option('join');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
        p.evaluate('''()=>{busy=true;stopLive();window.actor=state.players[0].id;window.victim=state.players[1].id;
          window.fixture=(stationary,charges)=>{motionPreference='reduced';syncMotionPreference();const n=structuredClone(state);n.players.forEach((x,i)=>Object.assign(x,{position:i===0?(stationary?99:20):(stationary?94:22),locked:false,freeze:0,extra:0,extraNext:0,extraReady:false,shield:0,trapShield:0,breakLadder:0}));Object.assign(n,{openingUntilMs:0,motionUntilMs:0,phase:'pre_roll',pending:null,friendlyFire:charges,boxes:[],bombs:{},freezeTraps:{}});n.version++;applyState(n);motionPreference='full';syncMotionPreference();};
          window.rollFixture=(stationary,charges)=>{const n=structuredClone(state),r=boardCache.get($('game-board')),at=serverNowMs()+300,roll=n.rollNumber+1;let seq=r.lastSeq+1,t=at;const start=stationary?99:20,landing=stationary?99:22;
            const effects=()=>({friendlyFire:n.friendlyFire,players:structuredClone(n.players)}),frames=[],add=(text,duration=0,settle=0,other={})=>{frames.push({seq:seq++,turn:n.turn,currentId:actor,rollNumber:roll,dice:2,text,effectState:effects(),motion:duration||settle?{startAtMs:t,durationMs:duration,settleMs:settle}:null,...other});t+=duration+settle;};
            add('Ayu roll 2',700);n.friendlyFire=charges-1;
            if(stationary){add('Overshoot: posisi tidak berubah');t+=180;add('Land Mine meledak di petak 99',0,0,{motion:{startAtMs:t,durationMs:0,settleMs:0},effectCue:{playerId:actor,item:'land-mine',position:99,origin:'trap'}});n.players[0].position=89;add('Ayu: 99 → 89 (Land Mine)',800,340,{movement:{playerId:actor,from:99,to:89,source:'Land Mine'}});}
            else {n.players[0].position=22;add('Ayu: 20 → 22 (dice)',800,180,{movement:{playerId:actor,from:20,to:22,source:'dice'}});add('Friendly Fire aktif pada Bima',0,0,{motion:{startAtMs:t,durationMs:0,settleMs:0},effectCue:{playerId:victim,item:'friendly-fire',position:22,origin:'collision'}});n.players[1].position=0;add('Bima: 22 → 0 (Friendly Fire)',800,340,{movement:{playerId:victim,from:22,to:0,source:'Friendly Fire'}});n.players[0].position=12;add('Ayu: 22 → 12 (Ular)',700,340,{movement:{playerId:actor,from:22,to:12,source:'Ular'}});}
            add('Friendly Fire: '+n.friendlyFire+' roll tersisa');n.motionUntilMs=t;n.rollNumber=roll;n.dice=2;n.recentFrames=[...n.recentFrames,...frames].slice(-48);n.log=[...n.log,...frames.map(f=>f.text)].slice(-75);n.version+=frames.length+1;applyState(n);};
          window.ffCount=()=>$('ff').dataset.rolls;window.actorCount=()=>boardCache.get($('game-board')).tokens.get(actor).el.querySelector('[data-effect=friendly-fire]:not(.visual-fading)')?.dataset.remaining;
        }''')
        for stationary,charges in ((False,5),(True,3),(False,1)):
            p.evaluate('([s,c])=>{fixture(s,c);rollFixture(s,c)}',[stationary,charges]);wait(p,"$('dice').classList.contains('dice-tumbling')");assert p.evaluate('ffCount()')==str(charges)
            if not stationary:
                wait(p,"!!document.querySelector('.motion-token[data-motion-source=dice]')");assert p.evaluate('ffCount()')==str(charges);assert p.evaluate('actorCount()')==str(charges)
            wait(p,f"ffCount()==='{charges-1}'")
            assert p.evaluate("boardCache.get($('game-board')).visual.get(actor)")== (99 if stationary else 22)
            if charges>1:
                assert p.evaluate('actorCount()')==str(charges-1)
                assert p.evaluate("$('ff').querySelector('.ff-count').getAnimations().length>0")
            else:assert p.evaluate('!actorCount()')
            source="Land Mine" if stationary else "Friendly Fire"
            wait(p,f"!!document.querySelector('.motion-token[data-motion-source=\"{source}\"]')")
            assert p.evaluate('ffCount()')==str(charges-1)
            if not stationary:wait(p,"!!document.querySelector('.motion-token[data-motion-source=Ular]')")
            wait(p,"!boardCache.get($('game-board')).running")
            assert p.evaluate('ffCount()')==str(charges-1)
            if charges==1:wait(p,"$('ff').classList.contains('hidden')")
        assert not errors,errors
        print(f'PASS {width}px: count changes on initial landing/standstill, last-charge collision and subsequent chain retained',flush=True);p.close()
    b.close()

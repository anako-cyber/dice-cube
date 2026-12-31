"""Authoritative public frame presentation for new trap owner immunity, Lucky check,
Anchor failure. Local UI fixture; server engine tests verify actual rule outcomes.
"""
import os,sys,pathlib
from playwright.sync_api import sync_playwright
from home_setup_navigation import setup_players
base=sys.argv[1];assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=12000):p.wait_for_function('()=>Boolean('+expr+')',timeout=timeout,polling=16)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
 for width in (320,390,1440):
  p=b.new_page(viewport={'width':width,'height':900},has_touch=width<900);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
  p.evaluate('''()=>{busy=true;stopLive();window.owner=state.players[0].id;window.actor=state.players[1].id;
   window.fixture=(kind)=>{motionPreference='reduced';syncMotionPreference();const n=structuredClone(state);n.players.forEach((x,i)=>Object.assign(x,{position:i===0?40:38,locked:false,winner:false,freeze:0,charm:kind==='lucky'&&i===1?2:0,anchor:kind==='anchor'&&i===0,extra:0,extraNext:0,extraReady:false,shield:0,trapShield:0,breakLadder:0}));Object.assign(n,{openingUntilMs:0,motionUntilMs:0,phase:'pre_roll',pending:null,friendlyFire:0,boxes:[],bombs:kind==='trap'?{40:{ownerId:owner,armed:false,ownerSafe:true,remainingHits:2,initialHits:2}}:{},freezeTraps:{}});n.version++;applyState(n);motionPreference='full';syncMotionPreference();};
   window.inject=(kind)=>{const n=structuredClone(state),r=boardCache.get($('game-board')),at=serverNowMs()+300;let seq=r.lastSeq+1,t=at,roll=n.rollNumber;const frames=[];
    const effects=()=>({friendlyFire:0,players:structuredClone(n.players)}),items=()=>({boxes:[],bombs:structuredClone(n.bombs),freezeTraps:{}}),add=(text,duration=0,settle=0,extras={})=>{frames.push({seq:seq++,turn:n.turn,currentId:actor,rollNumber:roll,dice:2,text,effectState:effects(),motion:duration||settle?{startAtMs:t,durationMs:duration,settleMs:settle}:null,...extras});t+=duration+settle;};
    if(kind==='trap'){roll++;n.bombs[40].armed=true;add('Bima roll 2',850,0,{boardItems:items()});n.players[1].position=40;add('Bima: 38 → 40 (dice)',850,180,{movement:{playerId:actor,from:38,to:40,source:'dice'}});n.bombs[40].remainingHits=1;add('Land Mine meledak di petak 40',0,0,{motion:{startAtMs:t,durationMs:0,settleMs:0},effectCue:{playerId:actor,item:'land-mine',position:40,origin:'trap'},boardItems:items()});n.players[1].position=30;add('Bima: 40 → 30 (Land Mine)',800,340,{movement:{playerId:actor,from:40,to:30,source:'Land Mine'}});}
    if(kind==='lucky'){roll++;add('Bima roll 2',650);n.players[1].position=40;add('Bima: 38 → 40 (dice)',700,340,{movement:{playerId:actor,from:38,to:40,source:'dice'}});add('Lucky Charm: peluang hadiah diperiksa',260,0,{effectCue:{playerId:actor,item:'lucky-charm',position:40,origin:'roll-check'}});n.players[1].charm=1;add('Giliran Ayu');}
    if(kind==='anchor'){add('Bima menggunakan swap-place',520,0,{effectCue:{playerId:actor,item:'swap-place',position:38,origin:'notice'}});add('Swap gagal: target terlindungi Anchor',1250,0,{effectCue:{playerId:actor,item:'anchor',position:38,origin:'swap-blocked'}});}
    n.motionUntilMs=t;n.rollNumber=roll;n.dice=2;n.recentFrames=[...n.recentFrames,...frames].slice(-48);n.log=[...n.log,...frames.map(f=>f.text)].slice(-75);n.version+=frames.length+1;applyState(n);};
   window.trap=()=>document.querySelector('.cell[data-pos="40"] .bomb');
  }''')
  p.evaluate("()=>{fixture('trap');inject('trap')}");wait(p,"$('dice').classList.contains('dice-tumbling')");assert p.evaluate("trap().dataset.armed==='false'&&trap().dataset.ownerSafe==='true'")
  wait(p,"trap().dataset.armed==='true'");assert p.evaluate("!$('dice').classList.contains('dice-tumbling')&&trap().dataset.ownerSafe==='true'");assert p.evaluate("boardCache.get($('game-board')).visual.get(actor)===38")
  wait(p,"!!document.querySelector('.motion-token[data-motion-source=dice]')");assert p.evaluate("trap().dataset.armed==='true'&&trap().dataset.ownerSafe==='true'")
  wait(p,"!!document.querySelector('.motion-token[data-motion-source=\"Land Mine\"]')");assert p.evaluate("trap().querySelector('.trap-hit-count').textContent==='1'&&trap().dataset.ownerSafe==='true'");wait(p,"!boardCache.get($('game-board')).running")
  assert p.evaluate("boardCache.get($('game-board')).visual.get(owner)===40&&boardCache.get($('game-board')).visual.get(actor)===30")
  p.evaluate("()=>{fixture('lucky');inject('lucky')}");wait(p,"!!document.querySelector('.motion-token[data-motion-source=dice]')");assert p.locator('#motion-notice').is_hidden();wait(p,"!!document.querySelector('[data-refreshed=lucky-charm]')");assert p.locator('#motion-notice').is_hidden();assert p.evaluate("boardCache.get($('game-board')).visual.get(actor)===40")
  wait(p,"!boardCache.get($('game-board')).running");assert p.locator('.motion-token [data-effect=lucky-charm] .pawn-effect-count').inner_text()=='1';assert p.locator('#motion-notice').is_hidden()
  p.evaluate("()=>{fixture('anchor');inject('anchor')}");wait(p,"$('motion-notice').textContent.includes('Swap gagal')&&!$('motion-notice').classList.contains('hidden')");assert p.locator('.effect-transfer[data-item=anchor]').count()==0;assert p.locator('.swap-side-icon').count()==0;assert p.locator('.motion-token [data-effect=anchor]').count()==1
  wait(p,"!boardCache.get($('game-board')).running");assert p.evaluate("boardCache.get($('game-board')).visual.get(owner)===40&&boardCache.get($('game-board')).visual.get(actor)===38")
  assert not errors,errors;print(f'PASS {width}px: trap armed only at opponent dice stop, owner immunity unchanged, durability after hit; Lucky landing pulse without popup; Anchor failure shown without transfer',flush=True);p.close()
 b.close()

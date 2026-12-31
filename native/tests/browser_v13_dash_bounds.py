"""Regression: Dash retains a quick forward movement with bounded stretch."""
from home_setup_navigation import setup_players
import os,sys,time,re,pathlib
from playwright.sync_api import sync_playwright
base=sys.argv[1];assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=10000):
 end=time.monotonic()+timeout/1000
 while time.monotonic()<end:
  if p.evaluate('()=>Boolean('+expr+')'):return
  p.wait_for_timeout(20)
 raise AssertionError(expr)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
 for w in (320,390,1440):
  p=b.new_page(viewport={'width':w,'height':900},has_touch=w<900)
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
  p.evaluate("""()=>{busy=true;stopLive();polling=true;motionPreference='reduced';syncMotionPreference();const n=structuredClone(state);Object.assign(n,{phase:'pre_roll',openingUntilMs:0,motionUntilMs:0,pending:null,boxes:[],bombs:{},freezeTraps:{}});n.players.forEach((x,i)=>{x.position=i===0?32:46;x.locked=false;x.winner=false});n.version++;applyState(n);motionPreference='full';syncMotionPreference();window.actor=n.players[0].id;window.dashTrace=[];const orig=Element.prototype.animate;Element.prototype.animate=function(frames,opts){if(this.classList.contains('motion-token')&&this.dataset.motionSource==='Dash')window.dashTrace.push(frames.map(x=>x.transform));return orig.call(this,frames,opts)};const r=boardCache.get($('game-board')),m=structuredClone(state),start=serverNowMs()+200;m.players[0].position=38;m.motionUntilMs=start+760+340;m.version++;m.recentFrames=[...m.recentFrames,{seq:r.lastSeq+1,turn:m.turn,currentId:actor,rollNumber:m.rollNumber,text:'Ayu: 32 → 38 (Dash)',movement:{playerId:actor,from:32,to:38,source:'Dash'},motion:{startAtMs:start,durationMs:760,settleMs:340}}].slice(-48);applyState(m)}""")
  wait(p,"dashTrace.length===1&&document.querySelector('.motion-power-trail[data-item=dash]')")
  data=p.evaluate("""()=>{const trail=document.querySelector('.motion-power-trail[data-item=dash]');return {frames:dashTrace[0],width:parseFloat(getComputedStyle(trail).width),tile:$('game-board').querySelector('.cell[data-pos="38"]').offsetWidth,angle:trail.querySelector('path').getAttribute('transform')}}""")
  scales=[tuple(map(float,re.search(r'scale\(([-\d.]+),([-\d.]+)\)',s).groups())) for s in data['frames']]
  assert max(max(pair) for pair in scales)<=1.081 and min(min(pair) for pair in scales)>=.94,(w,scales)
  assert data['width']<=17 and data['width']<=data['tile']*.6 and 'rotate(' in data['angle'],data
  wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board')).running")
  assert p.evaluate("boardCache.get($('game-board')).visual.get(actor)===38")
  assert not p.locator('.motion-power-trail').count()
  assert not errors,errors
  print(f'PASS {w}px Dash stretch max {max(max(pair) for pair in scales):.2f}; trail {data["width"]}px, exact landing',flush=True)
  p.close()
 b.close()

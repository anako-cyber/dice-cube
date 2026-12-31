"""Screenshot/check six actual room pawns in a deterministic same-tile UI fixture."""
from home_setup_navigation import setup_players
import os,sys,pathlib,time
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8785'
assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ.get('QA_OUTPUT','/tmp'));out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
 for width,height,kind,dpr in [(1440,900,'desktop',1),(820,900,'tablet',1),(390,844,'mobile',2),(320,844,'small-mobile',2)]:
  p=b.new_page(viewport={'width':width,'height':height},device_scale_factor=dpr,has_touch=width<900)
  errors=[];p.on('pageerror',lambda err:errors.append(str(err)))
  p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('QA');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('6');p.locator('#bots').select_option('5');p.locator('#create').click();p.wait_for_selector('#start:enabled');p.locator('#start').click();p.wait_for_selector('#game-board')
  until=time.monotonic()+8
  while p.evaluate("state.phase==='lobby'") and time.monotonic()<until:p.wait_for_timeout(40)
  p.evaluate("""()=>{busy=true;stopLive();motionPreference='reduced';syncMotionPreference();const n=structuredClone(state);let nick=['Ayu','Bima','Cici','Deni','Eka','Fani'];n.players.forEach((x,i)=>Object.assign(x,{position:55,locked:false,winner:false,departed:false,forfeited:false,shield:i===0?2:0,trapShield:i===1?1:0,freeze:i===2?1:0,extra:0,extraNext:i===3?1:0,profile:{...x.profile,nickname:nick[i]}}));n.phase='pre_roll';n.pending=null;n.motionUntilMs=0;n.currentId=n.players[0].id;n.log=['6 pemain tiba di petak 55','Giliran Ayu'];n.deadline=Math.floor(Date.now()/1000)+30;n.version++;applyState(n);}""")
  p.wait_for_timeout(1600)
  info=p.evaluate("""()=>{const layer=boardCache.get($('game-board')).layer,B=layer.getBoundingClientRect(),rows=[...layer.querySelectorAll('.motion-token:not(.motion-hidden)')].map(el=>{let l=el.querySelector('.pawn-name').getBoundingClientRect(),a=el.querySelector('.token').getBoundingClientRect();return {id:el.dataset.playerId,pos:el.dataset.position,name:el.querySelector('.pawn-name').textContent,l:{x:l.left,y:l.top,w:l.width,h:l.height},a:{x:a.left,y:a.top,w:a.width,h:a.height},badge:!!el.querySelector(':scope > .pawn-effects .pawn-effect-badge')}});let overlap=0;for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){let a=rows[i].l,b=rows[j].l;overlap+=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y))}const nearest=rows.map(x=>Math.hypot(x.l.x+x.l.w/2-x.a.x-x.a.w/2,x.l.y+x.l.h/2-x.a.y-x.a.h/2));return {rows,overlap,maxLabelDistance:Math.round(Math.max(...nearest)),boardW:Math.round(B.width),outside:rows.some(x=>x.l.x<B.left-1||x.l.y<B.top-1||x.l.x+x.l.w>B.right+1||x.l.y+x.l.h>B.bottom+1)}}""")
  print(kind,info,flush=True)
  assert len(info['rows'])==6 and all(x['pos']=='55' for x in info['rows']) and not info['outside'] and info['overlap']<2 and len({x['name'] for x in info['rows']})==6 and info['maxLabelDistance']<=max(65,info['boardW']*.13),info
  assert sum(x['badge'] for x in info['rows'])==4
  assert not errors,errors
  if kind in ('desktop','tablet','mobile'):
   p.wait_for_timeout(1500)
   p.screenshot(path=str(out/f'Dice-Cube-6-pion-{kind}.png'))
   board=p.locator('#game-board').bounding_box();pts=[x['l'] for x in info['rows']]+[x['a'] for x in info['rows']];x=max(board['x'],min(z['x'] for z in pts)-24);y=max(board['y'],min(z['y'] for z in pts)-24);r=min(board['x']+board['width'],max(z['x']+z['w'] for z in pts)+24);bot=min(board['y']+board['height'],max(z['y']+z['h'] for z in pts)+24);p.screenshot(path=str(out/f'Dice-Cube-6-pion-{kind}-detail.png'),clip={'x':x,'y':y,'width':r-x,'height':bot-y})
  p.close()
 b.close()

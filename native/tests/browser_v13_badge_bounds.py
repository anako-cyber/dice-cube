"""Audit every durable power-up's icon handoff and small badge bounds."""
from home_setup_navigation import setup_players
import os,sys,time,pathlib,base64,io
from PIL import Image
from playwright.sync_api import sync_playwright
base=sys.argv[1];assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=10000):
 end=time.monotonic()+timeout/1000
 while time.monotonic()<end:
  if p.evaluate('()=>Boolean('+expr+')'):return
  p.wait_for_timeout(15)
 raise AssertionError(expr)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
 for w in (390,320,1440):
  p=b.new_page(viewport={'width':w,'height':900},has_touch=w<900)
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
  p.evaluate("""()=>{busy=true;stopLive();polling=true;motionPreference='reduced';syncMotionPreference();const n=structuredClone(state);Object.assign(n,{phase:'pre_roll',openingUntilMs:0,motionUntilMs:0,pending:null,boxes:[],bombs:{},freezeTraps:{},friendlyFire:0});n.players.forEach((x,i)=>{x.position=i===0?35:46;x.locked=false;x.winner=false;Object.assign(x,{shield:0,trapShield:0,reverse:0,breakLadder:0,freeze:0,extra:0,extraNext:0,extraReady:false,anchor:false,charm:0,heavy:0})});n.version++;applyState(n);window.rec=boardCache.get($('game-board'));window.actor=n.players[0].id}""")
  for item,field in [('double-dice','extra'),('reverse-dice','reverse'),('heavy-dice','heavy'),('shield','shield'),('shield-trap','trapShield'),('freeze','freeze'),('break-ladders','breakLadder'),('anchor','anchor'),('lucky-charm','charm'),('friendly-fire','friendlyFire')]:
   p.evaluate("""()=>{motionPreference='reduced';syncMotionPreference();presentEffectState(rec,{friendlyFire:0,players:state.players});motionPreference='full';syncMotionPreference()}""")
   if item=='double-dice':
    # The existing reservation is muted through the main roll. Its bounded
    # activation accent now pulses in-place rather than transferring again.
    p.evaluate("""()=>{const effects={friendlyFire:0,players:structuredClone(state.players)};Object.assign(effects.players.find(x=>x.id===actor),{extra:1,extraReady:false});presentEffectState(rec,effects)}""")
   captures=[];cdp=None
   if w==390 and item=='double-dice':
    cdp=p.context.new_cdp_session(p)
    def on(e):
     captures.append((e['metadata'].get('timestamp',time.time()),e['data']))
     try:cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
     except Exception:pass
    cdp.on('Page.screencastFrame',on);cdp.send('Page.startScreencast',{'format':'jpeg','quality':90,'maxWidth':390,'maxHeight':900,'everyNthFrame':1});p.wait_for_timeout(100)
   p.evaluate("""([item,field])=>{const effects={friendlyFire:0,players:structuredClone(state.players)},owner=effects.players.find(x=>x.id===actor);if(field==='friendlyFire')effects.friendlyFire=5;else if(item==='double-dice')Object.assign(owner,{extra:0,extraReady:true});else owner[field]=field==='anchor'?true:1;
    const event={playerId:actor,notice:[names[item][0],names[item][1],'Ayu menggunakan '+item],text:'Ayu menggunakan '+item,effectCue:{playerId:actor,item,position:35,origin:item==='freeze'?'self':'notice'},effectState:effects,motion:{startAtMs:serverNowMs(),durationMs:1250}};showSharedNotice(rec,event)}""",[item,field])
   if item=='friendly-fire':
    wait(p,"!$('ff').classList.contains('hidden')")
    assert not p.locator('.effect-transfer[data-item=friendly-fire]').count()
   elif item=='double-dice':
    wait(p,"!!document.querySelector('.pawn-effect-badge[data-refreshed=double-dice]')")
    assert not p.locator('.effect-transfer[data-item=double-dice]').count()
   else:
    wait(p,"!!document.querySelector('.effect-transfer[data-item="+item+"]')")
    assert p.locator('.motion-token [data-effect="'+item+'"]').count()==0
   wait(p,"!!document.querySelector('.power-accent.in-badge[data-item="+item+"]')")
   assert p.evaluate("item=>{const x=[...document.querySelectorAll('.power-accent.in-badge')].find(e=>e.dataset.item===item);return x?.dataset.glyphMotion===item&&x.firstElementChild.getAnimations().length>0}",item)
   data=p.evaluate("""item=>{const a=document.querySelector('.power-accent.in-badge[data-item="'+item+'"]'),host=a.parentElement,b=host.closest('.pawn-effect-badge'),c=b.querySelector('.pawn-effect-count');const r=a.getBoundingClientRect(),h=host.getBoundingClientRect(),q=b.getBoundingClientRect();return{width:r.width,height:r.height,hostWidth:h.width,hostHeight:h.height,within:r.left>=q.left-1&&r.right<=q.right+1&&r.top>=q.top-1&&r.bottom<=q.bottom+1,count:c.textContent,countVisible:getComputedStyle(c).visibility==='visible',extra:document.querySelectorAll('.effect-attachment[data-item="'+item+'"]').length}}""",item)
   assert data['width']<=data['hostWidth']+1 and data['height']<=data['hostHeight']+1 and data['within'] and data['countVisible'] and data['extra']==1,(w,item,data)
   wait(p,"!document.querySelector('.power-accent.in-badge[data-item="+item+"]')")
   wait(p,"$('motion-notice').classList.contains('hidden')")
   if cdp:
    p.wait_for_timeout(120);cdp.send('Page.stopScreencast');cdp.detach();assert len(captures)>6
    box=p.locator('.motion-token[data-player-id="'+p.evaluate('actor')+'"] .pawn-effect-badge').bounding_box();crop=(max(0,int(box['x'])-35),max(0,int(box['y'])-35),min(390,int(box['x']+box['width'])+30),min(900,int(box['y']+box['height'])+35))
    ims=[];ds=[]
    for i,(t,data) in enumerate(captures):
     if i%2:continue
     im=Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB').resize((390,900))
     ims.append(im.crop(crop).resize(((crop[2]-crop[0])*4,(crop[3]-crop[1])*4)).quantize(colors=128));ds.append(max(25,min(350,round((captures[min(i+2,len(captures)-1)][0]-t)*1000))) if i+2<len(captures) else 450)
    ims[0].save(out/'Dice-Cube-v13-double-dice-badge-zoom.gif',save_all=True,append_images=ims[1:],duration=ds,loop=0,optimize=True)
  for item in ('gift','swap-place','teleport','dash','gravity','land-mine','cleanse'):
   p.evaluate("""item=>{motionPreference='reduced';syncMotionPreference();presentEffectState(rec,{friendlyFire:0,players:state.players});motionPreference='full';syncMotionPreference();const info=item==='gift'?['🎁','Mystery Box']:names[item];const event={playerId:actor,notice:[info[0],info[1],'QA'],text:item==='gift'?'Ayu memperoleh Lucky Mystery Box':'Ayu menggunakan '+item,effectCue:{playerId:actor,item,position:35,origin:'notice'},effectState:{friendlyFire:0,players:state.players},motion:{startAtMs:serverNowMs(),durationMs:1250}};showSharedNotice(rec,event)}""",item)
   wait(p,"!!document.querySelector('.power-accent[data-item="+item+"]')")
   data=p.evaluate("""item=>{const a=document.querySelector('.power-accent[data-item="'+item+'"]'),n=$('motion-notice'),i=n.querySelector('.motion-notice-icon'),r=n.getBoundingClientRect(),v=i.getBoundingClientRect(),tile=$('game-board').querySelector('.cell[data-pos="35"]').offsetWidth;return {w:parseFloat(getComputedStyle(a).width),tile,fit:v.left>=r.left-1&&v.right<=r.right+1&&v.top>=r.top-1&&v.bottom<=r.bottom+1}}""",item)
   assert data['w']<=(30 if item=='teleport' else 23) and data['w']<=data['tile']*.8 and data['fit'],(w,item,data)
   wait(p,"$('motion-notice').classList.contains('hidden')")
   wait(p,"!document.querySelector('.effect-attachment,.effect-transfer,.power-accent')")
  assert not errors,errors
  print(f'PASS {w}px 10 durable powers and 7 transient accents: icon/count fit, one attachment, compact notice and no spill',flush=True)
  p.close()
 b.close()

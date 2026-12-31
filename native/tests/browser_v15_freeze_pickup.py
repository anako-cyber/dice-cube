"""Frame-by-frame freeze trap pickup: the tile number leaves with the ice.
Use genuine local game UI and deterministic server snapshots; no test endpoint.
"""
from home_setup_navigation import setup_players
import os, time, json
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_all_powerups_capture import BASE, INIT_JS, notice, patch, mine, scene, wait
OUT=Path(os.environ.get('QA_OUTPUT','/tmp')); OUT.mkdir(parents=True,exist_ok=True)
SAMPLE="""()=>{
 const r=boardCache.get($('game-board')),t=r.tokens.get(qaIds[1]).el;
 const old=document.querySelector('#game-board .cell[data-pos="52"] .freeze');
 const fly=document.querySelector('.effect-transfer[data-item="freeze"][data-origin="tile"]');
 const count=document.querySelector('.freeze-trap-counter-flight');
 const attached=t.querySelector('.pawn-effect-badge[data-effect="freeze"]:not(.visual-fading)');
 const center=e=>{if(!e)return null;const b=e.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2,b.width,b.height]};
 const visible=e=>{if(!e||getComputedStyle(e).visibility==='hidden')return 0;return Number(getComputedStyle(e).opacity)};
 const anim=e=>e?.getAnimations()[0]?.currentTime??null;
 return {running:r.running,source:visible(old),sourceCount:visible(old)*visible(old?.querySelector('.board-item-badge')),
  fly:visible(fly),count:visible(count),iceRect:center(fly),numRect:center(count),iceTime:anim(fly),numTime:anim(count),
  mapRect:center(old?.querySelector('.board-item-symbol')),mapCountRect:center(old?.querySelector('.board-item-badge')),
  attached:visible(attached),attachedIce:visible(attached?.querySelector('.pawn-effect-icon')),attachedCount:attached?.querySelector('.pawn-effect-count')?.textContent??null};
}"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
 for width in (320,390,1440):
  p=b.new_page(viewport={'width':width,'height':844 if width<900 else 900},has_touch=width<900)
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(BASE);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu')
  p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('6');p.locator('#bots').select_option('5');p.locator('#create').click()
  wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'");p.evaluate(INIT_JS)
  for clustered in (False,True):
   positions=(53,52,52,52,52,52) if clustered else (53,52,55,64,74,85)
   sc=scene('freeze-pickup','freeze','Freeze','Ice and count transfer',positions=positions,board={'freezeTraps':{'52':mine(0)}},
     events=[notice('freeze',actor=1,text='Freeze Trap aktif',origin='trap',board={'freezeTraps':{}},effects=patch(1,freeze=1))])
   p.evaluate("qaSetup",sc);p.evaluate("qaInject",sc)
   # Sample in the browser on every compositor frame, not screenshot polling.
   p.evaluate("()=>{window.sampleFreeze="+SAMPLE+";window.freezeFrames=[];const observe=()=>{freezeFrames.push(sampleFreeze());if(freezeFrames.length<240&&(!freezeFrames.some(x=>x.attachedCount==='1')||freezeFrames.length<100))requestAnimationFrame(observe)};requestAnimationFrame(observe)}")
   wait(p,"window.freezeFrames?.length>=100&&window.freezeFrames.some(x=>x.attachedCount==='1')")
   frames=p.evaluate("freezeFrames")
   traveling=[f for f in frames if f['fly']>.85 and f['count']>.85 and f['iceTime'] is not None and f['numTime'] is not None]
   assert len(traveling)>=5,(width,clustered,len(traveling))
   # A sub-frame source crossfade is intentional; once the glyph
   # has started translating no original counter may linger on the map.
   assert all(f['sourceCount']<.08 and f['source']<.08 and not f['attachedCount'] for f in traveling if f['iceTime']>75),(width,clustered,'map number left behind')
   assert all(abs(f['sourceCount']-f['source'])<.05 for f in traveling),(width,clustered,'original glyph and number fade differently')
   assert all(abs(f['iceTime']-f['numTime'])<34 for f in traveling),(width,clustered,'clock drift')
   assert all(abs(f['fly']-f['count'])<.15 for f in traveling),(width,clustered,'opacity drift')
   first,last=traveling[0],traveling[-1]
   assert abs(last['numRect'][1]-first['numRect'][1])>1,(width,clustered,'counter did not travel')
   assert all(abs(f['numRect'][0]-f['iceRect'][0])<35 and abs(f['numRect'][1]-f['iceRect'][1])<35 for f in traveling),(width,clustered,'counter detached from ice')
   landed=next(f for f in frames if f['attachedCount']=='1')
   assert landed['sourceCount']<.01 and landed['source']<.01 and not landed['numRect'] and not landed['iceRect'] and landed['attachedIce']>0,(width,clustered,landed)
   (OUT/f'frames-{width}-{int(clustered)}.json').write_text(json.dumps(frames))
   wait(p,"!boardCache.get($('game-board')).running")
   print('PASS',width,'cluster' if clustered else 'single',len(traveling),'paired frames; source and destination synchronized',flush=True)
  # Existing Freeze still refreshes in place, without duplicate flight.
  sc=scene('freeze-refresh','freeze','Freeze','Refresh',positions=(53,52,55,64,74,85),effects=patch(1,freeze=1),
    board={'freezeTraps':{'52':mine(0)}},events=[notice('freeze',actor=1,text='Freeze Trap aktif',origin='trap',board={'freezeTraps':{}},effects=patch(1,freeze=2))])
  p.evaluate('qaSetup',sc);p.evaluate('qaInject',sc)
  wait(p,"!!document.querySelector('.pawn-effect-badge[data-effect=freeze][data-remaining=\"2\"]')")
  assert not p.locator('.freeze-trap-counter-flight,.effect-transfer[data-item=freeze]').count()
  wait(p,"!boardCache.get($('game-board')).running")
  assert not p.locator('#game-board .cell[data-pos="52"] .freeze').count()
  assert not errors,errors
  p.close()
 b.close()

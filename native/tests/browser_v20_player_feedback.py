"""V20 player-facing regression. Real local room + deterministic public frames.
Engine tests validate authoritative rules; this checks the actual frontend,
including the rejected blind Use UI. No production state or test endpoint.
"""
import io,json,os,pathlib,sys,time
from PIL import Image
from playwright.sync_api import sync_playwright
from home_setup_navigation import setup_players
BASE=sys.argv[1];assert BASE.startswith('http://127.0.0.1:')
OUT=pathlib.Path(os.environ['QA_OUTPUT']);OUT.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=14000):p.wait_for_function('()=>Boolean('+expr+')',timeout=timeout,polling=20)
def gif(frames,name):
    assert len(frames)>5
    pal=frames[len(frames)//2].quantize(colors=160)
    ims=[f.quantize(palette=pal,dither=Image.Dither.NONE) for f in frames]
    ims[0].save(OUT/name,save_all=True,append_images=ims[1:],duration=110,loop=0,optimize=True,disposal=1)
INIT=r"""()=>{
 stopLive();busy=false;
 window.v20setup=(kind)=>{
  busy=false;motionPreference='reduced';syncMotionPreference();const n=structuredClone(state);
  n.players.forEach((p,i)=>Object.assign(p,{position:i===0?(kind==='chain'?1:kind==='invalid'?0:kind==='finish-dash'?99:96):i===1?100:81,rolls:4,wins:i===1?1:0,winner:i===1&&kind.startsWith('finish'),forfeited:false,departed:false,locked:i===0&&kind==='invalid',shield:0,trapShield:0,freeze:0,extra:0,extraNext:0,extraReady:false,inventory:i===0?['dash']:[],profile:{...p.profile,nickname:['Haru','Bima','Cici'][i]}}));
  n.players[1].position=kind==='chain'?40:100;
  n.rankings=kind.startsWith('finish')?[n.players[1].id]:[];
  Object.assign(n,{phase:'pre_roll',currentId:n.players[0].id,openingUntilMs:0,motionUntilMs:0,deadline:Math.floor(Date.now()/1000)+30,continueDeadline:0,boxes:[],bombs:{},freezeTraps:{},friendlyFire:kind==='chain'?4:kind==='finish-dash'?2:0,pending:null,inventoryUseProblems:kind==='invalid'?['Dash tidak berefek: Hardcore Lock masih aktif. Item tetap tersimpan.']:[]});
  n.version++;applyState(n);motionPreference='full';syncMotionPreference();window.qaActor=n.players[0].id;
 };
 window.v20inject=(kind)=>{
  const r=boardCache.get($('game-board')),n=structuredClone(state),p=n.players[0],seq0=r.lastSeq+1;let seq=seq0,t=serverNowMs()+300;
  const frames=[],effects=()=>({friendlyFire:n.friendlyFire,rankings:[...n.rankings],players:n.players.map(x=>({id:x.id,position:x.position,rolls:x.rolls,wins:x.wins,winner:x.winner,forfeited:x.forfeited,departed:x.departed,locked:x.locked,shield:x.shield,trapShield:x.trapShield,reverse:x.reverse,breakLadder:x.breakLadder,freeze:x.freeze,extra:x.extra,extraNext:x.extraNext,extraReady:x.extraReady,anchor:x.anchor,charm:x.charm,heavy:x.heavy}))});
  const f=(text,d=0,s=0,extras={})=>{frames.push({seq:seq++,turn:n.turn,currentId:p.id,rollNumber:n.rollNumber,dice:n.dice,text,motion:d||s?{startAtMs:t,durationMs:d,settleMs:s}:null,effectState:effects(),...extras});t+=d+s};
  if(kind==='finish-dash'){f('Haru menggunakan dash',270,0,{effectCue:{playerId:p.id,item:'dash',position:99,origin:'inventory'}});p.inventory=[];}else{n.rollNumber++;n.dice=kind==='chain'?2:4;p.rolls++;f('Haru roll '+n.dice,850);}
  if(kind==='chain'){
   p.position=3;n.friendlyFire=3;f('Haru: 1 → 3 (dice)',620,150,{movement:{playerId:p.id,from:1,to:3,source:'dice'}});
   p.position=21;f('Haru: 3 → 21 (Tangga)',850,340,{movement:{playerId:p.id,from:3,to:21,source:'Tangga'}});
   n.currentId=n.players[2].id;
   f('Giliran Cici');n.phase='pre_roll';n.turn++;n.deadline=Math.floor(t/1000)+2;
  }else{
   const dash=kind==='finish-dash',from=dash?99:96,source=dash?'Dash':'dice';p.position=100;f('Haru: '+from+' → 100 ('+source+')',850,340,{movement:{playerId:p.id,from,to:100,source}});
   p.winner=true;p.wins=1;n.rankings.push(p.id);
   f('🏆 Haru finis #2',720,0,{effectCue:{playerId:p.id,item:'finish',position:100,origin:'finish'}});
   n.rankings.push(n.players[2].id);f('Pertandingan selesai!');
   n.phase='game_over';n.deadline=0;n.continueDeadline=Math.ceil(t/1000)+60;
  }
  n.motionUntilMs=t;n.recentFrames=[...n.recentFrames,...frames].slice(-48);n.log=[...n.log,...frames.map(q=>q.text)].slice(-75);n.version+=frames.length+1;applyState(n);
 };
 window.v20sample=()=>{
  const r=boardCache.get($('game-board')),card=[...$('players').children].find(el=>el.dataset.playerId===qaActor);
  const banner=$('ff'),b=banner.getBoundingClientRect(),m=$('game-board').getBoundingClientRect();
  return {visual:r.visual.get(qaActor),card:card?.querySelector('.player-status')?.innerText,winner:card?.classList.contains('winner'),timer:$('timer').innerText,live:$('latest-log').innerText,rank:$('ranking').innerText,result:$('result-dialog').open,button:$('match-result-open').classList.contains('hidden'),running:r.running,notice:$('motion-notice').classList.contains('hidden')?'':$('motion-notice').innerText,bannerBottom:b.bottom,mapTop:m.top,bannerVisible:!banner.classList.contains('hidden'),mapNameFull:$('map-name').scrollWidth<=$('map-name').clientWidth+1,badge:$('mobile-inventory-count').textContent,ff:banner.dataset.rolls};
 };
}"""
report=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
 for width,height in [(320,800),(390,844),(1440,900)]:
  p=b.new_page(viewport={'width':width,'height':height},has_touch=width<900,reduced_motion='no-preference');errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(BASE);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Haru');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('3');p.locator('#bots').select_option('2');p.locator('#turn-order-select').select_option('join');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'");p.evaluate(INIT);wait(p,"$('toast').classList.contains('hidden')")
  for kind in ('chain','finish','finish-dash'):
   p.evaluate("()=>$('result-dialog').close()");p.evaluate('v20setup',kind);p.wait_for_timeout(150)
   p.evaluate('v20inject',kind);trace=[];images=[]
   start=time.monotonic()
   while time.monotonic()-start<10:
    v=p.evaluate('v20sample()');trace.append(v)
    if width==390:images.append(Image.open(io.BytesIO(p.screenshot())).convert('RGB'))
    if kind=='chain' and v['visual']==3 and not (OUT/f'V20-banner-{width}.png').exists():p.screenshot(path=str(OUT/f'V20-banner-{width}.png'))
    if not v['running'] and (kind=='chain' and v['visual']==21 or kind.startswith('finish') and v['result']):break
    p.wait_for_timeout(75)
   assert trace[-1]['visual']==(21 if kind=='chain' else 100),trace[-1]
   for x in trace:
    if x['visual']<100 and not x['winner']:assert x['card'] and ('Petak '+str(x['visual'])+' ·') in x['card'],x
    if x['running']:assert x['timer'] in ('Roll…','Aksi…','Siap…'),x
    if x['bannerVisible']:assert x['bannerBottom']<=x['mapTop']+1 and x['mapNameFull'],x
   if kind=='chain':
    assert any(v['visual']==1 and 'Petak 1 · 4 roll' in v['card'] for v in trace),trace[0]
    assert any(v['visual']==3 and 'Petak 3 · 5 roll' in v['card'] for v in trace),trace[-1]
    assert any('kena tangga di petak 3' in v['live'] for v in trace)
    assert all(v['live'].count('kena tangga di petak 3')<=1 for v in trace),[v for v in trace if v['live'].count('kena tangga di petak 3')>1]
    assert any(v['badge']=='1' for v in trace);assert trace[-1]['timer']=='Bot…'
   else:
    assert all(v['button'] and not v['result'] and 'Haru' not in v['rank'] for v in trace if v['visual']<100),trace[0]
    assert any('Finis #2' in v['notice'] and v['visual']==100 and not v['result'] for v in trace)
    assert trace[-1]['result'] and not trace[-1]['button']
    if kind=='finish-dash':
     assert any(v['visual']==99 and 'Petak 99 · 4 roll' in v['card'] for v in trace)
     assert all(v['ff']=='2' for v in trace),trace
   if width==390:gif(images,'Dice-Cube-V20-'+kind+'.gif')
   report.append({'width':width,'scene':kind,'samples':len(trace)});print('PASS',width,kind,len(trace),flush=True)
  # Inventory invalid-use view: source snapshot supplied by server; rejected
  # blind reward route mirrors the engine's actual tested private error.
  p.evaluate("()=>{$('result-dialog').close();v20setup('invalid');busy=false;refreshMotionControls()}")
  if width<900:p.locator('#mobile-inventory').click()
  p.locator('#inventory-slots .inventory-slot').first.click()
  wait(p,"$('item-dialog').open")
  assert p.locator('#item-use').is_disabled()
  assert 'Hardcore Lock' in p.locator('#item-use-help').inner_text()
  if width==390:p.wait_for_timeout(300);p.screenshot(path=str(OUT/'Dice-Cube-V20-invalid-inventory.png'))
  p.locator('#item-close').click()
  p.evaluate("""()=>{let n=structuredClone(state);n.phase='decision';n.pending={kind:'reward',playerId:session.playerId,item:null,source:'Lucky',number:2,remaining:0};n.deadline=Math.floor(Date.now()/1000)+30;n.version++;applyState(n)}""")
  p.route('**/api/action/**',lambda route: route.fulfill(status=400,json={'error':'Dash tidak berefek: Hardcore Lock masih aktif. Hadiah tetap tersedia; pilih Keep atau Discard.'}))
  p.locator('#reward-actions [data-choice=use]').click();wait(p,"$('reward-actions').querySelector('[data-choice=use]').disabled&&!busy")
  assert p.locator('#reward-actions [data-choice=keep]').is_enabled()
  assert 'primary' in p.locator('#reward-actions [data-choice=keep]').get_attribute('class')
  assert p.locator('#reward-dialog .action-error').inner_text().find('Hardcore Lock')>=0
  assert p.locator('#reward-icon').inner_text()=='🎁'
  if width==390:p.wait_for_timeout(220);p.screenshot(path=str(OUT/'Dice-Cube-V20-invalid-blind-gift.png'))
  # Full bag must keep a failed Use intact, but never offer an impossible Keep.
  p.unroute('**/api/action/**')
  p.evaluate("()=>{let n=structuredClone(state);n.players.find(x=>x.id===session.playerId).inventory=['sealed','sealed','sealed'];n.pending.number++;n.version++;applyState(n)}")
  p.route('**/api/action/**',lambda route: route.fulfill(status=400,json={'error':'Dash tidak berefek: Hardcore Lock masih aktif. Hadiah tetap tersedia; inventory penuh, pilih Discard.'}))
  assert p.locator('#reward-actions [data-choice=keep]').is_disabled()
  p.locator('#reward-actions [data-choice=use]').click();wait(p,"$('reward-actions').querySelector('[data-choice=use]').disabled&&!busy")
  assert p.locator('#reward-actions [data-choice=discard]').is_enabled()
  assert 'inventory penuh' in p.locator('#reward-dialog .action-error').inner_text()
  assert p.locator('#reward-icon').inner_text()=='🎁'
  assert not errors,errors
  print('PASS',width,'invalid item, keep option, private sealed gift, full bag',flush=True);p.close()
 b.close()
(OUT/'v20-browser-report.json').write_text(json.dumps(report,indent=2))

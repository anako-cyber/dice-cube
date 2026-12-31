"""Browser proof of 150ms direct portal contact, 750ms chained beats and synchronized mine impact (local public fixtures).
Uses authoritative frame timings equivalent to the Rust chain unit test.
Captures actual compositor frames with measured durations, NOT sped-up GIFs.
"""
from home_setup_navigation import setup_players
import base64,io,os,pathlib,sys,time,json,math
from PIL import Image,ImageSequence
from playwright.sync_api import sync_playwright
base=sys.argv[1];assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=14000):p.wait_for_function('()=>Boolean('+expr+')',timeout=timeout,polling=20)
init="""()=>{busy=true;stopLive();window.chainActor=state.players[0].id;window.other=state.players[1].id;
window.chainSetup=(pos,items={})=>{motionPreference='reduced';syncMotionPreference();let n=structuredClone(state);n.players.forEach((x,i)=>Object.assign(x,{position:i===0?pos:7,locked:false,winner:false,departed:false,forfeited:false,shield:0,trapShield:0,freeze:0}));Object.assign(n,{phase:'pre_roll',openingUntilMs:0,motionUntilMs:0,boxes:[],bombs:{},freezeTraps:{},...items});n.version++;applyState(n);motionPreference='full';syncMotionPreference()};
window.chainInject=(stages)=>{let n=structuredClone(state),r=boardCache.get($('game-board')),at=serverNowMs()+320,seq=r.lastSeq+1;
 const frames=stages.map(f=>{let motion={startAtMs:at,durationMs:f.d,settleMs:f.gap||0};at+=f.d+(f.gap||0);if(f.move)n.players[0].position=f.to;return{seq:seq++,turn:n.turn,currentId:chainActor,rollNumber:n.rollNumber,text:f.text,motion,...(f.move?{movement:{playerId:chainActor,from:f.from,to:f.to,source:f.move}}:{}),...(f.cue?{effectCue:{playerId:chainActor,item:f.cue,position:f.pos,origin:f.origin||'trap'}}:{}),...(f.board?{boardItems:f.board}:{})}});
 n.motionUntilMs=at;n.recentFrames=[...n.recentFrames,...frames].slice(-48);n.log=[...n.log,...frames.map(x=>x.text)].slice(-75);n.version+=frames.length+1;
 window.chainTrace=[];const bomb=r.cells[48]?.querySelector('.bomb .board-item-symbol')?.getBoundingClientRect();window.mineCenter=bomb?{x:bomb.left+bomb.width/2,y:bomb.top+bomb.height/2}:null;clearInterval(window.chainSample);window.chainSample=setInterval(()=>{const token=r.tokens.get(chainActor).el,box=token.getBoundingClientRect(),row={t:performance.now(),source:token.dataset.motionSource||'',pos:r.visual.get(chainActor),live:$('latest-log').querySelector('.latest-highlight')?.innerText||'',notice:!$('motion-notice').classList.contains('hidden'),noticeTitle:$('motion-notice').querySelector('.motion-notice-title')?.textContent||'',portalFx:r.fx.querySelector('.motion-fx')?.textContent||'',noticeIcon:$('motion-notice').querySelector('.motion-notice-icon')?.textContent||'',burst:!!document.querySelector('.mine-burst'),burstWidth:document.querySelector('.mine-burst-ring')?.getBoundingClientRect().width||0,detonatingGlyph:!!document.querySelector('.bomb .board-item-symbol[data-detonating=true]'),burstCenter:(()=>{const b=document.querySelector('.mine-burst')?.getBoundingClientRect();return b?{x:b.x,y:b.y}:null})(),tileWidth:r.cells[48]?.getBoundingClientRect().width||0,mineAttached:!!document.querySelector('.effect-attachment[data-item=land-mine],.effect-transfer[data-item=land-mine]'),x:box.x,y:box.y};chainTrace.push(row);},16);applyState(n);
};}"""
def timing(trace,prior_source,tile,next_source=None,next_notice=False,minimum=660,maximum=1000):
    i=next(i for i,x in enumerate(trace) if x['source']==prior_source)
    j=next(j for j in range(i+1,len(trace)) if trace[j]['pos']==tile and not trace[j]['source'])
    end=next(k for k in range(j+1,len(trace)) if (trace[k]['source']==next_source if next_source else trace[k]['notice']))
    mid=trace[j:end];dt=trace[end]['t']-trace[j]['t']
    assert minimum<=dt<=maximum,(prior_source,tile,dt)
    assert all(x['pos']==tile and not x['source'] and abs(x['x']-mid[0]['x'])<1.6 and abs(x['y']-mid[0]['y'])<1.6 for x in mid),(prior_source,tile,mid[:3])
    assert all(x['live']==mid[0]['live'] for x in mid),(prior_source,mid[0]['live'],mid[-1]['live'])
    return round(dt)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage']);report=[]
 for width in map(int,os.environ.get('QA_WIDTHS','390,320,1440').split(',')):
  h=844 if width<900 else 900;p=b.new_page(viewport={'width':width,'height':h},has_touch=width<900);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#turn-order-select').select_option('join');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'");p.evaluate(init)
  for key in os.environ.get('QA_SCENES','dice-ular,dice-tangga,gravity-tangga,bom-tangga,shield').split(','):
   if key=='dice-ular':
    p.evaluate("chainSetup(52)");stages=[dict(move='dice',from_=52,to=54,text='Ayu: 52 → 54 (dice)',d=720,gap=150),dict(move='Ular',from_=54,to=34,text='Ayu: 54 → 34 (Ular)',d=1280,gap=340)]
    checks=[('dice',54,'Ular',False,85,235)]
   elif key=='dice-tangga':
    p.evaluate("chainSetup(36)");stages=[dict(move='dice',from_=36,to=38,text='Ayu: 36 → 38 (dice)',d=720,gap=150),dict(move='Tangga',from_=38,to=57,text='Ayu: 38 → 57 (Tangga)',d=1100,gap=340)]
    checks=[('dice',38,'Tangga',False,85,235)]
   elif key=='gravity-tangga':
    p.evaluate("chainSetup(45)");stages=[dict(move='Gravity',from_=45,to=23,text='Ayu: 45 → 23 (Gravity)',d=945,gap=750),dict(move='Tangga',from_=23,to=45,text='Ayu: 23 → 45 (Tangga)',d=1280,gap=340)]
    checks=[('Gravity',23,'Tangga',False)]
   elif key=='bom-tangga':
    p.evaluate("chainSetup(46,{bombs:{48:{armed:true,ownerId:other,remainingHits:1}}})");stages=[dict(move='dice',from_=46,to=48,text='Ayu: 46 → 48 (dice)',d=720,gap=180),dict(text='Land Mine meledak di petak 48',cue='land-mine',pos=48,d=0,board={'boxes':[],'bombs':{},'freezeTraps':{}}),dict(move='Land Mine',from_=48,to=38,text='Ayu: 48 → 38 (Land Mine)',d=1435,gap=750),dict(move='Tangga',from_=38,to=57,text='Ayu: 38 → 57 (Tangga)',d=1100,gap=340)]
    checks=[('dice',48,None,True,125,245),('Land Mine',38,'Tangga',False)]
   else:
    p.evaluate("chainSetup(52)");p.evaluate("let n=structuredClone(state);n.players[0].shield=1;n.version++;applyState(n)");stages=[dict(move='dice',from_=52,to=54,text='Ayu: 52 → 54 (dice)',d=720,gap=150),dict(text='Shield Ayu memblokir ular',cue='shield',pos=54,origin='blocked',d=1250)];checks=[('dice',54,None,True,85,235)]
   stages=[{('from' if k=='from_' else k):v for k,v in f.items()} for f in stages]
   capture=[];cdp=None
   if width==390:
    cdp=p.context.new_cdp_session(p)
    def on_frame(e):
     t=e['metadata'].get('timestamp',time.monotonic());
     if not capture or t-capture[-1][0]>=.065:capture.append((t,e['data']))
     cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
    cdp.on('Page.screencastFrame',on_frame);cdp.send('Page.startScreencast',{'format':'jpeg','quality':87,'maxWidth':width,'maxHeight':h,'everyNthFrame':1})
   p.evaluate('chainInject',stages);wait(p,"!boardCache.get($('game-board')).running&&!sharedMotionLocked()")
   trace=p.evaluate("()=>{clearInterval(chainSample);return chainTrace}")
   measured=[timing(trace,*c) for c in checks]
   if key in ('dice-ular','dice-tangga'):
    source='Ular' if key=='dice-ular' else 'Tangga'; first=next(x for x in trace if x['source']==source); assert first['portalFx'],first
   if key=='bom-tangga':
    assert not any(x['mineAttached'] for x in trace), 'Mine icon travelled or attached to pawn'
    assert any(x['notice'] and x['noticeTitle']=='Bom meledak' and x['noticeIcon']=='💥' for x in trace), 'Wrong mine contact notice'
    bursts=[x for x in trace if x['burst']];assert bursts,'Missing contact burst'
    bounce=next(x for x in trace if x['source']=='Land Mine');dt=bounce['t']-bursts[0]['t'];assert -24<=dt<=35,dt
    before=next(x for x in reversed(trace) if x['t']<bursts[0]['t'] and x['pos']==48 and not x['source']);moved=next(x for x in trace if x['t']>=bursts[0]['t'] and x['source']=='Land Mine' and math.hypot(x['x']-before['x'],x['y']-before['y'])>1.2);assert moved['t']-bursts[0]['t']<=70,('slow visible reaction',width,moved['t']-bursts[0]['t'])
    center=p.evaluate('mineCenter');assert center and any(x['detonatingGlyph'] for x in bursts),'the actual bomb glyph did not detonate'
    assert all(abs(x['burstCenter']['x']-center['x'])<2 and abs(x['burstCenter']['y']-center['y'])<2 for x in bursts),(center,bursts[0]['burstCenter'])
    assert all(x['burstWidth']<=x['tileWidth'] for x in bursts),(width,max(x['burstWidth'] for x in bursts),bursts[0]['tileWidth'])
    print('Mine: explosion↔bounce offset',round(dt),'ms; max burst width',round(max(x['burstWidth'] for x in bursts),1),'of tile',round(bursts[0]['tileWidth'],1),flush=True)
   report.append({'width':width,'scene':key,'stationary_ms':measured});print('PASS',width,key,measured,flush=True)
   if cdp:
    p.wait_for_timeout(200);cdp.send('Page.stopScreencast');cdp.detach();assert len(capture)>10
    ims=[Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB') for _,data in capture];palette=ims[len(ims)//2].quantize(colors=128);frames=[im.quantize(palette=palette,dither=Image.Dither.NONE) for im in ims]
    durations=[max(50,round((capture[i+1][0]-capture[i][0])*1000)) for i in range(len(capture)-1)]+[450]
    frames[0].save(out/f'Dice-Cube-v12-chain-{key}.gif',save_all=True,append_images=frames[1:],duration=durations,loop=0,optimize=True,disposal=1)
    if key=='bom-tangga':
     center=p.evaluate('mineCenter');cx,cy=round(center['x']),round(center['y']);rect=(max(0,cx-55),max(0,cy-55),min(width,cx+55),min(h,cy+55));zoom=[im.crop(rect).resize((330,330),Image.Resampling.NEAREST) for im in ims];zp=zoom[len(zoom)//3].quantize(colors=128);z=[im.quantize(palette=zp,dither=Image.Dither.NONE) for im in zoom];z[0].save(out/'Dice-Cube-v12-bomb-icon-detail.gif',save_all=True,append_images=z[1:],duration=durations,loop=0,optimize=True,disposal=1)
   assert not errors,errors
  p.close()
 b.close()
(out/'measured-pauses.json').write_text(json.dumps(report,indent=2))

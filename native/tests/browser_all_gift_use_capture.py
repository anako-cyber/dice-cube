"""Full owner-facing blind-gift preview, one real browser GIF per outcome.

Deterministic legal snapshots exercise the existing server-ack path and shared
presentation functions; never production RNG or a hidden gameplay API. The
real multiplayer receipt tests separately verify acknowledgement privacy.
"""
from home_setup_navigation import setup_players
import base64, copy, io, json, os, time
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_all_powerups_capture import BASE, OUT, INIT_JS, make_scenes, notice, patch, wait

def scenarios():
    result=[]
    for s in copy.deepcopy(make_scenes()):
        prefix=s['key'].split('-')[0]
        if prefix=='19':continue  # acquiring a Mystery Box, not Use
        if prefix=='04':
            s['effects'].pop('0',None)
            s['events'].insert(0,notice('shield-trap',effects=patch(0,trapShield=1)))
        if prefix=='20':
            s['positions'][0]=34;s['board']={}
            s['events']=s['events'][2:] # gift already arrived before first roll
        if prefix=='12':
            # Delay the actual activation until after the private landing.
            s['detail']='Double Dice · aktif pada giliran pribadi berikutnya'
        elif prefix=='20':
            s['detail']='Double Dice · giliran ini, bonus siap setelah roll utama'
        elif prefix=='07':
            s['detail']='Self Freeze · giliran pribadi berikutnya dilewati'
        else:s['detail']='Efek item diterapkan.'
        s['queued']=prefix in {'11','12','17','20'}
        if s['queued']:
            s['initial_events']=s['events'][:1]
            s['later_events']=s['events'][1:]
        else:
            s['initial_events']=s['events'];s['later_events']=[]
        s['receipt']={'outcome':'used','item':s['item'],'source':'Board' if int(prefix)%2==0 else 'Lucky','number':1,'remaining':0,'detail':s['detail']}
        result.append(s)
    return result

def save(track,path):
    assert len(track)>10,(str(path),len(track))
    # Keep real CDP timestamp duration while controlling mobile attachment size.
    decoded=[(t,Image.open(io.BytesIO(base64.b64decode(d))).convert('RGB')) for t,d in track]
    for step,width,colors in ((2,390,112),(3,390,96),(4,360,88),(5,340,80)):
        imgs=[];dur=[]
        for i in range(0,len(decoded),step):
            t,im=decoded[i];h=round(im.height*width/im.width);im=im.resize((width,h),Image.Resampling.LANCZOS)
            imgs.append(im.quantize(colors=colors))
            delta=(decoded[min(i+step,len(decoded)-1)][0]-t)*1000 if i+step<len(decoded) else 400
            dur.append(max(30,min(500,round(delta))))
        imgs[0].save(path,save_all=True,append_images=imgs[1:],duration=dur,loop=0,optimize=True)
        if path.stat().st_size<4_800_000:return
    raise AssertionError(f'Mobile delivery size too large: {path.stat().st_size}')

TRACE="""()=>{
 window.qaGiftTrace=[];
 const watch=new MutationObserver(entries=>{for(const entry of entries)for(const el of entry.addedNodes){
  if(el.nodeType!==1)continue;
  for(const [selector,stage] of [['.reward-use-reveal','morph'],['.reward-use-badge-flight','private-badge-flight'],['.reward-use-private','private-notice'],['.trap-placement-flight','tile-flight'],['.effect-transfer','shared-flight']]){
   if(el.matches(selector))qaGiftTrace.push(stage+':'+(el.dataset.item||''));
   for(const node of el.querySelectorAll(selector))qaGiftTrace.push(stage+':'+(node.dataset.item||''));
  }
 }});
 watch.observe(document.body,{childList:true,subtree:true});
}"""

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    p=browser.new_page(viewport={'width':390,'height':844},has_touch=True,device_scale_factor=1)
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(BASE);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu')
    p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('6');p.locator('#bots').select_option('5');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'");p.evaluate(INIT_JS)
    # The real owner's seat is not necessarily first after randomized turn
    # ordering. Align fixture actor 0 with this browser's private receipt.
    p.evaluate("""()=>{const n=structuredClone(state);n.players.sort((a,b)=>Number(b.id===session.playerId)-Number(a.id===session.playerId));n.version++;applyState(n);$('toast').classList.add('hidden')}""")
    p.evaluate(TRACE)
    manifest=[]
    for s in scenarios():
        if os.environ.get('QA_ONLY') and s['key'] not in os.environ['QA_ONLY'].split(','):continue
        p.evaluate("qaSetup",s)
        assert p.evaluate("qaIds[0]===session.playerId")
        p.evaluate("""source=>{busy=false;window.qaGiftTrace=[];state.pending={kind:'reward',playerId:session.playerId,number:1,remaining:0,source,item:null};state.phase='decision';state.deadline=Math.floor(Date.now()/1000)+90;renderReward();busy=true}""",s['receipt']['source'])
        wait(p,"$('reward-dialog').open && $('reward-icon').textContent==='🎁'")
        tracks=[];cdp=p.context.new_cdp_session(p)
        def on(e):
            tracks.append((e['metadata'].get('timestamp',time.time()),e['data']))
            try:cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
            except Exception:pass
        cdp.on('Page.screencastFrame',on);cdp.send('Page.startScreencast',{'format':'jpeg','quality':84,'maxWidth':390,'maxHeight':844,'everyNthFrame':1})
        p.wait_for_timeout(520)
        first={**s,'events':s['initial_events']}
        p.evaluate("qaInject",first)
        item=s['item'];marks=set();deadline=time.monotonic()+18
        badge_landed=False;first_done=False;idle_since=None
        while time.monotonic()<deadline:
            sample=p.evaluate("qaSample()");marks.update(sample['marks'])
            trace=p.evaluate("qaGiftTrace")
            if s['queued']:
                if p.evaluate("""item=>{const badge=boardCache.get($('game-board')).tokens.get(qaIds[0]).el.querySelector('.pawn-effect-badge[data-effect="'+item+'"]:not(.visual-fading)');return !!badge&&!badge.classList.contains('reward-receipt-badge-pending')&&getComputedStyle(badge).visibility==='visible'}""",item) and ('private-badge-flight:'+item in trace) and p.locator('.reward-use-badge-flight').count()==0:
                    badge_landed=True
                if badge_landed and not p.evaluate("!!rewardReceiptTransition") and not sample['running']:
                    first_done=True;break
            elif not sample['running'] and not p.evaluate("!!rewardReceiptTransition"):
                idle_since=idle_since or time.monotonic()
                # Consumed traps and status badges have deliberate exit fades.
                # Capture their fully settled end rather than stopping at motion.
                if time.monotonic()-idle_since>=.70:first_done=True;break
            else:idle_since=None
            p.wait_for_timeout(65)
        assert first_done,(s['key'],marks,p.evaluate('qaGiftTrace'))
        trace=p.evaluate('qaGiftTrace')
        assert ('morph:'+item) in trace,(s['key'],trace)
        assert ('private-notice:'+item in trace)==s['queued'],(s['key'],trace)
        assert not p.locator('.reward-use-reveal,.reward-use-badge-flight,.reward-use-private,.reward-receipt-badge-pending').count(),s['key']
        if s['queued']:
            assert badge_landed and 'private-badge-flight:'+item in trace,(s['key'],trace)
            p.wait_for_timeout(560)
            p.evaluate("qaInject",{**s,'receipt':None,'events':s['later_events']})
            deadline=time.monotonic()+14;idle_since=None
            while time.monotonic()<deadline:
                sample=p.evaluate("qaSample()");marks.update(sample['marks'])
                if not sample['running']:
                    idle_since=idle_since or time.monotonic()
                    if time.monotonic()-idle_since>=.70:break
                else:idle_since=None
                p.wait_for_timeout(65)
            else:raise AssertionError(('later motion',s['key']))
        trace=p.evaluate('qaGiftTrace')
        # Every effect must demonstrate its actual final destination in the
        # original rendering system as well as the newly added reward morph.
        if item in ('land-mine',) or (item=='freeze' and s['key'].startswith('08')):
            assert 'tile-flight:'+item in trace,(s['key'],trace)
        elif not s['queued']:
            if item in ('friendly-fire','teleport','swap-place','cleanse'):
                assert 'shared-flight:'+item not in trace,(s['key'],trace)
                assert 'accent:'+item in marks,(s['key'],marks)
                if item=='friendly-fire':assert 'banner:friendly-fire' in marks
            else:
                assert 'shared-flight:'+item in trace,(s['key'],trace)
                if item=='dash':assert 'dash-attached-while-moving' in marks,(s['key'],marks)
                elif item=='gravity':assert {'gravity-attached-while-moving','gravity-icon-collapse'}<=marks,(s['key'],marks)
                else:assert 'badge:0:'+item in marks,(s['key'],marks)
        # Existing scene checks still apply, except pre-roll Double Dice's
        # pickup happens before the modal and is covered in the old suite.
        expected=set(s['checks'])
        if s['key'].startswith('20'):expected-={'transfer:gift','accent:gift','trail:dash'}
        if s['key'].startswith('04'):expected|={'badge:0:shield-trap','transfer:shield-trap'}
        # MutationObserver proves transfer even if a non-blocking sample misses
        # an unusually short animation frame.
        for t in trace:
            if t.startswith('shared-flight:'):marks.add('transfer:'+t.split(':',1)[1])
        missing=expected-marks
        assert not missing,(s['key'],sorted(missing),sorted(marks),trace)
        p.wait_for_timeout(650)
        cdp.send('Page.stopScreencast');cdp.detach()
        path=OUT/('gift-use-'+s['key']+'.gif');save(tracks,path)
        manifest.append({'key':s['key'],'title':s['title'],'item':item,'source':s['receipt']['source'],'gif':path.name,'bytes':path.stat().st_size,'marks':sorted(marks),'trace':trace})
        (OUT/'gift-use-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
        print('PASS',s['key'],path.stat().st_size,flush=True)
    assert not errors,errors
    browser.close()
    print('PASS',len(manifest),'gift Use outcomes (including variants)',flush=True)

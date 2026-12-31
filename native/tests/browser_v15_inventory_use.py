"""V15 Keep -> inspect -> Use: real UI + deterministic receipt/landing fixtures.
The older multiplayer suites independently exercise real server actions/privacy.
"""
from home_setup_navigation import setup_players
import base64,io,os,time
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_all_powerups_capture import BASE,OUT,INIT_JS,notice,log,move,patch,wait
def save(track,path):
    imgs=[];dur=[]
    for i,(t,data) in enumerate(track):
        if i%3:continue
        im=Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB')
        imgs.append(im.quantize(colors=96));dur.append(max(30,min(400,int((track[min(i+3,len(track)-1)][0]-t)*1000))) if i+3<len(track) else 450)
    assert len(imgs)>5
    imgs[0].save(path,save_all=True,append_images=imgs[1:],duration=dur,loop=0,optimize=True)
    assert path.stat().st_size<4_800_000,path.stat().st_size
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for w in (390,320,1440):
        p=browser.new_page(viewport={'width':w,'height':844},has_touch=w<900,device_scale_factor=1)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(BASE);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu')
        p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#create').click()
        wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'");p.evaluate(INIT_JS)
        p.evaluate("""()=>{const n=structuredClone(state);n.players.sort((a,b)=>Number(b.id===session.playerId)-Number(a.id===session.playerId));n.version++;applyState(n);
        window.trace=[];new MutationObserver(es=>{for(const e of es)for(const n of e.addedNodes){if(n.nodeType!==1)continue;for(const sel of ['.reward-use-reveal','.reward-use-badge-flight','.effect-transfer','.trap-placement-flight','.power-accent'])for(const x of [n,...n.querySelectorAll(sel)].filter(x=>x.matches(sel)))trace.push([sel,x.dataset.item])}}).observe(document.body,{subtree:true,childList:true})}""")
        scenarios=[
          ('new-shield','shield',{},[notice('shield',effects=patch(0,shield=2))],'.effect-transfer'),
          ('refresh-reverse','reverse-dice',patch(0,reverse=1),[log('Ayu menyiapkan Reverse Dice untuk roll berikutnya',effects=patch(0,reverse=2))],None),
          ('new-reverse','reverse-dice',{},[log('Ayu menyiapkan Reverse Dice untuk roll berikutnya',effects=patch(0,reverse=2))],'.reward-use-badge-flight'),
          ('dash','dash',{},[notice('dash'),move(0,32,38,'Dash',800)],'.power-accent'),
          ('land-mine','land-mine',{},[notice('land-mine'),log('Land Mine di 32',board={'bombs':{'32':{'owner':0,'armed':False,'remainingHits':1,'initialHits':1}}})],'.trap-placement-flight')]
        for key,item,effects,events,expected in scenarios:
            scene=dict(key=key,item=item,positions=[32,46],effects=effects,board={},events=events)
            p.evaluate('qaSetup',scene)
            p.evaluate("""item=>{busy=false;const n=structuredClone(state);n.players[0].inventory=[item];n.players[0].inventoryCount=1;n.inventoryUseProblems=[null];n.version++;applyState(n);trace=[];window.testReceipt=null}""",item)
            assert p.locator('#inventory-slots .filled b').inner_text()=='🎁'
            frames=[];cdp=None
            if w==390:
                cdp=p.context.new_cdp_session(p)
                def on(e):
                    frames.append((e['metadata'].get('timestamp',time.time()),e['data']))
                    try:cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
                    except Exception:pass
                cdp.on('Page.screencastFrame',on);cdp.send('Page.startScreencast',{'format':'jpeg','quality':80,'maxWidth':390,'maxHeight':844,'everyNthFrame':1})
            if w<900:p.locator('#mobile-inventory').click();p.wait_for_timeout(250)
            p.locator('#inventory-slots .filled').click();wait(p,"$('item-dialog').open")
            assert p.locator('#item-detail-icon').inner_text()==p.evaluate("names["+repr(item)+"][0]")
            p.wait_for_timeout(350)
            # Drive the actual Use button handler to the ACK presentation path.
            # This fixture replaces only the transport, never the animation.
            p.evaluate("""s=>{window.origApi=api;api=async()=>{throw Error('unused fixture transport')};window.origAct=act;act=async(action)=>{testReceipt=action;busy=true;qaInject({...s,receipt:{outcome:'used',item:s.item,source:'Inventory',number:0,remaining:0,detail:'Efek diterapkan'}});const n=structuredClone(state);n.players[0].inventory=[];n.players[0].inventoryCount=0;n.inventoryUseProblems=[];n.version++;applyState(n);busy=false;return true}}""",scene)
            p.locator('#item-use').click()
            wait(p,"testReceipt?.type==='use_item' && !$('item-dialog').open")
            assert p.evaluate("!document.body.classList.contains('drawer-inventory')")
            wait(p,"!rewardReceiptTransition&&!boardCache.get($('game-board')).running")
            p.wait_for_timeout(650)
            trace=p.evaluate('trace');assert ['.reward-use-reveal',item] in trace,(key,trace)
            if expected:assert [expected,item] in trace,(key,trace)
            if key=='refresh-reverse':
                assert ['.reward-use-badge-flight',item] not in trace and ['.effect-transfer',item] not in trace,trace
                assert p.locator('.motion-token[data-player-id="'+p.evaluate('qaIds[0]')+'"] [data-effect=reverse-dice]').get_attribute('data-remaining')=='2'
            if key=='dash':assert ['.effect-transfer',item] in trace and not p.locator('.effect-attachment[data-item=dash]').count()
            p.evaluate("()=>{api=origApi;act=origAct;busy=false}")
            if cdp:
                cdp.send('Page.stopScreencast');cdp.detach();save(frames,OUT/('inventory-'+key+'.gif'))
            print('PASS',w,key,trace,flush=True)
        # A known capped item is still inspectable, but Use is genuinely disabled.
        p.evaluate("qaSetup",{**scene,'effects':patch(0,reverse=2),'board':{}})
        p.evaluate("""()=>{busy=false;const n=structuredClone(state);n.players[0].inventory=['reverse-dice'];n.players[0].inventoryCount=1;n.inventoryUseProblems=['Efek sudah mencapai batas maksimum. Item tetap tersimpan.'];n.version++;applyState(n);openInventoryDetail(0)}""")
        assert p.locator('#item-use').is_disabled() and 'batas maksimum' in p.locator('#item-use-help').inner_text()
        assert p.evaluate("state.players[0].inventory[0]==='reverse-dice'")
        p.locator('#item-close').click()
        assert not errors,errors
        p.close()
    browser.close()

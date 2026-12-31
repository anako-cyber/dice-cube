"""Local snapshot presentation regression for the tiny attached Freeze thaw.

Real browser: exercise the actual view-model update, both board and podium,
nonzero counter, expiry, and reduced motion. Capture browser frames at mobile.
"""
import base64,io,os,pathlib,sys,time
from PIL import Image
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8786'
assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ.get('QA_OUTPUT','/tmp'));out.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=10000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(20)
    raise AssertionError(expr)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in (390,320,1440):
        p=browser.new_page(viewport={'width':width,'height':900},has_touch=width<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('Ayu');p.locator('#mode-powerups').click();p.locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#create').click()
        wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
        p.evaluate("""()=>{busy=true;stopLive();polling=true;motionPreference='reduced';syncMotionPreference();
          window.freezeFixture=(pos,count)=>{const n=structuredClone(state);n.phase='pre_roll';n.openingUntilMs=0;n.motionUntilMs=0;n.pending=null;n.friendlyFire=0;n.players.forEach((x,i)=>{x.position=i===0?pos:44;x.locked=false;x.winner=false;Object.assign(x,{shield:0,trapShield:0,reverse:0,breakLadder:0,freeze:i===0?count:0,extra:0,extraNext:0,anchor:false,charm:0,heavy:0})});n.version++;applyState(n)};
          freezeFixture(35,2);window.qaActor=state.players[0].id;
        }""")
        for position in (35,0):
            p.evaluate("(pos)=>{motionPreference='reduced';syncMotionPreference();freezeFixture(pos,2);motionPreference='full';syncMotionPreference()}",position)
            root='#game-board .motion-token' if position else '#start-tokens .start-pawn'
            badge=p.locator(root+' [data-effect="freeze"]')
            assert badge.count()==1
            p.evaluate("(pos)=>freezeFixture(pos,1)",position)
            assert badge.get_attribute('data-remaining')=='1' and not badge.evaluate("x=>x.classList.contains('visual-fading')")
            box=badge.bounding_box();assert box and box['width']<35
            frames=[];cdp=None
            if width==390 and position==35:
                cdp=p.context.new_cdp_session(p)
                def capture(e):
                    frames.append((e['metadata'].get('timestamp',time.time()),e['data']));cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
                cdp.on('Page.screencastFrame',capture);cdp.send('Page.startScreencast',{'format':'jpeg','quality':90,'maxWidth':390,'maxHeight':900,'everyNthFrame':1});p.wait_for_timeout(120)
            p.evaluate("(pos)=>freezeFixture(pos,0)",position)
            assert badge.count()==1
            detail=badge.evaluate("""e=>{const a=getComputedStyle(e),b=getComputedStyle(e,'::before'),c=getComputedStyle(e,'::after'),ice=getComputedStyle(e.querySelector('.pawn-effect-icon'));return {fading:e.classList.contains('badge-thaw'),shell:a.animationName,drops:[b.animationName,c.animationName],ice:ice.animationName,width:parseFloat(b.width),height:parseFloat(b.height),pos:b.position}}""")
            assert detail=={'fading':True,'shell':'badge-thaw-shell','drops':['badge-water-drop','badge-water-drop'],'ice':'badge-ice-melt','width':2,'height':3,'pos':'absolute'},detail
            wait(p,"(()=>{const e=document.querySelector('"+root+" [data-effect=freeze].badge-thaw');if(!e)return false;const b=getComputedStyle(e,'::before');return b.transform!=='none'&&parseFloat(b.opacity)>0})()",300)
            wait(p,"!document.querySelector('#game-board .motion-token [data-effect=freeze],#start-tokens .start-pawn [data-effect=freeze]')")
            if cdp:
                p.wait_for_timeout(100);cdp.send('Page.stopScreencast');cdp.detach()
                assert len(frames)>5,len(frames)
                crop=(max(0,int(box['x'])-28),max(0,int(box['y'])-25),min(width,int(box['x']+box['width'])+28),min(900,int(box['y']+box['height'])+30))
                ims=[];dur=[]
                for i,(t,data) in enumerate(frames):
                    img=Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB').resize((width,900))
                    ims.append(img.crop(crop).resize(((crop[2]-crop[0])*4,(crop[3]-crop[1])*4),Image.Resampling.NEAREST).quantize(colors=128))
                    dur.append(max(25,min(250,round((frames[i+1][0]-t)*1000))) if i+1<len(frames) else 450)
                ims[0].save(out/'Dice-Cube-v12-freeze-melt-zoom.gif',save_all=True,append_images=ims[1:],duration=dur,loop=0,optimize=True)
            # Reduced motion removes the visual without any residual drops.
            p.evaluate("(pos)=>{motionPreference='reduced';syncMotionPreference();freezeFixture(pos,1);freezeFixture(pos,0)}",position)
            assert badge.count()==0
        assert not errors,errors
        print(f'PASS {width}px Freeze counter, attached ice melt + 2 tiny drops, removal, podium & board, reduced motion',flush=True)
        p.close()
    browser.close()

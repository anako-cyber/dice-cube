"""Verify frame fire follows the authoritative presented count, without layout
shifts, obscuring cells, or repeating animations under reduced motion.
Preview is captured from the actual browser with deterministic state fixtures.
"""
import io, os, pathlib, sys, time
from PIL import Image
from playwright.sync_api import sync_playwright
from home_setup_navigation import setup_players

base=sys.argv[1];assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def wait(p,expr):p.wait_for_function('()=>Boolean('+expr+')',timeout=12000,polling=20)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for w,h in [(320,800),(390,844),(1440,900)]:
        p=browser.new_page(viewport={'width':w,'height':h},has_touch=w<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#turn-order-select').select_option('join');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
        p.evaluate("""()=>{stopLive();motionPreference='reduced';syncMotionPreference();const n=structuredClone(state);n.players.forEach((q,i)=>Object.assign(q,{position:i?97:20,locked:false}));Object.assign(n,{phase:'pre_roll',openingUntilMs:0,motionUntilMs:0,friendlyFire:0,deadline:Math.floor(Date.now()/1000)+30,boxes:[42],bombs:{},freezeTraps:{}});n.version++;applyState(n);motionPreference='full';syncMotionPreference();window.setFire=(count)=>{const r=boardCache.get($('game-board'));presentEffectState(r,{players:structuredClone(state.players),rankings:state.rankings||[],...r.presentedEffects,friendlyFire:count})};window.rect=()=>{const b=$('game-board').getBoundingClientRect(),c=$('game-board').querySelector('.cell').getBoundingClientRect(),f=$('ff').getBoundingClientRect(),s=$('ff-fire-ring').getBoundingClientRect(),l=document.querySelector('.latest-events').getBoundingClientRect();return {b:[b.x,b.y,b.width,b.height],cell:[c.x,c.y,c.width,c.height],f:[f.left,f.top,f.right,f.bottom],ring:[s.left,s.top,s.right,s.bottom],live:l.bottom,opacity:parseFloat(getComputedStyle($('ff-fire-ring')).opacity),active:$('ff-fire-ring').closest('.board-shell').classList.contains('ff-active'),n:$('ff').dataset.rolls,rim:getComputedStyle($('ff-fire-ring'),'::before').borderTopWidth,flames:[...$('ff-fire-ring').children].map(x=>{const a=x.getBoundingClientRect();return {rect:[a.left,a.top,a.right,a.bottom],pointer:getComputedStyle(x).pointerEvents,anim:x.getAnimations().length}})}}}""")
        wait(p,"$('toast').classList.contains('hidden')");p.wait_for_timeout(350);before=p.evaluate('rect()');assert before['opacity']==0 and not before['active'],before
        p.evaluate('setFire(5)');p.wait_for_timeout(350);now=p.evaluate('rect()');assert now['active'] and now['opacity']>.99 and now['n']=='5',now
        assert before['b']==now['b'] and before['cell']==now['cell'],(before,now)
        assert now['f'][1]>=now['live']-1 and now['f'][3]<=now['b'][1]+2,now
        # Flames stay within board-shell and the actual border of the board,
        # never intersecting the first tile. All four edges animate.
        x,y,bw,bh=now['b'];fl=now['flames'];border=p.evaluate("parseFloat(getComputedStyle($('game-board')).borderTopWidth)")
        assert len(fl)==4 and all(v['pointer']=='none' and v['anim']>0 for v in fl),now
        assert fl[0]['rect'][3]<=y-4 and fl[1]['rect'][0]>=x+bw+4 and fl[2]['rect'][1]>=y+bh+4 and fl[3]['rect'][2]<=x-4,now
        assert now['rim']=='2px'  # continuous corner-spanning base outside wood
        assert now['ring'][0]>=0 and now['ring'][2]<=w,now
        assert p.locator('#map-name').evaluate('(el)=>el.scrollWidth<=el.clientWidth+1')
        if w>=900:assert p.evaluate("$('start-tokens').getBoundingClientRect().bottom<=document.querySelector('.game-main').getBoundingClientRect().bottom+1")
        p.screenshot(path=str(out/f'Friendly-Fire-{w}.png'))
        frames=[]
        # Screen recording of appearance, decrement, and extinction.
        if w==390:
            p.evaluate('setFire(0)');p.wait_for_timeout(300)
            capture=lambda:frames.append(Image.open(io.BytesIO(p.screenshot())).convert('RGB'))
            for step,count in enumerate((0,5,4,1,0)):
                p.evaluate('setFire',count)
                for _ in range(8):capture();p.wait_for_timeout(75)
            ims=[f.quantize(colors=160) for f in frames];ims[0].save(out/'Friendly-Fire-frame.gif',save_all=True,append_images=ims[1:],duration=110,loop=0,optimize=True,disposal=1)
            p.evaluate('setFire(3)')
        p.evaluate("()=>{motionPreference='reduced';syncMotionPreference()}");p.wait_for_timeout(50);assert all(v['anim']==0 for v in p.evaluate('rect()')['flames'])
        p.evaluate('setFire(0)');p.wait_for_timeout(300);end=p.evaluate('rect()');assert end['b']==before['b'] and end['opacity']==0 and not end['active'] and p.locator('#ff').is_hidden(),end
        assert not errors,errors
        print(f'PASS {w}px: four rim flames, full label, no tile cover or layout shift, reduced motion, fade-out',flush=True);p.close()
    browser.close()

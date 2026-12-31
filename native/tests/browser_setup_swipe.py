"""Real touch gestures and scroll chaining inside the match settings card."""
import os
import sys
from playwright.sync_api import sync_playwright

base = sys.argv[1]

def read(p):
    return p.evaluate("""()=>({page:scrollY,inner:$('setup-tab-body').scrollTop,
        max:$('setup-tab-body').scrollHeight-$('setup-tab-body').clientHeight})""")

def gesture(p, c, dy):
    # Real input rather than assigning scrollTop (which misses a scroll trap).
    r = p.locator('#setup-tab-body').bounding_box()
    x, y = r['x']+r['width']/2, r['y']+r['height']/2
    x,y=round(x),round(y)
    if c is None:
        p.mouse.move(x, y)
        p.mouse.wheel(0, -dy)
    else:
        c.send('Input.dispatchTouchEvent', {'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
        for i in range(1, 11):
            c.send('Input.dispatchTouchEvent', {'type':'touchMove','touchPoints':[{'x':x,'y':y+dy*i/10}]})
            p.wait_for_timeout(30)
        c.send('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]})
    p.wait_for_timeout(500)

def align(p):
    p.locator('#home-game-setup').evaluate('(e)=>e.scrollIntoView({block:"start",behavior:"instant"})')
    p.wait_for_timeout(150)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for w,h in [(320,640),(390,844),(768,1024),(1440,900)]:
        touch=w<1000
        p=browser.new_page(viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch,reduced_motion='reduce')
        p.goto(base)
        p.locator('#home-quick-create').click()
        p.wait_for_timeout(200)
        c=p.context.new_cdp_session(p) if touch else None
        p.locator('#setup-tab-players').click()
        align(p)
        # A fitting tab must never trap the page swipe.
        s=read(p)
        assert s['max']==0,(w,s)
        gesture(p,c,100)
        t=read(p)
        assert t['page']<s['page'] and t['inner']==0,(w,'short tab upward',s,t)
        gesture(p,c,-100)
        u=read(p)
        assert u['page']>t['page'] and u['inner']==0,(w,'short tab downward',t,u)
        # A longer tab should scroll internally first, then chain at both ends.
        p.locator('#setup-tab-arena').click()
        align(p)
        p.locator('#home-random-details summary').click()
        p.locator('#setup-tab-body').evaluate('(e)=>e.scrollTop=0')
        align(p)
        s=read(p)
        assert s['max']>40,(w,s)
        footer=p.locator('#create').bounding_box()
        gesture(p,c,-100)
        t=read(p)
        assert t['inner']>s['inner'] and t['page']==s['page'],(w,'inner scroll',s,t)
        assert p.locator('#create').bounding_box()==footer,(w,'footer moved during internal scroll')
        for _ in range(10):
            if read(p)['inner']>=read(p)['max']-1: break
            gesture(p,c,-100)
        assert read(p)['inner']>=read(p)['max']-1,(w,'reach bottom',read(p))
        # Desktop may have reached the document bottom; test upward chain on all.
        if p.evaluate('scrollY < document.scrollingElement.scrollHeight-innerHeight-20'):
            s=read(p)
            for _ in range(3):
                gesture(p,c,-100);t=read(p)
                if t['page']>s['page']: break
            assert t['page']>s['page'],(w,'bottom chain',s,t)
        align(p)
        p.locator('#setup-tab-body').evaluate('(e)=>e.scrollTop=0')
        p.wait_for_timeout(100)
        s=read(p);gesture(p,c,100);t=read(p)
        assert t['page']<s['page'],(w,'top chain',s,t)
        print('PASS',w,h,'short tab + inner scroll + chained page scroll',flush=True)
        p.close()
    browser.close()

"""Two small transient icons mark the real Swap participants on every layout."""
from home_setup_navigation import setup_players
import os,time
from playwright.sync_api import sync_playwright
from browser_all_powerups_capture import BASE,INIT_JS,notice,move,scene,wait
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for w in (320,390,1440):
        p=b.new_page(viewport={'width':w,'height':844},has_touch=w<900)
        p.goto(BASE);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu')
        p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'");p.evaluate(INIT_JS)
        fixture=scene("swap-pair","swap-place","Swap","two real targets",positions=(32,46),events=[notice('swap-place'),move(0,32,46,'Swap',750,pair=True),move(1,46,32,'Swap',750)])
        p.evaluate('qaSetup',fixture);p.evaluate('qaInject',fixture)
        seen=set();deadline=time.monotonic()+10
        while time.monotonic()<deadline:
            x=p.evaluate("qaSample()");seen.update(x['marks'])
            if not x['running'] and 'swap-icons-cleared' in seen:break
            p.wait_for_timeout(35)
        required={'swap-icons-before','swap-icons-moving','swap-icons-small','swap-icons-cleared','swap-together','pos:0:46','pos:1:32'}
        assert required<=seen,(w,required-seen,seen)
        assert p.locator('.swap-side-icon').count()==0
        # A failed swap provides no victim and must not show a fake pair.
        failed={**fixture,'events':[notice('swap-place')]}
        p.evaluate('qaSetup',failed);p.evaluate('qaInject',failed)
        wait(p,"!boardCache.get($('game-board')).running")
        assert not p.locator('.swap-side-icon').count()
        print('PASS',w,'paired icons before and during movement, small, cleaned; failed swap has no pair',flush=True)
        for start,end,expected in [(32,45,'up'),(45,23,'down')]:
            gravity=scene("gravity-visual","gravity","Gravity",expected,positions=(start,56),events=[notice('gravity'),move(0,start,end,'Gravity',760)])
            p.evaluate('qaSetup',gravity);p.evaluate('qaInject',gravity)
            seen=set();dirs=set();deadline=time.monotonic()+10
            while time.monotonic()<deadline:
                sample=p.evaluate("qaSample()");seen.update(sample['marks'])
                d=p.evaluate("document.querySelector('.motion-token[data-motion-source=Gravity] .effect-attachment[data-item=gravity]')?.dataset.gravityDirection")
                if d:dirs.add(d)
                if not sample['running'] and not p.locator('.effect-attachment[data-item=gravity]').count():break
                p.wait_for_timeout(32)
            assert dirs=={expected},(w,expected,dirs)
            assert {'gravity-attached-while-moving','gravity-icon-collapse','pos:0:'+str(end)}<=seen,(w,expected,seen)
            assert p.locator('.effect-attachment[data-item=gravity]').count()==0
        print('PASS',w,'Gravity both directions, live pull and collapse, no persistent icon',flush=True)
        p.close()
    b.close()

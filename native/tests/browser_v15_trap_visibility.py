"""A trap placed in an occupied cell remains recognizable, even in a cluster."""
from home_setup_navigation import setup_players
import os
from playwright.sync_api import sync_playwright
from browser_all_powerups_capture import BASE,OUT,INIT_JS,wait,mine
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for w in (320,390,1440):
        p=b.new_page(viewport={'width':w,'height':844},has_touch=w<900)
        p.goto(BASE);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu')
        p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('6');p.locator('#bots').select_option('5');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'");p.evaluate(INIT_JS)
        single={}
        for kind,field in [('bomb','bombs'),('freeze','freezeTraps')]:
            for count in (1,6):
                scene={'positions':[52]*count+[45,55,65,75,85][:6-count],'effects':{},'board':{field:{'52':mine(0,False)}}}
                p.evaluate('qaSetup',scene)
                result=p.evaluate("""kind=>{const icon=document.querySelector('#game-board .cell[data-pos="52"] .'+kind+' .board-item-symbol'),cell=icon.closest('.cell'),b=icon.getBoundingClientRect(),c=cell.getBoundingClientRect();const pawns=[...document.querySelectorAll('#game-board .motion-token[data-position="52"]:not(.motion-hidden) > .token')].map(e=>e.getBoundingClientRect());let visible=0,total=0;for(let x=b.left+0.5;x<b.right;x+=1)for(let y=b.top+0.5;y<b.bottom;y+=1){total++;if(!pawns.some(a=>x>=a.left&&x<=a.right&&y>=a.top&&y<=a.bottom))visible++}const label=icon.parentElement.querySelector('.board-item-badge'),q=label.getBoundingClientRect(),overlap=Math.max(0,Math.min(b.right,q.right)-Math.max(b.left,q.left))*Math.max(0,Math.min(b.bottom,q.bottom)-Math.max(b.top,q.top));return {counterFont:parseFloat(getComputedStyle(label).fontSize),counterUpper:q.top+q.height/2<b.top+b.height/2,counterRight:q.left+q.width/2>b.left+b.width/2,counterOverlap:overlap/(b.width*b.height),visible,total,ratio:visible/total,inside:b.left>=c.left-1&&b.right<=c.right+1&&b.top>=c.top-1&&b.bottom<=c.bottom+1,pawns:pawns.length,width:b.width,cellWidth:c.width,pawnWidth:pawns[0]?.width,centerDx:Math.abs(b.left+b.width/2-c.left-c.width/2),centerDy:Math.abs(b.top+b.height/2-c.top-c.height/2),relativeX:(b.left+b.width/2-c.left)/c.width,opacity:getComputedStyle(icon).opacity}}""",kind)
                assert result['inside'] and result['pawns']==count and (result['ratio']>=.20 if count==1 or kind=='freeze' else result['ratio']>=.12),(w,kind,count,result)
                assert .60<=result['relativeX']<=.75 and result['width']<=result['cellWidth']*.80,(w,kind,count,result)
                assert result['counterFont']<=8 and result['counterUpper'] and result['counterRight'] and result['counterOverlap']<.25,(w,kind,count,result)
                if count==1:single[kind]=result
                if w==390 and kind=='bomb':p.screenshot(path=str(OUT/('bomb-visible-'+str(count)+'.png')))
                print('PASS',w,kind,count,result,flush=True)
        assert abs(single['bomb']['relativeX']-single['freeze']['relativeX'])<.025 and abs(single['bomb']['width']-single['freeze']['width'])<=2,(w,single)
        # A gift or mine appearing/disappearing must not shift the right-hand
        # Freeze Trap slot; the crossfade target uses the same grid.
        positions=[52,45,55,65,75,85]
        frozen={'positions':positions,'effects':{},'board':{'freezeTraps':{'52':mine(0,False)}}}
        p.evaluate('qaSetup',frozen)
        center=lambda:p.evaluate("""()=>{const a=document.querySelector('#game-board .cell[data-pos="52"] .freeze .board-item-symbol').getBoundingClientRect();return [a.left+a.width/2,a.top+a.height/2]}""")
        before=center()
        p.evaluate('qaSetup',{**frozen,'board':{**frozen['board'],'bombs':{'52':mine(1,True)},'boxes':[52]}})
        after=center()
        assert max(abs(a-b) for a,b in zip(before,after))<1,(w,before,after)
        print('PASS',w,'Freeze slot stable with other items',flush=True)
        p.close()
    b.close()

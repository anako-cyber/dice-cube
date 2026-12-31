"""Real local mystery box: private WSS acknowledgement, one receipt, correct keep."""
from home_setup_navigation import setup_players
import os,sys,time
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8783'
assert urlparse(base).hostname in ('127.0.0.1','localhost','::1')
def wait(p,expr,timeout=15000):
    until=time.monotonic()+timeout/1000
    while time.monotonic()<until:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(50)
    raise AssertionError(expr)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    p,q=[b.new_page(viewport={'width':w,'height':844}) for w in (1200,390)]
    pages=[p,q];errors=[]
    for i,page in enumerate(pages):
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base,wait_until='networkidle');page.wait_for_selector('#home-board .cell')
        page.locator('#nickname').fill('RewardQA'+str(i))
        page.evaluate("()=>{motionPreference='reduced';syncMotionPreference()}")
    p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#tempo-select').select_option('fast')
    p.locator('#create').click();wait(p,"session!==null&&state.phase==='lobby'")
    q.locator('#join-code').fill(p.evaluate('session.code'));q.locator('#join').click();wait(q,"session!==null&&state.phase==='lobby'")
    for page in pages:wait(page,"realtime.ready")
    q.locator('#ready').click();wait(p,"state.players.every(x=>x.ready||x.id===state.hostId)")
    p.locator('#start').click()
    for page in pages:wait(page,"state.phase==='pre_roll'")
    for _ in range(32):
        wait(p,"!sharedMotionLocked()&&(state.phase==='pre_roll'||state.phase==='decision'||state.phase==='game_over')",20000)
        phase=p.evaluate('state.phase')
        if phase=='decision':break
        assert phase!='game_over','room ended before gift'
        actor=next(page for page in pages if page.evaluate('state.currentId===session.playerId'))
        wait(actor,"!sharedMotionLocked()&&!$('roll').disabled")
        old=p.evaluate('state.rollNumber')
        actor.evaluate('requestRoll()')
        wait(p,f"state.rollNumber>{old}")
    else:raise AssertionError('no mystery box in bounded real rolls')
    owner=next(page for page in pages if page.evaluate('state.pending?.playerId===session.playerId'))
    observer=next(page for page in pages if page is not owner)
    wait(owner,"!sharedMotionLocked()&&$('reward-dialog').open")
    assert owner.evaluate("state.pending.item===null&&$('reward-icon').textContent==='🎁'")
    assert observer.evaluate("state.pending.item===null&&state.pending.source===null&&state.pending.number===null")
    held=[]
    def capture(route):
        data=route.request.post_data_json
        if data and data.get('action',{}).get('type')=='decision':held.append(route)
        else:route.continue_()
    owner.route('**/api/action/**',capture)
    owner.evaluate("""()=>{
      window.rewardOverlap=false;window.rewardFirstPaint=false;
      const observe=()=>{const f=$('reward-feedback'),d=$('reward-dialog'),shown=!f.classList.contains('hidden');
        if(shown){window.rewardFirstPaint=true;const css=getComputedStyle(d);if(css.display!=='none'&&Number(css.opacity)>0)window.rewardOverlap=true;}
        if(!window.rewardFirstPaint)requestAnimationFrame(observe);
      };requestAnimationFrame(observe);
    }""")
    owner.locator('#reward-actions [data-choice=keep]').click()
    owner.wait_for_timeout(80)
    assert len(held)==1 and owner.locator('#reward-actions [data-choice=keep]').is_disabled()
    assert not owner.locator('#reward-actions [data-choice=keep]').evaluate("e=>e.classList.contains('action-slow')")
    response=held[0].fetch();assert response.ok,response.text()
    wait(owner,"pendingAction?.confirmed&&pendingAction.receiptShown")
    wait(owner,"!$('reward-dialog').open")
    wait(owner,"!$('reward-feedback').classList.contains('hidden')&&window.rewardFirstPaint")
    assert owner.evaluate("!window.rewardOverlap&&getComputedStyle($('reward-dialog')).display==='none'")
    receipt=owner.evaluate("state.ackRewardReceipt")
    assert receipt['outcome']=='kept' and receipt['item']=='sealed',receipt
    assert observer.evaluate("state.ackRewardReceipt===null")
    owner.wait_for_timeout(500)
    held.pop(0).fulfill(response=response)
    wait(owner,"!busy&&!pendingAction")
    assert owner.evaluate("state.players.find(x=>x.id===session.playerId).inventoryCount===1")
    assert not errors,errors
    print('PASS real reward: WSS receipt before delayed HTTP, blind item, close old box before receipt, one stored reward, observer receives no private receipt',flush=True)
    b.close()

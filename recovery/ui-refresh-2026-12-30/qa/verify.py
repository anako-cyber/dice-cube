from playwright.sync_api import sync_playwright
from pathlib import Path
import os
import json
BASE='http://127.0.0.1:8769'
CHROME=os.environ.get('CHROMIUM_EXECUTABLE','/usr/bin/chromium')
def check(p,expr,msg):
 assert p.evaluate(expr),msg
def boot(b,w,h,reduce='no-preference'):
 p=b.new_page(viewport={'width':w,'height':h},has_touch=w<600,is_mobile=w<600,reduced_motion=reduce)
 # Every request stays in the isolated local test. Treat emote errors as unavailable preview images.
 p.route('**/*',lambda route:route.continue_() if route.request.url.startswith(BASE) else route.abort())
 p.goto(BASE,wait_until='networkidle');p.wait_for_selector('#home-board .cell');return p
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=CHROME,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for w,h in [(1920,1080),(1440,900),(1280,720),(1024,768),(768,1024),(390,844),(375,667),(320,700)]:
  p=boot(b,w,h)
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  check(p,"document.documentElement.scrollWidth<=innerWidth",f'{w}: horizontal overflow')
  check(p,"document.querySelectorAll('#home-board .cell').length===100",f'{w}: invalid board')
  p.locator('#mode-classic').click();check(p,"$('mode-classic').getAttribute('aria-pressed')==='true' && $('power-options').classList.contains('hidden')",'classic mode')
  p.locator('#mode-powerups').click();check(p,"$('mode-powerups').getAttribute('aria-pressed')==='true' && !$('power-options').classList.contains('hidden')",'power mode')
  for i in range(5):
   p.locator('#map-preset-list button').nth(i).click()
   check(p,"document.querySelectorAll('#map-preset-list button[aria-pressed=true]').length===1 && document.querySelectorAll('#home-board .cell').length===100",'map selection')
  p.locator('.profile-panel summary').click();p.locator('#nickname').fill('QA Test');p.locator('#avatars button').nth(2).click()
  check(p,"$('profile-preview').textContent.includes('QA Test') && document.querySelectorAll('#avatars button[aria-pressed=true]').length===1",'profile')
  p.locator('#profile-color').evaluate("(e)=>{e.value='#32a4c8';e.dispatchEvent(new Event('input',{bubbles:true}))}")
  check(p,"$('profile-color-hex').textContent==='#32A4C8'",'custom color')
  p.locator('.profile-panel summary').click();p.locator('.advanced-rules summary').click();p.locator('#hardcore').check();p.locator('#bomb-opt').check();check(p,"!$('bomb-limit-label').classList.contains('hidden')",'advanced')
  p.locator('.advanced-rules summary').click();p.locator('#max-players').select_option('6');p.locator('#bots').select_option('3')
  p.locator('#save-preset').click();check(p,"$('preset-select').options.length===2",'save preset')
  p.locator('#mode-classic').click();p.locator('#preset-select').select_option('0');check(p,"roomMode==='powerups' && $('max-players').value==='6' && $('bots').value==='3' && $('hardcore').checked",'load preset')
  p.locator('#home-dice-settings').click();check(p,"$('dice-settings-dialog').open",'dice studio');p.locator('#dice-settings-close').click()
  p.locator('#home-guide').click();check(p,"!$('guide-screen').classList.contains('hidden')",'guide');p.locator('#guide-back').click()
  check(p,"document.documentElement.scrollWidth<=innerWidth",'overflow after interactions')
  # Existing pending system across home, reward, nav and room buttons at different widths.
  results=p.evaluate("""()=>{const ids=['create','join','random-map','save-preset','home-dice-settings'];return ids.map(id=>{
   const b=$(id),before=b.getBoundingClientRect(),clear=markButtonBusy(b,'Memproses permintaan…'),l=b.querySelector('.button-busy-layer'),r=l.getBoundingClientRect(),dot=l.querySelector('.button-busy-spinner').getBoundingClientRect();const ok=b.disabled&&b.getAttribute('aria-busy')==='true'&&l.querySelectorAll('.busy-dot').length===3&&Math.abs(before.width-b.getBoundingClientRect().width)<1&&Math.abs(before.height-b.getBoundingClientRect().height)<1&&r.left>=before.left-1&&r.right<=before.right+1&&dot.left>=before.left-1&&dot.right<=before.right+1;clear();return [id,ok,!b.disabled]})}""")
  assert all(x[1] and x[2] for x in results),(w,results)
  # Actual UI error recovery in local preview, no production action.
  p.locator('#random-map').click();p.wait_for_selector('#random-map.action-pending')
  assert p.locator('#create').is_disabled()
  p.wait_for_function("!$('random-map').classList.contains('action-pending')");check(p,"!$('create').disabled && $('toast').classList.contains('error')",'request failure reset')
  assert not errors,(w,errors)
  print('PASS viewport',w,h,'map/profile/preset/dice/guide/busy/error',flush=True)
  p.close()
 # Isolated presentation fixture uses the original card logic, with synthetic server acknowledgment.
 for reduced in ['no-preference','reduce']:
  p=boot(b,390,844,reduced);p.evaluate("""()=>{
   session={code:'QA',playerId:'me',token:'test'};
   const pending={playerId:'me',kind:'reward',number:1,source:'Board',remaining:1};
   state={code:'QA',matchId:'test',version:1,turn:1,rollNumber:1,phase:'decision',deadline:Date.now()/1000+15,players:[{id:'me',inventory:[]}],pending};
   refreshMotionControls=()=>renderReward();syncInventoryDetail=()=>{};poll=()=>{};flushLiveState=()=>{};applyState=(s)=>{state=s;renderReward()};
   api=async()=>{await new Promise(r=>setTimeout(r,450));return {state:{...state,version:2,players:[{id:'me',inventory:['shield']}],pending:{...pending,source:'Lucky',number:2,remaining:0}},rewardReceipt:{outcome:'kept',number:1,source:'Board',detail:'Tersimpan',remaining:1}}};
   renderReward();
  }""")
  check(p,"$('reward-dialog').open && $('reward-origin').textContent.includes('#1')",'first reward')
  check(p,"$('reward-timeout-label').textContent.includes('otomatis simpan')",'timeout label')
  p.locator('#reward-actions button[data-choice=keep]').click();check(p,"$('reward-dialog').open && $('reward-feedback').classList.contains('hidden')",'pending lock')
  p.wait_for_function("!$('reward-dialog').open && !$('reward-feedback').classList.contains('hidden')")
  check(p,"$('feedback-kicker').textContent.includes('#1') && !$('reward-dialog').open",'receipt after close')
  p.screenshot(path='reward-receipt-'+reduced+'.png')
  p.wait_for_function("$('reward-dialog').open && $('reward-origin').textContent.includes('#2')")
  check(p,"$('reward-feedback').classList.contains('hidden')",'no receipt overlap')
  p.screenshot(path='reward-next-'+reduced+'.png')
  # Error must preserve unresolved box, not fake success.
  p.evaluate("()=>{api=async()=>{await new Promise(r=>setTimeout(r,100));throw new Error('QA rejection')}}")
  p.locator('#reward-actions button[data-choice=discard]').click();p.wait_for_selector('#reward-dialog .action-error')
  check(p,"$('reward-dialog').open && $('reward-origin').textContent.includes('#2') && $('reward-feedback').classList.contains('hidden')",'failed decision')
  p.evaluate("state.players[0].inventory=['shield','freeze','dash'];renderReward();updateRewardTimeout()")
  check(p,"$('reward-timeout-label').textContent.includes('otomatis buang') && document.querySelector('#reward-actions [data-choice=keep]').disabled",'full timeout')
  print('PASS reward receipt sequencing, rejected action, pending timer / full inventory',reduced,flush=True)
  p.close()
 b.close()

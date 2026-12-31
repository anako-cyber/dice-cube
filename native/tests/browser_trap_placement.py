"""Private presentation fixtures in a local real room; actual server policy is unit tested.
The controlled HTTP rejection here verifies the ordinary UI error handling and item preservation.
"""
from home_setup_navigation import setup_players
import os,sys,pathlib,json
from playwright.sync_api import sync_playwright
base=sys.argv[1];assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def wait(p,expr):p.wait_for_function('()=>Boolean('+expr+')',timeout=12000)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
 for w in (390,320):
  p=b.new_page(viewport={'width':w,'height':844 if w==390 else 640},has_touch=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#turn-order-select').select_option('join');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
  p.evaluate("""()=>{stopLive();poll=async()=>{};motionPreference='reduced';syncMotionPreference();const n=structuredClone(state),me=n.players.find(p=>p.id===session.playerId);me.position=54;me.shield=1;me.inventory=['land-mine','freeze'];me.inventoryCount=2;n.currentId=me.id;n.phase='pre_roll';n.openingUntilMs=0;n.motionUntilMs=0;n.pending=null;n.version++;applyState(n);openInventoryDetail(0)}""")
  assert p.locator('#item-dialog').is_visible() and 'Petak tidak valid (kepala ular)' in p.locator('#item-use-help').inner_text()
  assert p.locator('#item-use').is_disabled() and p.locator('#item-use').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(69, 76, 87)'
  if w==390:p.wait_for_timeout(150);p.screenshot(path=str(out/'Dice-Cube-v12-invalid-mine-disabled.png'))
  assert 'kepala ular' not in p.locator('#item-detail-desc').inner_text() and 'START/FINISH' not in p.locator('#item-detail-desc').inner_text()
  r=[]
  def reject(route):
   data=route.request.post_data_json
   if data and data.get('action',{}).get('type')=='use_item':
    r.append(data);route.fulfill(status=400,content_type='application/json',body=json.dumps({'error':'Petak tidak valid: kepala ular tidak boleh dipasangi bom. Land Mine tetap tersimpan.'}))
   else:route.continue_()
  p.route('**/api/action/**',reject);p.evaluate("$('item-use').click()");p.wait_for_timeout(100);assert not r,'disabled action dispatched request'
  # Synthetic direct API action verifies stale/forged click handling separately.
  p.evaluate("()=>act({type:'use_item',slot:0},null,'')");wait(p,"!!document.querySelector('#item-dialog .action-error')&&!busy")
  assert len(r)==1 and p.locator('#item-dialog .action-error').inner_text().startswith('Petak tidak valid')
  assert p.evaluate("state.players.find(p=>p.id===session.playerId).inventory[0]==='land-mine'")
  if w==390:p.screenshot(path=str(out/'Dice-Cube-v12-invalid-mine-retained.png'))
  p.locator('#item-close').click();p.wait_for_timeout(200)
  p.evaluate("""()=>{const n=structuredClone(state),me=n.players.find(p=>p.id===session.playerId);me.position=37;n.version++;applyState(n);openInventoryDetail(0)}""");assert 'Petak tidak valid' not in p.locator('#item-use-help').inner_text();assert 'kepala ular' not in p.locator('#item-detail-desc').inner_text();assert p.locator('#item-use').is_enabled();assert p.locator('#item-use').evaluate('e=>getComputedStyle(e).backgroundImage')!='none'
  if w==390:p.wait_for_timeout(150);p.screenshot(path=str(out/'Dice-Cube-v12-normal-mine-clean.png'))
  p.locator('#item-close').click();p.wait_for_timeout(200)
  p.evaluate("""()=>{const n=structuredClone(state),me=n.players.find(p=>p.id===session.playerId);me.position=38;n.version++;applyState(n);openInventoryDetail(0)}""")
  assert 'Kaki tangga' in p.locator('#item-use-help').inner_text() and p.locator('#item-dialog .action-error').count()==0 and p.locator('#item-use').is_enabled()
  p.wait_for_timeout(200)
  if w==390:p.screenshot(path=str(out/'Dice-Cube-v12-ladder-foot-mine.png'))
  p.locator('#item-close').click();p.wait_for_timeout(200);p.evaluate('openInventoryDetail(1)')
  assert 'Kaki tangga' in p.locator('#item-use-help').inner_text() and p.locator('#item-dialog .action-error').count()==0 and p.locator('#item-use').is_enabled()
  p.wait_for_timeout(200)
  if w==390:p.screenshot(path=str(out/'Dice-Cube-v12-ladder-foot-freeze.png'))
  p.locator('#item-close').click();p.wait_for_timeout(200);p.evaluate("""()=>{const n=structuredClone(state);n.players.find(p=>p.id===session.playerId).position=54;n.version++;applyState(n)}""");p.evaluate("""()=>beginRewardReceipt({outcome:'kept',item:'sealed',source:'Board',number:2,remaining:0,detail:'Petak tidak valid: kepala ular tidak boleh dipasangi bom. Land Mine disimpan, tidak dikonsumsi.'})""");wait(p,"!$('reward-feedback').classList.contains('hidden')")
  assert 'Petak tidak valid' in p.locator('#feedback-detail').inner_text();p.wait_for_timeout(300);assert p.locator('#reward-feedback').is_visible()
  if w==390:p.screenshot(path=str(out/'Dice-Cube-v12-mine-reward-auto-kept.png'))
  assert not errors,errors;print('PASS',w,'invalid mine retained in UI + ladder foot hints for both traps + auto-kept receipt',flush=True);p.close()
 b.close()

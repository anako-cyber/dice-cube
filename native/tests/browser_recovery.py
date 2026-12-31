from playwright.sync_api import sync_playwright
import os,sys,re,time
from urllib.parse import urlparse
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8783'
assert urlparse(base).hostname in ('127.0.0.1','localhost','::1'), 'Local synthetic-room QA only'
chrome=os.environ.get('CHROMIUM_EXECUTABLE')
def wait_for(p,expr,timeout=10000):
 end=time.monotonic()+timeout/1000
 while time.monotonic()<end:
  if p.evaluate('()=>Boolean('+expr+')'):return
  p.wait_for_timeout(100)
 raise AssertionError(f'timeout {expr}')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for widths in [(1440,390),(390,1024)]:
  clients=[];errors=[];requests=[[],[]];sockets=[[],[]]
  for i,w in enumerate(widths):
   p=browser.new_page(viewport={'width':w,'height':844 if w<700 else 900},has_touch=w<700,is_mobile=w<700)
   p.on('pageerror',lambda e:errors.append(str(e)));p.on('request',lambda r,i=i:requests[i].append((r.method,r.url)));p.on('websocket',lambda ws,i=i:sockets[i].append(ws.url))
   p.goto(base,wait_until='networkidle');p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill(f'QA-{i+1}')
   clients.append(p)
  a,b=clients
  a.locator('#create').click();wait_for(a,"session!==null&&state?.phase==='lobby'");code=a.evaluate('session.code')
  b.locator('#join-code').fill(code);b.locator('#join').click();wait_for(b,"session!==null&&state?.phase==='lobby'")
  for p in clients:wait_for(p,"document.querySelector('#server-status').dataset.transport==='wss'",timeout=10000)
  wait_for(a,"state.players.length===2")
  b.locator('#ready').click();wait_for(a,"state.players.find(p=>p.id!==state.hostId).ready");assert b.locator('#ready').is_disabled()
  a.locator('#start').click();wait_for(a,"state.phase==='pre_roll'");wait_for(b,"state.phase==='pre_roll'")
  # Actual chat quick button while both connected.
  sender=a if widths[0]>700 else b
  if sender.locator('#mobile-chat').is_visible():sender.locator('#mobile-chat').click()
  sender.locator('#chat-input').fill('uji realtime');sender.locator('#send-chat').click()
  for p in clients:wait_for(p,"state.chat.some(x=>x.text==='uji realtime')")
  if sender.locator('[data-close-drawer]').first.is_visible():sender.locator('[data-close-drawer]').first.click()
  # Idle no repeated state polling.
  for i in range(2):requests[i].clear()
  a.wait_for_timeout(2300)
  assert not [r for row in requests for r in row if '/api/state/' in r[1]],requests
  actor=next(p for p in clients if p.evaluate('state.currentId===session.playerId'))
  # Wait for the shared opening and actual enabled turn before testing
  # duplicate Roll and reconnect, while retaining every original assertion.
  wait_for(actor,"!openingActive()&&!sharedMotionLocked()&&!$('roll').disabled",timeout=10000)
  old=actor.evaluate('state.rollNumber')
  # The server receives only one roll even if user tries all three inputs.
  actor.evaluate("()=>{requestRoll();requestRoll();requestRoll()}")
  for p in clients:wait_for(p,f'state.rollNumber>={old+1}')
  assert actor.evaluate('state.rollNumber')==old+1
  # Reconnect and get current state, not a separate participant.
  oldid=b.evaluate('session.playerId');b.evaluate('()=>{window.qaOldSocket=realtime.socket;realtime.socket?.close()}')
  wait_for(b,"document.querySelector('#server-status').dataset.transport==='wss' && realtime.socket!==window.qaOldSocket && state.players.length===2",timeout=10000)
  assert b.evaluate('session.playerId')==oldid
  assert all(sockets),sockets
  for p in clients:
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),p.viewport_size
  assert not errors,errors
  print('PASS real browser',widths,'join/Ready/chat/WSS no idle poll/roll once/reconnect',flush=True)
  for p in clients:p.close()
 browser.close()

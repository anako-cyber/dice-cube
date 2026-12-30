from playwright.sync_api import sync_playwright
from pathlib import Path
import os
import json
BASE='http://127.0.0.1:8770'
ex=os.environ.get('CHROMIUM_EXECUTABLE','/usr/bin/chromium')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=ex,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for mobile,reduce in [(False,'no-preference'),(True,'no-preference'),(False,'reduce')]:
  p=b.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900},is_mobile=mobile,has_touch=mobile,reduced_motion=reduce)
  p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE) else r.abort())
  requests=[];errors=[];p.on('request',lambda r:requests.append((r.method,r.url)));p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(BASE,wait_until='networkidle');p.locator('#home-dice-settings').click()
  preview=p.locator('#dice-preview');p.wait_for_selector('#dice-preview .die-cube',state='attached')
  def pose():return p.evaluate("()=>({x:previewGesture.x,y:previewGesture.y,hx:previewGesture.hx,hy:previewGesture.hy,shownX:previewGesture.shownX,shownY:previewGesture.shownY,raf:previewGesture.frame,drag:!!previewGesture.drag,transform:$('dice-preview').querySelector('.die-cube').style.transform,mesh:$('dice-preview').classList.contains('mesh-ready')})")
  initial=pose();rect=preview.bounding_box();cx=rect['x']+rect['width']/2;cy=rect['y']+rect['height']/2
  if not mobile:
   p.mouse.move(cx+rect['width']*.35,cy-rect['height']*.28)
   p.wait_for_timeout(350);h=pose()
   if reduce=='no-preference':assert h['transform']!=initial['transform'] and abs(h['hx'])>1 and abs(h['hy'])>1,(initial,h)
   else:assert h['transform']==initial['transform'],h
   p.mouse.move(cx,cy);p.mouse.down();p.mouse.move(cx+80,cy+54,steps=9);p.mouse.up()
  else:
   c=p.context.new_cdp_session(p)
   c.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':cx,'y':cy,'id':1}]})
   for i in range(1,9):c.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':cx+80*i/8,'y':cy+44*i/8,'id':1}]})
   c.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  p.wait_for_function("previewGesture.frame===0 && !previewGesture.drag",timeout=4000)
  moved=pose();assert abs(moved['x'])>20 and abs(moved['y'])>20 and moved['transform']!=initial['transform'],(mobile,reduce,moved)
  for shape in ['classic','beveled','rounded','pebble','crystal']:
   p.locator(f'#dice-shapes button[data-dice-shape={shape}]').click();assert pose()['x']==moved['x'] and pose()['y']==moved['y']
  p.locator('#dice-custom-color').evaluate("(e)=>{e.value='#4488cc';e.dispatchEvent(new Event('input',{bubbles:true}))}");assert pose()['y']==moved['y']
  preview.focus();preview.press('ArrowRight');assert pose()['y']>moved['y']
  p.screenshot(path=f'dice-orbit-{mobile}-{reduce}.png')
  p.locator('#dice-preview-next').click();assert pose()['x']==0 and pose()['y']==0
  p.locator('#dice-settings-close').click();assert pose()['raf']==0
  assert not [r for r in requests if r[0]=='POST'],requests
  assert not errors,errors
  print('PASS',mobile,reduce,'hover/drag/touch/keyboard/reset, five forms, no network mutation, idle RAF stops; mesh',moved['mesh'],flush=True)
  p.screenshot(path=f'dice-gesture-{mobile}-{reduce}.png')
  p.close()
 b.close()

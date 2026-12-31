"""Test actual dice settings/material preview and preserve existing cosmetics."""
from home_setup_navigation import setup_players
import os,sys,pathlib,io
from PIL import Image,ImageDraw,ImageFont
from playwright.sync_api import sync_playwright
base=sys.argv[1];assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=10000):p.wait_for_function('()=>Boolean('+expr+')',timeout=timeout)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
 for w in (390,1440):
  p=b.new_page(viewport={'width':w,'height':844 if w==390 else 900},has_touch=w<900);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#home-dice-settings').click();wait(p,"$('dice-settings-dialog').open")
  assert p.evaluate("draftDiceStyle.material==='storybook'&&draftDiceStyle.color==='#edc783'&&draftDiceStyle.shape==='rounded'")
  assert p.locator('#dice-materials button').count()==5 and p.locator('#dice-shapes button').count()==5
  # Existing look remains selectable, exact earlier default.
  p.locator('#dice-materials [data-dice-material=bone]').click();p.locator('#dice-colors [data-dice-color="#e1c79c"]').click();p.wait_for_timeout(200)
  prior=p.locator('#dice-preview').screenshot();assert p.evaluate("draftDiceStyle.material==='bone'")
  p.locator('#dice-materials [data-dice-material=storybook]').click();p.locator('#dice-colors [data-dice-color="#edc783"]').click();p.wait_for_timeout(200)
  new=p.locator('#dice-preview').screenshot();assert new!=prior and p.evaluate("$('dice-preview').dataset.dieMaterial==='storybook'")
  if w==1440:
   canvas=Image.new('RGB',(520,290),'#172b28');d=ImageDraw.Draw(canvas);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',16);label=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',17)
   d.text((18,12),'Dice-Cube: material dadu',font=label,fill='#f7ecce')
   for i,(raw,name) in enumerate([(prior,'Gading sebelumnya'),(new,'Kayu ilustrasi baru')]):
    im=Image.open(io.BytesIO(raw)).convert('RGB');im.thumbnail((220,220));im=im.resize((220,220),Image.Resampling.BICUBIC);x=16+i*260;canvas.paste(im,(x,40));d.text((x+2,264),name,font=font,fill='#f7ecce')
   canvas.save(out/'Dice-Cube-v12-storybook-comparison.png')
   p.screenshot(path=str(out/'Dice-Cube-v12-storybook-settings-desktop.png'))
  # Verify all old choices still accepted (shape, material, pips, custom color).
  for item in ('classic','beveled','rounded','pebble','crystal'):
   p.locator('#dice-shapes [data-dice-shape='+item+']').click();assert p.evaluate('draftDiceStyle.shape')==item
  for item in ('bone','resin','metal','neon','storybook'):
   p.locator('#dice-materials [data-dice-material='+item+']').click();assert p.evaluate('draftDiceStyle.material')==item
  for item in ('round','bars','hex','diamond'):
   p.locator('#dice-pips [data-dice-pips='+item+']').click();assert p.evaluate('draftDiceStyle.pips')==item
  p.locator('#dice-settings-reset').click();p.locator('#dice-settings-save').click();assert p.evaluate("JSON.parse(localStorage.getItem('rung-dice-style')).material==='storybook'")
  p.locator('#mode-classic').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#turn-order-select').select_option('join');p.locator('#create').click();wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'&&!sharedMotionLocked()&&!$('roll').disabled")
  assert p.locator('#dice').get_attribute('data-die-material')=='storybook';assert p.evaluate("$('dice').querySelectorAll('.die-face').length===6")
  wait(p,"$('toast').classList.contains('hidden')")
  if w==390:p.screenshot(path=str(out/'Dice-Cube-v12-storybook-in-map.png'))
  print('PASS',w,'new storybook skin and all original material/shape/pip choices; backend',p.evaluate("DIE_RENDERERS.get($('dice'))?.lost?'CSS fallback':'WebGL'"),flush=True);assert not errors,errors;p.close()
 b.close()

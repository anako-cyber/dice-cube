"""Real Map Lab validation, room creation bypass rejection, map labels and invite."""
import os, sys, pathlib
from playwright.sync_api import sync_playwright
base=sys.argv[1]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for w,h in [(390,844),(1440,900)]:
        p=browser.new_page(viewport={'width':w,'height':h},has_touch=w<900,reduced_motion='reduce')
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('MapMaker')
        p.locator('[data-tab=editor]').click()
        p.locator('#custom-name').fill('My Custom Arena')
        p.locator('#custom-ladders').fill('6>38\n38>72\n72>100')
        p.locator('#custom-snakes').fill('')
        p.locator('#editor-preview').click()
        p.wait_for_function("()=>$('editor-result').innerText.includes('1 roll')")
        p.locator('#editor-save').click()
        p.wait_for_function("()=>$('editor-result').innerText.includes('1 roll')&&!$('editor-save').disabled")
        assert p.evaluate("customMaps.length===0")
        # API Create cannot bypass validation by substituting a raw customMap.
        create=p.evaluate("""async()=>{const m=editorMap();try{await api('/api/rooms','POST',{profile:getProfile(),settings:settings(),mapId:m.id,customMap:m});return 'accepted'}catch(e){return e.message}}""")
        assert '1 roll' in create,create
        # Minimum three rolls alone is not enough: all faces converge.
        funnel='\n'.join(f'{start+d}>{end}' for start,end in [(0,41),(41,82),(82,100)] for d in range(1,7))
        p.locator('#custom-ladders').fill(funnel)
        p.locator('#editor-preview').click()
        p.wait_for_function("()=>$('editor-result').innerText.includes('kemenangan cepat')")
        p.locator('#editor-save').click()
        p.wait_for_function("()=>$('editor-result').innerText.includes('kemenangan cepat')&&!$('editor-save').disabled")
        assert p.evaluate("customMaps.length===0")
        create=p.evaluate("""async()=>{const m=editorMap();try{await api('/api/rooms','POST',{profile:getProfile(),settings:settings(),mapId:'emerald-meadow',customMap:m});return 'accepted'}catch(e){return e.message}}""")
        assert 'kemenangan cepat' in create,create
        p.locator('#custom-ladders').fill('6>36\n42>70\n76>100')
        p.locator('#editor-save').click()
        p.wait_for_function("()=>customMaps.length===1")
        assert 'Custom · My Custom Arena' in p.locator('#saved-maps').inner_text()
        p.locator('[data-tab=play]').click()
        p.locator('#home-quick-solo').click()
        p.wait_for_function("()=>selectedMap().id.startsWith('custom-')")
        assert 'Custom · My Custom Arena' in p.locator('#setup-summary-map').inner_text()
        assert 'Custom · My Custom Arena' in p.locator('#home-map-label').inner_text()
        p.locator('#create').click();p.wait_for_function("()=>state?.phase==='lobby'")
        assert 'Custom · My Custom Arena' in p.locator('#room-sub').inner_text()
        g=browser.new_page(viewport={'width':w,'height':h},reduced_motion='reduce')
        g.goto(base+'/?room='+p.evaluate('session.code'))
        g.wait_for_function("()=>$('invite-map-name').textContent.includes('Custom · My Custom Arena')")
        g.close()
        p.locator('#start').click();p.wait_for_function("()=>state?.phase==='pre_roll'")
        assert 'Custom · My Custom Arena' in p.locator('#map-name').inner_text()
        assert not errors,errors
        print('PASS',w,'Map Lab preview/save, forged Create rejection, setup/lobby/invite/play Custom label',flush=True)
        p.close()
    browser.close()

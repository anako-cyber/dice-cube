"""Browser regression using Chromium and Playwright. Run after cargo build --locked.
Optional test dependencies: playwright and Pillow. Uses its own isolated local server.
"""
from home_setup_navigation import setup_players
import io, json, os, pathlib, socket, subprocess, time, urllib.request, random
from PIL import Image
from playwright.sync_api import sync_playwright, expect

root=pathlib.Path(__file__).resolve().parents[1]
with socket.socket() as s:
    s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
url=f'http://127.0.0.1:{port}'
proc=subprocess.Popen([str(root/'target/debug/ular-tangga-v3')],env={**os.environ,'BIND':f'127.0.0.1:{port}'},stdout=subprocess.DEVNULL)
try:
    for _ in range(100):
        try:
            urllib.request.urlopen(url+'/health',timeout=.3).close();break
        except Exception:time.sleep(.05)
    else:raise RuntimeError('Server failed to start')
    # No private user images: synthetic high-entropy screenshot-like test fixture.
    original=Image.frombytes('RGB',(2400,1600),random.Random(42).randbytes(2400*1600*3))
    png=io.BytesIO();original.save(png,format='PNG');data=png.getvalue()
    assert len(data)>5_000_000
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM',os.getenv('CHROMIUM_EXECUTABLE','/usr/bin/chromium')),args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':1024,'height':774})
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.goto(url)
        expect(page.locator('#server-status')).to_have_text('Server online')
        page.locator('#nickname').fill('Media QA')
        setup_players(page).locator('#max-players').select_option('2')
        page.locator('#bots').select_option('1')
        page.locator('#create').click()
        expect(page.locator('#start')).to_be_enabled()
        page.locator('#start').click()
        expect(page.locator('body')).to_have_class('in-room game-active')
        # Clipboard PNG is handled through the actual paste event listener.
        import base64
        page.locator('#chat-input').evaluate("""(el,encoded)=>{
            const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
            const dt=new DataTransfer();dt.items.add(new File([bytes],'clipboard.png',{type:'image/png'}));
            el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
        }""",base64.b64encode(data).decode())
        expect(page.locator('#attachment-name')).to_contain_text('WebP ·',timeout=15000)
        expect(page.locator('#attachment-preview')).to_be_visible()
        dims=page.locator('#attachment-preview').evaluate('(img)=>[img.naturalWidth,img.naturalHeight]')
        assert dims==[2048,1365],dims
        page.locator('#send-chat').click()
        img=page.locator('.chat-image').last
        expect(img).to_be_visible(timeout=15000)
        page.wait_for_function("()=>document.querySelector('.chat-image')?.naturalWidth === 2048")
        expect(page.locator('#attachment')).to_be_hidden()
        fit=img.evaluate("""img=>({width:img.getBoundingClientRect().width,height:img.getBoundingClientRect().height,available:img.closest('.chat-item').clientWidth})""")
        assert fit['width']<=fit['available'] and abs(fit['width']/fit['height']-1.5)<.04, fit
        image_url=img.get_attribute('src')
        img.click();expect(page.locator('#media-dialog')).to_be_visible()
        page.locator('#media-close').click();expect(page.locator('#media-dialog')).to_be_hidden()
        # Upload an animated GIF and verify byte-identical asset retrieval and stable existing node.
        gif=(root/'web/emotes/gg.gif').read_bytes()
        page.locator('#media-input').set_input_files({'name':'gg.gif','mimeType':'image/gif','buffer':gif})
        expect(page.locator('#attachment-name')).to_contain_text('GIF ·')
        page.locator('#send-chat').click()
        expect(page.locator('.chat-image')).to_have_count(2)
        expect(page.locator('#attachment')).to_be_hidden()
        assert page.locator('.chat-image').first.get_attribute('src')==image_url
        page.wait_for_function("()=>document.querySelectorAll('.chat-image')[1]?.naturalWidth > 0")
        # Strict CSP permits image blobs, not fetching blob URLs. Read the same authenticated media endpoint.
        gif_blob=page.evaluate("""async ()=>{
            const id=state.chat.filter(c=>c.kind==='media').at(-1).mediaId;
            const response=await fetch('/api/media/'+session.code+'/'+id,{headers:{Authorization:'Bearer '+session.token}});
            if(!response.ok)throw Error('media fetch failed');
            return Array.from(new Uint8Array(await response.arrayBuffer()));
        }""")
        assert bytes(gif_blob)==gif
        # Resize the real browser viewport to mobile and open the chat drawer.
        page.set_viewport_size({'width':390,'height':844})
        page.locator('#mobile-chat').click()
        expect(page.locator('.chat-image').first).to_be_visible()
        mobile=page.locator('.chat-image').first.evaluate("img=>({width:img.getBoundingClientRect().width,height:img.getBoundingClientRect().height,available:img.closest('.chat-item').clientWidth})")
        assert mobile['width']<=mobile['available'] and abs(mobile['width']/mobile['height']-1.5)<.04,mobile
        assert page.evaluate('document.documentElement.scrollWidth===window.innerWidth')
        assert not errors,errors
        print('PASS: PNG >5 MB pasted, WebP generated at 2048×1365, preview/send, fit desktop/mobile, enlarge, animated GIF preserved, previous chat image stable, no JS errors.')
        print('Original PNG bytes:',len(data),'Desktop:',fit,'Mobile:',mobile)
        browser.close()
finally:
    proc.terminate();proc.wait(timeout=5)

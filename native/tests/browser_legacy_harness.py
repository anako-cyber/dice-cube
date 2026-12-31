"""Run the original V8 local-only browser harness without changing site CSP."""
import os, pathlib, sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8788'
assert urlparse(url).hostname in ('127.0.0.1','localhost','::1')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1440,'height':900})
    page.goto(url);page.wait_for_selector('#home-board .cell')
    page.evaluate(pathlib.Path(__file__).with_name('browser_v8_harness.js').read_text())
    result=page.locator('#motion-qa-result').inner_text()
    print(result,flush=True)
    assert 'ALL CHECKS PASSED' in result,result
    browser.close()

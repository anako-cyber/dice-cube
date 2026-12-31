"""Real desktop/mobile: chat and gameplay are independently in flight."""
from home_setup_navigation import setup_players
import os,sys,time,pathlib
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8783'
assert base.startswith('http://127.0.0.1:')
def wait(p,expr,timeout=15000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(30)
    raise AssertionError(expr)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for first,kind,width in [('chat','chat',1440),('roll','emote',390),('chat','media',1440)]:
        a,b=[browser.new_page(viewport={'width':width if i==0 else (390 if width==1440 else 1440),'height':844}) for i in (0,1)]
        errors=[]
        for i,p in enumerate([a,b]):
            p.on('pageerror',lambda e:errors.append(str(e)))
            p.goto(base);p.wait_for_selector('#home-board .cell')
            p.locator('#nickname').fill('Concurrent'+str(i))
            p.evaluate("()=>{motionPreference='full';syncMotionPreference()}")
        a.locator('#mode-classic').click();setup_players(a).locator('#max-players').select_option('2');a.locator('#tempo-select').select_option('fast');a.locator('#create').click()
        wait(a,"state?.phase==='lobby'")
        b.locator('#join-code').fill(a.evaluate('session.code'));b.locator('#join').click();wait(b,"state?.phase==='lobby'")
        b.locator('#ready').click();wait(a,"state.players.every(x=>x.ready||x.id===state.hostId)")
        a.locator('#start').click()
        for p in [a,b]:wait(p,"state.phase==='pre_roll'&&realtime.ready&&!openingActive()&&!sharedMotionLocked()")
        actor=next(p for p in [a,b] if p.evaluate('state.currentId===session.playerId'))
        observer=b if actor is a else a
        wait(actor,"!$('roll').disabled&&!busy")
        held={}
        def capture(route):
            t=route.request.post_data_json['action']['type'];held[t]=route
        actor.route('**/api/action/**',capture)
        # Engage via actual controls, with mobile drawer where needed.
        def chat():
            if actor.viewport_size['width']<900:actor.locator('#mobile-chat').click()
            if kind=='chat':
                actor.locator('#chat-input').fill('Concurrent test');actor.locator('#send-chat').click()
            elif kind=='emote':
                actor.locator('#emote-row button').first.click()
            else:
                actor.locator('#media-input').set_input_files(pathlib.Path(__file__).parents[1]/'web/emotes/gg.gif')
                wait(actor,"attachment&&!attachmentProcessing")
                actor.locator('#send-chat').click()
            wait(actor,"!!pendingChat")
            if actor.viewport_size['width']<900:actor.evaluate("document.body.classList.remove('drawer-chat')")
        def roll():
            assert actor.evaluate("!$('roll').disabled&&!busy")
            actor.locator('#roll' if actor.viewport_size['width']>=900 else '#mobile-roll').click()
            wait(actor,"!!pendingAction")
        if first=='chat':
            chat();assert actor.evaluate("!$('roll').disabled&&!$('dice').disabled&&!$('mobile-roll').disabled")
            roll()
        else:
            roll();chat()
        # Both HTTP requests are still independently held. Same pregame revision.
        wait(actor,"!!pendingAction&&!!pendingChat")
        assert set(held)=={kind,'roll'},held.keys()
        assert held[kind].request.post_data_json['version']==held['roll'].request.post_data_json['version']
        # Execute chat first on the server, then roll with old snapshot revision.
        chat_response=held[kind].fetch();assert chat_response.ok,chat_response.text()
        wait(actor,"pendingChat?.confirmed")
        roll_response=held['roll'].fetch();assert roll_response.ok,roll_response.text()
        wait(actor,"pendingAction?.confirmed&&state.rollNumber===1")
        wait(observer,"state.rollNumber===1&&state.chat.length===1")
        assert actor.evaluate("state.ackChatId===pendingChat.id&&state.ackActionId===pendingAction.id")
        assert observer.evaluate("state.ackChatId===null")
        # Reversed HTTP response order must not roll back state or duplicate chat.
        held['roll'].fulfill(response=roll_response)
        held[kind].fulfill(response=chat_response)
        wait(actor,"!pendingChat&&!busy&&!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running",20000)
        assert actor.evaluate("state.rollNumber===1&&state.chat.length===1")
        assert actor.locator('.chat-item').count()==1 and not errors,errors
        print(f'PASS {kind} and roll independently pending ({first} first), chat-before-roll server race, private WSS ack, reversed REST response, one message and one roll',flush=True)
        a.close();b.close()
    browser.close()

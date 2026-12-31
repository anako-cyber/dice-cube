"""Two real browsers, shared deterministic public snapshots for gift visuals.

Owner and observer use different sessions. Identical server-timed public
frames exercise the two rendering paths without requiring lucky RNG.
Existing integration and reward_ack suites cover actual WSS receipt authority.
"""
from home_setup_navigation import setup_players
import os,sys,time,base64,io,pathlib
from PIL import Image,ImageDraw,ImageFont
from playwright.sync_api import sync_playwright
base=sys.argv[1];assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ['QA_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
def wait(p,expr,timeout=12000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(20)
    raise AssertionError(expr)
setup="""({actor,origin})=>{
 busy=true;stopLive();polling=true;motionPreference='reduced';syncMotionPreference();
 const n=structuredClone(state);n.players.forEach((x,i)=>{x.position=x.id===actor?34:44;x.locked=false;x.winner=false;x.departed=false;x.forfeited=false});
 Object.assign(n,{phase:'pre_roll',currentId:actor,openingUntilMs:0,motionUntilMs:0,pending:null,boxes:origin==='gift'?[34]:[],bombs:{},freezeTraps:{}});
 n.version++;applyState(n);motionPreference='full';syncMotionPreference();
 window.observerTrace=[];window.giftActor=actor;
 if(!window.giftTraceInstalled){window.giftTraceInstalled=true;const original=Element.prototype.animate;Element.prototype.animate=function(frames,options){
   const r=original.call(this,frames,options);if(this.classList.contains('effect-transfer')&&this.dataset.item==='gift')observerTrace.push({origin:this.dataset.origin,start:Date.now(),duration:options.duration,first:frames[0].transform,last:frames.at(-1).transform})
   return r;
 }}
}"""
inject="""({actor,origin,start})=>{
 const n=structuredClone(state),r=boardCache.get($('game-board')),seq=r.lastSeq+1,owner=session.playerId===actor;
 n.phase='decision';n.currentId=actor;n.pending={kind:'reward',playerId:actor,item:null,number:owner?1:null,source:owner?(origin==='gift'?'Board':'Lucky'):null,remaining:0};
 n.boxes=[];n.motionUntilMs=start+1250;n.deadline=Math.floor((start+1250)/1000)+30;
 const frame={seq,turn:n.turn,currentId:actor,rollNumber:n.rollNumber,text:'Ayu memperoleh '+(origin==='gift'?'Board':'Lucky')+' Mystery Box',motion:{startAtMs:start,durationMs:1250},effectCue:{playerId:actor,item:'gift',position:34,origin},boardItems:{boxes:[],bombs:{},freezeTraps:{}},effectState:{players:n.players,friendlyFire:0}};
 n.recentFrames=[...n.recentFrames,frame].slice(-48);n.version++;busy=false;applyState(n);
}"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    pages=[browser.new_page(viewport={'width':390,'height':844},has_touch=True) for _ in range(2)]
    errors=[]
    for p,name in zip(pages,['Ayu','Bima']):
        p.on('pageerror',lambda e:errors.append(str(e)));p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill(name)
    a,b=pages;a.locator('#mode-powerups').click();setup_players(a).locator('#max-players').select_option('2');a.locator('#turn-order-select').select_option('join');a.locator('#create').click();wait(a,"state?.phase==='lobby'")
    b.locator('#join-code').fill(a.evaluate('session.code'));b.locator('#join').click();wait(b,"state?.phase==='lobby'");b.locator('#ready').click();wait(a,"state.players.every(x=>x.ready||x.id===state.hostId)");a.locator('#start').click()
    for p in pages:wait(p,"state?.phase==='pre_roll'")
    actor=a.evaluate('session.playerId')
    for origin in ('gift','notice'):
        for p in pages:
            p.evaluate("if($('reward-dialog').open)$('reward-dialog').close()")
            p.evaluate(setup,dict(actor=actor,origin=origin))
        captures=[];cdps=[]
        for p in pages:
            frames=[];captures.append(frames);cdp=p.context.new_cdp_session(p);cdps.append(cdp)
            def on(e,frames=frames,cdp=cdp):
                frames.append((e['metadata'].get('timestamp',time.time()),e['data']))
                try:cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
                except Exception:pass
            cdp.on('Page.screencastFrame',on);cdp.send('Page.startScreencast',{'format':'jpeg','quality':85,'maxWidth':390,'maxHeight':844,'everyNthFrame':1})
        a.wait_for_timeout(120);start=a.evaluate('serverNowMs()+500')
        for p in pages:p.evaluate(inject,dict(actor=actor,origin=origin,start=start))
        for p in pages:wait(p,"observerTrace.length===1")
        for p in pages:
            wait(p,"!!document.querySelector('.motion-token[data-player-id=\"'+giftActor+'\"] .effect-attachment[data-item=gift]')")
            assert not p.evaluate("$('reward-dialog').open")
        traces=[p.evaluate('observerTrace[0]') for p in pages];assert all(t['origin']==('tile' if origin=='gift' else 'notice') for t in traces)
        assert abs(traces[0]['start']-traces[1]['start'])<=180,traces
        wait(a,"$('reward-dialog').open&&!sharedMotionLocked()");wait(b,"!sharedMotionLocked()")
        assert a.locator('#reward-dialog').evaluate("e=>e.open") and not b.locator('#reward-dialog').evaluate("e=>e.open")
        assert a.evaluate("state.pending.item===null&&$('reward-icon').textContent==='🎁'")
        assert b.evaluate("state.pending.item===null&&state.pending.source===null")
        a.wait_for_timeout(450)
        for cdp in cdps:cdp.send('Page.stopScreencast');cdp.detach()
        assert all(len(t)>8 for t in captures),[len(t) for t in captures]
        decoded=[[(t,Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB').resize((390,844))) for t,data in track] for track in captures]
        start=min(track[0][0] for track in decoded);end=max(track[-1][0] for track in decoded);frames=[];t=start
        font=ImageFont.load_default()
        while t<=end+.05:
            canvas=Image.new('RGB',(780,870),'#152432');d=ImageDraw.Draw(canvas)
            for i,name in enumerate(['PENERIMA HADIAH','PEMAIN LAIN']):
                track=decoded[i];im=min(track,key=lambda x:abs(x[0]-t))[1];x=i*390
                d.text((x+8,6),name,font=font,fill='#fff2c9');canvas.paste(im,(x,23))
            frames.append(canvas.quantize(colors=112));t+=.085
        key='map' if origin=='gift' else 'lucky'
        frames[0].save(out/f'Dice-Cube-v13-{key}-gift-two-players.gif',save_all=True,append_images=frames[1:],duration=85,loop=0,optimize=True)
        print(f'PASS {key} two browsers origin and recipient identical, start delta {abs(traces[0]["start"]-traces[1]["start"])}ms, private blind modal only for owner',flush=True)
    # Now resolve the last blind box using the same private acknowledgement
    # and public frames as a Gravity Use. This fixture verifies that the owner
    # can read the actual name while the observer sees only the shared effect.
    assert a.locator('#reward-dialog').evaluate('e=>e.open')
    captures=[];cdps=[]
    for p in pages:
        frames=[];captures.append(frames);cdp=p.context.new_cdp_session(p);cdps.append(cdp)
        def on(e,frames=frames,cdp=cdp):
            frames.append((e['metadata'].get('timestamp',time.time()),e['data']))
            try:cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
            except Exception:pass
        cdp.on('Page.screencastFrame',on);cdp.send('Page.startScreencast',{'format':'jpeg','quality':85,'maxWidth':390,'maxHeight':844,'everyNthFrame':1})
    a.wait_for_timeout(160);start=a.evaluate('serverNowMs()+280')
    use_snapshot="""({actor,start})=>{
      const n=structuredClone(state),r=boardCache.get($('game-board')),seq=r.lastSeq+1,owner=session.playerId===actor;
      n.phase='pre_roll';n.pending=null;n.currentId=actor;n.players.find(x=>x.id===actor).position=31;
      n.motionUntilMs=start+680+760+340;n.deadline=Math.floor(n.motionUntilMs/1000)+30;
      const effectState={players:n.players,friendlyFire:n.friendlyFire};
      const frames=[
       {seq,turn:n.turn,currentId:actor,rollNumber:n.rollNumber,text:'Ayu menggunakan gravity',motion:{startAtMs:start,durationMs:680},effectCue:{playerId:actor,item:'gravity',position:34,origin:'notice'},effectState},
       {seq:seq+1,turn:n.turn,currentId:actor,rollNumber:n.rollNumber,text:'Ayu: 34 → 31 (Gravity)',movement:{playerId:actor,from:34,to:31,source:'Gravity'},motion:{startAtMs:start+680,durationMs:760,settleMs:340},effectState}
      ];
      n.recentFrames=[...n.recentFrames,...frames].slice(-48);n.version++;
      if(owner)beginRewardReceipt({outcome:'used',item:'gravity',source:'Lucky',number:1,remaining:0,detail:'Posisi akhir: petak 31'},n);
      applyState(n);
    }"""
    for p in pages:p.evaluate(use_snapshot,dict(actor=actor,start=start))
    wait(a,"document.querySelector('.reward-use-reveal')?.dataset.item==='gravity'")
    assert a.evaluate("ownerRewardFlight?.seq!==undefined && !ownerRewardFlight.privateNotice")
    assert a.locator('.reward-use-reveal .reward-morph-from').inner_text()=='🎁' and a.locator('.reward-use-reveal .reward-morph-to').inner_text()=='↕️'
    assert not b.locator('.reward-use-reveal').count() and not b.locator('.reward-use-private').count()
    assert not a.locator('.reward-use-private').count()
    for p in pages:wait(p,"!$('motion-notice').classList.contains('hidden')&&$('motion-notice').textContent.includes('Gravity')")
    wait(a,"!document.querySelector('.reward-use-reveal')&&!$('motion-notice').querySelector('.motion-notice-icon').classList.contains('reward-receipt-icon-pending')")
    a.screenshot(path=str(out/'Dice-Cube-v15-use-gravity-motion-still.png'))
    for p in pages:wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running")
    assert all(p.evaluate("boardCache.get($('game-board')).visual.get(giftActor)===31") for p in pages)
    assert not a.locator('.reward-use-reveal,.reward-use-private').count() and not b.locator('.reward-use-reveal,.reward-use-private').count()
    a.wait_for_timeout(260)
    for cdp in cdps:cdp.send('Page.stopScreencast');cdp.detach()
    for side,track in zip(('owner','observer'),captures):
        assert len(track)>8,(side,len(track))
        frames=[];dur=[]
        for i,(t,data) in enumerate(track):
            if i%2:continue
            im=Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB').resize((390,844))
            frames.append(im.quantize(colors=112))
            dur.append(max(25,min(450,round((track[min(i+2,len(track)-1)][0]-t)*1000))) if i+2<len(track) else 450)
        frames[0].save(out/f'Dice-Cube-v15-use-gravity-{side}.gif',save_all=True,append_images=frames[1:],duration=dur,loop=0,optimize=True)
    print('PASS Gravity Use visual: readable owner receipt, no observer receipt, identical shared movement',flush=True)
    assert not errors,errors
    browser.close()

"""Local visual fixture: a middle Hardcore pawn hops off the start podium,
remaining podium identities hop into the vacancy, and the rail survives other
snapshot updates. A returning pawn reserves its original seat until landing."""
from home_setup_navigation import setup_players
import os,time,sys,pathlib
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8788'
assert base.startswith('http://127.0.0.1:')
def wait(p,expr,timeout=10000):
    stop=time.monotonic()+timeout/1000
    while time.monotonic()<stop:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(20)
    raise AssertionError(expr)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in map(int,os.environ.get("QA_WIDTHS","1440,390,320").split(",")):
        p=browser.new_page(viewport={'width':width,'height':900},has_touch=width<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('Podium QA');p.locator('#mode-classic').click()
        setup_players(p).locator('#max-players').select_option('6');p.locator('#bots').select_option('5');p.locator('#create').click()
        wait(p,"state?.phase==='lobby'")
        p.locator('#start').click();wait(p,"state.phase!=='lobby'")
        p.evaluate("""()=>{
          busy=true;stopLive();motionPreference='reduced';syncMotionPreference();
          let n=structuredClone(state);n.players.forEach((x,i)=>{x.position=0;x.locked=true;x.profile.nickname='P'+(i+1);x.winner=false;x.departed=false;x.forfeited=false});
          n.phase='pre_roll';n.openingUntilMs=0;n.motionUntilMs=0;n.pending=null;n.version++;applyState(n);
          motionPreference='full';syncMotionPreference();
          window.railBefore=[...$('start-tokens').querySelectorAll('.start-pawn')].map(x=>x.dataset.playerId);window.middle=railBefore[2];
          window.startTrace=[];const original=Element.prototype.animate;
          Element.prototype.animate=function(frames,opts){
            const r=original.call(this,frames,opts);
            if(this.classList.contains('mine-burst-ring'))window.startTrace.push({kind:'burst',at:Date.now()});
            if(this.closest('.bomb')&&this.classList.contains('board-item-symbol'))window.startTrace.push({kind:'glyph',at:Date.now(),detonating:this.dataset.detonating,text:this.textContent});
            if(this.classList.contains('start-pawn')||this.classList.contains('motion-token'))window.startTrace.push({kind:this.classList.contains('start-pawn')?'rail':'pawn',id:this.dataset.playerId,at:Date.now(),first:frames[0]?.transform,mid:frames[2]?.transform,duration:opts.duration,delay:opts.delay||0,keys:this.classList.contains('motion-token')?frames.map(f=>({offset:f.offset,transform:f.transform})):[]});
            return r;
          }
          const n2=structuredClone(state),record=boardCache.get($('game-board')),actor=n2.players.find(x=>x.id===middle);actor.position=1;actor.locked=false;
          const start=serverNowMs()+300,seq=Math.max(record.lastSeq,...n2.recentFrames.map(f=>f.seq))+1;
          n2.rollNumber++;n2.dice=1;n2.version++;n2.motionUntilMs=start+450+550+1900;
          n2.recentFrames=[...n2.recentFrames,{seq,turn:n2.turn,currentId:actor.id,rollNumber:n2.rollNumber,dice:1,text:'P3 roll 1',motion:{startAtMs:start,durationMs:450}},{seq:seq+1,turn:n2.turn,currentId:actor.id,rollNumber:n2.rollNumber,dice:1,text:'P3: 0 → 1 (dice)',movement:{playerId:actor.id,from:0,to:1,source:'dice'},motion:{startAtMs:start+450,durationMs:550,settleMs:1900}}].slice(-48);
          applyState(n2)
        }""")
        assert p.locator('#start-tokens .start-pawn').count()==6,(width,'premature START removal')
        if width<=390:assert p.evaluate("$('start-tokens').scrollWidth<=$('start-tokens').clientWidth+2"),(width,'six empty podiums should fit')
        # New art direction: standalone illustrated feet, no card frames;
        # the six names stay below their own avatar, with no rail overflow.
        layout=p.evaluate("""()=>{const rail=$('start-tokens'),fixed=rail.querySelector('.start-podium-fixed'),cells=[...rail.querySelectorAll('.start-pawn')];return {fixed:fixed.getBoundingClientRect().left+fixed.getBoundingClientRect().width/2,first:$('game-board').querySelector('.cell[data-pos="1"]').getBoundingClientRect().left+$('game-board').querySelector('.cell[data-pos="1"]').getBoundingClientRect().width/2,items:cells.map(c=>{const a=c.querySelector('.hardcore-avatar'),name=c.querySelector('.pawn-name'),r=a.getBoundingClientRect(),n=name.getBoundingClientRect(),foot=getComputedStyle(a,'::after');return{bg:getComputedStyle(c).backgroundColor,border:getComputedStyle(c).borderTopWidth,foot:foot.backgroundImage,delta:n.top-r.bottom,nameWidth:n.width,seatWidth:c.getBoundingClientRect().width}})}}""")
        assert abs(layout['fixed']-layout['first'])<6,layout
        assert all(x['bg']=='rgba(0, 0, 0, 0)' and x['border']=='0px' and 'linear-gradient' in x['foot'] and 0<=x['delta']<=5 and x['nameWidth']<=x['seatWidth']+1 for x in layout['items']),layout
        if width in (1440,390,320):
            folder=pathlib.Path(os.environ.get('QA_OUTPUT','/tmp'));folder.mkdir(exist_ok=True,parents=True)
            p.locator('#start-tokens').screenshot(path=str(folder/f'Dice-Cube-v12-illustrated-podium-{width}.png'))
        wait(p,"!!document.querySelector('#game-board .motion-token.motion-moving')")
        info=p.evaluate("""()=>{
          const layer=$('game-board').querySelector('.motion-token-layer').getBoundingClientRect(),entries=[...$('start-tokens').querySelectorAll('.start-pawn')].map(x=>x.dataset.playerId);
          const pawn=startTrace.find(x=>x.kind==='pawn'),moved=startTrace.filter(x=>x.kind==='rail');
          return{entries,expected:railBefore.filter(x=>x!==middle),head:railBefore[0],pawn,moved,flight:$('game-board').classList.contains('start-flight'),h:layer.height,fixedX:$('start-tokens').querySelector('.start-podium-fixed').getBoundingClientRect().left+$('start-tokens').querySelector('.start-podium-fixed').getBoundingClientRect().width/2-layer.left}
        }""")
        assert info['entries']==info['expected'] and info['head'] in info['entries'] and info['flight'],(width,info)
        # First keyframe is below the board (actual podium coordinate).
        import re
        y=float(re.search(r'translate3d\([^,]+,([-\d.]+)px',info['pawn']['first'])[1])
        assert y>info['h'],(width,y,info['h'])
        # The first 160ms part of a starting hop reaches the permanent 0
        # marker before the normal 205ms step to square 1.
        stage=min(info['pawn']['keys'],key=lambda f:abs(f['offset']-160/365))
        stage_x=float(re.search(r'translate3d\(([-\d.]+)px',stage['transform'])[1])
        assert abs(stage['offset']-160/365)<.001 and abs(stage_x-info['fixedX'])<1.5,(width,stage,info['fixedX'])
        assert info['moved'] and all(x['id'] in info['entries'] and '-4px' in x['mid'] for x in info['moved']),info
        # No waiting avatar moves until the departing pawn lands at square 1.
        assert info['moved'][0]['delay']>=550-40,info
        assert all(b['delay']>=a['delay']+a['duration'] for a,b in zip(info['moved'],info['moved'][1:])),info
        # An unrelated snapshot update mid-flight must preserve the rail nodes.
        same=p.evaluate("""()=>{
          const old=[...$('start-tokens').querySelectorAll('.start-pawn')],n=structuredClone(state);
          n.version++;n.chat=[...n.chat,{id:999,sender:'QA',avatar:'🐸',kind:'text',text:'during hop',time:0}];applyState(n);
          return old.every((el,i)=>el===$('start-tokens').querySelectorAll('.start-pawn')[i])
        }""")
        assert same,(width,'chat rebuilt podium queue')
        wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running")
        assert p.locator('#start-tokens .start-pawn').count()==5
        assert p.locator('#game-board.start-flight').count()==0
        assert p.evaluate("document.querySelector('#game-board .motion-token[data-player-id=\"'+middle+'\"]').dataset.position==='1'")
        # A mine at tile 1 bursts immediately, then sends the pawn
        # to its own podium. The trap is consumed at the contact flash, before the bounce ends.
        p.evaluate("""()=>{
          const prior=structuredClone(state);prior.bombs={1:{armed:true,remainingHits:1,ownerId:'other'}};prior.version++;applyState(prior);
          const n=structuredClone(state),record=boardCache.get($('game-board')),actor=n.players.find(x=>x.id===middle),start=serverNowMs()+200;
          actor.position=0;delete n.bombs[1];n.version++;n.motionUntilMs=start+1900+340;
          n.recentFrames=[...n.recentFrames,{seq:record.lastSeq+1,turn:n.turn,currentId:actor.id,rollNumber:n.rollNumber,text:'Land Mine meledak di petak 1',motion:{startAtMs:start,durationMs:0},boardItems:{boxes:[],bombs:{},freezeTraps:{}}},{seq:record.lastSeq+2,turn:n.turn,currentId:actor.id,rollNumber:n.rollNumber,text:'P3: 1 → 0 (Land Mine)',movement:{playerId:actor.id,from:1,to:0,source:'Land Mine'},motion:{startAtMs:start,durationMs:1900,settleMs:340}}].slice(-48);
          applyState(n)
        }""")
        wait(p,"startTrace.some(x=>x.kind==='burst')")
        wait(p,"document.querySelector('.start-flight-placeholder')")
        assert p.locator('#start-tokens .start-flight-placeholder').count()==1
        assert p.locator('#start-tokens .start-pawn').count()==6
        trace=p.evaluate("startTrace.filter(x=>['glyph','burst'].includes(x.kind))")
        assert len(trace)==2 and trace[0]['kind']=='glyph' and trace[0]['detonating']=='true' and trace[0]['text']=='💥' and trace[1]['kind']=='burst' and 0<=trace[1]['at']-trace[0]['at']<=30,trace
        wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running")
        assert p.locator('#start-tokens .start-flight-placeholder').count()==0
        assert p.locator('#start-tokens .start-pawn').count()==6
        assert p.locator('#game-board .mine-burst').count()==0
        wait(p,"!document.querySelector('#game-board .board-item.visual-fading')")
        assert p.locator('#game-board .cell[data-pos="1"] .bomb').count()==0
        assert p.evaluate("Array.from($('start-tokens').querySelectorAll('.start-pawn')).map(x=>x.dataset.playerId).join(',')===railBefore.join(',')")
        if width in (1440,390):
            folder=pathlib.Path(os.environ.get('QA_OUTPUT','/tmp'));folder.mkdir(exist_ok=True,parents=True)
            p.locator('#start-tokens').screenshot(path=str(folder/f'podium-{width}.png'))
        # Capture compositor frames instead of slow full-page screenshots.
        screencast=None;capture=[]
        if width==390:
            import base64,io
            from PIL import Image
            screencast=p.context.new_cdp_session(p)
            def frame(e):
                capture.append((e["metadata"].get("timestamp",time.monotonic()),e["data"]))
                screencast.send("Page.screencastFrameAck",{"sessionId":e["sessionId"]})
            screencast.on("Page.screencastFrame",frame)
            try:screencast.send("Page.startScreencast",{"format":"jpeg","quality":86,"maxWidth":390,"maxHeight":900,"everyNthFrame":1})
            except Exception:screencast=None
        # Now animate a complete six-seat queue with the front departing.
        p.evaluate("""()=>{
          motionPreference='reduced';syncMotionPreference();let n=structuredClone(state);n.players.forEach(x=>{x.position=0;x.locked=false});n.motionUntilMs=0;n.version++;applyState(n);
          window.frontRail=[...$('start-tokens').querySelectorAll('.start-pawn')].map(el=>({id:el.dataset.playerId,x:el.getBoundingClientRect().left}));window.fixed=$('start-tokens').querySelector('.start-podium-fixed');
          motionPreference='full';syncMotionPreference();window.startTrace=[];const r=boardCache.get($('game-board')),a=n.players[0],start=serverNowMs()+300;
          n=structuredClone(state);n.players.find(x=>x.id===a.id).position=3;n.version++;n.motionUntilMs=start+1500+1450;
          n.recentFrames=[...n.recentFrames,{seq:r.lastSeq+1,turn:n.turn,currentId:a.id,rollNumber:n.rollNumber,text:'P1: 0 → 3 (dice)',movement:{playerId:a.id,from:0,to:3,source:'dice'},motion:{startAtMs:start,durationMs:1500,settleMs:1450}}].slice(-48);applyState(n);
        }""")
        wait(p,"startTrace.filter(x=>x.kind==='rail').length===5")
        queue=p.evaluate("startTrace.filter(x=>x.kind==='rail')")
        first_landing=1500*365/(205*3+160)
        assert queue[0]['delay']>=first_landing-30,(width,queue)
        assert all(b['delay']>=a['delay']+a['duration']+80 for a,b in zip(queue,queue[1:])),queue
        # During first flight the empty slot is visible, every waiting pawn is
        # still located at its previous screen position.
        assert p.evaluate("frontRail.slice(1).every(x=>Math.abs(document.querySelector('#start-tokens .start-pawn[data-player-id=\"'+x.id+'\"]').getBoundingClientRect().left-x.x)<2)")
        if width==390:
            folder=pathlib.Path(os.environ.get('QA_OUTPUT','/tmp'));folder.mkdir(exist_ok=True,parents=True)
            bounds=p.locator('#game-board').bounding_box();rail=p.locator('#start-tokens').bounding_box()
            crop=(0,max(0,int(bounds['y']+bounds['height']-110)),width,min(900,int(rail['y']+rail['height']+14)))
            if screencast:
                p.wait_for_timeout(3150)
                screencast.send("Page.stopScreencast")
                screencast.detach()
            images=[];durations=[]
            if len(capture)>8:
                for i,(t,data) in enumerate(capture):
                    im=Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB')
                    if im.size!=(width,900):im=im.resize((width,900))
                    images.append(im.crop(crop))
                    dt=(capture[i+1][0]-t)*1000 if i+1<len(capture) else 250
                    durations.append(max(20,min(450,round(dt))))
            else:
                # Fallback if the Chromium backend does not expose screencast.
                begin=time.monotonic()
                while time.monotonic()-begin<3.05:
                    t0=time.monotonic();im=Image.open(io.BytesIO(p.screenshot())).convert('RGB')
                    images.append(im.crop(crop));p.wait_for_timeout(40);durations.append(max(40,round((time.monotonic()-t0)*1000)))
            assert len(images)>4
            images[0].save(folder/'Dice-Cube-podium-chain-390.gif',save_all=True,append_images=images[1:],duration=durations,loop=0,optimize=True)
            images[min(2,len(images)-1)].save(folder/'Dice-Cube-podium-vacancy-390.png')
            print('Captured',len(images),'browser frames',flush=True)
        wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running")
        wait(p,"!Array.from($('start-tokens').querySelectorAll('.start-pawn')).some(e=>e.getAnimations().some(a=>a.playState==='running'))")
        assert p.evaluate("fixed===$('start-tokens').querySelector('.start-podium-fixed')")
        assert p.locator('#start-tokens .start-pawn').count()==5
        assert not errors,errors
        print(f'PASS {width}px: middle locked queue, from real podium coordinate through fixed 0, neighboring hop, mid-flight chat preserved DOM, mine bounce return, five sequential hops only after first tile landing',flush=True)
        p.close()
    browser.close()

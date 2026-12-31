"""Real Chromium controlled snapshot fixtures for V13 presentation.

No production test endpoint. A real local room gives valid player identities
and board geometry; deterministic public/owner views isolate the animation.
Existing real WSS reward tests continue to cover authority and privacy.
"""
import os,sys,time,base64,io,pathlib
from PIL import Image
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8788'
assert base.startswith('http://127.0.0.1:')
out=pathlib.Path(os.environ.get('QA_OUTPUT','/tmp'));out.mkdir(exist_ok=True,parents=True)
def wait(p,expr,timeout=10000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(20)
    raise AssertionError(expr)
def capture(p,key,task):
    if p.viewport_size['width']!=390 or os.environ.get('QA_NO_CAPTURE'):task();return
    tracks=[];session=p.context.new_cdp_session(p)
    def on(e):
        tracks.append((e['metadata'].get('timestamp',time.time()),e['data']))
        try:session.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
        except Exception:pass
    session.on('Page.screencastFrame',on);session.send('Page.startScreencast',{'format':'jpeg','quality':84,'maxWidth':390,'maxHeight':844,'everyNthFrame':1})
    p.wait_for_timeout(100);task();p.wait_for_timeout(170)
    session.send('Page.stopScreencast');session.detach()
    assert len(tracks)>4,(key,len(tracks))
    frames=[];dur=[]
    for i,(t,data) in enumerate(tracks):
        if i%2:continue
        im=Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB').resize((390,844))
        frames.append(im.quantize(colors=112))
        dur.append(max(25,min(450,round((tracks[min(i+2,len(tracks)-1)][0]-t)*1000))) if i+2<len(tracks) else 450)
    frames[0].save(out/f'Dice-Cube-v13-{key}.gif',save_all=True,append_images=frames[1:],duration=dur,loop=0,optimize=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in map(int,os.environ.get("QA_WIDTHS","390,320,1440").split(",")):
        p=b.new_page(viewport={'width':width,'height':844 if width<900 else 900},has_touch=width<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill('Ayu')
        p.locator('#mode-powerups').click();p.locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#create').click()
        wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
        p.evaluate("""()=>{busy=true;stopLive();polling=true;motionPreference='reduced';syncMotionPreference();
          const n=structuredClone(state);Object.assign(n,{phase:'pre_roll',openingUntilMs:0,motionUntilMs:0,pending:null,boxes:[],bombs:{},freezeTraps:{}});
          // Randomized opening may put a bot first; the receipt fixture always uses the actual authenticated owner.
          n.players.sort((a,b)=>Number(b.id===session.playerId)-Number(a.id===session.playerId));
          n.players.forEach((x,i)=>{x.position=i===0?34:44;x.locked=false;x.winner=false;x.departed=false;x.forfeited=false});n.currentId=session.playerId;n.version++;applyState(n);
          window.rec=boardCache.get($('game-board'));window.qaId=n.players[0].id;
          window.qaItems=boxes=>({boxes,bombs:{},freezeTraps:{}});
          window.qaTrace=[];const anim=Element.prototype.animate;
          Element.prototype.animate=function(frames,options){
            if(this.classList.contains('effect-transfer')&&this.dataset.item==='gift'){
              const source=this.dataset.origin==='tile'?rec.cells[34].querySelector('.gift .board-item-symbol'):$('motion-notice').querySelector('.motion-notice-icon');
              const anchor=cueTarget(rec,qaId).querySelector('.effect-attachment-anchor'),bounds=rec.fx.getBoundingClientRect(),a=source.getBoundingClientRect(),b=anchor.getBoundingClientRect();
              qaTrace.push({item:this.dataset.item,origin:this.dataset.origin,first:frames[0].transform,last:frames.at(-1).transform,source:[a.left+a.width/2-bounds.left,a.top+a.height/2-bounds.top],target:[b.left+b.width/2-bounds.left,b.top+b.height/2-bounds.top]});
            }
            return anim.call(this,frames,options);
          };
          window.qaCue=(origin)=>{const event={playerId:qaId,notice:['🎁','Mystery Box','Ayu memperoleh Mystery Box'],text:'Ayu memperoleh Mystery Box',effectCue:{playerId:qaId,item:'gift',position:34,origin},boardItems:qaItems([]),effectState:{friendlyFire:0,players:state.players},motion:{startAtMs:serverNowMs(),durationMs:1250}};showSharedNotice(rec,event).then(()=>presentBoardItems(rec,event.boardItems))};
          motionPreference='full';syncMotionPreference();
        }""")
        assert p.evaluate("Object.keys(POWER_ACCENTS).length===17&&new Set(Object.values(POWER_ACCENTS).map(x=>x[1])).size===17")
        def spawn():
            p.evaluate("presentBoardItems(rec,qaItems([34,36]))")
            assert p.locator('.gift.gift-spawning').count()==2
            p.evaluate("presentBoardItems(rec,qaItems([34,36]))")
            assert p.locator('.gift.gift-spawning').count()==2
            wait(p,"!document.querySelector('.gift-spawning')")
            assert p.locator('#game-board .gift').count()==2
            p.evaluate("presentBoardItems(rec,qaItems([34,36,38]))")
            assert p.locator('.gift.gift-spawning').count()==1
            wait(p,"!document.querySelector('.gift-spawning')")
            assert p.locator('#game-board .gift').count()==3
            p.evaluate("presentBoardItems(rec,qaItems([34]))")
        capture(p,'gift-spawn',spawn)
        wait(p,"document.querySelectorAll('#game-board .gift').length===1")
        def flight(origin):
            if origin=='notice':p.evaluate("presentBoardItems(rec,qaItems([]))")
            p.evaluate("qaCue",origin)
            wait(p,"!!document.querySelector('.effect-transfer[data-item=gift]')")
            assert p.locator('.effect-transfer[data-item=gift]').count()==1
            # Inspect actual paint order at the icon's launch point, not only
            # z-index numbers within different stacking contexts.
            if origin=='notice':
                assert p.evaluate("""()=>{const f=document.querySelector('.effect-transfer[data-item=gift]'),a=f.getAnimations()[0];if(!a)return false;
                  const old=a.currentTime;a.pause();a.currentTime=65;
                  const r=f.getBoundingClientRect(),n=$('motion-notice').getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
                  f.style.pointerEvents='auto';$('motion-notice').style.pointerEvents='auto';
                  const overlap=x>=n.left&&x<=n.right&&y>=n.top&&y<=n.bottom,top=document.elementFromPoint(x,y)===f;
                  f.style.pointerEvents='';$('motion-notice').style.pointerEvents='';a.currentTime=old;a.play();return overlap&&top}""")
            assert p.locator('.effect-attachment[data-item=gift]').count()==0
            trace=p.evaluate("qaTrace.at(-1)")
            assert trace['origin']==('tile' if origin=='gift' else 'notice'),trace
            import re
            def coords(s):
                match=re.search(r'translate3d\(([-\d.]+)px,([-\d.]+)px,0\)',s)
                return [float(v) for v in match.groups()]
            assert max(abs(a-b) for a,b in zip(coords(trace['first']),trace['source']))<1,trace
            assert max(abs(a-b) for a,b in zip(coords(trace['last']),trace['target']))<1,trace
            wait(p,"!!document.querySelector('.effect-attachment[data-item=gift]')")
            assert p.locator('.effect-transfer[data-item=gift]').count()==0
            assert p.locator('.motion-token .effect-attachment[data-item=gift]').count()==1
            wait(p,"$('motion-notice').classList.contains('hidden')")
            wait(p,"!document.querySelector('.effect-attachment[data-item=gift]')")
        capture(p,'map-gift',lambda:flight('gift'))
        capture(p,'lucky-gift',lambda:flight('notice'))
        # Private receipt presentation: inert exit shell, one moving reward icon,
        # actual server receipt outcome drives the animation. The existing WSS
        # integration test separately confirms actual Keep/Use/Discard semantics.
        for outcome in ('used','kept','discarded'):
            p.evaluate("""()=>{busy=false;state.pending={kind:'reward',playerId:session.playerId,number:1,remaining:0,source:'Board',item:null};renderReward();state.pending=null}""")
            assert p.locator('#reward-dialog').evaluate("e=>e.open")
            def decision():
                # The 160 ms visual exit can finish between browser RPCs on
                # a slow capture machine. Verify the original inert/no-click
                # contract at creation in the same browser task.
                assert p.evaluate("""outcome=>{beginRewardReceipt({outcome,item:outcome==='kept'?'sealed':'gravity',detail:'QA receipt',number:1,source:'Board'});const e=document.querySelector('.reward-exit-ghost');return !!e&&e.inert&&getComputedStyle(e).pointerEvents==='none'}""",outcome)
                assert p.locator('#reward-dialog').evaluate("e=>!e.open")
                assert p.locator('.reward-receipt-flight').count()==1
                assert p.locator('.reward-receipt-flight').get_attribute('data-outcome')==outcome
                if outcome=='used':
                    reveal=p.locator('.reward-use-reveal')
                    assert reveal.count()==1 and reveal.get_attribute('data-item')=='gravity'
                    assert reveal.locator('.reward-morph-from').inner_text()=='🎁' and reveal.locator('.reward-morph-to').inner_text()=='↕️'
                    assert p.locator('.reward-use-private .motion-notice-title').inner_text()=='Gravity'
                    assert p.evaluate("()=>{const e=document.querySelector('.reward-use-private'),b=e.getBoundingClientRect(),board=$('game-board').getBoundingClientRect();return b.left>=board.left-1&&b.right<=board.right+1&&b.top>=board.top-1&&b.bottom<=board.bottom+1&&getComputedStyle(e).pointerEvents==='none'}")
                    wait(p,"!document.querySelector('.reward-use-reveal')&&!document.querySelector('.reward-use-private .motion-notice-icon').classList.contains('reward-receipt-icon-pending')")
                    p.wait_for_timeout(350)
                    assert p.locator('.reward-use-private').is_visible()
                    if width==390:p.screenshot(path=str(out/'Dice-Cube-v15-use-gravity-still.png'))
                wait(p,"!document.querySelector('.reward-receipt-flight')&&!rewardReceiptTransition")
                assert p.locator('.reward-exit-ghost').count()==0
                assert p.locator('#reward-feedback').is_hidden() if outcome=='used' else p.locator('#reward-feedback').get_attribute('data-outcome')==outcome
            capture(p,'reward-'+outcome,decision)
            p.evaluate("hideRewardFeedback()")
        # A deferred blind gift reveals its identity but never claims that
        # a future-turn effect is active. The next sealed box remains distinct.
        def deferred():
            p.evaluate("""()=>{busy=false;state.pending={kind:'reward',playerId:session.playerId,number:2,remaining:1,source:'Lucky',item:null};renderReward();
            const n=structuredClone(state);n.pending={kind:'reward',playerId:session.playerId,number:3,remaining:0,source:'Lucky',item:null};
            n.players.find(x=>x.id===session.playerId).extraNext=1;n.version++;
            beginRewardReceipt({outcome:'used',item:'double-dice',detail:'Double Dice · aktif pada giliran pribadi berikutnya',number:2,source:'Lucky',remaining:1},n);applyState(n)}""")
            assert p.locator('.reward-use-private .motion-notice-title').inner_text()=='Double Dice'
            assert p.locator('.reward-use-private small').inner_text()=='Giliran berikutnya'
            assert not p.locator('#reward-dialog').evaluate('e=>e.open')
            badge=p.locator('.motion-token[data-player-id="'+p.evaluate('qaId')+'"] .pawn-effect-badge[data-effect="double-dice"]')
            assert badge.count()==1 and badge.get_attribute('data-pending')=='true'
            assert badge.evaluate("e=>e.classList.contains('reward-receipt-badge-pending')&&!e.checkVisibility({checkVisibilityCSS:true})")
            wait(p,"!document.querySelector('.reward-use-reveal')&&!document.querySelector('.reward-use-private .motion-notice-icon').classList.contains('reward-receipt-icon-pending')")
            wait(p,"!!document.querySelector('.reward-use-badge-flight[data-item=double-dice][data-destination=badge]')")
            wait(p,"!document.querySelector('.reward-use-badge-flight')&&!document.querySelector('.reward-receipt-badge-pending')")
            assert badge.is_visible() and badge.get_attribute('data-remaining')=='1'
            if width==390:p.screenshot(path=str(out/'Dice-Cube-v15-use-double-dice-still.png'))
            wait(p,"!document.querySelector('.reward-use-reveal')&&!document.querySelector('.reward-use-private')&&!rewardReceiptTransition&&$('reward-dialog').open")
            assert p.locator('#reward-icon').inner_text()=='🎁'
            p.evaluate("()=>{const n=structuredClone(state);n.pending=null;n.players.find(x=>x.id===session.playerId).extraNext=0;n.version++;applyState(n)}")
        capture(p,'reward-used-deferred',deferred)
        # Reduced-motion keeps the textual receipt without a moving or fading
        # generic gift. No representation leaks before a confirmed receipt.
        p.evaluate("motionPreference='reduced';syncMotionPreference();busy=false;state.pending={kind:'reward',playerId:session.playerId,number:4,remaining:0,source:'Board',item:null};renderReward()")
        assert p.locator('.reward-use-reveal').count()==0
        p.evaluate("state.pending=null;beginRewardReceipt({outcome:'used',item:'gravity',detail:'Posisi akhir: petak 23',number:4,source:'Board'})")
        assert p.locator('.reward-use-private').is_visible() and p.locator('.reward-use-private .motion-notice-title').inner_text()=='Gravity'
        assert p.locator('.reward-use-private').evaluate('e=>e.getAnimations().length')==0
        assert p.locator('.reward-use-reveal').count()==0
        wait(p,"!document.querySelector('.reward-use-private')&&!rewardReceiptTransition")
        p.evaluate("motionPreference='full';syncMotionPreference()")
        # Use-to-tile is also one continuous UI cue and never sticks to the
        # pawn. Test both trap kinds without changing the server's arming rule.
        for kind in ('land-mine','freeze'):
            def placement():
                p.evaluate("""item=>{presentBoardItems(rec,qaItems([]));const items=qaItems([]),field=item==='land-mine'?'bombs':'freezeTraps';
                  items[field][34]={ownerId:qaId,armed:false,remainingHits:1,initialHits:1};
                  const e={playerId:qaId,turn:state.turn,notice:[names[item][0],names[item][1],'Ayu menggunakan '+item],text:'Ayu menggunakan '+item,effectCue:{playerId:qaId,item,position:34,origin:'notice'},boardItems:items,motion:{startAtMs:serverNowMs(),durationMs:1250}};showSharedNotice(rec,e).then(()=>presentBoardItems(rec,items))
                }""",kind)
                wait(p,"!!document.querySelector('.trap-placement-flight')")
                assert p.locator('.trap-placement-flight').get_attribute('data-item')==kind
                assert p.locator('.trap-placement-flight .trap-flight-counter').inner_text()=='1'
                assert p.locator('.trap-placement-flight .trap-flight-glyph').evaluate("e=>parseFloat(getComputedStyle(e).opacity)")<=.65
                assert not p.locator('.effect-attachment[data-item="'+kind+'"]').count()
                trapkind='bomb' if kind=='land-mine' else 'freeze'
                wait(p,"!!document.querySelector('.trap-placement-flight')&&!!document.querySelector('.board-item."+trapkind+"[data-trap-handoff]')")
                assert p.evaluate("kind=>{const x=document.querySelector('.board-item.'+kind+'[data-trap-handoff] .board-item-badge');return x&&parseFloat(getComputedStyle(x).fontSize)<=8}",trapkind)
                # The foreground clone gives the real tile symbol its position
                # and exact width/height in midair. The actual symbol then moves
                # behind the pawn at its final size without any landing growth.
                # Measure in the handoff's actual compositor task, not two
                # separate browser RPCs which can span multiple frames.
                wait(p,"!!document.querySelector('.board-item."+trapkind+"[data-handoff-size-error]')")
                metrics=p.evaluate("kind=>{const e=document.querySelector('.board-item.'+kind+'[data-handoff-size-error]');return {center:Number(e.dataset.handoffCenterError),size:Number(e.dataset.handoffSizeError),badge:Number(e.dataset.handoffBadgeError)}}",trapkind)
                assert metrics['center']<2 and metrics['size']<1.5 and metrics['badge']<2,(width,trapkind,metrics)
                # Sample the live group partway through the second half:
                # counter-to-glyph offset must equal the final landed offset.
                assert p.evaluate("""kind=>{const e=document.querySelector('.board-item.'+kind+'[data-trap-handoff]');
                    if(!e)return false;const a=e.querySelector('.board-item-symbol').getBoundingClientRect(),b=e.querySelector('.board-item-badge').getBoundingClientRect();
                    const [dx,dy]=JSON.parse(e.dataset.handoffBadgeOffset);return Math.abs(b.left-a.left-dx)<.5&&Math.abs(b.top-a.top-dy)<.5&&getComputedStyle(e.querySelector('.board-item-badge')).visibility==='visible'&&e.getAnimations().length>0
                }""",trapkind)
                wait(p,"!document.querySelector('.trap-placement-flight')")
                selector='#game-board .cell[data-pos="34"] .'+('bomb' if kind=='land-mine' else 'freeze')
                assert p.locator(selector).get_attribute('data-armed')=='false'
                wait(p,"$('motion-notice').classList.contains('hidden')")
            capture(p,'placement-'+kind,placement)
        p.evaluate("motionPreference='reduced';syncMotionPreference();presentBoardItems(rec,qaItems([37]))")
        assert p.locator('.gift.gift-spawning').count()==0
        assert not errors,errors
        print(f'PASS {width}: spawn only new boxes, exact map/Lucky glyph source and landing, private Use/Keep/Discard, reduced motion, 17 distinct motifs',flush=True)
        p.close()
    b.close()

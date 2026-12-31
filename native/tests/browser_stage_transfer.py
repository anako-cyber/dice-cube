"""Verify anticipation, landing gap, trap transfer and low-row names in actual UI.
Room created normally; deterministic public frame fixtures isolate rare chains."""
from home_setup_navigation import setup_players
import os, sys, time, pathlib, io
from PIL import Image
from playwright.sync_api import sync_playwright
base=sys.argv[1]
assert base.startswith('http://127.0.0.1:')
def wait(p,expr,timeout=12000):
    p.wait_for_function("()=>Boolean("+expr+")",timeout=timeout,polling=16)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in map(int,os.environ.get("QA_WIDTHS","390,320,1440").split(",")):
        p=browser.new_page(viewport={'width':width,'height':900},has_touch=width<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('Player');p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('2');p.locator('#bots').select_option('1');p.locator('#create').click()
        wait(p,"state?.phase==='lobby'");p.locator('#start').click();wait(p,"state?.phase==='pre_roll'")
        p.evaluate("""()=>{
          busy=true;stopLive();window.actor=state.players[0].id;window.other=state.players[1].id;
          window.setup=(pos,otherPos,extra={})=>{motionPreference='reduced';syncMotionPreference();let n=structuredClone(state);
            n.players.forEach((x,i)=>Object.assign(x,{position:i===0?pos:otherPos,locked:false,winner:false,departed:false,forfeited:false,shield:0,trapShield:0,freeze:0,extra:0,extraNext:0,extraReady:false,reverse:0,breakLadder:0,charm:0,anchor:false,heavy:0}));
            Object.assign(n,{bombs:{},freezeTraps:{},boxes:[],openingUntilMs:0,motionUntilMs:0,friendlyFire:0,...extra});n.version++;applyState(n)};
          window.inject=(stages,update=null)=>{motionPreference='full';syncMotionPreference();const n=structuredClone(state),r=boardCache.get($('game-board'));let at=serverNowMs()+280,seq=r.lastSeq+1;
            const frames=stages.map(f=>{const motion={startAtMs:at,durationMs:f.d,settleMs:f.gap||0};at+=f.d+(f.gap||0);return {seq:seq++,turn:n.turn,currentId:other,rollNumber:n.rollNumber,text:f.text,motion,...f.frame}});
            if(update)update(n);n.motionUntilMs=at;n.recentFrames=[...n.recentFrames,...frames].slice(-48);n.log=[...n.log,...frames.map(x=>x.text)].slice(-75);n.version+=frames.length+1;applyState(n)};
          window.motion=(from,to,source)=>({playerId:actor,from,to,source});
          window.fixtureStatus=(n)=>({friendlyFire:n.friendlyFire,players:n.players.map(x=>({id:x.id,shield:x.shield,trapShield:x.trapShield,freeze:x.freeze,extra:x.extra,extraNext:x.extraNext,extraReady:x.extraReady,breakLadder:x.breakLadder}))});
        }""")
        gaps=[]
        for pos in range(1,21):
            gap=p.evaluate("""pos=>{setup(pos,pos===20?19:pos+1);return Math.max(...[...document.querySelectorAll('#game-board .motion-token:not(.motion-hidden)')].map(t=>{const a=t.querySelector('.token').getBoundingClientRect(),b=t.querySelector('.pawn-name').getBoundingClientRect();return Math.hypot(Math.max(0,a.left-b.right,b.left-a.right),Math.max(0,a.top-b.bottom,b.top-a.bottom))}))}""",pos)
            gaps.append(gap)
        assert max(gaps)<=8,(width,gaps)
        # A roll directly onto a snake: approach warning remains as the pawn moves;
        # explicit descent only appears when it reaches the snake.
        p.evaluate("""()=>{const head=Number(Object.keys(state.map.snakes)[0]),tail=state.map.snakes[head];window.head=head;window.tail=tail;setup(head-2,1);inject([
          {text:'A: '+(head-2)+' → '+head+' (dice)',d:1000,gap:340,frame:{movement:motion(head-2,head,'dice')}},
          {text:'A: '+head+' → '+tail+' (Ular)',d:720,gap:340,frame:{movement:motion(head,tail,'Ular')}}
        ],n=>n.players[0].position=tail)}""")
        wait(p,"!!document.querySelector('.motion-token[data-motion-source=dice]')")
        assert 'kena ular' in p.locator('#latest-log .latest-highlight').inner_text()
        wait(p,"boardCache.get($('game-board')).visual.get(actor)===head&&!document.querySelector('.motion-token.motion-moving')")
        assert 'kena ular' in p.locator('#latest-log .latest-highlight').inner_text()
        wait(p,"!!document.querySelector('.motion-token[data-motion-source=Ular]')")
        assert 'turun ke petak' in p.locator('#latest-log .latest-highlight').inner_text()
        wait(p,"!boardCache.get($('game-board')).running")
        # Arming should start during takeoff, not at first landing.
        p.evaluate("""()=>{setup(12,2,{bombs:{12:{armed:false,ownerId:actor,remainingHits:1}},freezeTraps:{12:{armed:false,ownerId:actor,remainingHits:1}}});
          const items={boxes:[],bombs:{12:{armed:true,ownerId:actor,remainingHits:1}},freezeTraps:{12:{armed:true,ownerId:actor,remainingHits:1}}};
          inject([{text:'A: 12 → 14 (dice)',d:1000,gap:340,frame:{movement:motion(12,14,'dice'),boardItems:items}}],n=>{Object.assign(n,items);n.players[0].position=14})}""")
        wait(p,"!!document.querySelector('.motion-token[data-motion-source=dice]')")
        wait(p,"!!document.querySelector('.cell[data-pos=\"12\"] .bomb[data-armed=true]')")
        progress=p.evaluate("""()=>{const a=document.querySelector('.motion-token.motion-moving').getAnimations().find(x=>x.effect.getTiming().duration===1000);return a.currentTime}""")
        assert progress<410,(width,progress)
        wait(p,"!boardCache.get($('game-board')).running")
        # Freeze transfer must target the victim even when currentId is somebody else.
        p.evaluate("""()=>{setup(13,2,{freezeTraps:{13:{armed:true,ownerId:other,remainingHits:1}}});const n=structuredClone(state);n.players[0].freeze=1;
          inject([{text:'Freeze Trap aktif',d:1250,frame:{effectCue:{playerId:actor,item:'freeze',position:13,origin:'trap'},effectState:fixtureStatus(n),boardItems:{boxes:[],bombs:{},freezeTraps:{}}}}],n=>{n.freezeTraps={};n.players[0].freeze=1})}""")
        wait(p,"!!document.querySelector('.effect-transfer[data-item=freeze]')")
        assert p.evaluate("!document.querySelector('.motion-token[data-player-id=\"'+actor+'\"] [data-effect=freeze]')")
        wait(p,"!!document.querySelector('.motion-token[data-player-id=\"'+actor+'\"] .effect-attachment[data-item=freeze]')")
        assert p.evaluate("!!document.querySelector('.motion-token[data-player-id=\"'+actor+'\"] [data-effect=freeze]')")
        assert not p.evaluate("!!document.querySelector('.motion-token[data-player-id=\"'+other+'\"] [data-effect=freeze]')")
        if width==390:
            p.locator('#game-board').screenshot(path=str(pathlib.Path(os.environ['QA_OUTPUT'])/'Dice-Cube-freeze-attach-390.png'))
        wait(p,"!boardCache.get($('game-board')).running")
        # Mine detonates locally, never attaches through the bounce; a gift
        # also flies from the board but its hidden contents never appear.
        if width==390:
            p.evaluate("""()=>{setup(23,2,{bombs:{23:{armed:true,ownerId:other,remainingHits:1}}});const items={boxes:[],bombs:{},freezeTraps:{}};
              inject([{text:'Land Mine meledak di petak 23',d:0,frame:{effectCue:{playerId:actor,item:'land-mine',position:23,origin:'trap'},effectState:fixtureStatus(state),boardItems:items}},
              {text:'A: 23 → 13 (Land Mine)',d:900,gap:340,frame:{movement:motion(23,13,'Land Mine')}}],n=>{Object.assign(n,items);n.players[0].position=13})}""")
            wait(p,"!!document.querySelector('.mine-burst')")
            wait(p,"[...document.querySelectorAll('.motion-token.motion-moving')].some(x=>x.dataset.motionSource==='Land Mine')")
            assert p.evaluate("!document.querySelector('.effect-attachment[data-item=land-mine],.effect-transfer[data-item=land-mine]')")
            wait(p,"!boardCache.get($('game-board')).running")
            wait(p,"!document.querySelector('.effect-attachment[data-item=land-mine]')")
            p.evaluate("""()=>{setup(13,2,{boxes:[13]});inject([{text:'Player memperoleh Board Mystery Box',d:1250,frame:{effectCue:{playerId:actor,item:'gift',position:13,origin:'gift'},boardItems:{boxes:[],bombs:{},freezeTraps:{}}}}],n=>n.boxes=[])}""")
            wait(p,"!!document.querySelector('.effect-transfer[data-item=gift]')")
            wait(p,"!!document.querySelector('.motion-token .effect-attachment[data-item=gift]')")
            wait(p,"!boardCache.get($('game-board')).running")
            # Queuing a deferred bonus shows only the status badge/history.
            p.evaluate("""()=>{setup(13,2);const n=structuredClone(state);n.players[0].extraNext=1;inject([{text:state.players[0].profile.nickname+' menyiapkan Double Dice untuk giliran berikutnya',d:0,frame:{motion:null,effectState:fixtureStatus(n)}}],n=>n.players[0].extraNext=1)}""")
            wait(p,"!boardCache.get($('game-board')).running")
            assert p.locator('#motion-notice').is_hidden()
            assert p.evaluate("!!document.querySelector('.motion-token [data-effect=double-dice][data-pending=true]')")
            # Move the queued badge to this turn without activating it. While
            # the main pawn moves, the badge is muted and no map notice appears.
            p.evaluate("""()=>{const n=structuredClone(state);Object.assign(n.players[0],{extra:1,extraNext:0,extraReady:false});inject([{text:'Double Dice: roll tambahan tersimpan',d:0,frame:{motion:null,effectState:fixtureStatus(n)}},{text:'A: 13 → 15 (dice)',d:850,gap:200,frame:{movement:motion(13,15,'dice'),effectState:fixtureStatus(n)}}],n=>{Object.assign(n.players[0],{extra:1,extraNext:0,extraReady:false,position:15})})}""")
            wait(p,"!!document.querySelector('.motion-token[data-motion-source=dice]')")
            assert p.locator('#motion-notice').is_hidden()
            assert p.locator('.motion-token [data-effect=double-dice]').get_attribute('data-pending')=='true'
            wait(p,"!boardCache.get($('game-board')).running")
            # Activate after landing, with no second transfer and no duplicate.
            p.evaluate("""()=>{const n=structuredClone(state);Object.assign(n.players[0],{extra:0,extraNext:0,extraReady:true});inject([{text:'Double Dice: kesempatan roll ekstra aktif',d:1250,frame:{effectCue:{playerId:actor,item:'double-dice',position:15,origin:'notice'},effectState:fixtureStatus(n)}},{text:'Roll tambahan Double Dice tersedia',d:0,frame:{motion:null,effectState:fixtureStatus(n)}}],n=>Object.assign(n.players[0],{extra:0,extraNext:0,extraReady:true}))}""")
            wait(p,"!!document.querySelector('.pawn-effect-badge[data-refreshed=double-dice]')")
            assert not p.locator('.effect-transfer[data-item=double-dice]').count()
            wait(p,"!!document.querySelector('.motion-token .power-accent.in-badge[data-item=double-dice]')")
            assert p.locator('.motion-token [data-effect=double-dice]').get_attribute('data-pending')=='false'
            assert p.locator('.motion-token [data-effect=double-dice] .pawn-effect-count').inner_text()=='1'
            wait(p,"!boardCache.get($('game-board')).running")
            assert p.locator('#motion-notice').is_hidden()
            assert p.evaluate("!!document.querySelector('.motion-token [data-effect=double-dice][data-pending=false]')")
            p.evaluate("""()=>{const n=structuredClone(state);n.players[0].extraReady=false;inject([{text:'A: 15 → 16 (dice)',d:850,gap:200,frame:{movement:motion(15,16,'dice'),effectState:fixtureStatus(state)}},{text:'Bonus selesai',d:0,frame:{motion:null,effectState:fixtureStatus(n)}}],n=>Object.assign(n.players[0],{extraReady:false,position:16}))}""")
            wait(p,"!!document.querySelector('.motion-token[data-motion-source=dice]')")
            assert p.locator('#motion-notice').is_hidden()
            assert p.locator('.motion-token [data-effect=double-dice]').get_attribute('data-pending')=='false'
            wait(p,"!boardCache.get($('game-board')).running")
            wait(p,"!document.querySelector('.motion-token [data-effect=double-dice]')")
            assert p.evaluate("sharedNotice('Player menggunakan double-dice')===null&&sharedNotice('Double Dice: kesempatan roll ekstra')===null&&sharedNotice('Roll tambahan Double Dice tersedia')===null")
        # Protection notification differs for each kind and anchors to victim.
        notice_widths=[]
        for item,txt,title in [('shield','Shield Player memblokir ular','Shield aktif'),('break-ladders','Break Ladders Player memblokir tangga','Tangga gagal'),('shield-trap','Shield Trap memblokir Land Mine','Bom tertahan'),('shield-trap','Shield Trap memblokir Freeze Trap','Freeze tertahan')]:
            p.evaluate("""([item,txt])=>{setup(12,2);let n=structuredClone(state);const field={shield:'shield','shield-trap':'trapShield','break-ladders':'breakLadder'}[item];n.players[0][field]=1;n.version++;applyState(n);
              inject([{text:'A: 12 → 13 (dice)',d:600,gap:340,frame:{movement:motion(12,13,'dice')}},
              {text:txt,d:1250,frame:{effectCue:{playerId:actor,item,position:13,origin:'blocked'},effectState:fixtureStatus(n)}}],n=>n.players[0].position=13)}""",[item,txt])
            wait(p,"!!document.querySelector('.motion-token.motion-moving')")
            assert p.locator('.protection-impact').count()==0
            assert p.locator('.motion-token .pawn-effect-badge[data-effect="'+item+'"]').count()==1
            wait(p,"!$('motion-notice').classList.contains('hidden')")
            assert title in p.locator('#motion-notice').inner_text(),(width,item)
            noticeBox=p.locator('#motion-notice').bounding_box();notice_widths.append(round(noticeBox['width'],1));assert noticeBox['width']<=132.5 and noticeBox['height']<=24,(width,noticeBox)
            assert txt in p.locator('#motion-notice').get_attribute('title')
            assert txt in p.locator('#latest-log .latest-highlight').inner_text()
            wait(p,"!!document.querySelector('.motion-token[data-player-id=\"'+actor+'\"] .pawn-effect-icon .protection-impact')")
            assert p.evaluate("boardCache.get($('game-board')).visual.get(actor)===13&&!document.querySelector('.motion-token.motion-moving')")
            size=p.locator('.protection-impact').bounding_box()
            assert size['width']<=10.5 and size['height']<=10.5,(width,size)
            assert p.locator('.motion-token .protection-impact .ladder-badge-piece' if item=='break-ladders' else '.motion-token .protection-impact .shield-impact-shard').count()==(2 if item=='break-ladders' else 4)
            assert p.evaluate("!Array.from(document.querySelectorAll('#game-board .portal-svg [data-ladder]')).some(x=>x.getAnimations().length)")
            if width==390 and item in ('shield','break-ladders'):
                frames=[]; durations=[]; t0=time.monotonic()
                while time.monotonic()-t0<.84:
                    now=time.monotonic()
                    img=Image.open(io.BytesIO(p.locator('#game-board').screenshot())).convert('RGB')
                    frames.append(img.crop((0,max(0,img.height-150),img.width,img.height)))
                    p.wait_for_timeout(35)
                    durations.append(max(30,round((time.monotonic()-now)*1000)))
                if len(frames)>2:
                    frames[0].save(pathlib.Path(os.environ['QA_OUTPUT'])/f'Dice-Cube-{item}-impact-390.gif',save_all=True,append_images=frames[1:],duration=durations,loop=0,optimize=True)
                    frames[min(len(frames)-1,2)].save(pathlib.Path(os.environ['QA_OUTPUT'])/f'Dice-Cube-{item}-impact-390.png')
            wait(p,"!boardCache.get($('game-board')).running")
            assert p.locator('.protection-impact').count()==0
            assert p.locator('.motion-token .pawn-effect-badge[data-effect="'+item+'"]').count()==1
        # V14 final rule: Break Ladders stays active throughout two rolls;
        # only Double Dice queued for a later personal turn is muted.
        p.evaluate("""()=>{setup(13,2);let n=structuredClone(state);Object.assign(n.players[0],{breakLadder:2,extra:0,extraNext:1});n.version++;applyState(n)}""")
        br=p.locator('.motion-token [data-effect=break-ladders]')
        dd=p.locator('.motion-token [data-effect=double-dice]')
        assert br.get_attribute('data-pending')=='false' and br.locator('.pawn-effect-count').inner_text()=='2'
        assert dd.get_attribute('data-pending')=='true'
        assert p.evaluate("sharedNotice('Player menggunakan break-ladders')[1]==='Break Ladders'")
        p.evaluate("""()=>{let n=structuredClone(state);Object.assign(n.players[0],{extra:0,extraNext:0,extraReady:true,breakLadder:1});n.version++;applyState(n)}""")
        assert dd.get_attribute('data-pending')=='false'
        assert br.get_attribute('data-pending')=='false' and br.locator('.pawn-effect-count').inner_text()=='1'
        p.evaluate("""()=>{setup(13,2);let n=structuredClone(state);Object.assign(n.players[0],{shield:1,breakLadder:1,freeze:1});n.version++;applyState(n);motionPreference='full';syncMotionPreference();n=structuredClone(state);Object.assign(n.players[0],{shield:0,breakLadder:0,freeze:0});n.version++;applyState(n)}""")
        assert p.locator('.motion-token .badge-fracture').count()==2
        assert p.locator('.motion-token .badge-thaw').count()==1
        wait(p,"!document.querySelector('.pawn-effect-badge.visual-fading')")
        assert not errors,errors
        print(f'PASS {width}px: low-row max name edge gap {max(gaps):.1f}px, snake warning/descent/landing gap, trap arm {progress:.0f}ms, victim transfer + 4 fly/landing gated tiny badge impacts; compact notice widths {notice_widths}',flush=True)
        p.close()
    browser.close()

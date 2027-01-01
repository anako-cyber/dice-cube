"""Local browser fixture of public snapshot fields: statuses, timing and density.

No test endpoint or artificial state is added to the product. A real local
room supplies player IDs, profile, layout and map. The test then isolates
the view model to exercise otherwise stochastic status combinations.
"""
from home_setup_navigation import setup_players
import os,sys,time,pathlib
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8786'
assert base.startswith('http://127.0.0.1:')
def wait(p,expr,timeout=15000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if p.evaluate('()=>Boolean('+expr+')'):return
        p.wait_for_timeout(30)
    raise AssertionError(expr)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in (1440,820,390,320):
        p=browser.new_page(viewport={'width':width,'height':900 if width>=900 else 844},has_touch=width<900)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.wait_for_selector('#home-board .cell')
        p.locator('#nickname').fill('TestRunner')
        p.locator('#mode-powerups').click();setup_players(p).locator('#max-players').select_option('6');p.locator('#bots').select_option('5');p.locator('#create').click()
        wait(p,"state?.phase==='lobby'")
        p.locator('#start').click();wait(p,"state.phase!=='lobby'")
        p.evaluate("""()=>{
          busy=true;stopLive();motionPreference='reduced';syncMotionPreference();
          const next=structuredClone(state);
          next.phase='pre_roll';next.motionUntilMs=0;next.currentId=session.playerId;next.pending=null;next.friendlyFire=4;
          next.players.forEach((x,i)=>{
            x.position=1;x.profile.nickname='Player-'+(i+1);x.locked=i===0;x.winner=false;x.departed=false;x.forfeited=false;
            x.shield=2;x.trapShield=0;x.reverse=i===0?2:0;x.breakLadder=0;x.freeze=0;x.extra=0;x.anchor=i===0;x.charm=i===0?2:0;x.heavy=0;
            x.inventory=['sealed','sealed'];
          });
          next.bombs={12:{armed:true,remainingHits:12},23:{armed:true,remainingHits:1}};
          next.freezeTraps={12:{armed:false,remainingHits:1},34:{armed:true,remainingHits:1}};
          next.boxes=[12];
          next.version++;applyState(next)
        }""")
        # Labels form one measured group, including dense corner clusters.
        info=p.evaluate("""()=>{
          const layer=$('game-board').querySelector('.motion-token-layer'),B=layer.getBoundingClientRect();
          const rows=[...layer.querySelectorAll('.motion-token:not(.motion-hidden)')].map(el=>{
            let b=el.querySelector('.pawn-plate').getBoundingClientRect(),name=el.querySelector('.pawn-name').getBoundingClientRect();
            return {b:{l:b.left,t:b.top,r:b.right,b:b.bottom},name:{l:name.left,t:name.top,r:name.right,b:name.bottom},effects:[...el.querySelectorAll('.pawn-effect-badge')].map(x=>[x.dataset.effect,x.dataset.remaining]),title:el.querySelector('.pawn-effects').title,extra:el.querySelector('.pawn-effect-more')?.textContent}
          });
          const overlap=(a,b)=>Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l))*Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t));
          let collisions=[];for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){let n=overlap(rows[i].b,rows[j].b);if(n>2)collisions.push([i,j,n])}
          return {rows,collisions,outside:rows.some(({b})=>b.l<B.left-1||b.r>B.right+1||b.t<B.top-1||b.b>B.bottom+1),traps:[...$('game-board').querySelectorAll('.trap-hit-count')].map(n=>n.textContent),pageOverflow:document.documentElement.scrollWidth>window.innerWidth+1}
        }""")
        assert len(info['rows'])==6 and not info['outside'] and not info['collisions'] and not info['pageOverflow'],(width,info)
        assert all(['friendly-fire','4'] in x['effects'] for x in info['rows']),info
        assert all('Shield · Sisa 2 perlindungan' in x['title'] for x in info['rows']),info
        assert '12' in info['traps'] and info['traps'].count('1')==3,info
        assert p.locator('#game-board .cell[data-pos="12"] .freeze[data-armed="false"] .trap-arm-lock').count()==0
        assert p.locator('#game-board .cell[data-pos="23"] .bomb[data-armed="true"] .trap-arm-lock').count()==0
        assert info['rows'][0]['extra'] or any(x['extra'] for x in info['rows']),info
        assert all('sealed' not in x['title'] for x in info['rows'])
        if width in (1440,390):
            output=pathlib.Path(os.environ.get('QA_OUTPUT','/tmp'));output.mkdir(exist_ok=True,parents=True)
            p.locator('#game-board').screenshot(path=str(output/f'pawn-effects-{width}.png'))
        # Edge and finish rows: keep plates inside the board.
        for pos in (10,91,99,100):
            p.evaluate("""pos=>{const n=structuredClone(state);n.players.forEach(x=>x.position=pos);n.version++;applyState(n)}""",pos)
            assert p.evaluate("""()=>{const b=$('game-board').querySelector('.motion-token-layer').getBoundingClientRect();return [...document.querySelectorAll('#game-board .pawn-plate')].every(el=>{let r=el.getBoundingClientRect();return r.left>=b.left-1&&r.top>=b.top-1&&r.right<=b.right+1&&r.bottom<=b.bottom+1})}"""),(width,pos)
        # On an ordinary rolling motion, counted statuses and trap values
        # remain at the previous snapshot until the shared animation finishes.
        p.evaluate("""()=>{
          const n=structuredClone(state);n.players.forEach((x,i)=>x.position=41+i*10);
          n.players[0].position=35;n.players[0].locked=false;n.players[0].shield=2;n.players[0].reverse=2;n.players[0].anchor=false;n.players[0].charm=0;
          n.version++;applyState(n);motionPreference='full';syncMotionPreference();
          const next=structuredClone(state),actor=next.players[0],record=boardCache.get($('game-board'));
          window.fixtureActor=actor.id;actor.position=33;actor.shield=1;actor.reverse=1;next.friendlyFire=3;next.bombs[12].remainingHits=11;next.freezeTraps[12].armed=true;delete next.bombs[23];delete next.freezeTraps[34];
          const start=serverNowMs()+240,seq=Math.max(record.lastSeq,...next.recentFrames.map(f=>f.seq))+1;
          next.rollNumber++;next.dice=2;next.version++;next.motionUntilMs=start+1150;
          next.recentFrames=[...next.recentFrames,{seq,turn:next.turn,currentId:actor.id,rollNumber:next.rollNumber,dice:2,text:'Player-1 roll 2',motion:{startAtMs:start,durationMs:450}},{seq:seq+1,turn:next.turn,currentId:actor.id,rollNumber:next.rollNumber,dice:2,text:'Player-1: 35 → 33 (dice)',movement:{playerId:actor.id,from:35,to:33,source:'dice'},motion:{startAtMs:start+450,durationMs:700}}].slice(-48);
          applyState(next)
        }""")
        def remaining(field):
            return p.evaluate("""field=>document.querySelector('#game-board .motion-token[data-player-id="'+fixtureActor+'"] [data-effect="'+field+'"]')?.dataset.remaining""",field)
        assert remaining('friendly-fire')=='4'
        assert p.locator('#game-board .cell[data-pos="12"] .bomb .trap-hit-count').inner_text()=='12'
        assert p.locator('#game-board .cell[data-pos="12"] .freeze[data-armed="false"]').count()==1
        wait(p,"!!document.querySelector('.motion-token.motion-moving')")
        assert remaining('friendly-fire')=='4'
        wait(p,"!sharedMotionLocked()&&!boardCache.get($('game-board')).running")
        assert remaining('friendly-fire')=='3'
        assert p.locator('#game-board .cell[data-pos="12"] .bomb .trap-hit-count').inner_text()=='11'
        assert p.locator('#game-board .cell[data-pos="12"] .freeze[data-armed="true"]').count()==1
        assert p.locator('#game-board .cell[data-pos="12"] .freeze .trap-arm-lock').count()==0
        wait(p,"!document.querySelector('#game-board .board-item.visual-fading')")
        assert p.locator('#game-board .cell[data-pos="23"] .bomb').count()==0
        assert p.locator('#game-board .cell[data-pos="34"] .freeze').count()==0
        assert p.evaluate("""()=>document.querySelector('#game-board .motion-token[data-player-id="'+fixtureActor+'"] .pawn-effects').title.includes('Shield · Sisa 1 perlindungan')""")
        # Zero/expired effects disappear; concealed inventory never becomes a badge.
        p.evaluate("""()=>{const n=structuredClone(state);n.friendlyFire=0;n.players.forEach(x=>Object.assign(x,{shield:0,trapShield:0,reverse:0,breakLadder:0,freeze:0,extra:0,anchor:false,charm:0,heavy:0}));n.version++;applyState(n)}""")
        wait(p,"!document.querySelector('#game-board .pawn-effect-badge')")
        assert p.locator('#game-board .pawn-effect-badge').count()==0
        assert not errors,errors
        print(f'PASS {width}px: six corner pawns + statuses, no plate overlap/clipping; decrement only after motion, zero effects/traps removed, blind gifts remain hidden',flush=True)
        p.close()
    browser.close()

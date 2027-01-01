"""Each real reward cue flies once from its own source, on both player views.
Controlled server-shaped snapshots exercise a board pickup, a late/missing
tile, a Lucky bonus, and two legitimate rewards in one roll. The normal
server room and renderer are used; no test endpoint or production mutation.
"""
import os, sys
from playwright.sync_api import sync_playwright
from home_setup_navigation import setup_players

base=sys.argv[1]
assert base.startswith('http://127.0.0.1:')
cases=[
    ('board', True, ['gift'], ['tile'], ['Hadiah Petak']),
    ('missing-board', False, ['gift'], [], ['Hadiah Petak']),
    ('lucky', False, ['notice'], ['notice'], ['Lucky Roll']),
    ('board-and-lucky', True, ['gift','notice'], ['tile','notice'], ['Hadiah Petak','Lucky Roll']),
]
setup="""({actor,hasBox})=>{
 busy=true;stopLive();polling=true;motionPreference='reduced';syncMotionPreference();
 const n=structuredClone(state);n.players.forEach(x=>Object.assign(x,{position:x.id===actor?34:44,locked:false,winner:false,departed:false,forfeited:false}));
 Object.assign(n,{phase:'pre_roll',currentId:actor,openingUntilMs:0,motionUntilMs:0,pending:null,boxes:hasBox?[34]:[],bombs:{},freezeTraps:{}});
 n.version++;applyState(n);motionPreference='full';syncMotionPreference();
 window.giftFlights=[];window.giftNotices=[];window.actorId=actor;
 if(!window.onceTraceInstalled){
  window.onceTraceInstalled=true;const old=Element.prototype.animate;
  Element.prototype.animate=function(frames,opts){
   if(this.classList.contains('effect-transfer')&&this.dataset.item==='gift'){
    giftFlights.push({origin:this.dataset.origin,title:$('motion-notice').querySelector('.motion-notice-title')?.textContent});
   }
   if(this.id==='motion-notice')giftNotices.push(this.querySelector('.motion-notice-title')?.textContent);
   return old.call(this,frames,opts);
  };
 }
}"""
inject="""({actor,origins,start})=>{
 const n=structuredClone(state),r=boardCache.get($('game-board')),seq=r.lastSeq+1,owner=session.playerId===actor;
 n.phase='decision';n.currentId=actor;n.pending={kind:'reward',playerId:actor,item:null,number:owner?1:null,source:owner?(origins[0]==='gift'?'Board':'Lucky'):null,remaining:owner?origins.length-1:0};
 n.boxes=[];n.motionUntilMs=start+origins.length*1250;n.deadline=Math.ceil(n.motionUntilMs/1000)+30;
 const frames=origins.map((origin,i)=>({seq:seq+i,turn:n.turn,currentId:actor,rollNumber:n.rollNumber,text:'Ayu memperoleh '+(origin==='gift'?'Board':'Lucky')+' Mystery Box',motion:{startAtMs:start+i*1250,durationMs:1250},effectCue:{playerId:actor,item:'gift',position:34,origin},boardItems:{boxes:[],bombs:{},freezeTraps:{}},effectState:{players:n.players,friendlyFire:0}}));
 n.recentFrames=[...n.recentFrames,...frames].slice(-48);n.version++;window.lastGiftSnapshot=n;busy=false;applyState(n)
}"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in (320,390,1440):
        pages=[browser.new_page(viewport={'width':width,'height':844},has_touch=width<900) for _ in range(2)]
        errors=[]
        for p,name in zip(pages,['Ayu','Bima']):
            p.on('pageerror',lambda e:errors.append(str(e)));p.goto(base);p.wait_for_selector('#home-board .cell');p.locator('#nickname').fill(name)
        a,b=pages
        a.locator('#mode-powerups').click();setup_players(a).locator('#max-players').select_option('2');a.locator('#turn-order-select').select_option('join');a.locator('#create').click()
        a.wait_for_function("()=>state?.phase==='lobby'")
        b.locator('#join-code').fill(a.evaluate('session.code'));b.locator('#join').click();b.wait_for_function("()=>state?.phase==='lobby'")
        b.locator('#ready').click();a.wait_for_function("()=>state.players.every(x=>x.ready||x.id===state.hostId)")
        a.locator('#start').click()
        for p in pages:p.wait_for_function("()=>state?.phase==='pre_roll'")
        actor=a.evaluate('session.playerId')
        for key,has_box,origins,expected_flights,expected_notices in cases:
            for p in pages:
                p.evaluate("()=>{if($('reward-dialog').open)$('reward-dialog').close()}")
                p.evaluate(setup,dict(actor=actor,hasBox=has_box))
            start=a.evaluate('serverNowMs()+400')
            for p in pages:p.evaluate(inject,dict(actor=actor,origins=origins,start=start))
            for p in pages:
                p.wait_for_function("()=>!boardCache.get($('game-board')).running&&!sharedMotionLocked()")
                got=p.evaluate('()=>({flights:giftFlights.map(x=>x.origin),notices:giftNotices})')
                assert got['flights']==expected_flights,(width,key,got)
                assert got['notices']==expected_notices,(width,key,got)
                p.wait_for_function("()=>!document.querySelector('#game-board .gift')")
                # Repeated polling of the same event sequence must not fly again.
                p.evaluate('()=>applyState(lastGiftSnapshot)')
                p.wait_for_timeout(180)
                assert p.evaluate('giftFlights.map(x=>x.origin)')==expected_flights
            assert a.locator('#reward-dialog').evaluate('e=>e.open') and not b.locator('#reward-dialog').evaluate('e=>e.open')
            print(f'PASS {width}px {key}: {expected_flights}; notices {expected_notices}; owner-only decision',flush=True)
        assert not errors,errors
        for p in pages:p.close()
    browser.close()

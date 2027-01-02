"""Deterministic browser presentation QA for every published power-up (plus variants).

Creates a genuine local room with five bots, then feeds public snapshot frames to
the ordinary browser rendering path. Fixtures are representative legal outcomes,
not 16 random production draws and not six separately connected human clients.
No server test route or gameplay API modifications. Only local loopback allowed.
"""
from home_setup_navigation import setup_players
import io
import json
import os
from pathlib import Path
import sys
import time

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:8785"
assert BASE.startswith("http://127.0.0.1:")
OUT = Path(os.environ.get("QA_OUTPUT", "/tmp/v10-all-effects"))
OUT.mkdir(parents=True, exist_ok=True)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
F = ImageFont.truetype(FONT, 13)
FB = ImageFont.truetype(BOLD, 15)
FS = ImageFont.truetype(FONT, 11)
NAMES = ["Ayu", "Bima", "Cici", "Deni", "Eka", "Fani"]
# Actual public engine names and state field names. Each scene is isolated and
# selected deliberately so direction/landing is not left to RNG.
FIELDS = dict(shield=0,trapShield=0,reverse=0,breakLadder=0,freeze=0,
              extra=0,extraNext=0,extraReady=False,anchor=False,charm=0,heavy=0)

def wait(page,expr,timeout=12000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if page.evaluate("()=>Boolean("+expr+")"):return
        page.wait_for_timeout(20)
    raise AssertionError(expr)

def notice(item, *, actor=0, text=None, duration=None, origin="notice", pos=None,**change):
    if duration is None:duration=520 if origin=="notice" and item in ("friendly-fire","swap-place","teleport","gravity","dash","cleanse") else 1250
    result={"type":"notice","item":item,"actor":actor,"text":text or NAMES[actor]+" menggunakan "+item,
            "duration":duration,"origin":origin,**change}
    if pos is not None:result["pos"]=pos
    return result

def move(actor,frm,to,source="dice",duration=650,**change):
    return dict(type="move",actor=actor,frm=frm,to=to,source=source,duration=duration,**change)

def log(text,**change):
    return dict(type="log",text=text,duration=0,**change)

def patch(i,**fields):
    return {str(i):fields}

def scene(key,item,title,desc,positions=(32,46,55,64,74,85),effects=None,
          board=None,events=(),checks=(),capture=None):
    extra=[]
    for e in events:
        if e['type']=='notice' and e.get('origin') not in ('blocked','collision') and not (e['item']=='land-mine' and e.get('origin')=='trap') and not (e['item']=='freeze' and 'kehilangan' in e.get('text','')):
            extra.append('accent:'+e['item'])
        if e['type']=='move' and e.get('source') in ('Gravity','Dash','Swap','Teleport','Friendly Fire'):
            extra.append('trail:'+{'Gravity':'gravity','Dash':'dash','Swap':'swap-place','Teleport':'teleport','Friendly Fire':'friendly-fire'}[e['source']])
    return dict(key=key,item=item,title=title,description=desc,positions=list(positions),
                effects=effects or {},board=board or {},events=list(events),checks=list(dict.fromkeys([*checks,*extra])),
                capture=capture)

def mine(owner,armed=True,hits=1):
    return dict(owner=owner,armed=armed,remainingHits=hits,initialHits=hits)

def make_scenes():
    # The room uses the standard Emerald Meadow map. Its snake at 54 and
    # ladder foot at 38 give unambiguous, actual drawn portal geometries.
    return [
      scene("01-friendly-fire","friendly-fire","Friendly Fire","Global aktif; Bima kembali ke podium.",
        positions=(32,34,55,64,74,85),
        events=[notice("friendly-fire",globalPower=5),move(0,32,34,duration=620,globalPower=4),
                notice("friendly-fire",actor=1,text="Friendly Fire aktif pada Bima",origin="collision",duration=0),
                move(1,34,0,"Friendly Fire",740),log("Friendly Fire: 4 roll tersisa"),log("Roll tambahan Double Dice tersedia"),move(0,34,36,duration=620,globalPower=3),log("Friendly Fire: 3 roll tersisa")],
        checks=["banner:friendly-fire","global-ff:4","global-ff:3","collision:friendly-fire","badge:0:friendly-fire","move:1:Friendly Fire","pos:1:0"],capture="move:1:Friendly Fire"),
      scene("02-shield","shield","Shield","Ular tertahan; efek pecah melekat pada Ayu.",
        positions=(52,46,55,64,74,85),
        events=[notice("shield",effects=patch(0,shield=1)),
                move(0,52,54,duration=620),
                notice("shield",text="Shield Ayu memblokir ular",origin="blocked"),
                log("Shield habis setelah giliran",effects=patch(0,shield=0))],
        checks=["transfer:shield","badge:0:shield","impact:shield","fade:shield","pos:0:54"],capture="impact:shield"),
      scene("03-shield-trap-bom","shield-trap","Shield Trap: bom","Bom habis, avatar tetap di petak 52.",
        positions=(50,46,55,64,74,85),board={"bombs":{"52":mine(1)}},
        events=[notice("shield-trap",effects=patch(0,trapShield=2)),move(0,50,52,duration=620),
                notice("shield-trap",text="Shield Trap memblokir Land Mine",origin="blocked",board={"bombs":{}}),log("Shield Trap: tersisa 1 charge",effects=patch(0,trapShield=1))],
        checks=["transfer:shield-trap","badge:0:shield-trap","impact:shield-trap","pos:0:52","absent:bomb:52","count:0:shield-trap:1"],capture="impact:shield-trap"),
      scene("04-shield-trap-freeze","shield-trap","Shield Trap: freeze","Freeze Trap habis; Ayu tidak membeku.",
        positions=(50,46,55,64,74,85),effects=patch(0,trapShield=1),board={"freezeTraps":{"52":mine(1)}},
        events=[move(0,50,52,duration=620),notice("shield-trap",text="Shield Trap memblokir Freeze Trap",origin="blocked",board={"freezeTraps":{}}),log("Shield Trap habis",effects=patch(0,trapShield=0))],
        checks=["impact:shield-trap","pos:0:52","absent:freeze:52","no-badge:0:freeze","fade:shield-trap"],capture="impact:shield-trap"),
      scene("05-swap-place","swap-place","Swap Place","Ayu dan Bima bertukar petak serentak.",
        events=[notice("swap-place"),move(0,32,46,"Swap",750,pair=True),move(1,46,32,"Swap",750)],
        checks=["notice:Swap Place","swap-icons-before","swap-icons-moving","swap-icons-small","swap-icons-cleared","move:0:Swap","move:1:Swap","pos:0:46","pos:1:32","swap-together"],capture="swap-together"),
      scene("06-teleport","teleport","Teleport","Ayu berpindah 32 ke 56.",
        events=[notice("teleport"),move(0,32,56,"Teleport",760)],
        checks=["notice:Teleport","move:0:Teleport","pos:0:56"],capture="move:0:Teleport"),
      scene("07-freeze-self","freeze","Freeze: diri","Giliran ini tetap jalan; efek skip berikutnya.",
        events=[notice("freeze",origin="self",effects=patch(0,freeze=1)),
                move(0,32,34,duration=620),
                notice("freeze",text="Ayu kehilangan satu giliran karena Freeze",origin="notice",effects=patch(0,freeze=0))],
        checks=["transfer:freeze","badge:0:freeze","move:0:dice","fade:freeze","pos:0:34"],capture="badge:0:freeze"),
      scene("08-freeze-trap","freeze","Freeze: jebakan","Ikon aktif saat lompat; Bima terkena es.",
        positions=(52,50,55,64,74,85),
        events=[notice("freeze"),log("Freeze Trap dipasang di 52",board={"freezeTraps":{"52":mine(0,False)}}),
                move(0,52,53,duration=700,board={"freezeTraps":{"52":mine(0)}}),
                move(1,50,52,duration=620),
                notice("freeze",actor=1,text="Freeze Trap aktif",origin="trap",board={"freezeTraps":{}},effects=patch(1,freeze=1))],
        checks=["trap-handoff:freeze","trap-flight-dim:freeze","trap:freeze:52:false","trap:freeze:52:true","transfer:freeze","badge:1:freeze","absent:freeze:52"],capture="badge:1:freeze"),
      scene("09-break-ladders","break-ladders","Break Ladders","Gerak item biasa tidak habis; Dash blokir tangga mengurangi 1.",
        positions=(32,46,55,64,74,85),
        events=[notice("break-ladders",effects=patch(0,breakLadder=2)),
                move(0,32,35,"Gravity",500),
                move(0,35,38,"Dash",500),
                notice("break-ladders",text="Break Ladders Ayu memblokir tangga",origin="blocked"),
                log("Break Ladders Ayu: tersisa 1 roll",effects=patch(0,breakLadder=1)),
                move(0,38,40,duration=620),
                log("Break Ladders habis",effects=patch(0,breakLadder=0))],
        checks=["transfer:break-ladders","badge:0:break-ladders","impact:break-ladders","fade:break-ladders","pos:0:40","active-break-2","active-break-1","move:0:Dash","move:0:Gravity"],capture="impact:break-ladders"),
      scene("10-gravity","gravity","Gravity","45 turun ke 23, lalu tangga naik ke 45.",
        positions=(45,46,55,64,74,85),
        events=[notice("gravity"),move(0,45,23,"Gravity",760),move(0,23,45,"Tangga",920)],
        checks=["notice:Gravity","transfer:gravity","gravity-attached-while-moving","gravity-icon-collapse","move:0:Gravity","move:0:Tangga","pos:0:45","event:Gravity","event:Tangga"],capture="move:0:Gravity"),
      scene("11-reverse-dice","reverse-dice","Reverse Dice","Dua roll mundur, satu notif aktivasi.",
        events=[log("Ayu menyiapkan Reverse Dice untuk roll berikutnya",effects=patch(0,reverse=2)),
                notice("reverse-dice",text="Reverse Dice aktif · Ayu"),move(0,32,28,duration=850,effects=patch(0,reverse=1)),move(0,28,25,duration=650,effects=patch(0,reverse=0))],
        checks=["refresh:reverse-dice","badge:0:reverse-dice","move:0:dice","pos:0:25","fade:reverse-dice"],capture="move:0:dice"),
      scene("12-double-dice","double-dice","Double Dice","Bonus tersimpan; aktif di giliran berikutnya.",
        events=[log("Ayu menyiapkan Double Dice untuk giliran berikutnya",effects=patch(0,extraNext=1)),log("Giliran pribadi berikutnya",effects=patch(0,extraNext=0,extra=1)),
                move(0,32,34,duration=620),notice("double-dice",text="Double Dice: kesempatan roll ekstra aktif",effects=patch(0,extra=0,extraReady=True)),
                log("Roll tambahan Double Dice tersedia"),move(0,34,36,duration=620),log("Bonus selesai",effects=patch(0,extraReady=False))],
        checks=["refresh:double-dice","badge:0:double-dice","pending-extra","active-extra","fade:double-dice","pos:0:36"],capture="pending-extra"),
      scene("13-land-mine","land-mine","Land Mine: pasang dan kena","Bom redup, menyala, meledak kecil di petak, korban mundur 10.",
        positions=(52,50,55,64,74,85),
        events=[notice("land-mine"),log("Land Mine di 52, durability 1 (belum armed)",board={"bombs":{"52":mine(0,False)}}),
                move(0,52,53,duration=700,board={"bombs":{"52":mine(0)}}),move(1,50,52,duration=620,settle=180),
                notice("land-mine",actor=1,text="Land Mine meledak di petak 52",origin="trap",duration=0,board={"bombs":{}}),
                move(1,52,42,"Land Mine",820)],
        checks=["notice:Land Mine","trap-handoff:bomb","trap-flight-dim:land-mine","trap:bomb:52:false","trap:bomb:52:true","burst:land-mine","move:1:Land Mine","pos:1:42","absent:bomb:52"],capture="move:1:Land Mine"),
      scene("14-dash","dash","Dash","Ayu maju 6 petak, 32 ke 38 lalu tangga.",
        events=[notice("dash"),move(0,32,38,"Dash",760),move(0,38,57,"Tangga",920)],
        checks=["notice:Dash","transfer:dash","attachment:dash","dash-attached-while-moving","dash-bolt-energized","move:0:Dash","move:0:Tangga","pos:0:57"],capture="move:0:Dash"),
      scene("15-anchor","anchor","Anchor","Ayu dilindungi dari target Swap hingga turn.",
        events=[notice("anchor",effects=patch(0,anchor=True)),
                log("Anchor berakhir di awal giliran pemilik",effects=patch(0,anchor=False))],
        checks=["transfer:anchor","badge:0:anchor","fade:anchor"],capture="badge:0:anchor"),
      scene("16-lucky-charm","lucky-charm","Lucky Charm","Bonus Lucky Mystery Box dua roll.",
        events=[notice("lucky-charm",effects=patch(0,charm=2)),
                move(0,32,34,duration=620),
                dict(type="pulse",text="Lucky Charm: peluang hadiah diperiksa",item="lucky-charm",origin="roll-check",duration=260),
                notice("gift",text="Ayu memperoleh Lucky Mystery Box",origin="notice"),log("Lucky Charm tersisa 1",effects=patch(0,charm=1))],
        checks=["transfer:lucky-charm","badge:0:lucky-charm","refresh:lucky-charm","notice:Lucky Roll","transfer:gift","attachment:gift"],capture="notice:Lucky Roll"),
      scene("17-heavy-dice","heavy-dice","Heavy Dice","Dadu berat satu roll; efek memudar setelah roll.",
        events=[log("Ayu menyiapkan Heavy Dice untuk roll berikutnya",effects=patch(0,heavy=1)),
                notice("heavy-dice",text="Heavy Dice aktif · Ayu"),
                move(0,32,34,duration=620,effects=patch(0,heavy=0))],
        checks=["refresh:heavy-dice","badge:0:heavy-dice","move:0:dice","fade:heavy-dice"],capture="badge:0:heavy-dice"),
      scene("18-cleanse","cleanse","Cleanse","Reverse, Heavy dan Freeze dibersihkan.",
        effects=patch(0,reverse=2,heavy=1,freeze=1),
        events=[notice("cleanse",effects=patch(0,reverse=0,heavy=0,freeze=0))],
        checks=["accent:cleanse","fade:reverse-dice","fade:heavy-dice","fade:freeze"],capture="accent:cleanse"),
      scene("19-mystery-box","gift","Mystery Box: hadiah","Hadiah bergerak dari petak 34 ke avatar Ayu.",
        board={"boxes":[34]},events=[move(0,32,34,duration=620),
                notice("gift",text="Ayu memperoleh Board Mystery Box",origin="gift",board={"boxes":[]})],
        checks=["transfer:gift","attachment:gift","absent:gift:34","pos:0:34"],capture="attachment:gift"),
      scene("20-double-dice-pre-roll","double-dice","Double Dice: sebelum roll","Kotak dari Dash; bonus menyala setelah roll utama.",
        positions=(31,46,55,64,74,85),board={"boxes":[34]},
        events=[move(0,31,34,"Dash",620),notice("gift",text="Ayu memperoleh Board Mystery Box",origin="gift",board={"boxes":[]}),
                log("Ayu menyiapkan Double Dice untuk giliran ini",effects=patch(0,extra=1,extraNext=0)),
                move(0,34,36,duration=620),notice("double-dice",text="Double Dice: kesempatan roll ekstra aktif",effects=patch(0,extra=0,extraReady=True)),log("Roll tambahan Double Dice tersedia"),
                move(0,36,37,duration=620),log("Bonus selesai",effects=patch(0,extraReady=False))],
        checks=["transfer:gift","refresh:double-dice","badge:0:double-dice","pending-extra","active-extra","fade:double-dice","pos:0:37"],capture="active-extra"),
      scene("21-break-ladders-roll","break-ladders","Break Ladders: roll","Roll yang terblokir hanya mengurangi 1, roll biasa sisanya.",
        positions=(36,46,55,64,74,85),
        events=[notice("break-ladders",effects=patch(0,breakLadder=2)),
                move(0,36,38,duration=620),
                notice("break-ladders",text="Break Ladders Ayu memblokir tangga",origin="blocked"),
                log("Break Ladders · tersisa 1",effects=patch(0,breakLadder=1)),
                move(0,38,40,duration=620),log("Break Ladders habis",effects=patch(0,breakLadder=0))],
        checks=["transfer:break-ladders","impact:break-ladders","active-break-2","active-break-1","fade:break-ladders","pos:0:40"],capture="impact:break-ladders"),
    ]

INIT_JS = """()=>{
 busy=true;stopLive();motionPreference='reduced';syncMotionPreference();
 const originalMapNotice=paintMapNotice;
 window.qaNoticeTrace=[];window.qaDoubleActivationTrace=[];paintMapNotice=(record,event)=>{qaNoticeTrace.push(event.notice[1]);if(event.notice[1]==='Double Dice')qaDoubleActivationTrace.push({position:record.visual.get(event.playerId),pending:record.tokens.get(event.playerId)?.el.querySelector('[data-effect=double-dice]')?.dataset.pending});return originalMapNotice(record,event)};
 window.qaSetup=(scene)=>{
  hideMapNotice();window.qaNoticeTrace=[];window.qaDoubleActivationTrace=[];motionPreference='reduced';syncMotionPreference();let n=structuredClone(state);
  n.players.forEach((p,i)=>Object.assign(p,{position:scene.positions[i],locked:false,winner:false,departed:false,forfeited:false,shield:0,trapShield:0,reverse:0,breakLadder:0,freeze:0,extra:0,extraNext:0,extraReady:false,anchor:false,charm:0,heavy:0,profile:{...p.profile,nickname:['Ayu','Bima','Cici','Deni','Eka','Fani'][i]}},scene.effects[i]||{}));
  window.qaIds=n.players.map(p=>p.id);
  const board=(data)=>{const o={...data};for(const k of ['bombs','freezeTraps'])if(o[k])o[k]=Object.fromEntries(Object.entries(o[k]).map(([tile,t])=>[tile,{...t,ownerId:qaIds[t.owner]}]));return o};window.qaBoard=board;
  Object.assign(n,{boxes:[],bombs:{},freezeTraps:{},friendlyFire:0,phase:'pre_roll',pending:null,openingUntilMs:0,motionUntilMs:0,currentId:qaIds[0],deadline:Math.floor(Date.now()/1000)+90},board(scene.board));
  n.log=['Simulasi lokal', 'Giliran Ayu'];n.version++;applyState(n);motionPreference='full';syncMotionPreference();
 };
 window.qaInject=(scene)=>{
  const n=structuredClone(state),record=boardCache.get($('game-board'));let at=serverNowMs()+350,seq=record.lastSeq+1;const frames=[];
  let sameStart=null;
  const effects=()=>({friendlyFire:n.friendlyFire,players:n.players.map(p=>Object.fromEntries(['id','shield','trapShield','reverse','breakLadder','freeze','extra','extraNext','extraReady','anchor','charm','heavy','winner','forfeited','departed'].map(k=>[k,p[k]])))});
  for(const e of scene.events){
   const actor=e.actor||0,id=qaIds[actor],p=n.players[actor],position=e.pos??p.position;
   if(e.effects)for(const [i,c] of Object.entries(e.effects))Object.assign(n.players[i],c);
   if(e.globalPower!==undefined)n.friendlyFire=e.globalPower;
   if(e.board)Object.assign(n,qaBoard(e.board));
   let text=e.text,move=null;
   if(e.type==='move'){if(p.position!==e.frm)throw Error('Invalid fixture position '+scene.key+': '+p.position+' vs '+e.frm);p.position=e.to;move={playerId:id,from:e.frm,to:e.to,source:e.source};text=p.profile.nickname+': '+e.frm+' → '+e.to+' ('+e.source+')';}
   let start=at;if(sameStart!==null){start=sameStart;sameStart=null}
   if(e.pair)sameStart=start;
   const motion=(e.duration||e.type==='notice'&&(e.item==='land-mine'&&e.origin==='trap'||e.origin==='collision'))?{startAtMs:start,durationMs:e.duration,settleMs:move?(e.settle??340):0}:null;
   frames.push({seq:seq++,turn:n.turn,currentId:id,rollNumber:n.rollNumber,text,movement:move,motion,effectState:effects(),...(e.board?{boardItems:{boxes:n.boxes,bombs:n.bombs,freezeTraps:n.freezeTraps}}:{}),...(['notice','pulse'].includes(e.type)?{effectCue:{playerId:id,item:e.item,position,origin:e.origin}}:{})});
   at=Math.max(at,start+e.duration+(move?(e.settle??340):0));
  }
  n.motionUntilMs=at;n.recentFrames=[...n.recentFrames,...frames].slice(-48);n.log=[...n.log,...frames.map(f=>f.text)].slice(-75);n.version+=frames.length+1;
  if(scene.receipt){n.pending=null;n.phase='pre_roll';beginRewardReceipt(scene.receipt,n)}
  applyState(n);
 };
 window.qaSample=()=>{
  const r=boardCache.get($('game-board')),a=new Set(),board=$('game-board').getBoundingClientRect(),nodes=[...r.tokens.values()].map(t=>t.el),note=$('motion-notice');
  if(!note.classList.contains('hidden'))a.add('notice:'+note.querySelector('b')?.textContent);
  if(document.querySelector('.mine-burst'))a.add('burst:land-mine');
  if(document.querySelector('.friendly-fire-contact'))a.add('collision:friendly-fire');
  if(!$('ff').classList.contains('hidden')){a.add('banner:friendly-fire');const count=$('ff').textContent.match(/([0-9]+) roll tersisa/);if(count)a.add('global-ff:'+count[1])}
  for(const e of document.querySelectorAll('[data-refreshed]'))a.add('refresh:'+e.dataset.refreshed);
  for(const e of document.querySelectorAll('.effect-transfer'))a.add('transfer:'+e.dataset.item);
  for(const f of document.querySelectorAll('.trap-placement-flight')){const opacity=parseFloat(getComputedStyle(f).opacity);if(opacity>.15&&opacity<=.65)a.add('trap-flight-dim:'+f.dataset.item);const kind=f.dataset.item==='land-mine'?'bomb':'freeze';if(document.querySelector('.board-item.'+kind+'[data-trap-handoff]'))a.add('trap-handoff:'+kind)}
  for(const e of document.querySelectorAll('.effect-attachment'))a.add('attachment:'+e.dataset.item);
  for(const e of document.querySelectorAll('.power-accent'))a.add('accent:'+e.dataset.item);
  for(const e of document.querySelectorAll('.motion-power-trail'))a.add('trail:'+e.dataset.item);
  for(const e of document.querySelectorAll('.protection-impact'))a.add('impact:'+e.dataset.item);
  for(const e of document.querySelectorAll('.pawn-effect-badge.visual-fading'))a.add('fade:'+e.dataset.effect);
  for(const [i,id] of qaIds.entries()){
   const token=r.tokens.get(id).el;const p=r.visual.get(id);
   if(!r.running)a.add('pos:'+i+':'+p);
   if(token.dataset.motionSource)a.add('move:'+i+':'+token.dataset.motionSource);
   for(const b of token.querySelectorAll('.pawn-effect-badge:not(.visual-fading)')){a.add('badge:'+i+':'+b.dataset.effect);a.add('count:'+i+':'+b.dataset.effect+':'+b.dataset.remaining)}
   if(!token.querySelector('.pawn-effect-badge[data-effect="freeze"]:not(.visual-fading)'))a.add('no-badge:'+i+':freeze');
  }
  for(const item of document.querySelectorAll('#game-board .board-item[data-armed]')){
   const k=item.classList.contains('bomb')?'bomb':'freeze';a.add('trap:'+k+':'+item.closest('.cell').dataset.pos+':'+item.dataset.armed);
  }
  for(const k of ['bomb','freeze','gift'])if(!document.querySelector('#game-board .cell[data-pos="'+(k==='gift'?34:52)+'"] .'+k))a.add('absent:'+k+':'+(k==='gift'?34:52));
  const live=$('latest-log').querySelector('.latest-highlight')?.textContent||'';
  if(live.includes('Gravity'))a.add('event:Gravity');if(live.includes('Tangga'))a.add('event:Tangga');
  const swaps=[...document.querySelectorAll('.swap-side-icon:not(.visual-fading)')];const movingSwap=nodes.filter(x=>x.dataset.motionSource==='Swap');
  if(swaps.length===2&&new Set(swaps.map(x=>x.dataset.swapRole)).size===2){if(movingSwap.length===0)a.add('swap-icons-before');if(movingSwap.length===2&&swaps.every(x=>x.closest('.motion-token')?.dataset.motionSource==='Swap'))a.add('swap-icons-moving');if(swaps.every(x=>x.getBoundingClientRect().width<=15&&x.getBoundingClientRect().height<=15))a.add('swap-icons-small')}
  if(!r.running&&!document.querySelector('.swap-side-icon'))a.add('swap-icons-cleared');
  if(movingSwap.length===2)a.add('swap-together');
  const gravityGlyph=document.querySelector('.motion-token[data-motion-source=Gravity] .effect-attachment[data-item=gravity]:not(.visual-fading)');if(gravityGlyph&&getComputedStyle(gravityGlyph).animationName==='gravity-icon-pull')a.add('gravity-attached-while-moving');
  const collapsingGravity=document.querySelector('.effect-attachment[data-item=gravity].visual-fading');if(collapsingGravity&&getComputedStyle(collapsingGravity).animationName==='gravity-icon-collapse')a.add('gravity-icon-collapse');
  const dashBolt=document.querySelector('.motion-token[data-motion-source=Dash] .effect-attachment[data-item=dash]:not(.visual-fading)');if(dashBolt){a.add('dash-attached-while-moving');if(getComputedStyle(dashBolt).animationName==='dash-bolt-charge'&&getComputedStyle(dashBolt,'::after').animationName==='dash-bolt-sparks')a.add('dash-bolt-energized')}
  const ex=r.presentedEffects?.players.find(p=>p.id===qaIds[0])||state.players[0];
  const ownerToken=r.tokens.get(qaIds[0]).el;
  if((ex.extraNext>0||ex.extra>0)&&!ex.extraReady&&ownerToken.querySelector('.pawn-effect-badge[data-effect=double-dice][data-pending=true]'))a.add('pending-extra');
  if(ex.extraReady&&ownerToken.querySelector('.pawn-effect-badge[data-effect=double-dice][data-pending=false]'))a.add('active-extra');
  const bl=ownerToken.querySelector('.pawn-effect-badge[data-effect=break-ladders]:not(.visual-fading)');
  if(bl&&ex.breakLadder>0&&String(ex.breakLadder)===bl.dataset.remaining&&bl.dataset.pending==='false')a.add('active-break-'+ex.breakLadder);
  const target=document.querySelector('.protection-impact,.effect-attachment')?.closest('.motion-token')||nodes.find(t=>t.dataset.motionSource)||nodes[0];
  const ar=target?.getBoundingClientRect();
  return {marks:[...a],running:r.running||sharedMotionLocked(),live,board:{x:board.x,y:board.y,w:board.width,h:board.height},focus:ar?{x:ar.x+ar.width/2,y:ar.y+ar.height/2}:null};
 };
}"""

def compose(raw,sc,st,number):
    im=Image.open(io.BytesIO(raw)).convert("RGB")
    b=st["board"];x,y,w,h=(round(b[k]) for k in ("x","y","w","h"))
    board=im.crop((x,y,x+w,y+h));board.thumbnail((370,370),Image.Resampling.LANCZOS)
    canvas=Image.new("RGB",(390,550),"#17211f");d=ImageDraw.Draw(canvas)
    d.text((12,8),f"{number:02}  {sc['title']}",font=FB,fill="#e7f8ea")
    d.text((12,29),"SIMULASI LOKAL | viewport 390 px",font=FS,fill="#a6cdc0")
    canvas.paste(board,((390-board.width)//2,51))
    # Actual screenshot pixels, enlarged around the focused pawn.
    f=st["focus"]
    if f:
        cx,cy=round(f["x"]),round(f["y"])
        zoom=im.crop((max(x,cx-37),max(y,cy-37),min(x+w,cx+37),min(y+h,cy+37)))
        if zoom.width>4 and zoom.height>4:
            zoom.thumbnail((118,118),Image.Resampling.LANCZOS)
            zoom=zoom.resize((118,118),Image.Resampling.NEAREST)
            canvas.paste(zoom,(10,424));d.rectangle((9,423,129,543),outline="#a6cdc0")
    d.text((139,428),"Detail avatar (zoom)",font=FS,fill="#a6cdc0")
    live=st["live"] or sc["description"]
    # Convert unsupported emoji to standard text only in the external captions.
    live="".join(c for c in live if ord(c)<0x1F000).strip()
    def wrap(s,max_width=235):
        lines=[]
        for word in s.split():
            if not lines or d.textlength(lines[-1]+" "+word,font=F)>max_width:lines.append(word)
            else:lines[-1]+=" "+word
        return lines[:5]
    for i,line in enumerate(wrap(live)):d.text((139,446+16*i),line,font=F,fill="#e7f8ea")
    return canvas

def save_gif(images,path,duration=130):
    # Fixed palette shared by all frames improves both size and animation.
    palette=images[len(images)//2].quantize(colors=128,method=Image.Quantize.MEDIANCUT)
    frames=[im.quantize(palette=palette,dither=Image.Dither.NONE) for im in images]
    frames[0].save(path,save_all=True,append_images=frames[1:],duration=duration,loop=0,optimize=True,disposal=1)

def main():
  scenes=make_scenes()
  manifest=[]
  groups=[[],[],[],[]]
  with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ["CHROMIUM_EXECUTABLE"],args=["--no-sandbox","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":390,"height":844},has_touch=True,device_scale_factor=1)
    errors=[];page.on("pageerror",lambda err:errors.append(str(err)))
    page.goto(BASE);page.wait_for_selector("#home-board .cell")
    page.locator("#nickname").fill("Ayu")
    page.locator("#mode-powerups").click();setup_players(page).locator("#max-players").select_option("6")
    page.locator("#bots").select_option("5");page.locator("#create").click()
    wait(page,"state?.phase==='lobby'");page.locator("#start").click()
    wait(page,"state?.phase==='pre_roll'");page.evaluate(INIT_JS)
    map_info=page.evaluate("({id:state.map.id,snakes:state.map.snakes,ladders:state.map.ladders})")
    assert map_info["id"]=="emerald-meadow" and map_info["snakes"]["54"]==34 and map_info["ladders"]["38"]==57,map_info
    for num,sc in enumerate(scenes,1):
      if os.environ.get("QA_ONLY") and sc["key"] not in os.environ["QA_ONLY"].split(","):continue
      page.evaluate("qaSetup",sc);page.wait_for_timeout(180)
      page.locator("#game-board").scroll_into_view_if_needed()
      # Browser-side frame sampling is independent of screenshot encoding /
      # Python composition latency. Brief animations (such as Gravity's
      # 260ms collapse) must still be observed in actual computed styles.
      page.evaluate("""(scene)=>{window.qaFrameMarks=new Set();window.qaSampling=true;
        const sample=()=>{if(!window.qaSampling)return;for(const mark of qaSample().marks)qaFrameMarks.add(mark);requestAnimationFrame(sample)};
        requestAnimationFrame(sample);qaInject(scene)}""",sc)
      all_marks=set();captures=[];selected=None;selected_state=None
      start=time.monotonic();done_at=None
      while time.monotonic()-start<13:
        st=page.evaluate("qaSample()");all_marks.update(st["marks"])
        raw=page.screenshot();captures.append((raw,st))
        if sc["capture"] in st["marks"] and selected is None:
          selected=raw;selected_state=st
        if not st["running"]:
          done_at=done_at or time.monotonic()
          if time.monotonic()-done_at>=.6:break
        else:done_at=None
        # Defer image compositing until the animation completes; capture
        # the next real screenshot immediately rather than missing short
        # cues while Python processes the previous frame.
      all_marks.update(page.evaluate("()=>{window.qaSampling=false;return [...qaFrameMarks]}"))
      missing=set(sc["checks"])-all_marks
      if missing:
        print("FAIL",sc["key"],"missing",sorted(missing),"marks",sorted(all_marks),flush=True)
        raise AssertionError(sc["key"]+" missing "+str(sorted(missing)))
      if sc["item"] in ["double-dice","reverse-dice","heavy-dice","break-ladders"]:
        expected={"double-dice":"Double Dice","reverse-dice":"Reverse Dice","heavy-dice":"Heavy Dice","break-ladders":"Break Ladders"}[sc["item"]]
        trace=page.evaluate("qaNoticeTrace")
        assert trace.count(expected)==1,(sc["key"],trace)
        all_marks.add("exactly-one-map-notice:"+expected)
        if sc["item"]=="double-dice":
          landed=34 if sc["key"].startswith("12") else 36
          assert page.evaluate("qaDoubleActivationTrace")==[dict(position=landed,pending="true")], (sc["key"],page.evaluate("qaDoubleActivationTrace"))
      assert selected is not None,sc["key"]
      (OUT/(sc["key"]+".png")).write_bytes(selected)
      compose(selected,sc,selected_state,num).save(OUT/(sc["key"]+"-detail.png"))
      images=[compose(raw,sc,st,num) for raw,st in captures]
      save_gif(images,OUT/(sc["key"]+".gif"))
      # A short still pause between scenes gives the reader the heading.
      g=groups[min((num-1)//5,3)];g.extend([images[0]]*3+images+[images[-1]]*2)
      manifest.append(dict(key=sc["key"],item=sc["item"],title=sc["title"],description=sc["description"],checks=sc["checks"],observed=sorted(all_marks),frames=len(images)))
      print("PASS",sc["key"],len(images),"frames",flush=True)
    assert not errors,errors
    browser.close()
  for i,g in enumerate(groups,1):
    if g:save_gif(g,OUT/f"Dice-Cube-effects-group-{i}.gif")
  if manifest:
    # 4-column contact sheet using the enlarged real screenshot detail.
    thumbw,thumbh=195,275;cols=4;rows=(len(manifest)+cols-1)//cols
    sheet=Image.new("RGB",(cols*thumbw,rows*thumbh),"#17211f")
    for i,m in enumerate(manifest):
      detail=Image.open(OUT/(m["key"]+"-detail.png")).convert("RGB").resize((thumbw,thumbh),Image.Resampling.LANCZOS)
      sheet.paste(detail,((i%cols)*thumbw,(i//cols)*thumbh))
    sheet.save(OUT/"Dice-Cube-effects-contact-sheet.png",optimize=True)
  (OUT/"manifest.json").write_text(json.dumps({"method":"real local room UI + deterministic public frame fixtures, mobile browser emulation; NOT production RNG trials","scenes":manifest},indent=2,ensure_ascii=False))
  print("PASS",len(manifest),"scenes; results in",OUT,flush=True)

if __name__=="__main__":main()

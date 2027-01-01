'use strict';
const $=id=>document.getElementById(id);
const E=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const names={
 'friendly-fire':['🔥','Friendly Fire','Selama 5–16 lemparan semua pemain, lawan yang kamu darati lewat dadu kembali ke START.'],
 'shield':['🛡️','Shield','Melindungimu dari ular. Bertahan 1–2 lemparan atau berkurang saat menahan ular di luar lemparan.'],
 'shield-trap':['⚙️','Shield Trap','Melindungimu dari bom dan Freeze Trap. Bertahan 1–2 lemparan atau berkurang saat menahan jebakan di luar lemparan.'],
 'swap-place':['🔀','Swap Place','Tukar posisi dengan pemain lain secara acak. Pemain yang memakai Anchor tidak bisa ditukar.'],
 'teleport':['🌀','Teleport','Pindah secara acak, hingga 30 petak maju atau 50 petak mundur.'],
 'freeze':['🧊','Freeze','Bisa memasang jebakan es atau membuatmu melewatkan satu giliran berikutnya.'],
 'break-ladders':['🪜','Break Ladders','Membuatmu gagal naik tangga. Bertahan 2 lemparan atau berkurang saat menghalangi tangga di luar lemparan.'],
 'gravity':['↕️','Gravity','Bergerak maju atau mundur hingga 35 petak. Hati-hati, arah geraknya acak!'],
 'reverse-dice':['↩️','Reverse Dice','Bergerak mundur sesuai angka dadu selama 2 lemparan.'],
 'double-dice':['🎲','Double Dice','Lempar dadu sekali lagi setelah lemparan utama selesai. Jika dipakai setelah melempar, bonus menunggu giliran berikutnya.'],
 'land-mine':['💣','Land Mine','Pasang bom di petakmu. Pemain yang terkena bom mundur 10 petak.'],
 'dash':['⚡','Dash','Melaju hingga 8 petak. Makin dekat FINISH, makin pendek larinya. Bisa mencapai FINISH; tidak membuka Hardcore.'],
 'anchor':['⚓','Anchor','Lindungi posisimu dari Swap sampai giliranmu berikutnya.'],
 'lucky-charm':['🍀','Lucky Charm','Perbesar peluang mendapat Mystery Box selama 2 lemparan.'],
 'heavy-dice':['🧱','Heavy Dice','Dadu lebih sering menghasilkan angka 1–3 pada lemparan berikutnya.'],
 'cleanse':['✨','Cleanse','Hilangkan Reverse Dice, Break Ladders, Heavy Dice, dan satu giliran Freeze yang belum dilewati.']
};
const readLocal=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const writeLocal=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{toast('Penyimpanan lokal penuh',true)}};
let staticNoticeTimer=null,rewardFeedbackTimer=null,inventoryDetail=null,entryBusy=false,resultShown=null,memberNoticeTimer=null,inviteCode=null,inviteStatus="checking",inviteCheckId=0,invitePending=false,invitePreviewKey="";
let config,randomMap=null,customMaps=readLocal('rung-maps',[]),presets=readLocal('rung-presets',[]),profile=readLocal('rung-profile',null),roomMode='powerups',session=readLocal('rung-session',null),state=null,busy=false,polling=false,lastChat=-1,attachment=null,replay=null,replayTimer=null,toastTimer=null,mediaUrls=new Map(),selectedTab='play';
function toast(msg,error=false){const el=$('toast');el.textContent=msg;el.classList.toggle('error',error);el.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.add('hidden'),3500)}
// A single clipped, centered loader for every pending button. Preserve the
// original content and intrinsic size, including emoji, SVG and nested labels.
const pendingButtons=new WeakMap();
function isButtonBusy(button){return pendingButtons.has(button)}
function setButtonLabel(button,text){
 const pending=pendingButtons.get(button);
 if(pending)pending.nextLabel=text;else button.textContent=text;
}
function markButtonBusy(button,label='Proses…'){
 if(!button||isButtonBusy(button))return ()=>{};
 const record={wasDisabled:button.disabled,priorLabel:button.getAttribute('aria-label'),nextLabel:null,wrapped:[]};
 pendingButtons.set(button,record);
 // Text nodes (including colored emoji) need visibility:hidden, not only transparent color.
 // Keep element children in place to preserve the original flex/grid geometry.
 for(const node of [...button.childNodes]){
  if(node.nodeType===Node.TEXT_NODE&&node.textContent.trim()){
   const holder=E('span','button-idle-text');node.replaceWith(holder);holder.append(node);record.wrapped.push(holder);
  }
 }
 const layer=E('span','button-busy-layer'),spinner=E('span','button-busy-spinner'),text=E('span','button-busy-label',label);
 layer.setAttribute('aria-hidden','true');for(let i=0;i<3;i++)spinner.append(E('i','busy-dot'));layer.append(spinner,text);button.append(layer);
 button.disabled=true;button.setAttribute('aria-busy','true');button.dataset.loadingLabel=label;button.setAttribute('aria-label',label||'Memproses…');button.classList.add('action-pending');record.slowTimer=setTimeout(()=>button.classList.add('action-slow'),180);
 function fitLoader(){
  layer.classList.toggle('compact',!label);
  if(label){
   // Measure actual available text instead of guessing by character count.
   // A spinner-only state is deliberate when the complete copy cannot fit.
   layer.classList.remove('compact');
   if(!button.clientWidth||text.scrollWidth>text.clientWidth+1||layer.clientWidth<48)layer.classList.add('compact');
  }
 }
 fitLoader();
 if(typeof ResizeObserver==='function'){record.observer=new ResizeObserver(fitLoader);record.observer.observe(button)}
 let done=false;
 return ()=>{
  if(done)return;done=true;clearTimeout(record.slowTimer);record.observer?.disconnect();layer.remove();pendingButtons.delete(button);
  for(const holder of record.wrapped)if(holder.parentNode===button)holder.replaceWith(...holder.childNodes);
  if(record.nextLabel!==null)button.textContent=record.nextLabel;
  button.classList.remove('action-pending','action-slow');button.removeAttribute('aria-busy');delete button.dataset.loadingLabel;
  if(record.priorLabel===null)button.removeAttribute('aria-label');else button.setAttribute('aria-label',record.priorLabel);
  button.disabled=record.wasDisabled;
 };
}
async function withButtonBusy(button,label,work){
 if(button.disabled||isButtonBusy(button))return false;const clear=markButtonBusy(button,label);
 try{return await work()}finally{clear()}
}
function clearActionError(){document.querySelectorAll('.action-error').forEach(el=>el.remove())}
function showActionError(message){
 const inner=document.querySelector('dialog[open] .modal-inner');
 if(!inner){toast(message,true);return}
 let error=inner.querySelector('.action-error');if(!error){error=E('p','action-error');error.setAttribute('role','alert');inner.append(error)}error.textContent=message;
}
// Anchor the countdown to the server's epoch and advance it with a monotonic client clock.
let serverClock=null;
function syncServerClock(serverMs,started,received,measured=true){
 if(!Number.isFinite(serverMs)||serverMs<0)return;
 const rtt=Math.max(0,received-started),sample=serverMs+Math.min(500,rtt/2);
 // Unsolicited snapshots have no measured RTT. Prefer HTTP and ping/pong samples.
 if(!measured&&serverClock)return;
 // Late HTTP acknowledgement must not pull a clock already synced by WSS
 // backwards while both players are animating the same epoch schedule.
 if(serverClock&&received-serverClock.local<60000&&rtt>serverClock.bestRtt+200)return;
 const predicted=serverClock?serverClock.epoch+received-serverClock.local:sample;
 // Smooth ordinary network jitter; promptly correct large clock changes.
 const delta=sample-predicted,adjustment=Math.abs(delta)>900?delta:Math.max(-100,Math.min(100,delta*.25));
 serverClock={epoch:predicted+adjustment,local:received,bestRtt:measured?Math.min(rtt,serverClock?.bestRtt??rtt):Infinity};
}
function serverNowMs(){return serverClock?serverClock.epoch+performance.now()-serverClock.local:Date.now()}
function secondsRemaining(deadline){return Math.max(0,Math.ceil((deadline*1000-serverNowMs())/1000))}
let lastMotionGate=false;
function sharedMotionLocked(){return Number.isFinite(state?.motionUntilMs)&&serverNowMs()<state.motionUntilMs}
function motionElapsed(timing){return timing?Math.max(0,serverNowMs()-timing.startAtMs):0}
async function waitForSharedMotion(timing,record,generation){
 if(!timing)return generation===record.generation;
 while(generation===record.generation&&!document.hidden&&!gameMotionReduced()){
  const remaining=timing.startAtMs-serverNowMs();
  if(remaining<=0)return true;
  await new Promise(resolve=>setTimeout(resolve,Math.max(1,Math.min(100,remaining))));
 }
 return false;
}
async function api(url,method='GET',body=null,authorized=false){
 const headers={Accept:'application/json'};if(body!==null)headers['Content-Type']='application/json';if(authorized&&session)headers.Authorization='Bearer '+session.token;
 const started=performance.now(),controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),body?.action?.type==='media'?60000:15000);let res,data;
 try{res=await fetch(url,{method,headers,body:body===null?undefined:JSON.stringify(body),signal:controller.signal});
 try{data=await res.json()}catch{data={error:'Request tidak valid ('+res.status+')'}}
 if(!res.ok){const err=new Error(data.error||'HTTP '+res.status);err.status=res.status;err.retryAfter=data.retryAfter;throw err}syncServerClock(data.serverTimeMs??data.state?.serverTimeMs,started,performance.now());return data;
 }catch(e){if(e.name==='AbortError')throw new Error('Respons server terlalu lama. Cek status sebelum mencoba lagi.');throw e}finally{clearTimeout(timeout)}
}
function uniqueId(){if(crypto.randomUUID)return crypto.randomUUID();const arr=new Uint8Array(16);crypto.getRandomValues(arr);return Array.from(arr,x=>x.toString(16).padStart(2,'0')).join('')}
function customMapLabel(map){return map?.id?.startsWith('custom-')?'Custom · '+map.name:map.name}
function roomMaps(){return [...config.maps,...customMaps,...(randomMap?[randomMap]:[])]}
function selectedMap(){return roomMaps().find(m=>m.id===$('map-select').value)||config.maps[0]}
const ROOM_DRAWERS=['drawer-inventory','drawer-chat','drawer-players','drawer-history'];
function syncDrawerButtons(){
 const body=document.body;
 for(const [id,cls] of [['mobile-inventory','drawer-inventory'],['mobile-chat','drawer-chat'],['mobile-players','drawer-players'],['mobile-lobby-history','drawer-history']])$(id)?.setAttribute('aria-expanded',String(body.classList.contains(cls)));
}
function closeRoomDrawers(){document.body.classList.remove(...ROOM_DRAWERS);syncDrawerButtons()}
function toggleRoomDrawer(name,force=false){
 const cls='drawer-'+name,opening=force||!document.body.classList.contains(cls);
 if(!ROOM_DRAWERS.includes(cls))return;
 closeRoomDrawers();if(opening){document.body.classList.add(cls);if(name==='inventory'&&!gameMotionReduced())for(const [i,slot] of [...$('inventory-slots').children].entries()){slot.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:180,delay:i*35,easing:'ease-out',fill:'backwards'})}}
 syncDrawerButtons();
}
function syncLobbyDock(active,lobby){
 const small=matchMedia('(max-width:899px)').matches;
 // Relocate original action nodes instead of creating a second handler:
 // server validation, loading state and host/guest visibility stay identical.
 const destination=active&&lobby&&small?$('mobile-lobby-actions'):$('lobby-banner');
 for(const id of ['ready','start'])if($(id).parentElement!==destination)destination.append($(id));
 if(!small)closeRoomDrawers();
}
function syncRoomClass(){
 const active=selectedTab==='play'&&!!session&&!!state,lobby=active&&state.phase==='lobby';
 const wasActive=document.body.classList.contains('game-active');
 document.body.classList.toggle('in-room',active);document.body.classList.toggle('game-active',active&&!lobby);
 if(active){
  document.body.dataset.mapTheme=themeFor(state.map).type;
  if(wasActive===!!lobby)closeRoomDrawers();
 }else{delete document.body.dataset.mapTheme;closeRoomDrawers()}
 syncLobbyDock(active,lobby);
}

function setTab(tab){if(session&&tab!=='play'){toast('Keluar dari room dahulu untuk membuka fitur lain.');return false}selectedTab=tab;document.querySelectorAll('nav button').forEach(b=>{const locked=!!session&&b.dataset.tab!=='play';b.disabled=locked;b.title=locked?'Keluar dari room dahulu':'';b.classList.toggle('navactive',b.dataset.tab===tab);if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});$('home').classList.toggle('hidden',tab!=='play'||!!session||!!inviteCode);$('invite-screen').classList.toggle('hidden',tab!=='play'||!!session||!inviteCode);$('room-screen').classList.toggle('hidden',tab!=='play'||!session);$('editor-screen').classList.toggle('hidden',tab!=='editor');$('codex-screen').classList.toggle('hidden',tab!=='codex');$('guide-screen').classList.toggle('hidden',tab!=='guide');if(tab==='play'&&!session&&!inviteCode)chooseSetupTab('arena');if(tab==='editor')previewEditor();if(tab!=='play'){const r=boardCache.get($('game-board'));if(r?.layer)cancelMotion(r,true)}syncRoomClass();window.scrollTo(0,0)}
function option(el,value,label=value){const op=E('option',null,label);op.value=value;el.append(op)}
function setMode(mode){roomMode=mode;$('mode-classic').setAttribute('aria-pressed',String(mode==='classic'));$('mode-powerups').setAttribute('aria-pressed',String(mode==='powerups'));$('mode-classic').classList.toggle('selected',mode==='classic');$('mode-powerups').classList.toggle('selected',mode==='powerups');$('power-options').classList.toggle('hidden',mode==='classic');$('bomb-limit-label').classList.toggle('hidden',!$('bomb-opt').checked);if(config&&$('map-select').value)renderHomeBoard()}
const SETUP_TABS=['arena','players','advanced'];
function chooseSetupTab(tab,focus=false,keepVisible=false){
 if(!SETUP_TABS.includes(tab))return;
 for(const key of SETUP_TABS){const active=key===tab,b=$('setup-tab-'+key);b.classList.toggle('selected',active);b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;$('setup-pane-'+key).classList.toggle('hidden',!active)}
 $('setup-tab-body').scrollTop=0;
 if(focus)$('setup-tab-'+tab).focus({preventScroll:true});
 if(keepVisible){
  const panel=$('home-game-setup'),r=panel.getBoundingClientRect(),bar=document.querySelector('.topbar').getBoundingClientRect();
  if(r.top<bar.bottom||r.bottom>innerHeight)panel.scrollIntoView({behavior:'instant',block:'start'});
 }
}
function updateSetupSummary(){
 if(!config||!$('map-select').value)return;
 const map=selectedMap(),max=+$('max-players').value,bots=+$('bots').value||0;
 $('setup-summary-map').textContent=customMapLabel(map);
 $('setup-summary-rules').textContent=(roomMode==='powerups'?'Power Ups':'Classic')+' · '+max+' pemain'+(bots?' · '+bots+' bot':'');
}
function refreshBots(){const max=+$('max-players').value,old=+$('bots').value||0;$('bots').replaceChildren();option($('bots'),0,'Tanpa bot');for(let i=1;i<max;i++)option($('bots'),i,i+' bot');$('bots').value=Math.min(old,max-1);updateSetupSummary()}
const mapIcons={'emerald-meadow':'🌿','jungle-ruins':'🏛️','frozen-peaks':'❄️','neon-district':'✦','volcanic-forge':'🌋'};
function refreshMaps(){const old=$('map-select').value;$('map-select').replaceChildren();for(const m of roomMaps())option($('map-select'),m.id,customMapLabel(m)+' · '+levelLabel(m.difficulty));if(roomMaps().some(m=>m.id===old))$('map-select').value=old;renderMapPresets();renderHomeBoard()}
const LEVELS={easy:{label:'Easy',factor:1},medium:{label:'Medium',factor:2},hard:{label:'Hard',factor:3},very_hard:{label:'Very Hard',factor:4},extreme:{label:'Extreme',factor:5}};
function levelLabel(difficulty){if(difficulty==='custom')return 'Manual';return LEVELS[difficulty?.replace(/^custom-/,'')]?.label||difficulty||'Manual'}
function levelCount(value,power=true){
 const level=LEVELS[value];if(!level)return 'Manual: bebas atur ular dan tangga.';
 return level.label+' · '+3*level.factor+' ular'+(power?' · '+2*level.factor+' bom · '+level.factor+' freeze':' · tanpa bom (Classic)')+' · 8 tangga template';
}
function updateLevelSummary(){$('level-summary').textContent=levelCount($('map-level').value,roomMode==='powerups');}
function renderMapPresets(){
 const el=$('map-preset-list');el.replaceChildren();
 for(const m of config.maps){
  const b=E('button','map-preset');b.type='button';b.dataset.mapId=m.id;b.setAttribute('aria-pressed','false');
  const icon=E('span','preset-icon',mapIcons[m.id]||'▦');icon.style.setProperty('--preset-a',m.palette[0]);icon.style.setProperty('--preset-b',m.palette[2]);
  const copy=E('span','preset-copy');copy.append(E('b',null,m.name),E('small',null,'Preset · '+Object.keys(m.snakes).length+' ular'));
  b.append(icon,copy);b.onclick=()=>{$('map-select').value=m.id;$('random-theme').value=m.id;renderHomeBoard()};el.append(b)
 }
}
function updatePresetSelection(map){
 for(const b of $('map-preset-list').children){const selected=b.dataset.mapId===map.id;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))}
 const random=map.id.startsWith('random-');$('random-map').classList.toggle('selected',random);$('random-map').setAttribute('aria-pressed',String(random));$('random-map').querySelector('.random-action').textContent=random?'Acak lagi':'Acak';updateLevelSummary()
}
function previewArena(map,mode=roomMode){
 if(mode!=='powerups'||!((map.startingMines||[]).length||(map.startingFreezeTraps||[]).length))return null;
 return{boxes:[],bombs:Object.fromEntries((map.startingMines||[]).map(p=>[p,{armed:true,remainingHits:1}])),freezeTraps:Object.fromEntries((map.startingFreezeTraps||[]).map(p=>[p,{armed:true,remainingHits:1}]))}
}
function renderHomeBoard(){
 const m=selectedMap();board($('home-board'),m,[],previewArena(m));
 $('home-map-label').textContent=customMapLabel(m)+' / '+levelLabel(m.difficulty);updatePresetSelection(m);
 updateSetupSummary();
 const levelled=m.id.startsWith('random-')||m.difficulty.startsWith('custom-');
 $('map-summary').textContent=(levelled?levelLabel(m.difficulty)+' · ':'')+customMapLabel(m)+' · '+Object.keys(m.snakes).length+' ular · '+Object.keys(m.ladders).length+' tangga'+(levelled?(roomMode==='powerups'?' · '+(m.startingMines||[]).length+' bom · '+(m.startingFreezeTraps||[]).length+' freeze':' · Classic tanpa jebakan'):'');
}
async function generateRandomMap(){
 const b=$('random-map');if(b.disabled||entryBusy)return false;
 const difficulty=$('map-level').value,themeId=$('random-theme').value||null;
 const controls=[$('map-level'),$('random-theme'),$('create')],previous=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);
 const clear=markButtonBusy(b,'Mengacak…');
 try{
  const r=await api('/api/map/random','POST',{difficulty,themeId});randomMap=r.map;refreshMaps();$('map-select').value=randomMap.id;renderHomeBoard();
  toast(levelLabel(r.map.difficulty)+' siap. Acak lagi untuk layout lain.');return true
 }catch(e){toast(e.message,true);return false}
 finally{clear();controls.forEach((c,i)=>c.disabled=previous[i]);updatePresetSelection(selectedMap())}
}
function getProfile(){return{nickname:$('nickname').value.trim(),avatar:profile.avatar,color:profile.color,shape:$('shape').value}}
function token(p){const x=E('div','token '+p.shape,p.avatar);x.style.setProperty('--tokenColor',p.color);x.title=p.nickname||'';return x}
function lockBadge(){const badge=E('span','hardcore-lock-badge','🔒');badge.setAttribute('aria-hidden','true');return badge}
function hardcoreAvatar(p,locked){const wrap=E('span','hardcore-avatar'+(locked?' hardcore-locked':''));wrap.append(token(p),lockBadge());wrap.title=(p.nickname||'Player')+(locked?' · Hardcore terkunci':'');return wrap}
function pawnName(p,locked=false){const name=E('span','pawn-name'+(locked?' pawn-name-locked':''),p.nickname||'Player');name.title=(p.nickname||'Player')+(locked?' · Hardcore terkunci':'');name.setAttribute('aria-label',name.title);name.style.setProperty('--pawn-color',p.color);return name}
const EFFECT_BADGES=[
 ['freeze','freeze','giliran pribadi berikutnya terlewati'],['reverse','reverse-dice','roll'],['breakLadder','break-ladders','roll'],
 ['heavy','heavy-dice','roll'],['shield','shield','sisa perlindungan'],['trapShield','shield-trap','sisa perlindungan'],
 ['anchor','anchor','hingga awal giliran berikutnya'],['charm','lucky-charm','roll'],['extra','double-dice','roll tambahan']
];
function activeEffects(player,global=0){
 if(!player||player.winner||!roomMember(player))return [];
 const effects=[];
 if(global>0)effects.push({id:'friendly-fire',count:global,unit:'roll global'});
 for(const [field,id,unit] of EFFECT_BADGES){
  const bonus=field==='extra',ready=bonus&&(player.extraReady===true),current=(Number(player[field])||0)+(ready?1:0),next=bonus?(Number(player.extraNext)||0):0,count=current+next;if(!count)continue;
  // A reserved bonus is muted. The extraReady flag turns it on after the main roll.
  // Older replays without the flag retain their historical badge presentation.
  const pending=bonus&&(player.extraReady===undefined?next>0&&!current:!ready);
  const label=bonus?(ready?'roll tambahan aktif'+(next?' (+'+next+' giliran berikutnya)':''):current?'roll tambahan setelah roll utama'+(next?' (+'+next+' giliran berikutnya)':''):'roll tambahan giliran berikutnya'):unit;
  effects.push({id,count,unit:label,pending});
 }
 return effects;
}
function playerProtectionCopy(text=''){
 return String(text??'').replace(/^(Shield(?: Trap)?(?: .*?)?: tersisa \d+|Perlindungan (?:ular|jebakan) aktif · \d+) charge$/,'$1 perlindungan');
}
function effectDescription({id,count,unit}){return names[id][1]+' · '+(id==='anchor'?unit:unit==='sisa perlindungan'?'Sisa '+count+' perlindungan':count+' '+unit)}
function effectBadge(effect){
 const {id,count}=effect,el=E('span','pawn-effect-badge');
 el.dataset.effect=id;el.dataset.pending=String(!!effect.pending);el.dataset.remaining=String(count);el.title=effectDescription(effect);el.setAttribute('aria-label',el.title);
 const icon=E('span','pawn-effect-icon',names[id][0]);icon.setAttribute('aria-hidden','true');
 el.append(icon,E('b','pawn-effect-count',String(count)));return el;
}
// Keep the same badge nodes so disappearing effects fade rather than blink.
function fadeRemove(el,ms=280){
 if(el.classList.contains('visual-fading'))return;
 if(gameMotionReduced()||document.hidden){el.remove();return}
 if(el.classList.contains('pawn-effect-badge')){
  ms=420;const icon=el.querySelector('.pawn-effect-icon')?.textContent||'';
  el.dataset.fadeIcon=icon;
  const breakable=['shield','shield-trap','break-ladders'].includes(el.dataset.effect);
  if(breakable)el.classList.add('badge-fracture');
  else if(el.dataset.effect==='freeze'){
   // An actual melting silhouette and spreading puddle, not a shrinking emoji.
   ms=710;el.classList.add('badge-thaw');
   const art=svgEl('svg',{class:'freeze-melt-art',viewBox:'0 0 20 20','aria-hidden':'true'});
   art.append(svgEl('ellipse',{class:'freeze-melt-puddle',cx:10,cy:16,rx:8,ry:2.4,fill:'#67d5f8',stroke:'#c9f4ff','stroke-width':'.65'}));
   art.append(svgEl('path',{class:'freeze-melt-ice',d:'M4 3 Q6 1 9 2 Q13 1 15 3 Q17 5 16 8 L16 13 Q14 16 10 15 Q6 16 4 13 L3 7 Q2 4 4 3 Z',fill:'#aee7fa',stroke:'#397fae','stroke-width':'.85','stroke-linejoin':'round'}));
   art.append(svgEl('path',{class:'freeze-melt-glint',d:'M6 5 L9 4 L13 5 M5 6 L5 9',fill:'none',stroke:'#effcff','stroke-width':'1.25','stroke-linecap':'round'}));
   art.append(svgEl('path',{class:'freeze-melt-drop freeze-melt-drop-a',d:'M4 0 Q1 4 1 5.5 A3 3 0 0 0 7 5.5 Q7 4 4 0Z',fill:'#93e6ff',stroke:'#dff9ff','stroke-width':'.5'}));
   art.append(svgEl('path',{class:'freeze-melt-drop freeze-melt-drop-b',d:'M4 0 Q1 4 1 5.5 A3 3 0 0 0 7 5.5 Q7 4 4 0Z',fill:'#93e6ff',stroke:'#dff9ff','stroke-width':'.5'}));
   el.querySelector('.pawn-effect-icon').append(art);
  }
  else if(['double-dice','reverse-dice','heavy-dice'].includes(el.dataset.effect))el.classList.add('badge-tumble');
  else if(['friendly-fire','anchor','lucky-charm'].includes(el.dataset.effect))el.classList.add('badge-expire-'+el.dataset.effect);
 }
 el.classList.add('visual-fading');el.setAttribute('aria-hidden','true');
 setTimeout(()=>{if(el.classList.contains('visual-fading'))el.remove()},ms);
}
function updatePawnEffects(strip,player,global=0){
 const effects=activeEffects(player,global),key=effects.map(e=>e.id+':'+e.count+':'+e.unit+':'+!!e.pending).join(',');
 if(strip.dataset.key===key)return;
 strip.dataset.key=key;strip.title=effects.map(effectDescription).join(' | ');strip.setAttribute('aria-label',strip.title||'Tidak ada efek aktif');
 const ranked=[...effects].sort((a,b)=>({shield:0,'shield-trap':1,'friendly-fire':2}[a.id]??3)-({shield:0,'shield-trap':1,'friendly-fire':2}[b.id]??3));
 const shown=ranked.length<=3?ranked:ranked.slice(0,2),desired=new Set(shown.map(e=>e.id));
 if(effects.length>3)desired.add('more');
 for(const old of [...strip.children])if(!desired.has(old.dataset.effect))fadeRemove(old);
 for(const e of shown){let chip=[...strip.children].find(x=>x.dataset.effect===e.id);if(!chip){chip=effectBadge(e);chip.classList.add('pawn-effect-changed');strip.append(chip)}
  const changed=chip.dataset.remaining&&Number(chip.dataset.remaining)!==e.count;
  chip.classList.remove('visual-fading','badge-fracture','badge-thaw','badge-tumble','badge-expire-friendly-fire','badge-expire-anchor','badge-expire-lucky-charm');chip.querySelector('.freeze-melt-art')?.remove();chip.removeAttribute('aria-hidden');chip.dataset.pending=String(!!e.pending);chip.dataset.remaining=String(e.count);chip.title=effectDescription(e);chip.setAttribute('aria-label',chip.title);chip.querySelector('.pawn-effect-count').textContent=String(e.count);if(changed&&!gameMotionReduced()&&!document.hidden)chip.querySelector('.pawn-effect-count').animate([{opacity:.65,transform:'scale(.9)'},{opacity:1,transform:'none'}],{duration:190,easing:'ease-out'});
  // Only an owner's newly acquired delayed badge reserves its visual slot.
  // Existing statuses and the ordinary observer rendering are unaffected.
  const receipt=ownerRewardFlight;
  if(receipt?.maskBadge&&receipt.playerId===player?.id&&receipt.badgeItem===e.id&&!receipt.badgeLanded){chip.classList.add('reward-receipt-badge-pending');receipt.hiddenBadges.add(chip)}
 }
 if(effects.length>3){const rest=ranked.slice(2);let more=strip.querySelector('[data-effect="more"]');if(!more){more=E('span','pawn-effect-more');more.dataset.effect='more';strip.append(more)}more.classList.remove('visual-fading');more.removeAttribute('aria-hidden');more.textContent='+'+rest.length;more.title=rest.map(effectDescription).join(' | ');more.setAttribute('aria-label',more.title)}
 strip.classList.remove('hidden'); // Empty overlay has no size and remaining nodes may fade out.
}
function pawnPlate(p){const plate=E('div','pawn-plate');plate.append(pawnName(p.profile,!!p.locked));return plate}
function startPawn(p,visual=p,global=0){const chip=E('span','start-pawn'+(p.locked?' hardcore-locked':''));chip.dataset.playerId=p.id;const avatar=hardcoreAvatar(p.profile,!!p.locked),effects=E('span','pawn-effects');avatar.append(effects);updatePawnEffects(effects,visual,global);chip.append(avatar,pawnName(p.profile,!!p.locked));return chip}

// Shared rail cadence mirrors the server's motion settle allowance.
const RAIL_HOP_MS=250,RAIL_GAP_MS=90,RAIL_LEAD_MS=70,RAIL_ROTATE_MS=220;
function firstBoardLandingMs(event,duration){
 if(event.source==='dice'&&event.from===0)return duration*365/(205*Math.max(1,Math.abs(event.to-event.from))+160);
 return duration;
}
// The rail follows presented pawn positions, not a future server snapshot.
function syncStartTokens(record,animate=false){
 if(record?.layer?.parentElement?.id!=='game-board')return;
 const rail=$('start-tokens'),transfers=record.startTransfers,visualPower=record.running&&record.presentedEffects?record.presentedEffects:presentedPower?.matchId===record.matchId?presentedPower.game:state;
 const turnIndex=state?.settings?.hardcore?record.players.findIndex(p=>p.id===record.railTurnId):-1;
 // Only Hardcore cycles waiting players with their presented turn. Classic
 // retains the original start order and all ordinary vacancy-fill behavior.
 const ordered=turnIndex>0?[...record.players.slice(turnIndex),...record.players.slice(0,turnIndex)]:record.players;
 const rows=ordered.filter(p=>roomMember(p)&&(transfers.get(p.id)==='in'||(record.visual.get(p.id)===0&&transfers.get(p.id)!=='out')));
 const items=rows.map(p=>{const effect=visualPower?.players.find(x=>x.id===p.id)||p;return{p:{...p,locked:typeof effect.locked==='boolean'?effect.locked:p.locked},effect,placeholder:transfers.get(p.id)==='in'}});
 const key=JSON.stringify([visualPower?.friendlyFire||0,items.map(({p,effect,placeholder})=>[p.id,p.profile,p.locked,activeEffects(effect,visualPower?.friendlyFire||0),placeholder])]);
 if(record.startKey===key&&rail.dataset.room===state?.code)return;
 const oldNodes=new Map([...rail.querySelectorAll('.start-pawn')].map(el=>[el.dataset.playerId,el]));
 const oldPositions=new Map([...oldNodes].map(([id,el])=>[id,el.getBoundingClientRect().left]));
 record.startKey=key;rail.dataset.room=state?.code||'';
 const title=rail.querySelector('.start-podium-fixed')||E('span','start-label start-podium-fixed');
 if(!title.children.length){title.append(E('span',null,'START'),E('b',null,'0'));title.setAttribute('aria-label','Podium mulai permanen di bawah petak 1')}
 const nodes=items.map(({p,effect,placeholder})=>{const profileKey=JSON.stringify([p.profile,p.locked]);let chip=oldNodes.get(p.id);if(!chip||chip.dataset.profileKey!==profileKey){chip=startPawn(p,effect,visualPower?.friendlyFire||0);chip.dataset.profileKey=profileKey}else updatePawnEffects(chip.querySelector('.pawn-effects'),effect,visualPower?.friendlyFire||0);chip.classList.toggle('start-flight-placeholder',placeholder);return chip});
 const same=nodes.length===oldNodes.size&&nodes.every((n,i)=>rail.children[i+1]===n);
 if(!same||!title.isConnected)rail.replaceChildren(title,...nodes);
 if(animate&&!same&&!gameMotionReduced()&&!document.hidden){
  // Capture the actual drawn positions above; cancel any obsolete queue
  // animation before starting a new fill, e.g. a simultaneous Swap at 0.
  for(const animation of record.railAnimations||[])try{animation.cancel()}catch{}
  record.railAnimations??=new Set();
  const elapsed=motionElapsed(record.railTiming),duration=RAIL_HOP_MS;
  let delay=(record.railLeadMs??0)+RAIL_LEAD_MS;
  const shifts=nodes.map(chip=>({chip,dx:(oldPositions.get(chip.dataset.playerId)??chip.getBoundingClientRect().left)-chip.getBoundingClientRect().left}))
   .filter(({chip,dx})=>!chip.classList.contains('start-flight-placeholder')&&Math.abs(dx)>=1);
  // A failed Hardcore actor hops above the rail to its rear rather than
  // crossing the other avatars on their baseline. The other seats fill the
  // vacated slot sequentially; the outgoing actor lands last.
  const outgoing=record.railRotation&&shifts.find(({chip,dx})=>chip.dataset.playerId===record.railRotation&&dx<0);
  if(outgoing&&record.railTiming){
   const {chip,dx}=outgoing,total=record.railTiming.durationMs;
   shifts.splice(shifts.indexOf(outgoing),1);
   delay+=RAIL_ROTATE_MS;
   if(elapsed<total){
    const hold=Math.max(RAIL_LEAD_MS+RAIL_ROTATE_MS,total-RAIL_ROTATE_MS);
    const at=(ms)=>Math.min(1,ms/Math.max(1,total));
    chip.classList.add('rail-rotating');
    const a=chip.animate([
     {transform:'translate('+dx+'px,0)',offset:0},
     {transform:'translate('+dx+'px,0)',offset:at(RAIL_LEAD_MS)},
     {transform:'translate('+dx+'px,-20px) scale(.88)',offset:at(RAIL_LEAD_MS+RAIL_ROTATE_MS*.45)},
     {transform:'translate(0,-20px) scale(.88)',offset:at(RAIL_LEAD_MS+RAIL_ROTATE_MS)},
     {transform:'translate(0,-20px) scale(.88)',offset:at(hold)},
     {transform:'translate(0,0)',offset:1}
    ],{duration:total,delay:-elapsed,fill:'backwards',easing:'linear'});
    record.animations.add(a);record.railAnimations.add(a);
    a.finished.catch(()=>{}).finally(()=>{chip.classList.remove('rail-rotating');record.animations.delete(a);record.railAnimations.delete(a);try{a.cancel()}catch{}});
   }
  }
  // A leftward vacancy fills nearest-first; a return creates space from
  // the far end first. The next chip never starts before the preceding
  // chip lands. Backwards fill preserves the actual empty gap.
  const rightward=shifts.some(x=>x.dx<0)&&!shifts.some(x=>x.dx>0);
  if(rightward)shifts.reverse();
  for(const {chip,dx} of shifts){
   if(elapsed<delay+duration){
    const a=chip.animate([
      {transform:'translateX('+dx+'px)',offset:0},
      {transform:'translate('+dx+'px,1px) scale(1.025,.95)',offset:.12},
      {transform:'translate('+dx*.79+'px,-4px) scale(.98,1.04)',offset:.27},
      {transform:'translate('+dx*.42+'px,-6px)',offset:.48},
      {transform:'translate('+dx*.10+'px,-3px)',offset:.70},
      {transform:'translate(0,0) scale(1.035,.94)',offset:.84},
      {transform:'translate(0,0)',offset:1}
    ],{duration,delay:delay-elapsed,fill:'backwards',easing:'linear'});
    record.animations.add(a);record.railAnimations.add(a);
    a.finished.catch(()=>{}).finally(()=>{record.animations.delete(a);record.railAnimations.delete(a);try{a.cancel()}catch{}});
   }
   delay+=duration+RAIL_GAP_MS;
  }
 }

}
function startRailPoint(record,id){
 const rail=$('start-tokens'),chip=[...rail.querySelectorAll('.start-pawn')].find(el=>el.dataset.playerId===id),avatar=chip?.querySelector('.token');
 const board=record.layer.getBoundingClientRect(),r=rail.getBoundingClientRect(),a=avatar?.getBoundingClientRect(),fixed=rail.querySelector('.start-podium-fixed')?.getBoundingClientRect();
 if(!a||!board.width||!board.height)return{point:{x:50,y:1020},stage:{x:50,y:1020},scale:.7};
 const x=Math.max(r.left+8,Math.min(r.right-8,a.left+a.width/2));
 const point={x:(x-board.left)/board.width*1000,y:(a.top+a.height/2-board.top)/board.height*1000};
 const stage=fixed?{x:(fixed.left+fixed.width/2-board.left)/board.width*1000,y:(fixed.top+fixed.height*.36-board.top)/board.height*1000}:{x:50,y:point.y};
 return{point,stage,scale:Math.max(.45,Math.min(1,a.width/(record.tokens.get(id)?.el.offsetWidth||a.width)))};
}
function updateProfile(){profile=getProfile();writeLocal('rung-profile',profile);renderProfile()}
function updateInviteControls(){
 $('invite-join').disabled=!config||!inviteCode||entryBusy||!profile?.nickname?.trim()||!['lobby','playing'].includes(inviteStatus);
 $('invite-retry').disabled=entryBusy||inviteStatus==='checking'||isButtonBusy($('invite-retry'));
 $('invite-home').disabled=entryBusy;
}
function syncProfileColor(id,color){const input=$(id);if(input.value!==color)input.value=color;$(id+'-hex').textContent=color.toUpperCase()}
function renderProfile(){
 const preview=$('profile-preview');preview.replaceChildren(token(profile),E('b',null,profile.nickname||'Player'));
 $('home-quick-avatar').replaceChildren(token(profile));$('home-quick-name').textContent=profile.nickname||'Player';
 for(const b of $('avatars').children){const selected=b.dataset.value===profile.avatar;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))}
 for(const b of $('colors').children){const selected=b.dataset.value===profile.color;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))}
 syncProfileColor('profile-color',profile.color);syncProfileColor('invite-color',profile.color);
 if(document.activeElement!==$('invite-name'))$('invite-name').value=profile.nickname;
 $('invite-avatar-preview').replaceChildren(token(profile));
 for(const b of $('invite-avatars').children){const selected=b.dataset.value===profile.avatar;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))}
 updateInviteControls();
}
const inviteStates={
 checking:['Memeriksa undangan…','Tunggu sebentar, sedang memeriksa status room.','Memeriksa room…'],
 lobby:['Ayo main bareng!','Temanmu mengundang kamu ke DICE-CUBE.','Lobby terbuka · Bisa gabung'],
 playing:['Ayo main bareng!','Pertandingan sedang berjalan. Kamu bisa ikut dari petak 0.','Match berlangsung · Bisa gabung'],
 missing:['Room tidak tersedia','Room ini sudah tidak ada, kedaluwarsa, atau dihentikan. Minta link undangan baru dari temanmu.','Room tidak ditemukan'],
 closed:['Room sudah ditutup','Semua pemain telah keluar. Minta temanmu membuat room baru.','Room ditutup'],
 ended:['Pertandingan selesai','Room belum membuka lobby berikutnya. Coba cek ulang setelah pemain memilih Continue.','Match sudah berakhir'],
 full:['Room penuh','Semua slot terisi. Coba cek ulang jika ada pemain keluar.','Tidak ada slot kosong'],
 continued:['Room Continue terkunci','Host asli dan minimal satu peserta lama lain harus masih bergabung. Pemain baru belum bisa masuk.','Butuh host asli + 1 peserta lama'],
 rotation_limit:['Room belum bisa menerima pemain','Batas pergantian pemain tercapai. Tunggu lobby berikutnya.','Batas pergantian tercapai'],
 invalid:['Link tidak valid','Kode undangan tidak lengkap atau salah. Minta link baru dari temanmu.','Kode room tidak valid'],
 network:['Status belum bisa dicek','Server belum merespons. Cek koneksi lalu coba lagi.','Gagal memeriksa room']
};
function renderInviteDetails(details,status){
 const panel=$('invite-details'),valid=details&&Array.isArray(details.players)&&Number.isInteger(details.maxPlayers)&&details.maxPlayers>=2&&details.maxPlayers<=6;
 const key=valid?JSON.stringify([details,status]):'';
 panel.classList.toggle('hidden',!valid);
 if(key===invitePreviewKey)return;
 invitePreviewKey=key;
 $('invite-roster').replaceChildren();$('invite-seat-meter').replaceChildren();
 if(!valid)return;
 $('invite-map-name').textContent=(details.mapKind==='custom'?'Custom · ':'')+details.mapName;
 const phase={lobby:'Lobby',playing:'Match berlangsung',ended:'Match selesai'}[details.phase]||'Room';
 $('invite-mode').textContent=(details.mode==='classic'?'Classic':'Power Ups')+' · '+phase;
 $('invite-slot-count').textContent=details.occupiedSlots+'/'+details.maxPlayers;
 $('invite-available').textContent=details.availableSlots+' slot kosong'+(!['lobby','playing'].includes(status)&&details.availableSlots>0?' · terkunci':'');
 for(let i=0;i<details.maxPlayers;i++)$('invite-seat-meter').append(E('span',i<details.occupiedSlots?'occupied':'available'));
 for(const [i,p] of details.players.entries()){
  const row=E('li','invite-member'),name=E('span','invite-member-name',p.nickname);
  name.title=p.nickname;row.append(E('span','invite-seat',String(i+1)),token(p),name);
  if(p.host)row.append(E('span','invite-mini-badge','HOST'));
  if(p.bot)row.append(E('span','invite-mini-badge bot','BOT'));
  $('invite-roster').append(row);
 }
}
function renderInviteStatus(status,details=null){
 inviteStatus=Object.hasOwn(inviteStates,status)?status:'network';
 const [title,description,label]=inviteStates[inviteStatus],joinable=['lobby','playing'].includes(inviteStatus);
 $('invite-title').textContent=title;$('invite-description').textContent=description;
 $('invite-status').dataset.status=inviteStatus;$('invite-status-text').textContent=label;renderInviteDetails(details,inviteStatus);
 $('invite-form').classList.toggle('hidden',!joinable);$('invite-note').classList.toggle('hidden',!joinable);
 $('invite-retry').classList.toggle('hidden',inviteStatus==='invalid'||(inviteStatus==='checking'&&!isButtonBusy($('invite-retry'))));
 updateInviteControls();
}
async function checkInvite(manual=false,background=false){
 if(!inviteCode||session)return;
 const clear=manual?markButtonBusy($('invite-retry'),'Memeriksa…'):()=>{};
 const code=inviteCode,id=++inviteCheckId;invitePending=true;
 if(!/^[0-9A-F]{6}$/.test(code)){renderInviteStatus('invalid');invitePending=false;clear();updateInviteControls();return}
 if(!background&&inviteStatus==='checking')renderInviteStatus('checking');
 try{
  const result=await api('/api/invite/'+code);
  if(inviteCheckId===id&&inviteCode===code&&!session)renderInviteStatus(result.status,result.room);
 }catch(e){
  if(inviteCheckId===id&&inviteCode===code&&!session)renderInviteStatus(e.status===410?'missing':'network');
 }finally{if(inviteCheckId===id)invitePending=false;clear();updateInviteControls()}
}
function readInviteLink(){
 const value=new URLSearchParams(location.search).get('room');
 if(value===null)return;
 const code=value.trim().toUpperCase();
 inviteCode=/^[0-9A-F]{6}$/.test(code)?code:'INVALID';$('invite-code').textContent=inviteCode==='INVALID'?'—':code;$('join-code').value=inviteCode==='INVALID'?'':code;renderInviteStatus('checking');
}
function clearInviteLink(){
 ++inviteCheckId;invitePending=false;inviteCode=null;const url=new URL(location.href);if(url.searchParams.has('room')){url.searchParams.delete('room');history.replaceState(history.state,'',url)}
 $('invite-error').classList.add('hidden');updateInviteControls();
}
function setSelect(el,values){el.replaceChildren();for(const v of values)option(el,v)}
function randomizedProfile(){
 const random=new Uint32Array(4);crypto.getRandomValues(random);
 // Short, readable guest names rather than account-like random IDs.
 const names=['Aira','Akio','Aki','Aoi','Arin','Asa','Beni','Ciel','Dara','Ena','Faye','Hana','Haru','Hina','Iori','Ira','Juno','Kai','Kaya','Kiko','Kira','Kumo','Lani','Lio','Luma','Mako','Mika','Milo','Mina','Mio','Mochi','Mori','Nami','Nara','Neko','Niko','Nori','Nova','Ocha','Piko','Pippa','Rai','Riko','Rin','Rumi','Sachi','Sena','Sora','Tama','Taro','Tori','Umi','Yuki','Yuna','Zeno'];
 const name=names[random[0]%names.length];
 return {nickname:name,avatar:config.avatars[random[1]%config.avatars.length],color:config.colors[random[2]%config.colors.length],shape:config.shapes[random[3]%config.shapes.length]};
}
function initProfile(){
 if(!profile||!config.avatars.includes(profile.avatar)||!/^#[0-9a-f]{6}$/i.test(profile.color)||!config.shapes.includes(profile.shape))profile=randomizedProfile();
 if(!profile.nickname?.trim())profile.nickname=randomizedProfile().nickname;
 profile.color=profile.color.toLowerCase();
 writeLocal('rung-profile',profile);
 $('nickname').value=profile.nickname;setSelect($('shape'),config.shapes);$('shape').value=profile.shape;
 for(const a of config.avatars){
  const b=E('button',null,a);b.type='button';b.dataset.value=a;b.setAttribute('aria-label','Avatar '+a);b.addEventListener('click',()=>{profile.avatar=a;updateProfile()});$('avatars').append(b);
  const choice=E('button',null,a);choice.type='button';choice.dataset.value=a;choice.setAttribute('aria-label','Avatar '+a);choice.addEventListener('click',()=>{profile.avatar=a;updateProfile()});$('invite-avatars').append(choice);
 }
 for(const c of config.colors){const b=E('button');b.type='button';b.style.background=c;b.dataset.value=c;b.setAttribute('aria-label','Warna '+c);b.addEventListener('click',()=>{profile.color=c;updateProfile()});$('colors').append(b)}
 for(const id of ['profile-color','invite-color'])$(id).addEventListener('input',event=>{profile.color=event.target.value;updateProfile()});
 $('nickname').addEventListener('input',updateProfile);$('invite-name').addEventListener('input',()=>{$('nickname').value=$('invite-name').value;updateProfile();$('invite-error').classList.add('hidden')});$('shape').addEventListener('change',updateProfile);renderProfile();
}
function settings(){return {mode:roomMode,maxPlayers:+$('max-players').value,hardcore:$('hardcore').checked,tacticalInventory:roomMode==='powerups'&&$('inventory-opt').checked,bombLanding:roomMode==='powerups'&&$('bomb-opt').checked,bombLandingLimit:+$('bomb-limit').value,bots:+$('bots').value||0,tempo:$('tempo-select').value,turnOrder:$('turn-order-select').value}}
function refreshPresets(){const el=$('preset-select');el.replaceChildren();option(el,'','Load preset');presets.forEach((p,i)=>option(el,String(i),p.name))}
function savePreset(){const p={name:selectedMap().name+' · '+roomMode+' · '+$('max-players').value+'P',mapId:selectedMap().id.startsWith('random-')?'random':selectedMap().id,difficulty:$('map-level').value,themeId:$('random-theme').value,settings:settings()};presets.unshift(p);presets=presets.slice(0,12);writeLocal('rung-presets',presets);refreshPresets();toast('Preset disimpan')}
async function loadPreset(){const p=presets[+$('preset-select').value];if(!p||$('preset-select').value==='')return;const s=p.settings;setMode(s.mode);$('max-players').value=s.maxPlayers;refreshBots();$('bots').value=s.bots;$('tempo-select').value=s.tempo||'relaxed';$('turn-order-select').value=s.turnOrder||'random';$('hardcore').checked=s.hardcore;$('inventory-opt').checked=s.tacticalInventory;$('bomb-opt').checked=s.bombLanding;$('bomb-limit').value=s.bombLandingLimit;$('bomb-value').value=s.bombLandingLimit;$('bomb-limit-label').classList.toggle('hidden',!s.bombLanding);if(p.mapId==='random'){$('map-level').value=LEVELS[p.difficulty]?p.difficulty:'medium';$('random-theme').value=p.themeId||'';if(!await generateRandomMap())return}else if(roomMaps().some(m=>m.id===p.mapId))$('map-select').value=p.mapId;renderHomeBoard();toast('Preset dimuat')}
function cellPos(n){const row=Math.floor((n-1)/10),offset=(n-1)%10,col=row%2?9-offset:offset;return{x:col*100+50,y:(9-row)*100+50}}
const SVG_NS='http://www.w3.org/2000/svg';
function svgEl(tag,attrs){const el=document.createElementNS(SVG_NS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el}
const themes={
 'emerald-meadow':{type:'meadow',label:'Verdant Highlands',frame:['#78482a','#c89a56','#52321d'],ladder:['#55321d','#bd8950','#ffe0a3'],snakes:[['#107f83','#40ddd0'],['#7646b4','#d6a0ff'],['#ce5c2d','#ffbd65'],['#247438','#a4e063'],['#3c64a9','#7dd7ff'],['#ac315d','#ff9bae']]},
 'jungle-ruins':{type:'jungle',label:'Lost Temple',frame:['#324a28','#7b8b4c','#1d2e20'],ladder:['#3d3420','#a28b41','#d4c87d'],snakes:[['#2b7540','#adf06d'],['#9d5439','#f8b46c'],['#176c91','#80e7e0'],['#70489e','#f1b4ff'],['#a2375e','#ff9cb4'],['#aa8335','#ffe17b']]},
 'frozen-peaks':{type:'ice',label:'Crystal Summit',frame:['#4d7997','#a9d5ea','#34536d'],ladder:['#284765','#8eb6c6','#e2f8ff'],snakes:[['#3d86ad','#b6f5ff'],['#674aab','#d7c0ff'],['#e0794c','#ffe0a5'],['#19987d','#a2ffdb'],['#bc4680','#ffd1ee'],['#4c6acf','#a4b8ff']]},
 'neon-district':{type:'neon',label:'Midnight Circuit',frame:['#272750','#7288e5','#141631'],ladder:['#202c66','#42b3c8','#9ef9ff'],snakes:[['#087a9c','#6af6ff'],['#9744c8','#ef87ff'],['#cf6b24','#ffe36b'],['#14946a','#85ff99'],['#993759','#ff789e'],['#4153ba','#91a8ff']]},
 'volcanic-forge':{type:'lava',label:'Molten Foundry',frame:['#44251d','#a95a2c','#2d1816'],ladder:['#4b271a','#b87539','#ffd082'],snakes:[['#077b9f','#52d9f4'],['#437e31','#b8ef65'],['#8652ab','#df9bf0'],['#c85e22','#ffc76b'],['#15896d','#8ae6bb'],['#b43d70','#ffadca']]}
};
const boardCache=new WeakMap();let boardSerial=0;
function themeFor(map){const randomTheme=Object.keys(themes).find(k=>map.id.startsWith('random-'+k+'-'));return themes[map.id]||themes[randomTheme]||{type:'custom',label:'Custom Arena',frame:['#374558','#8194b0','#273143'],ladder:['#573b26','#b88e5b','#f4ddb3'],snakes:themes['emerald-meadow'].snakes}}
function colorLum(hex){let c=hex.slice(1).match(/../g).map(v=>parseInt(v,16));return c[0]*.299+c[1]*.587+c[2]*.114}
function texture(theme,variant,palette){
 const type=theme.type,alt=variant%2===1,seed=variant*7,light=palette[alt?1:0];let bg='',art='';
 if(type==='lava'){
  if(!alt){bg='<radialGradient id="b" cx="42%" cy="48%" r="72%"><stop stop-color="#ffbe2c"/><stop offset=".48" stop-color="#f76712"/><stop offset="1" stop-color="#ac220d"/></radialGradient>';for(let i=0;i<6;i++){let x=(19+i*31+seed)%91+4,y=(13+i*23+seed*3)%90+4,r=4+(i*3+seed)%10;art+='<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="#d14613" opacity=".7" stroke="#ffcf50" stroke-width="1.5"/><ellipse cx="'+(x-2)+'" cy="'+(y-2)+'" rx="'+(r/2)+'" ry="2" fill="#ffef95" opacity=".44"/>';}art+='<path d="M0 86 Q25 68 42 89 T100 78" fill="none" stroke="#ffcf53" opacity=".2" stroke-width="3"/>'}
  else {bg='<linearGradient id="b" x2="1" y2="1"><stop stop-color="#4a3835"/><stop offset="1" stop-color="#18191f"/></linearGradient>';const stones=['4,2 39,0 52,20 44,42 10,44 0,24','46,0 89,0 100,17 100,39 69,44 52,20','0,51 20,43 43,48 55,76 37,100 0,100','49,47 74,40 99,44 100,92 81,100 58,78','39,100 57,82 77,100'];stones.forEach((p,i)=>art+='<polygon points="'+p+'" fill="'+['#332d31','#27262c','#393239'][((i+variant)%3)]+'" stroke="#a44726" stroke-width="2.6"/><path d="M'+p.split(' ').slice(0,3).join(' L')+'" fill="none" stroke="#66433b" stroke-width="2" opacity=".8"/>');}
 }else if(type==='meadow'){
  bg='<linearGradient id="b" x2=".8" y2="1"><stop stop-color="'+(alt?'#9bc56e':'#e0e9ad')+'"/><stop offset="1" stop-color="'+(alt?'#538f50':'#a5bd70')+'"/></linearGradient>';
  for(let i=0;i<9;i++){const x=(i*29+seed*3)%90+5,y=(i*37+seed*2)%87+7;art+='<path d="M'+(x-4)+' '+(y+5)+' q4 -9 5 -13 q4 8 3 12 m-5 0 q-5 -5 -9 -4" fill="none" stroke="'+(alt?'#3b7241':'#829e54')+'" stroke-width="1.8" opacity=".72"/>';if(i%3===0)art+='<circle cx="'+x+'" cy="'+(y-9)+'" r="3" fill="'+(i%2?'#fff3d3':'#ffd58a')+'"/><circle cx="'+x+'" cy="'+(y-9)+'" r="1" fill="#e6a047"/>'}
  art+='<path d="M0 92 Q24 83 43 91 T100 86 V100 H0Z" fill="#2c6233" opacity=".13"/>';
 }else if(type==='jungle'){
  bg='<linearGradient id="b" x2="1" y2="1"><stop stop-color="'+(alt?'#57704d':'#a1a878')+'"/><stop offset="1" stop-color="'+(alt?'#304f3a':'#657b54')+'"/></linearGradient>';
  art='<path d="M2 9 L47 4 56 33 48 62 5 65 Z M62 1 L100 0 96 54 62 45 Z M4 73 L55 70 61 100 H0 Z M65 56 L99 61 100 100 67 96Z" fill="#172920" opacity=".18" stroke="#d0d0a0" stroke-opacity=".25" stroke-width="3"/><path d="M6 0 Q46 26 10 57 T40 100 M100 10 Q72 38 93 75" fill="none" stroke="#335733" stroke-width="4" opacity=".6"/>';
  for(let i=0;i<5;i++){let x=(i*19+seed)%85+6,y=(i*27+seed*2)%85+6;art+='<ellipse cx="'+x+'" cy="'+y+'" rx="8" ry="3" fill="#73914a" transform="rotate(-35 '+x+' '+y+')" opacity=".75"/>'}
 }else if(type==='ice'){
  bg='<linearGradient id="b" x2="1" y2="1"><stop stop-color="'+(alt?'#9bcce9':'#f0fbff')+'"/><stop offset="1" stop-color="'+(alt?'#639dbd':'#aad5e8')+'"/></linearGradient>';
  art='<path d="M0 0L52 7 28 52 0 39Z M52 7L100 0 100 48 73 70 28 52Z M0 39L28 52 73 70 49 100 0 100Z M73 70L100 48 100 100 49 100Z" fill="#fff" fill-opacity=".12" stroke="#eaffff" stroke-opacity=".62" stroke-width="1.8"/>';
  for(let i=0;i<4;i++){let x=(i*33+seed)%85+6,y=(i*28+seed*2)%85+6;art+='<path d="M'+(x-5)+' '+y+'h10 M'+x+' '+(y-5)+'v10 M'+(x-3)+' '+(y-3)+'l6 6 M'+(x+3)+' '+(y-3)+'l-6 6" stroke="#fff" stroke-width="1.5" opacity=".8"/>'}
 }else if(type==='neon'){
  bg='<linearGradient id="b" x2="1" y2="1"><stop stop-color="'+(alt?'#253b6b':'#493368')+'"/><stop offset="1" stop-color="'+(alt?'#142436':'#252345')+'"/></linearGradient>';
  art='<path d="M5 22H26L39 8H90 M6 77H36L55 58H94 M14 0V36L30 52V94 M90 100V74L76 61V36" fill="none" stroke="'+(alt?'#44dff2':'#f879da')+'" stroke-width="2" opacity=".58"/><path d="M8 8H92V92H8Z" fill="none" stroke="#7fa8ff" opacity=".28" stroke-width="2"/>';
  for(let i=0;i<5;i++){let x=(i*21+seed)%86+7,y=(i*41+seed)%86+7;art+='<circle cx="'+x+'" cy="'+y+'" r="2.5" fill="'+(alt?'#6dfbff':'#ffa3ec')+'"/>'}
 }else{
  bg='<linearGradient id="b" x2="1" y2="1"><stop stop-color="'+light+'"/><stop offset="1" stop-color="'+light+'" stop-opacity=".76"/></linearGradient>';art='<path d="M0 38L28 0 M0 75L75 0 M38 100L100 38 M76 100L100 76" stroke="#fff" stroke-width="2" opacity=".13"/><rect x="4" y="4" width="92" height="92" rx="6" fill="none" stroke="#fff" opacity=".22"/>';
 }
 return 'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>'+bg+'</defs><rect width="100" height="100" fill="url(#b)"/>'+art+'<rect x="1.5" y="1.5" width="97" height="97" rx="7" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="3"/><path d="M0 99H99V0" fill="none" stroke="#1b1720" opacity=".2" stroke-width="5"/></svg>')+'")';
}
function mixHex(a,b,t){const c=[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0'));return '#'+c.join('')}
function smooth(points){let d='M '+points[0].x+' '+points[0].y;for(let i=0;i<points.length-1;i++){const p0=points[Math.max(0,i-1)],p1=points[i],p2=points[i+1],p3=points[Math.min(points.length-1,i+2)];d+=' C '+(p1.x+(p2.x-p0.x)/6)+' '+(p1.y+(p2.y-p0.y)/6)+' '+(p2.x-(p3.x-p1.x)/6)+' '+(p2.y-(p3.y-p1.y)/6)+' '+p2.x+' '+p2.y}return d}
function snakeArtwork(svg,defs,A,B,palette,k,prefix){
 const dx=B.x-A.x,dy=B.y-A.y,len=Math.hypot(dx,dy),nx=-dy/len,ny=dx/len,turns=Math.min(7,Math.max(2,Math.round(len/150))),amp=Math.min(41,len*.16);
 const pts=[];for(let j=0;j<=36;j++){const t=j/36,w=Math.sin(t*Math.PI*turns)*Math.sin(t*Math.PI)*amp*(k%2?1:-1);pts.push({x:A.x+dx*t+nx*w,y:A.y+dy*t+ny*w})}
 const left=[],right=[],stripe=[];for(let j=0;j<pts.length;j++){const p=pts[j],q=pts[Math.max(0,j-1)],r=pts[Math.min(pts.length-1,j+1)],tx=r.x-q.x,ty=r.y-q.y,l=Math.hypot(tx,ty)||1,n={x:-ty/l,y:tx/l},w=22*Math.pow(1-j/pts.length,.62)+2;left.push({x:p.x+n.x*w,y:p.y+n.y*w});right.push({x:p.x-n.x*w,y:p.y-n.y*w});stripe.push({x:p.x+n.x*w*.43,y:p.y+n.y*w*.43})}
 const [dark,bright]=palette,outline=mixHex(dark,'#182334',.5),mid=mixHex(dark,bright,.45);const id=prefix+'snake'+k;
 const grad=svgEl('linearGradient',{id,x1:'0%',y1:'0%',x2:'100%',y2:'100%'});for(const [offset,color] of [['0%',bright],['28%',mid],['58%',dark],['82%',mid],['100%',bright]])grad.append(svgEl('stop',{offset,'stop-color':color}));defs.append(grad);
 const body=smooth(left)+' '+smooth(right.slice().reverse()).replace(/^M /,'L ')+' Z';
 const group=svgEl('g',{'data-snake':k});
 group.append(svgEl('path',{d:body,fill:'#06080e',opacity:.37,transform:'translate(4 7)'}),svgEl('path',{d:body,fill:'url(#'+id+')',stroke:outline,'stroke-width':4,'stroke-linejoin':'round'}));
 group.append(svgEl('path',{d:smooth(stripe),stroke:bright,'stroke-width':5,opacity:.57,fill:'none','stroke-linecap':'round'}));
 for(let j=4;j<pts.length-3;j+=4){const p=pts[j],prev=pts[j-1],next=pts[j+1],angle=Math.atan2(next.y-prev.y,next.x-prev.x)*180/Math.PI;const w=17*Math.pow(1-j/pts.length,.65);group.append(svgEl('ellipse',{cx:p.x,cy:p.y,rx:7,ry:w,fill:outline,opacity:.25,transform:'rotate('+angle+' '+p.x+' '+p.y+')'}));}
 // Individual toy-like face attached to its actual trigger square.
 const H={x:A.x,y:A.y-1};group.append(svgEl('ellipse',{cx:H.x+4,cy:H.y+8,rx:27,ry:23,fill:'#090d14',opacity:.35}),svgEl('ellipse',{cx:H.x,cy:H.y,rx:28,ry:24,fill:'url(#'+id+')',stroke:outline,'stroke-width':4}),svgEl('ellipse',{cx:H.x-8,cy:H.y-7,rx:11,ry:13,fill:'#fffff8',stroke:outline,'stroke-width':1.7}),svgEl('ellipse',{cx:H.x+12,cy:H.y-7,rx:10,ry:12,fill:'#fffff8',stroke:outline,'stroke-width':1.7}),svgEl('circle',{cx:H.x-6,cy:H.y-6,r:5.5,fill:'#172c36'}),svgEl('circle',{cx:H.x+13,cy:H.y-5,r:5.5,fill:'#172c36'}),svgEl('circle',{cx:H.x-8,cy:H.y-8,r:1.7,fill:'#fff'}),svgEl('circle',{cx:H.x+11,cy:H.y-7,r:1.7,fill:'#fff'}),svgEl('path',{d:'M '+(H.x-11)+' '+(H.y+11)+' Q '+H.x+' '+(H.y+19)+' '+(H.x+13)+' '+(H.y+8),fill:'none',stroke:outline,'stroke-width':3.4,'stroke-linecap':'round'}),svgEl('ellipse',{cx:H.x-18,cy:H.y+5,rx:4,ry:2.8,fill:'#ffc0a0',opacity:.36}));
 svg.append(group);return pts;
}
function ladderArtwork(svg,A,B,colors,k){
 const dx=B.x-A.x,dy=B.y-A.y,l=Math.hypot(dx,dy),nx=-dy/l*15,ny=dx/l*15,[dark,mid,light]=colors;
 const g=svgEl('g',{'data-ladder':k});const line=(a,b,c,w,opacity=1)=>svgEl('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:c,'stroke-width':w,'stroke-linecap':'round',opacity});
 for(const s of [-1,1]){let a={x:A.x+nx*s,y:A.y+ny*s},b={x:B.x+nx*s,y:B.y+ny*s};g.append(line({x:a.x+4,y:a.y+6},{x:b.x+4,y:b.y+6},'#111213',17,.38),line(a,b,dark,15),line(a,b,mid,10),line({x:a.x-2,y:a.y-2},{x:b.x-2,y:b.y-2},light,3,.88));}
 const count=Math.max(2,Math.floor(l/42));for(let i=0;i<=count;i++){let t=(i+.2)/(count+.4),c={x:A.x+dx*t,y:A.y+dy*t},a={x:c.x-nx,y:c.y-ny},b={x:c.x+nx,y:c.y+ny};g.append(line(a,b,dark,14),line(a,b,mid,8),line({x:a.x,y:a.y-2},{x:b.x,y:b.y-2},light,2.5,.9));}
 svg.append(g);
}
// Authoritative motion timeline: all movement comes from server events.
// The visual token layer is stable across snapshots; no board rebuild per turn.
const TEMPO_FACTOR={relaxed:1.75,normal:1.25,fast:.9};
const TEMPO_LABEL={relaxed:'Santai',normal:'Normal',fast:'Cepat'};
const MOTION={step:205,dice:640,snake:1120,ladder:730,teleport:440,swap:520,other:540,mine:820,maxQueue:48};
const reducedMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let motionPreference=readLocal('rung-motion','auto');
function gameMotionReduced(){return motionPreference==='reduced'||(motionPreference==='auto'&&reducedMotion())}
function syncMotionPreference(){
 const button=$('motion-toggle'),full=!gameMotionReduced();document.body.dataset.motionMode=full?'full':'reduced';
 button.textContent=full?'Animasi ON':'Animasi ringan';button.setAttribute('aria-pressed',String(full));
 button.title=full?'Kurangi animasi permainan':'Aktifkan animasi penuh untuk dadu dan pion';
 syncFriendlyFireFlames();
}
function toggleMotionPreference(){
 motionPreference=gameMotionReduced()?'full':'reduced';writeLocal('rung-motion',motionPreference);syncMotionPreference();
 const r=boardCache.get($('game-board'));if(gameMotionReduced()){stopRollAnticipation();if(r?.running)cancelMotion(r,true);refreshMotionControls()}
}
const posPoint=n=>n===0?{x:50,y:985}:cellPos(n);
function createMotionLayer(container,record){
 const layer=E('div','motion-token-layer'),fx=E('div','motion-fx-layer');container.append(layer,fx);
 Object.assign(record,{layer,fx,tokens:new Map(),visual:new Map(),authoritative:new Map(),queue:[],running:false,generation:0,animations:new Set(),lastSeq:0,lastRoll:0,matchId:null,itemKey:null,players:[],startTransfers:new Map(),startKey:null});
 if(typeof ResizeObserver==='function'){record.observer=new ResizeObserver(()=>{if(!record.layer.isConnected)return;if(!record.running)positionAll(record)});record.observer.observe(layer)}
}
function pixel(record,p){const w=record.layer.clientWidth,h=record.layer.clientHeight;return{x:p.x*w/1000,y:p.y*h/1000}}
function transformAt(record,point,scale=1,scaleY=scale){const p=pixel(record,point);return 'translate3d('+p.x.toFixed(2)+'px,'+p.y.toFixed(2)+'px,0) translate(-50%,-50%) scale('+scale+','+scaleY+')'}
function ensureMotionTokens(record,players,effectState=null){
 const visualById=new Map((effectState?.players||[]).map(p=>[p.id,p]));
 const ids=new Set(players.map(p=>p.id));
 for(const [id,t] of record.tokens){if(!ids.has(id)){t.el.remove();record.tokens.delete(id);record.visual.delete(id)}}
 for(const p of players){let t=record.tokens.get(p.id),profileKey=JSON.stringify(p.profile);if(!t){const el=E('div','motion-token');el.dataset.playerId=p.id;el.append(token(p.profile),E('span','pawn-effects'),pawnPlate(p),lockBadge());record.layer.append(el);t={el,profileKey};record.tokens.set(p.id,t);record.visual.set(p.id,p.position)}else if(t.profileKey!==profileKey){t.el.replaceChildren(token(p.profile),E('span','pawn-effects'),pawnPlate(p),lockBadge());t.profileKey=profileKey;}
 const presented=({...p,...(visualById.get(p.id)||{})});
 syncPawnPresentedFlags(t.el,presented);
 if(p.forfeited||p.departed)t.el.classList.add('motion-hidden');
 updatePawnEffects(t.el.querySelector('.pawn-effects'),effectState&&roomMember(presented)&&!presented.winner?presented:null,effectState?.friendlyFire||0);
 }
 record.players=players;record.authoritative=new Map(players.map(p=>[p.id,p.position]));
}
function syncPawnPresentedFlags(el,p){
 const name=p.profile?.nickname||el.querySelector('.pawn-name')?.textContent||'Player';
 el.title=name+(p.locked?' · Hardcore terkunci':'');el.classList.toggle('hardcore-locked',!!p.locked);
 const plate=el.querySelector('.pawn-name');if(plate){plate.classList.toggle('pawn-name-locked',!!p.locked);plate.title=el.title;plate.setAttribute('aria-label',plate.title)}
 el.classList.toggle('motion-winner',!!p.winner);el.classList.toggle('motion-forfeit',!!(p.forfeited||p.departed));
}
function clusteredPoint(record,id,pos){
 const base=posPoint(pos);const others=Array.from(record.visual).filter(([key,p])=>p===pos&&record.tokens.has(key)&&roomMember(record.players.find(x=>x.id===key))).map(([key])=>key).sort();
 if(others.length<=1)return{point:base,scale:1};
 const i=others.indexOf(id),cols=others.length>3?3:others.length,rows=Math.ceil(others.length/cols),row=Math.floor(i/cols),col=i%cols;
 return{point:{x:base.x+(col-(cols-1)/2)*30,y:base.y+(row-(rows-1)/2)*30},scale:others.length>3?.55:.69}
}
// Place name plates within the board, preferring directly under each pawn.
// Avoid every pawn and already-placed plate, including a six-player cluster.
function layoutPawnNames(record,visible){
 const w=record.layer.clientWidth,h=record.layer.clientHeight;if(!w||!h)return;
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const rect=(x,y,ww,hh)=>({x,y,w:ww,h:hh});
 const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
 const occupied=visible.map(v=>rect(v.center.x-v.half-1,v.center.y-v.half-1,2*v.half+2,2*v.half+2));
 const cw=w/10,ch=h/10,numberZones=[];
 // Approximate number labels using grid geometry, avoiding 100 DOM measurements.
 for(let row=0;row<10;row++)for(let col=0;col<10;col++)numberZones.push(rect(col*cw+1,row*ch+1,Math.min(cw*.46,17),Math.min(ch*.36,12)));
 // Only six pawns at most: measure each tag once, then solve using plain rectangles.
 for(const v of visible){const name=v.t.el.querySelector('.pawn-name'),plate=v.t.el.querySelector('.pawn-plate');if(!name||!plate)continue;
  const group=visible.filter(o=>Math.hypot(o.center.x-v.center.x,o.center.y-v.center.y)<w*.07).length;name.style.maxWidth=(group>1?Math.min(54,Math.max(22,w*.06)):Math.min(76,Math.max(20,w*.1-5)))+'px';const tw=plate.offsetWidth,th=plate.offsetHeight;if(!tw||!th)continue;
  const {x,y}=v.center,gap=2,half=v.half;let best=null,bestCost=Infinity,bestOverlap=Infinity;
  const above=y+half+th+gap>h-2;const below=[x-tw/2,y+half+gap],upper=[x-tw/2,y-half-th-gap];
  const candidates=[...(above?[upper,below]:[below,upper]),[x+half+gap,y-th/2],[x-half-tw-gap,y-th/2]];
  for(let row=1;row<=4;row++)for(const sign of [1,-1])for(const col of [0,-1,1,-2,2])candidates.push([x-tw/2+col*(tw+gap),y+(sign>0?half+gap+row*(th+gap):-half-th-gap-row*(th+gap))]);
  // Include actual edges of nearby labels/tokens to fit narrow boards. Find
  // a collision-free candidate first, then the closest one; no leader line.
  for(const o of occupied){if(Math.hypot(o.x+o.w/2-x,o.y+o.h/2-y)>Math.max(cw*1.8,68))continue;
   for(const left of [o.x,o.x+o.w-tw,o.x+o.w+gap,o.x-tw-gap])for(const top of [o.y-th-gap,o.y+o.h+gap,o.y+(o.h-th)/2])candidates.push([left,top]);
  }
  for(const [left,top] of candidates){const r=rect(clamp(left,1,Math.max(1,w-tw-1)),clamp(top,1,Math.max(1,h-th-1)),tw,th);const collision=occupied.reduce((sum,o)=>sum+overlap(r,o),0);const distance=Math.hypot(r.x+tw/2-x,r.y+th/2-y);const preference=(above?r.y+th<=y-half:r.y>=y+half)?0:1;const score=distance*2+preference+Math.min(10,numberZones.reduce((sum,o)=>sum+overlap(r,o),0)*.22);if(collision<bestOverlap-.01||(Math.abs(collision-bestOverlap)<=.01&&score<bestCost)){best=r;bestCost=score;bestOverlap=collision}}
  if(!best)continue;occupied.push(rect(best.x-1,best.y-1,tw+2,th+2));
  const center=v.t.el.offsetWidth/2;v.t.el.style.setProperty('--pawn-tag-x',(center+(best.x+tw/2-x)/v.scale)+'px');v.t.el.style.setProperty('--pawn-tag-y',(center+(best.y-y)/v.scale)+'px');v.t.el.style.setProperty('--pawn-tag-inverse',String(1/v.scale));
 }
}
function positionAll(record){
 if(!record.layer||!record.layer.isConnected)return;const visible=[];
 for(const [id,t] of record.tokens){if(t.el.classList.contains('motion-moving'))continue;const p=record.visual.get(id)??0,cluster=clusteredPoint(record,id,p),player=record.players.find(x=>x.id===id),hidden=p===0||!roomMember(player);t.el.style.transform=transformAt(record,cluster.point,cluster.scale);t.el.style.opacity='1';t.el.dataset.position=String(p);t.el.classList.toggle('motion-hidden',hidden);if(!hidden)visible.push({t,center:pixel(record,cluster.point),scale:cluster.scale,half:t.el.offsetWidth*cluster.scale/2})}
 layoutPawnNames(record,visible);syncStartTokens(record,record.running);
}
function snapMotion(record){record.visual=new Map(record.authoritative);if(record.layer.parentElement?.id==='game-board')record.railTurnId=state?.currentId||null;positionAll(record)}
function cancelMotion(record,snap){record.dashAttachment?.node.remove();record.dashAttachment=null;record.gravityAttachment?.node.remove();record.gravityAttachment=null;for(const node of record.swapAttachments?.values()||[])node.remove();record.swapAttachments?.clear();stopRollAnticipation();record.generation++;record.queue.length=0;for(const a of record.animations){try{a.cancel()}catch{}}record.animations.clear();for(const t of record.tokens.values()){t.el.classList.remove('motion-moving');delete t.el.dataset.motionSource}record.running=false;record.startTransfers?.clear();record.layer.parentElement?.classList.remove('start-flight');record.layer.parentElement?.removeAttribute('data-motion-running');record.fx.replaceChildren();for(const flight of record.layer.parentElement.parentElement.querySelectorAll('.cue-flight-foreground'))flight.remove();for(const pickup of record.layer.parentElement.querySelectorAll('.gift-pickup-ready'))pickup.classList.remove('gift-pickup-ready');for(const accent of record.layer.parentElement.querySelectorAll('.power-accent,.motion-power-trail'))accent.remove();for(const icon of [...record.layer.querySelectorAll('.badge-icon-animating'),...$('start-tokens').querySelectorAll('.badge-icon-animating')])icon.classList.remove('badge-icon-animating');for(const symbol of record.layer.parentElement?.querySelectorAll('.board-item-symbol[data-detonating]')||[]){symbol.textContent='💣';delete symbol.dataset.detonating}for(const a of [...record.layer.querySelectorAll('.effect-attachment,.effect-attachment-anchor'),...$('start-tokens').querySelectorAll('.effect-attachment,.effect-attachment-anchor')])a.remove();record.presentedEffects=null;if(record.layer.parentElement?.id==='game-board')hideMapNotice();if(snap){snapMotion(record);if(state&&record.matchId===state.matchId){const last=[...(state.recentFrames||[])].reverse().find(f=>f.dice!=null);renderDie(state.phase==='lobby'?null:last?.dice??state.dice??null)}}refreshMotionControls()}
function animateOnce(record,element,keyframes,options,timing=null){
 if(!element.animate||gameMotionReduced()||document.hidden)return Promise.resolve();
 const elapsed=motionElapsed(timing);if(elapsed>=options.duration)return Promise.resolve();
 let a;try{a=element.animate(keyframes,options);if(elapsed>0)a.currentTime=elapsed}catch(e){console.warn('Motion fallback',e);return Promise.resolve()}
 record.animations.add(a);return a.finished.catch(()=>{}).finally(()=>{record.animations.delete(a);try{a.cancel()}catch{}});
}
// One anticipation–takeoff–apex–landing arc per numbered square.
function hopFrames(record,event,transfer=null){
 const dir=event.to>event.from?1:-1,count=Math.abs(event.to-event.from),frames=[];
 if(!count)return [{transform:transformAt(record,posPoint(event.from)),offset:0},{transform:transformAt(record,posPoint(event.to)),offset:1}];
 const total=count*205+(transfer?160:0);let elapsed=0;
 const hop=(a,b,step,fromScale,toScale,arc)=>{
  const sample=(time,u,height,sx,sy)=>{
   const scale=fromScale+(toScale-fromScale)*u;
   frames.push({offset:(elapsed+time*step)/total,transform:transformAt(record,{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u-height},sx*scale,sy*scale),opacity:1});
  };
  if(!frames.length)sample(0,0,0,1,1);
  sample(.13,0,-3,1.12,.82);
  sample(.27,.18,arc*.62,.89,1.12);
  sample(.46,.46,arc,.94,1.07);
  sample(.64,.75,arc*.72,1,1.02);
  sample(.82,1,0,1.15,.84);
  sample(1,1,0,1,1);elapsed+=step;
 };
 for(let i=0;i<count;i++){
  const from=event.from+dir*i,to=from+dir,a=from===0&&transfer?transfer.point:posPoint(from),b=to===0&&transfer?transfer.point:posPoint(to);
  const crossesStart=!!transfer&&(from===0||to===0);
  if(from===0&&transfer?.stage){
   // Use the existing 160ms podium allowance as a real staging hop to
   // the permanent 0 marker, then the normal 205ms first board-square hop.
   const stage=transfer.stage;
   const arc1=Math.min(110,Math.max(30,Math.hypot(stage.x-a.x,stage.y-a.y)*.26));
   const arc2=Math.min(70,Math.max(35,Math.hypot(b.x-stage.x,b.y-stage.y)*.4));
   hop(a,stage,160,transfer.scale,transfer.scale,arc1);
   hop(stage,b,205,transfer.scale,1,arc2);
  }else{
   const arc=crossesStart?Math.min(105,Math.max(44,Math.hypot(b.x-a.x,b.y-a.y)*.24)):Math.min(38,Math.max(27,Math.hypot(b.x-a.x,b.y-a.y)*.34));
   hop(a,b,205+(crossesStart?160:0),from===0&&transfer?transfer.scale:1,to===0&&transfer?transfer.scale:1,arc);
  }
 }
 return frames;
}
function pathFrames(record,points){
 const distances=[0];
 for(let i=1;i<points.length;i++)distances.push(distances[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));
 const total=distances.at(-1)||1;
 return points.map((p,i)=>({transform:transformAt(record,p),opacity:1,offset:distances[i]/total}));
}
function movementPoints(record,event,transfer=null){
 const a=event.from===0&&transfer?transfer.point:posPoint(event.from),b=event.to===0&&transfer?transfer.point:posPoint(event.to),source=event.source;
 if(source==='dice')return{points:[a,b],duration:Math.max(MOTION.step,Math.abs(event.to-event.from)*MOTION.step)};
 if(source==='Ular'){
  const path=record.snakePaths.get(event.from+'>'+event.to);
  if(path)return{points:path,duration:Math.min(1580,Math.max(790,MOTION.snake*Math.hypot(b.x-a.x,b.y-a.y)/620))};
 }
 if(source==='Tangga')return{points:[a,b],duration:Math.min(1000,Math.max(530,MOTION.ladder*Math.hypot(b.x-a.x,b.y-a.y)/580))};
 if(source==='Teleport')return{points:[a,b],duration:MOTION.teleport,teleport:true};
 if(source==='Swap')return{points:[a,{x:(a.x+b.x)/2,y:(a.y+b.y)/2-45},b],duration:MOTION.swap};
 if(source==='Land Mine')return{points:[a,{x:a.x,y:a.y-36},{x:(a.x+b.x)/2,y:(a.y+b.y)/2-35},b],duration:MOTION.mine};
 return{points:[a,{x:(a.x+b.x)/2,y:(a.y+b.y)/2-22},b],duration:MOTION.other};
}
const motionLabels={'Ular':'🐍 Meluncur turun','Tangga':'🪜 Naik tangga','Land Mine':'💥 Land Mine','Teleport':'🌀 Teleport','Swap':'🔀 Swap','Dash':'⚡ Dash','Gravity':'🪨 Gravity','Friendly Fire':'🔥 Friendly Fire'};
function showMotionFx(record,label,point=null){
 if(!label||gameMotionReduced()||document.hidden||!record.layer.isConnected)return;record.fx.replaceChildren();const badge=E('div','motion-fx',label);if(point){const p=pixel(record,point);badge.style.left=Math.max(55,Math.min(record.layer.clientWidth-55,p.x))+'px';badge.style.top=Math.max(24,Math.min(record.layer.clientHeight-20,p.y-30))+'px';badge.classList.add('near-token')}record.fx.append(badge);
 animateOnce(record,badge,[{opacity:0,transform:'translate(-50%,5px) scale(.96)'},{opacity:1,transform:'translate(-50%,-5px) scale(1)',offset:.2},{opacity:1,transform:'translate(-50%,-10px)',offset:.78},{opacity:0,transform:'translate(-50%,-17px)'}],{duration:Math.min(1150,650*(record.tempoFactor||1.75)),easing:'ease-out'}).then(()=>badge.remove());
}
// A tiny deterministic burst follows the shared Land Mine timing. No
// particle library, per-frame JS, or extra delay is added to the server clock.
function showMineBurst(record,event,timing,visualDuration){
 if(gameMotionReduced()||document.hidden)return;
 const duration=Math.min(270,Math.max(150,visualDuration*.5));
 if(timing&&motionElapsed(timing)>=duration)return;
 // Use the real mine glyph's center, not the pawn/cell center. The bomb
 // itself briefly turns into a tiny impact glyph, then the authoritative
 // board update removes it (or restores the remaining-durability mine).
 const symbol=record.cells[event.from]?.querySelector('.bomb[data-armed="true"] .board-item-symbol');
 if(!symbol)return;
 const box=symbol.getBoundingClientRect(),bounds=record.fx.getBoundingClientRect();
 const point={x:box.left+box.width/2-bounds.left,y:box.top+box.height/2-bounds.top};
 const radius=Math.max(5,Math.min(13,Math.max(box.width,box.height)*.56,record.layer.clientWidth*.025));
 const generation=record.generation,original=symbol.textContent;
 symbol.dataset.detonating='true';symbol.textContent='💥';
 const glyph=animateOnce(record,symbol,[{transform:'scale(.8)',opacity:1},{transform:'scale(1.18)',opacity:1,offset:.23},{transform:'scale(.28)',opacity:0}],{duration:Math.min(200,duration),easing:'ease-out'},timing).finally(()=>{
  if(generation===record.generation&&symbol.isConnected&&symbol.dataset.detonating==='true'){symbol.textContent=original;delete symbol.dataset.detonating}
 });
 const burst=E('div','mine-burst');burst.dataset.minePosition=String(event.from);burst.setAttribute('aria-hidden','true');
 burst.style.left=point.x+'px';burst.style.top=point.y+'px';burst.style.setProperty('--burst-size',radius*2+'px');
 const ring=E('span','mine-burst-ring');burst.append(ring);record.fx.append(burst);
 const animations=[glyph,animateOnce(record,ring,[{transform:'scale(.22)',opacity:.9},{transform:'scale(.92)',opacity:.7,offset:.35},{transform:'scale(1.08)',opacity:0}],{duration,easing:'cubic-bezier(.23,1,.32,1)'},timing)];
 for(let i=0;i<4;i++){
  const angle=(i*90-20)*Math.PI/180,dx=Math.cos(angle)*radius*.85,dy=Math.sin(angle)*radius*.85;
  const spark=E('span','mine-spark');burst.append(spark);
  animations.push(animateOnce(record,spark,[{transform:'translate(0,0) scale(.6)',opacity:1},{transform:'translate('+dx*.55+'px,'+dy*.55+'px) scale(1)',opacity:1,offset:.35},{transform:'translate('+dx+'px,'+dy+'px) scale(.3)',opacity:0}],{duration,easing:'ease-out'},timing));
 }
 Promise.all(animations).then(()=>burst.remove());
}
function mineBounceFrames(record,points,transfer,toStart){
 const a=points[0],b=points.at(-1),arc=Math.min(100,Math.max(52,Math.hypot(b.x-a.x,b.y-a.y)*.32)),endScale=toStart?transfer.scale:1;
 const frame=(offset,u,lift,sx=1,sy=1)=>{const scale=1+(endScale-1)*u;return{offset,transform:transformAt(record,{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u-lift},sx*scale,sy*scale),opacity:1}};
 return [frame(0,0,0,1.13,.86),frame(.045,.075,arc*.28,.94,1.07),frame(.14,.24,arc*.68,.91,1.08),frame(.38,.52,arc),frame(.70,.91,arc*.34),frame(.83,1,0,1.17,.83),frame(.91,1,Math.min(14,arc*.18),.96,1.03),frame(1,1,0)];
}
// Shared server duration and final positions stay authoritative. Only the
// interpolation curve changes so moving power-ups no longer feel identical.
function powerMovementFrames(record,event,points,transfer,fromStart,toStart){
 const source=event.source,a=points[0],b=points.at(-1),dx=b.x-a.x,dy=b.y-a.y,distance=Math.hypot(dx,dy);
 const initial=fromStart?transfer.scale:1,final=toStart?transfer.scale:1;
 const frame=(offset,u,lift,sx=1,sy=1,side=0)=>{
  const scale=initial+(final-initial)*u,perp=distance?{x:-dy/distance*side,y:dx/distance*side}:{x:0,y:0};
  return {offset,transform:transformAt(record,{x:a.x+dx*u+perp.x,y:a.y+dy*u-lift+perp.y},scale*sx,scale*sy),opacity:1};
 };
 if(source==='Gravity'){
  const down=event.to<event.from,arc=Math.min(48,Math.max(13,distance*.09));
  // Gravity fall accelerates; rising has a short upward tug and then eases.
  return down?[frame(0,0,0),frame(.13,.025,2,1.07,.94),frame(.28,.10,arc*.25,.96,1.05),frame(.50,.30,arc*.20,.94,1.10),frame(.72,.66,arc*.07,.95,1.10),frame(.86,1,0,1.14,.87),frame(.94,1,4,.98,1.02),frame(1,1,0)]:
   [frame(0,0,0),frame(.11,.025,5,1.06,.93),frame(.29,.31,arc*.75,.93,1.12),frame(.52,.72,arc,.95,1.08),frame(.78,.97,arc*.25),frame(.88,1,0,1.12,.88),frame(1,1,0)];
 }
 if(source==='Dash'){
  return [frame(0,0,0),frame(.12,0,0,.96,1.04),frame(.26,.18,4,1.08,.97),frame(.53,.63,9,1.06,.98),frame(.78,1,0,1.05,.95),frame(.9,1,2,.99,1.01),frame(1,1,0)];
 }
 if(source==='Swap'){
  const side=Math.min(36,Math.max(13,distance*.10));
  // Same signed perpendicular on opposite vectors yields separate paths.
  return [frame(0,0,0),frame(.15,.05,2,1.03,.97,side*.15),frame(.48,.48,12,1,1,side),frame(.78,.94,5,1,1,side*.30),frame(.9,1,0,1.09,.93),frame(1,1,0)];
 }
 if(source==='Friendly Fire'){
  const arc=Math.min(70,Math.max(24,distance*.15));
  return [frame(0,0,0),frame(.09,.02,2,1.14,.86),frame(.25,.20,arc*.80,.94,1.1),frame(.55,.69,arc),frame(.80,1,0,1.16,.86),frame(.92,1,6,.95,1.04),frame(1,1,0)];
 }
 return null;
}
const MOVEMENT_ACCENT={'Gravity':'gravity','Dash':'dash','Swap':'swap-place','Teleport':'teleport','Friendly Fire':'friendly-fire'};
function powerMoveTrail(record,t,event,timing,duration){
 const item=MOVEMENT_ACCENT[event.source],spec=POWER_ACCENTS[item];if(!spec||gameMotionReduced()||document.hidden)return;
 const svg=svgEl('svg',{class:'motion-power-trail',viewBox:'0 0 24 24','aria-hidden':'true'});svg.dataset.item=item;
 const path=svgEl('path',{d:spec[1],stroke:spec[0],'stroke-width':1.5,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'});
 if(item==='dash'){const a=posPoint(event.from),b=posPoint(event.to),angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;path.setAttribute('transform','rotate('+angle+' 12 12)')}
 svg.append(path);t.el.append(svg);
 animateOnce(record,svg,accentFrames(spec[2]),{duration,easing:'ease-out'},timing).finally(()=>svg.remove());
}
async function moveToken(record,event,speed,generation,timing=null){
 const t=record.tokens.get(event.playerId);if(!t)return;
 const dashAttachment=event.source==='Dash'&&record.dashAttachment?.id===event.playerId?record.dashAttachment.node:null;
 if(dashAttachment&&dashAttachment.parentElement!==t.el)t.el.append(dashAttachment);
 const swapAttachment=event.source==='Swap'?record.swapAttachments?.get(event.playerId):null;
 if(swapAttachment&&swapAttachment.parentElement!==t.el)t.el.append(swapAttachment);
 const gravityAttachment=event.source==='Gravity'&&record.gravityAttachment?.id===event.playerId?record.gravityAttachment.node:null;
 if(gravityAttachment&&gravityAttachment.parentElement!==t.el)t.el.append(gravityAttachment);
 const isBoard=record.layer.parentElement?.id==='game-board',fromStart=isBoard&&event.from===0,toStart=isBoard&&event.to===0;
 const fallback=movementPoints(record,event),visualDuration=timing?.durationMs??Math.max(65,fallback.duration*speed*(record.tempoFactor||1.75));
 if(timing&&motionElapsed(timing)>=visualDuration){
  if(dashAttachment){dashAttachment.remove();if(record.dashAttachment?.node===dashAttachment)record.dashAttachment=null}
  if(swapAttachment){swapAttachment.remove();record.swapAttachments?.delete(event.playerId)}
  if(gravityAttachment){gravityAttachment.remove();if(record.gravityAttachment?.node===gravityAttachment)record.gravityAttachment=null}
  if(fromStart&&motionElapsed(timing)<visualDuration+(timing.settleMs||0)){
   syncStartTokens(record);record.startTransfers.set(event.playerId,'out');
   record.railTiming=timing;record.railLeadMs=firstBoardLandingMs(event,visualDuration);syncStartTokens(record,true);
   record.railTiming=null;record.railLeadMs=null;record.startTransfers.delete(event.playerId);
  }
  armDeparture(record,event);record.visual.set(event.playerId,event.to);positionAll(record);return
 }
 let transfer=null;
 if(fromStart){syncStartTokens(record);transfer=startRailPoint(record,event.playerId);record.startTransfers.set(event.playerId,'out');}
 else if(toStart){record.startTransfers.set(event.playerId,'in');record.railTiming=timing;record.railLeadMs=0;syncStartTokens(record,true);record.railTiming=null;record.railLeadMs=null;transfer=startRailPoint(record,event.playerId);}
 if(transfer)record.layer.parentElement.classList.add('start-flight');
 const {points,teleport}=movementPoints(record,event,transfer);
 record.visual.set(event.playerId,event.from);t.el.classList.remove('motion-hidden');t.el.classList.add('motion-moving');t.el.style.transform=transformAt(record,points[0],fromStart?transfer.scale:1);t.el.style.opacity='1';t.el.dataset.motionSource=event.source;
 // The moving pawn begins at the same pixel as the old podium avatar; only
 // the queue keeps its vacancy until the first numbered tile is reached.
 // Remaining podiums then hop forward individually.
 if(fromStart){record.railTiming=timing;record.railLeadMs=firstBoardLandingMs(event,visualDuration);syncStartTokens(record,true);record.railTiming=null;record.railLeadMs=null;}
 const fx=['Ular','Tangga'].includes(event.source)?motionLabels[event.source]:null;if(fx)showMotionFx(record,fx,points[0]);
 if(event.source==='Land Mine'&&!event.mineBurstShown)showMineBurst(record,event,timing,visualDuration);
 let keyframes;
 if(teleport){keyframes=[{transform:transformAt(record,points[0],fromStart?transfer.scale:1),opacity:1},{transform:transformAt(record,points[0],.78),opacity:0,offset:.38},{transform:transformAt(record,points[1],.78),opacity:0,offset:.42},{transform:transformAt(record,points[1],toStart?transfer.scale:1),opacity:1}]}
 else if(event.source==='dice'){keyframes=hopFrames(record,event,transfer)}
 else if(event.source==='Ular'){keyframes=pathFrames(record,points)}
 else if(event.source==='Land Mine'){keyframes=mineBounceFrames(record,points,transfer,toStart)}
 else if(MOVEMENT_ACCENT[event.source]){keyframes=powerMovementFrames(record,event,points,transfer,fromStart,toStart)}
 else{keyframes=points.map((p,i)=>({transform:transformAt(record,p,i===0&&fromStart||i===points.length-1&&toStart?transfer.scale:1),offset:i/Math.max(1,points.length-1),opacity:1}))}
 powerMoveTrail(record,t,event,timing,visualDuration);
 // Keep a moving name inside the board, including the bottom row and edge columns.
 const plate=t.el.querySelector('.pawn-plate');let raf=0,tracking=true;
 const bounds=record.layer.getBoundingClientRect(),pw=plate.offsetWidth,ph=plate.offsetHeight;
 const follow=()=>{if(!tracking||generation!==record.generation)return;const box=t.el.getBoundingClientRect(),scaleX=box.width/t.el.offsetWidth||1,scaleY=box.height/t.el.offsetHeight||1,center=box.left+box.width/2;
  const left=Math.max(bounds.left+pw*scaleX/2+6,Math.min(bounds.right-pw*scaleX/2-6,center));
  const above=box.bottom+ph*scaleY+3>bounds.bottom;
  t.el.style.setProperty('--moving-tag-x',(t.el.offsetWidth/2+(left-center)/scaleX)+'px');
  t.el.style.setProperty('--moving-tag-y',above?(-ph-2)+'px':(t.el.offsetHeight+2)+'px');
  raf=requestAnimationFrame(follow);
 };
 follow();
 const stepFraction=event.source==='dice'?.32*(205+(fromStart?160:0))/(205*Math.max(1,Math.abs(event.to-event.from))+(transfer?160:0)):.25;
 const armDelay=Math.max(0,visualDuration*stepFraction-motionElapsed(timing));
 const armTimer=setTimeout(()=>{if(generation===record.generation)armDeparture(record,event)},armDelay);
 try{await animateOnce(record,t.el,keyframes,{duration:visualDuration,easing:['dice','Land Mine','Gravity','Dash','Swap','Friendly Fire'].includes(event.source)?'linear':event.source==='Ular'?'cubic-bezier(.38,.08,.65,.98)':'cubic-bezier(.32,.05,.25,1)',fill:'none'},timing)}
 finally{clearTimeout(armTimer);if(generation===record.generation)armDeparture(record,event);tracking=false;cancelAnimationFrame(raf);t.el.style.removeProperty('--moving-tag-x');t.el.style.removeProperty('--moving-tag-y')}
 if(dashAttachment){fadeRemove(dashAttachment,260);if(record.dashAttachment?.node===dashAttachment)record.dashAttachment=null}
 if(swapAttachment){fadeRemove(swapAttachment,260);if(record.swapAttachments?.get(event.playerId)===swapAttachment)record.swapAttachments.delete(event.playerId)}
 if(gravityAttachment){fadeRemove(gravityAttachment,260);if(record.gravityAttachment?.node===gravityAttachment)record.gravityAttachment=null}
 if(generation!==record.generation)return;record.startTransfers.delete(event.playerId);if(!record.startTransfers.size)record.layer.parentElement.classList.remove('start-flight');record.visual.set(event.playerId,event.to);t.el.classList.remove('motion-moving');delete t.el.dataset.motionSource;t.el.style.opacity='1';positionAll(record);
}
// The six permanent cube faces have opposite values summing to seven. Rotate a rigid
// cube, never swap pips while rolling. The angular easing and ballistic bounces are
// visual only; the landing orientation is determined by the server result.
const DIE_POSES={1:[0,0],2:[-90,0],3:[0,-90],4:[0,90],5:[90,0],6:[0,180]};
function dieTransform(x,y,z=0,height=0){return 'translate3d(0,'+(-height).toFixed(3)+'px,0) rotateX('+x.toFixed(3)+'deg) rotateY('+y.toFixed(3)+'deg) rotateZ('+z.toFixed(3)+'deg)'}
// Immediate local anticipation only: no new face, RNG, move or public event.
// It continues until the accepted server epoch and then blends into the
// shared roll, so a fast acknowledgement never makes the die stop and wait.
let rollAnticipation=null;
function startRollAnticipation(){
 const scene=$('dice'),p={session,matchId:state.matchId,nextRoll:state.rollNumber+1,playerId:session.playerId,started:performance.now(),animation:null,slowTimer:null,stopMesh:null,buttonClears:[]};
 rollAnticipation=p;scene.classList.add('roll-awaiting');
 for(const b of [$('roll'),$('mobile-roll')])p.buttonClears.push(markButtonBusy(b,'Roll dikirim…'));
 scene.setAttribute('aria-busy','true');
 if(!gameMotionReduced()&&!document.hidden){
  if(!scene.querySelector('.die-cube'))renderDie(Number(scene.dataset.value)||0);
  const cube=scene.querySelector('.die-cube'),style=DIE_RENDERERS.get(scene)?.lost&&diceStyle.shape==='crystal'?{...diceStyle,shape:'rounded'}:diceStyle;
  const [x,y]=diePose(Number(scene.dataset.value)||1,style);
  try{if(cube?.animate){p.animation=cube.animate([{transform:dieTransform(x,y)},{transform:dieTransform(x+24,y-34,8,3),offset:.32},{transform:dieTransform(x-15,y+27,-6,1),offset:.66},{transform:dieTransform(x,y)}],{duration:380,iterations:Infinity,easing:'linear'});p.stopMesh=followDieMesh(scene)}}catch{}
 }
 p.slowTimer=setTimeout(()=>{if(rollAnticipation===p)refreshMotionControls()},850);return p;
}
function stopRollAnticipation(p=rollAnticipation){
 if(!p||rollAnticipation!==p)return;
 rollAnticipation=null;clearTimeout(p.slowTimer);try{p.animation?.cancel()}catch{}p.stopMesh?.();
 const scene=$('dice');scene.classList.remove('roll-awaiting');scene.removeAttribute('aria-busy');
 for(const clear of p.buttonClears||[])clear();
 // A preceding shared rotation or REST acknowledgement can still be in
 // flight. Never re-enable an action until the canonical gate allows it.
 for(const b of [$('roll'),$('mobile-roll')])if(busy||sharedMotionLocked()||boardCache.get($('game-board'))?.running)b.disabled=true;
}
function diceRollFrames(start,end,leadPose=null){
 const style=DIE_RENDERERS.get($('dice'))?.lost&&diceStyle.shape==='crystal'?{...diceStyle,shape:'rounded'}:diceStyle;
 const [sx,sy]=diePose(start,style),[ex,ey]=diePose(end,style);
 const targetX=ex+720,targetY=ey+360,targetZ=360;
 const frames=[];
 // Parabolic vertical paths with progressively smaller bounces. Angular
 // displacement approaches rest continuously and lands exactly on the face.
 for(let i=0;i<=36;i++){
  const t=i/36,p=1-Math.pow(1-t,2.35);
  let height=0;
  for(const [lo,hi,h] of [[0,.48,10],[.48,.76,4],[.76,.92,1.4]])if(t>=lo&&t<=hi){const u=(t-lo)/(hi-lo);height=4*h*u*(1-u);break}
  frames.push({offset:t,transform:dieTransform(sx+(targetX-sx)*p,sy+(targetY-sy)*p,targetZ*p,height)});
 }
 return leadPose?[{offset:0,transform:leadPose},...frames.filter(f=>f.offset>=.14)]:frames;
}
async function applyDiceFace(value,animate=false,record=null,event=null){
 if(!animate||!record||gameMotionReduced()||document.hidden){stopRollAnticipation();renderDie(value);return}
 const anticipation=rollAnticipation,scene=$('dice');const leadPose=anticipation?.animation&&anticipation.playerId===event?.currentId&&anticipation.nextRoll===event?.rollNumber&&anticipation.matchId===state?.matchId?getComputedStyle(scene.querySelector('.die-cube')).transform:null;
 stopRollAnticipation();const generation=record.generation,timing=event?.motion;
 const duration=timing?.durationMs??MOTION.dice*(record.tempoFactor||TEMPO_FACTOR.relaxed);
 if(timing&&motionElapsed(timing)>=duration){renderDie(value);return}
 const previous=Number(scene.dataset.value)||1;
 if(!scene.querySelector('.die-cube'))renderDie(previous);
 const cube=scene.querySelector('.die-cube');if(!cube)return;
 scene.setAttribute('aria-label','Dadu sedang bergulir');scene.classList.add('dice-tumbling');
 const stopMesh=followDieMesh(scene);
 try{await animateOnce(record,cube,diceRollFrames(previous,value,leadPose&&leadPose!=='none'?leadPose:null),{duration,easing:'linear',fill:'none'},timing)}
 finally{stopMesh();scene.classList.remove('dice-tumbling');if(generation===record.generation)renderDie(value)}
}
function refreshMotionControls(){
 if(!state||!session)return;const record=boardCache.get($('game-board')),busyMotion=!!record?.running,me=state.players.find(p=>p.id===session.playerId);
 const lobby=state.phase==='lobby',isHost=me?.id===state.hostId;
 $('ready').disabled=!lobby||!me||isHost||me.ready||busy||isButtonBusy($('ready'));
 $('ready').classList.toggle('ready-locked',!!me?.ready);
 $('start').disabled=!lobby||!isHost||busy||isButtonBusy($('start'))||state.players.length<2||state.players.some(p=>p.id!==state.hostId&&!p.ready);
 const lockedMotion=sharedMotionLocked();lastMotionGate=lockedMotion;
 const allowed=!!me&&state.currentId===me.id&&state.phase==='pre_roll'&&!me.winner&&!me.forfeited&&!busyMotion&&!lockedMotion&&!busy;
 $('roll').disabled=!allowed||isButtonBusy($('roll'));$('mobile-roll').disabled=!allowed||isButtonBusy($('mobile-roll'));$('dice').disabled=!allowed;$('dice').title=allowed?'Klik dadu untuk roll (atau Spasi)':'Menunggu giliran';$('dice').setAttribute('aria-label',rollAnticipation||$('dice').classList.contains('dice-tumbling')?'Dadu sedang bergulir':allowed?'Roll dadu · hasil terakhir '+(state.dice??'belum ada'):'Hasil dadu '+(state.dice??'belum ada'));$('clear-inventory').disabled=!allowed||!(me?.inventory.length||state.deferredMineCount)||isButtonBusy($('clear-inventory'));
 Array.from($('inventory-slots').children).forEach((el,i)=>{
  const filled=!!me?.inventory[i],openable=allowed&&filled&&Object.hasOwn(names,me.inventory[i]);
  el.disabled=!openable;el.classList.toggle('sealed',filled&&!openable);
  if(filled){el.title=openable?'Buka detail hadiah '+(i+1):'Hadiah tersegel hingga giliranmu';el.setAttribute('aria-label',openable?'Detail hadiah '+(i+1):'Hadiah '+(i+1)+' terkunci hingga giliranmu')}
 });
 const inventoryHint=$('inventory-hint');inventoryHint.textContent=(allowed?'Ketuk hadiah untuk melihat detail.':'Hadiah hanya bisa dibuka saat giliranmu.')+(state.deferredMineCount?' · '+state.deferredMineCount+' bom ditahan sampai petak sah.':'');
 const currentName=profileText(state.players.find(p=>p.id===state.currentId));
 let turnText=state.phase==='lobby'?'Siap di lobby':state.phase==='game_over'?'Pertandingan selesai':'Turn '+state.turn+' · '+currentName;
 let help=openingActive()?'Menampilkan urutan giliran…':busyMotion||lockedMotion?'Menampilkan gerakan…':allowed?(me?.locked?'🔒 Hardcore: perlu roll 1':'Giliranmu · Tap dadu / Spasi'):state.phase==='decision'?'Menunggu keputusan item':state.phase==='game_over'?'Game Over':lobby?'Game belum dimulai':me?.winner?'Kamu sudah finis!':'Menunggu '+currentName;
 if(busyMotion&&record.displayTurn)turnText='Turn '+record.displayTurn.turn+' · '+profileText(state.players.find(p=>p.id===record.displayTurn.id));
 const waitingReward=!busyMotion&&!lockedMotion&&state.phase==='decision'&&state.pending?.kind==='reward';
 if(waitingReward)help='Menunggu '+profileText(state.players.find(p=>p.id===state.pending.playerId))+' pilih hadiah';
 if(state.deferredMineCount&&!busyMotion&&!lockedMotion)help+=' · '+state.deferredMineCount+' bom ditahan';
 if(busy)help='Memproses aksi…';
 if(rollAnticipation)help=performance.now()-rollAnticipation.started>=850?'Menunggu server…':'Roll dikirim…';
 const mobileStatus=matchMedia('(max-width:899px)').matches&&(waitingReward||!!rollAnticipation);
 if(mobileStatus)turnText=help;
 const turnLabel=$('turn-label'),rollHelp=$('roll-help');
 if(turnLabel.textContent!==turnText)turnLabel.textContent=turnText;
 if(mobileStatus)turnLabel.title=turnText;else turnLabel.removeAttribute('title');
 if(rollHelp.textContent!==help)rollHelp.textContent=help;

 if(!busyMotion&&!lockedMotion){renderPlayerPanels(record);renderReward();renderMatchResult()}syncInventoryDetail();updateAttachmentControls();$('leave-cancel').disabled=busy;$('leave-confirm').disabled=busy;
}
function sharedNotice(text){
 const used=text.lastIndexOf(' menggunakan '),id=used>=0?text.slice(used+13):'';
 if(Object.hasOwn(names,id)){
  // Deferred roll effects are only announced at their actual activation.
  if(['double-dice','reverse-dice','heavy-dice'].includes(id))return null;
  return [names[id][0],names[id][1],text.slice(0,used)+' memakai power-up'];
 }
 // Distinguish a picked-up box from a separate Lucky Roll bonus.
 if(text.endsWith(' memperoleh Board Mystery Box'))return ['✓','Hadiah Petak',text.replace(' memperoleh Board Mystery Box',' mengambil hadiah petak')];
 if(text.endsWith(' memperoleh Lucky Mystery Box'))return ['🎁','Lucky Roll',text.replace(' memperoleh Lucky Mystery Box',' mendapat hadiah bonus')];
 if(text.includes('Mystery Box')&&text.includes('memperoleh'))return ['🎁','Mystery Box',text];
 if(text.includes('Freeze Trap aktif')||(text.endsWith(' kehilangan satu roll karena Freeze')||text.endsWith(' kehilangan satu giliran karena Freeze')))return ['🧊','Freeze',text];
 if(text.startsWith('🔓'))return ['🔓','Hardcore terbuka',text];
 if(/Shield Trap memblokir Land Mine/.test(text))return ['🛡️','Bom tertahan',text];
 if(/Shield Trap memblokir Freeze Trap/.test(text))return ['🛡️','Freeze tertahan',text];
 if(/Break Ladders .*memblokir tangga/.test(text))return ['🪜','Tangga gagal',text];
 if(/Shield .*memblokir ular/.test(text))return ['🛡️','Shield aktif',text];
 if(text.includes('memblokir'))return ['🛡️','Efek perlindungan',text];
 if(text.startsWith('Land Mine meledak'))return ['💥','Bom meledak',text];
 if(text.startsWith('Friendly Fire aktif pada'))return ['🔥','Friendly Fire',text];
 if(text==='Double Dice: kesempatan roll ekstra aktif')return ['🎲','Double Dice',text];
 if(text.startsWith('Reverse Dice aktif'))return ['↩️','Reverse Dice',text];
 if(text.startsWith('Heavy Dice aktif'))return ['🧱','Heavy Dice',text];
 if(text==='Swap gagal: target terlindungi Anchor')return ['⚓','Swap gagal',text];
 const finish=/^🏆 (.+) finis #(\d+)$/.exec(text);
 if(finish)return [finish[2]==='1'?'🥇':'🏆','Finis #'+finish[2],text];
 const unavailable=/^.+?: (Dash|Gravity) tidak berefek: (.+)$/.exec(text);
 if(unavailable)return ['⊘',unavailable[1]+' tidak berefek',text];
 return null;
}
function noticeEvent(record,frame){
 const notice=sharedNotice(frame.text);if(!notice)return null;
 const used=frame.text.lastIndexOf(' menggunakan '),actor=used>=0?record.players.find(p=>profileText(p)===frame.text.slice(0,used)):null;
 return {type:'fx',seq:frame.seq,notice,motion:frame.motion,playerId:frame.effectCue?.playerId||actor?.id||frame.currentId,itemUse:used>=0&&Object.hasOwn(names,frame.text.slice(used+13)),minePosition:/^Land Mine meledak di petak (\d+)$/.exec(frame.text)?.[1]};
}
function hideMapNotice(){clearTimeout(staticNoticeTimer);staticNoticeTimer=null;$('motion-notice').classList.add('hidden')}
function fillMapNotice(notice,event,subtitle=''){
 const [icon,title,detail]=event.notice,copy=E('b','motion-notice-title',title);
 if(subtitle){const label=E('span','reward-map-label');label.append(copy,E('small',null,subtitle));notice.replaceChildren(E('span','motion-notice-icon',icon),label)}
 else notice.replaceChildren(E('span','motion-notice-icon',icon),copy);
 notice.title=detail;notice.setAttribute('aria-label',title+' · '+detail);notice.classList.toggle('notice-compact',event.effectCue?.origin==='blocked'||detail.includes('memblokir'));notice.classList.remove('hidden');
}
function positionMapNotice(record,event,notice){
 const board=record.layer.getBoundingClientRect(),shell=notice.parentElement.getBoundingClientRect();
 const position=Number(event.minePosition)||(record.visual.get(event.playerId)??0);
 const point=posPoint(position),w=notice.offsetWidth,h=notice.offsetHeight;
 // Follow the actor's presented tile, never the final position from a future
 // snapshot. Clamp the small balloon inside the map, including edge rows.
 const x=board.left-shell.left+point.x*board.width/1000,y=board.top-shell.top+point.y*board.height/1000;
 const margin=4,top=board.top-shell.top+margin,bottom=board.bottom-shell.top-h-margin,left=board.left-shell.left+margin,right=board.right-shell.left-w-margin;
 const preferred=y-h-13;
 notice.style.left=Math.max(left,Math.min(right,x-w/2))+'px';
 notice.style.top=Math.max(top,Math.min(bottom,preferred>=top?preferred:y+13))+'px';
 return notice;
}
function paintMapNotice(record,event){
 clearTimeout(staticNoticeTimer);staticNoticeTimer=null;
 const notice=$('motion-notice');fillMapNotice(notice,event);positionMapNotice(record,event,notice);
 connectRewardUseToNotice(event,notice);
 return notice;
}
function showStaticNotice(record,event){
 const notice=paintMapNotice(record,event);staticNoticeTimer=setTimeout(()=>notice.classList.add('hidden'),1450);
}
function cueTarget(record,id){
 const t=record.tokens.get(id)?.el;
 if(t&&!t.classList.contains('motion-hidden'))return t;
 return [...$('start-tokens').querySelectorAll('.start-pawn')].find(x=>x.dataset.playerId===id)?.querySelector('.hardcore-avatar');
}
// Distinct, badge-sized effect motifs. Each is a small original vector,
 // tied to the authoritative event; none changes the motion clock or game math.
const POWER_ACCENTS={
 'gift':['#ffd58a','M3 11H21V21H3ZM2 7H22V11H2ZM12 7V21M12 7C2 7 6 0 12 7C18 0 22 7 12 7','gift'],
 'friendly-fire':['#ff9960','M12 2C8 9 17 8 15 14C19 11 20 20 12 22C4 22 3 13 8 9C7 14 12 12 12 2Z','ember'],
 'shield':['#9bf1dd','M12 2L21 6L20 13Q18 20 12 22Q6 20 4 13L3 6Z M8 12L11 15L17 9','guard'],
 'shield-trap':['#ffd38a','M12 2L21 6L20 13Q18 20 12 22Q6 20 4 13L3 6Z M8 8L16 16M16 8L8 16','guard'],
 'swap-place':['#a9c5ff','M3 7H18L15 4M18 7L15 10M21 17H6L9 14M6 17L9 20','swap'],
 'teleport':['#b4a2ff','M12 3C21 3 22 11 16 16S3 18 3 12C3 5 16 6 15 12Q13 15 10 12','portal'],
 'freeze':['#a8eaff','M12 2V22M3 7L21 17M3 17L21 7M9 5L12 8L15 5M9 19L12 16L15 19','frost'],
 'break-ladders':['#e1bf83','M5 2V10L8 12L5 15V22M19 2V9L16 12L19 15V22M5 5H19M5 19H19M7 9L17 8M7 16L17 15','fracture'],
 'gravity':['#d6aaff','M3 5Q12 12 21 5M6 9Q12 15 18 9M12 12V22M8 18L12 22L16 18','gravity'],
 'reverse-dice':['#f3bd91','M18 7H9A6 6 0 0 0 9 19H16M9 3L5 7L9 11M16 16L20 19L16 22','reverse'],
 'double-dice':['#8ee8c0','M3 3H13V13H3ZM11 11H21V21H11ZM6 6H6.2M10 10H10.2M14 14H14.2M18 18H18.2','double'],
 'land-mine':['#f9bd68','M12 6A8 8 0 1 0 12 22A8 8 0 0 0 12 6ZM12 6Q12 1 17 2M18 1L20 3','mine'],
 'dash':['#ffe07d','M2 7H12M1 12H9M4 17H12M11 7L21 12L11 17','dash'],
 'anchor':['#9fc9f0','M12 4V22M9 4A3 3 0 1 0 15 4A3 3 0 0 0 9 4M7 10H17M3 14Q3 22 12 22Q21 22 21 14M3 14L1 17M21 14L23 17','anchor'],
 'lucky-charm':['#a9ec85','M12 12C2 11 2 2 8 4Q12 5 12 12C12 2 22 2 20 8Q19 12 12 12C22 12 22 22 15 20Q12 19 12 12C12 22 2 22 4 15Q5 12 12 12M12 12L16 23','charm'],
 'heavy-dice':['#bfbbad','M4 3H20V16H4ZM7 7H7.5M17 7H17.5M12 12H12.5M2 19H22M5 22H19','heavy'],
 'cleanse':['#dcf7ff','M12 2L14 9L21 12L14 15L12 22L10 15L3 12L10 9Z M3 4L6 7M18 17L21 20','cleanse']
};
function accentFrames(kind){
 const transform=(x=0,y=0,k=1,r=0)=>'translate(-50%,-50%) translate('+Math.max(-4,Math.min(4,x))+'px,'+Math.max(-4,Math.min(4,y))+'px) rotate('+r+'deg) scale('+Math.min(1.08,k)+')';
 const frames=(a,b,c)=>[{opacity:0,transform:transform(...a)},{opacity:.95,transform:transform(...b),offset:.38},{opacity:0,transform:transform(...c)}];
 switch(kind){
  case 'ember':return frames([0,4,.55,-8],[0,-2,1,8],[1,-10,.6,15]);
  case 'guard':return frames([0,0,.55,0],[0,0,1,0],[0,0,1.1,0]);
  case 'swap':return frames([-4,0,.65,-10],[0,0,1,0],[4,0,.88,10]);
  case 'portal':return frames([0,0,.3,-75],[0,0,1,0],[0,0,.4,85]);
  case 'frost':return frames([0,-2,.5,-20],[0,0,1,0],[0,2,1.15,20]);
  case 'fracture':return frames([0,0,.7,0],[0,0,1,-7],[0,3,.85,14]);
  case 'gravity':return frames([0,-6,.7,0],[0,1,1,0],[0,7,.85,0]);
  case 'reverse':return frames([0,0,.6,40],[0,0,1,-10],[0,0,.8,-75]);
  case 'double':return frames([-2,1,.55,-12],[0,-2,1,4],[2,0,1.08,0]);
  case 'mine':return frames([0,-3,.6,-8],[0,0,1,0],[0,0,.88,0]);
  case 'dash':return frames([-3,0,.75,0],[0,0,1,0],[3,0,.65,0]);
  case 'anchor':return frames([0,-8,.65,0],[0,2,1,0],[0,0,.85,0]);
  case 'charm':return frames([0,0,.3,-20],[0,-2,1,8],[0,-5,.75,35]);
  case 'heavy':return frames([0,-5,.75,0],[0,2,1.13,0],[0,0,.87,0]);
  case 'cleanse':return frames([-5,0,.5,0],[0,0,1,0],[5,0,.8,0]);
  default:return frames([0,-3,.65,0],[0,0,1,0],[0,0,1.05,0]);
 }
}
// Animate the actual small glyph path inside its fixed icon window. The
// outline's position/size is reserved, even when two or three badges coexist.
function glyphCharacterFrames(item){
 const f=(x=0,y=0,sx=1,sy=sx,r=0,brightness=1)=>({transform:'translate('+x+'px,'+y+'px) rotate('+r+'deg) scale('+sx+','+sy+')',filter:'brightness('+brightness+')'});
 const beats=(a,b,c,d)=>[f(...a),{...f(...b),offset:.30},{...f(...c),offset:.68},f(...d)];
 switch(item){
  case 'shield':return beats([0,0,.82,.82,0,.9],[0,0,1,1,0,1.5],[0,0,.96,.96,0,1.12],[0,0,.9,.9]);
  case 'shield-trap':return beats([0,0,.78,.78,-16],[0,0,.92,.92,10,1.5],[0,0,.94,.94,-5],[0,0,.94,.94]);
  case 'freeze':return beats([0,0,.42,.42,-12],[0,0,.74,.74,8,1.4],[0,0,1,1,0,1.16],[0,0,.96,.96]);
  case 'break-ladders':return beats([0,0,.82,.82,10],[0,0,.94,.94,-7,1.35],[0,0,.94,.94,5],[0,0,.94,.94]);
  case 'reverse-dice':return beats([0,0,.72,.72,28],[0,0,.86,.86,-24],[0,0,.9,.9,-63,1.25],[0,0,.95,.95]);
  case 'double-dice':return beats([0,1,.74,.74,-22],[0,-1,.87,.87,20,1.2],[0,0,.91,.91,-12],[0,0,.95,.95]);
  case 'heavy-dice':return beats([0,-2,.82,.82],[0,1,.94,.75,0,1.25],[0,0,.88,1],[0,0,.96,.96]);
  case 'anchor':return beats([0,-2,.76,.76],[0,1,.90,.85,0,1.28],[0,0,.88,.98],[0,0,.96,.96]);
  case 'lucky-charm':return beats([0,0,.68,.68,-27],[0,0,.94,.94,18,1.6],[0,0,.89,.89,-6,1.25],[0,0,.96,.96]);
  case 'friendly-fire':return beats([0,1,.78,.68,-7],[0,-1,.90,1,5,1.5],[0,0,.84,.9,-5,1.18],[0,-1,.92,.92]);
  case 'gravity':return beats([0,-2,.82,.70],[0,1,.77,1,0,1.28],[0,2,.86,.86],[0,0,.96,.96]);
  case 'swap-place':return beats([-2,0,.8,.8],[2,0,.9,.9,0,1.25],[-1,0,.9,.9],[0,0,.96,.96]);
  case 'cleanse':return beats([-2,0,.60,.60],[0,0,1,1,10,1.45],[2,0,.85,.85,-10],[0,0,.95,.95]);
  case 'land-mine':return beats([0,-2,.78,.78],[0,1,.94,.85,0,1.3],[0,0,.9,.9],[0,0,.96,.96]);
  default:return null; // Teleport and Dash retain their approved portal/bolt choreography.
 }
}
function powerAccent(record,cue,target,duration,timing,iconHost=null,preserveGlyph=false){
 const spec=POWER_ACCENTS[cue?.item];if(!spec||!target||gameMotionReduced()||document.hidden)return Promise.resolve();
 const [color,path,kind]=spec,svg=svgEl('svg',{class:'power-accent'+(iconHost?' in-badge effect-attachment':''),viewBox:'0 0 24 24','aria-hidden':'true'});
 svg.dataset.item=cue.item;svg.dataset.kind=kind;
 svg.append(svgEl('path',{d:path,stroke:color,'stroke-width':1.7,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'}));
 const glyphFrames=glyphCharacterFrames(cue.item),glyph=svg.firstElementChild;
 if(glyphFrames){svg.dataset.glyphMotion=cue.item;glyph.style.transformBox='fill-box';glyph.style.transformOrigin='center'}
 const animateGlyph=()=>glyphFrames?animateOnce(record,glyph,glyphFrames,{duration:Math.min(390,duration),easing:'ease-out',fill:'none'},timing):Promise.resolve();
 if(iconHost){
  if(!preserveGlyph)iconHost.classList.add('badge-icon-animating');iconHost.append(svg);
  // Preserve the original badge box, count and glyph slot. A shape-specific
  // mini animation stays within that slot instead of growing above the pawn.
  const bounded=[{opacity:1,transform:'translate(-50%,-50%) scale(.94)'},{opacity:1,transform:'translate(-50%,-50%) scale(1)',offset:.22},{opacity:1,transform:'translate(-50%,-50%) scale(1)',offset:.74},{opacity:0,transform:'translate(-50%,-50%) scale(.92)'}];
  return Promise.all([animateOnce(record,svg,bounded,{duration:Math.min(390,duration),easing:'ease-out'},timing),animateGlyph()]).finally(()=>{svg.remove();iconHost.classList.remove('badge-icon-animating')});
 }
 target.append(svg);
 return Promise.all([animateOnce(record,svg,accentFrames(kind),{duration:Math.min(390,duration),easing:'ease-out'},timing),animateGlyph()]).finally(()=>svg.remove());
}
// Measure a durable status's future slot in an inert, invisible copy of the
// actual strip. No live badge/counter is introduced before the impact.
function futureEffectIconRect(target,cue,visual,withCounter=false){
 const old=target.querySelector('.pawn-effects'),p=visual?.players?.find(x=>x.id===cue.playerId);
 if(!old||!p||!activeEffects(p,visual.friendlyFire||0).some(e=>e.id===cue.item))return null;
 const measure=old.cloneNode(false);delete measure.dataset.key;measure.classList.add('effect-measure-strip');measure.setAttribute('aria-hidden','true');measure.style.visibility='hidden';measure.style.pointerEvents='none';
 updatePawnEffects(measure,p,visual.friendlyFire||0);
 const icon=measure.querySelector('.pawn-effect-badge[data-effect="'+cue.item+'"] .pawn-effect-icon');
 if(!icon)return null;
 for(const node of measure.querySelectorAll('[data-effect]')){node.removeAttribute('data-effect');node.classList.remove('pawn-effect-changed');node.style.animation='none'}
 target.append(measure);const b=icon.getBoundingClientRect(),counter=icon.parentElement.querySelector('.pawn-effect-count')?.getBoundingClientRect();measure.remove();
 return b.width&&b.height?(withCounter?{icon:b,counter}:b):null;
}
// The board isolates its own stacking context; a flying notice glyph must
// be a sibling above the notice, rather than a child of the board FX layer.
// Match the original FX coordinate space so all measured endpoints stay exact.
function foregroundCueFlight(record,fly){
 const bounds=record.fx.getBoundingClientRect(),shell=record.layer.parentElement.parentElement,box=shell.getBoundingClientRect();
 const layer=E('div','cue-flight-foreground');layer.setAttribute('aria-hidden','true');
 Object.assign(layer.style,{left:bounds.left-box.left+'px',top:bounds.top-box.top+'px',width:bounds.width+'px',height:bounds.height+'px'});
 shell.append(layer);layer.append(fly);return layer;
}
const DIRECT_POWER_FX=new Set(['teleport','swap-place','cleanse']);
function pulseExistingBadge(record,cue,target,duration,timing){
 const badge=target?.querySelector('.pawn-effect-badge[data-effect="'+cue.item+'"]:not(.visual-fading)'),icon=badge?.querySelector('.pawn-effect-icon');
 if(!target)return Promise.resolve();
 if(!badge){const more=target.querySelector('.pawn-effect-more:not(.visual-fading)');if(more){more.dataset.refreshed=cue.item;return animateOnce(record,more,[{filter:'brightness(1)'},{filter:'brightness(1.4)',offset:.45},{filter:'brightness(1)'}],{duration:Math.min(350,duration),easing:'ease-out'},timing).finally(()=>delete more.dataset.refreshed)}return powerAccent(record,cue,target,duration,timing)}
 badge.dataset.refreshed=cue.item;const pulse=animateOnce(record,badge,[{filter:'brightness(1)'},{filter:'brightness(1.45)',offset:.4},{filter:'brightness(1)'}],{duration:Math.min(360,duration),easing:'ease-out'},timing);
 return Promise.all([pulse,powerAccent(record,cue,target,duration,timing,icon)]).finally(()=>delete badge.dataset.refreshed);
}
function showSwapPairIcons(record,event){
 // Only real, opposite server-authored movements may identify the second
 // player. No inferred target, status, or icon on a failed/invalid Swap.
 const actor=event.effectCue?.playerId;
 const ix=record.queue.findIndex(e=>e.movement?.source==='Swap'&&e.movement?.playerId===actor);
 const first=record.queue[ix],second=record.queue[ix+1],a=first?.movement,b=second?.movement;
 if(ix<0||!a||!b||b.source!=='Swap'||a.playerId===b.playerId||a.from!==b.to||a.to!==b.from)return;
 const targets=[cueTarget(record,a.playerId),cueTarget(record,b.playerId)];if(targets.some(t=>!t))return;
 record.swapAttachments??=new Map();
 for(const [i,e] of [first,second].entries()){
  const id=e.movement.playerId;record.swapAttachments.get(id)?.remove();
  const node=E('span','effect-attachment swap-side-icon',names['swap-place'][0]);node.dataset.item='swap-place';node.dataset.swapRole=i===0?'initiator':'target';node.setAttribute('aria-hidden','true');
  targets[i].append(node);record.swapAttachments.set(id,node);
  const deadline=(e.motion?.startAtMs||serverNowMs())+(e.motion?.durationMs||800)+180;
  setTimeout(()=>{if(record.swapAttachments?.get(id)===node){record.swapAttachments.delete(id);fadeRemove(node)}},Math.max(100,deadline-serverNowMs()));
 }
}
async function transferEffectCue(record,event,notice,duration){
 const cue=event.effectCue;if(!cue||['blocked','swap-blocked','unusable','finish'].includes(cue.origin)||cue.item==='land-mine'||gameMotionReduced()||document.hidden)return;
 if(cue.item==='freeze'&&cue.origin==='notice')return; // expiry or trap placement is not a self-attachment
 const target=cueTarget(record,cue.playerId);if(!target)return;
 if(cue.item==='friendly-fire'){presentEffectState(record,event.effectState);if(cue.origin==='collision')return;return pulseExistingBadge(record,cue,target,Math.min(360,duration),event.motion)}
 if(DIRECT_POWER_FX.has(cue.item)){presentEffectState(record,event.effectState);if(cue.item==='swap-place')showSwapPairIcons(record,event);return powerAccent(record,cue,target,Math.min(390,duration),event.motion)}
 const old=record.presentedEffects?.players?.find(p=>p.id===cue.playerId);
 if(cue.item!=='gift'&&activeEffects(old,record.presentedEffects?.friendlyFire||0).some(e=>e.id===cue.item)){
  if(cue.item==='freeze'&&cue.origin==='trap')presentBoardItems(record,event.boardItems);
  presentEffectState(record,event.effectState);return pulseExistingBadge(record,cue,target,duration,event.motion);
 }
 const icon=cue.item==='gift'?'🎁':names[cue.item]?.[0];if(!icon)return;
 const generation=record.generation,noticeIcon=notice.querySelector('.motion-notice-icon');
 // Map pickup travels from the actual box on the tile, while Lucky Roll
 // launches the notification emoji. A freeze trap likewise leaves its tile.
 const kind=cue.item==='freeze'?'freeze':'gift';
 const boardSymbol=cue.origin==='trap'||cue.origin==='gift'?record.cells[cue.position]?.querySelector('.'+kind+' .board-item-symbol'):null;
 // A picked-up map box has exactly one visual source. Never replay it
 // from a notice if the board object was already consumed or removed by
 // a late snapshot. Lucky bonuses deliberately keep their notice source.
 if(cue.item==='gift'&&cue.origin==='gift'&&(!boardSymbol||boardSymbol.closest('.cue-collected,.visual-fading')))return;
 const source=boardSymbol&&(cue.origin==='trap'||cue.origin==='gift')?boardSymbol:noticeIcon;
 if(!source)return;
 const remaining=event.boardItems,consumed=boardSymbol&&remaining&&(kind==='freeze'?!remaining.freezeTraps?.[cue.position]:!remaining.boxes?.includes(cue.position));
 // Let a notification settle before measuring its emoji. A board gift gets
 // a tiny pre-lift lid/spark cue while the original box is still visible.
 const lead=Math.min(150,duration*.14),flightTiming=event.motion?{...event.motion,startAtMs:event.motion.startAtMs+lead}:null;
 if(source===boardSymbol&&cue.item==='gift')source.parentElement.classList.add('gift-pickup-ready');
 if(flightTiming){if(!await waitForSharedMotion(flightTiming,record,generation))return}
 else await new Promise(resolve=>setTimeout(resolve,lead));
 if(generation!==record.generation||!target.isConnected||!source.isConnected)return;
 source.parentElement.classList.remove('gift-pickup-ready');
 const liftedTrap=cue.item==='freeze'&&cue.origin==='trap'&&source===boardSymbol&&consumed?boardSymbol.parentElement:null;
 if(consumed&&!liftedTrap)boardSymbol.parentElement.classList.add('cue-collected');
 // Reserve the real attachment before flying, but keep it visually hidden.
 // Measuring its actual rectangle eliminates the old end-of-flight size and
 // position jump, even when six avatars are clustered or at the START rail.
 const attached=E('span','effect-attachment-anchor',icon);attached.dataset.item=cue.item;attached.setAttribute('aria-hidden','true');target.append(attached);
 const fly=E('span','effect-transfer',icon);fly.dataset.item=cue.item;fly.dataset.origin=source===noticeIcon?'notice':'tile';fly.setAttribute('aria-hidden','true');const flightLayer=foregroundCueFlight(record,fly);
 const future=liftedTrap?futureEffectIconRect(target,cue,event.effectState,true):null;
 const iconRect=liftedTrap?future?.icon:futureEffectIconRect(target,cue,event.effectState);
 const bounds=record.fx.getBoundingClientRect(),a=source.getBoundingClientRect(),b=iconRect||attached.getBoundingClientRect(),f=fly.getBoundingClientRect();
 const ax=a.left+a.width/2-bounds.left,ay=a.top+a.height/2-bounds.top,bx=b.left+b.width/2-bounds.left,by=b.top+b.height/2-bounds.top;
 const k0=Math.max(.35,a.height/Math.max(1,f.height)),k1=Math.max(.35,b.height/Math.max(1,f.height));
 const tr=(x,y,k)=>'translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) scale('+k+')';
 const flight=Math.min(435,Math.max(145,duration*.46)),rise=Math.min(10,Math.abs(by-ay)*.12+4);
 // Preserve the notification bubble layout, reserving exactly the icon slot.
 if(source===noticeIcon)source.classList.add('cue-icon-launched');
 // A consumed Freeze Trap is a single source object: its map number
 // must leave with the ice, not wait on the tile until the notice ends.
 const sourceCount=liftedTrap?.querySelector('.board-item-badge');
 let numberFlight=Promise.resolve(),counterFly=null;
 if(sourceCount){
  const c=sourceCount.getBoundingClientRect(),style=getComputedStyle(sourceCount);
  counterFly=E('span','freeze-trap-counter-flight',sourceCount.textContent);counterFly.setAttribute('aria-hidden','true');flightLayer.append(counterFly);
  Object.assign(counterFly.style,{width:c.width+'px',height:c.height+'px',fontSize:style.fontSize,backgroundColor:style.backgroundColor,borderColor:style.borderColor,borderWidth:style.borderWidth,color:style.color});
  const end=future?.counter,fromX=c.left+c.width/2-bounds.left,fromY=c.top+c.height/2-bounds.top;
  const toX=end?end.left+end.width/2-bounds.left:bx+(fromX-ax)*k1/k0,toY=end?end.top+end.height/2-bounds.top:by+(fromY-ay)*k1/k0;
  const endScale=end?Math.max(.35,end.height/Math.max(1,c.height)):k1/k0;
  const at=(u,k,lift=0)=>tr(fromX+(toX-fromX)*u,fromY+(toY-fromY)*u-lift,k);
  // Exact same keyframe offsets, travel time and arc as the ice. The
  // circular number becomes the smaller text inside the final badge.
  numberFlight=animateOnce(record,counterFly,[
   {transform:at(0,1),opacity:0},{transform:at(0,1),opacity:1,offset:.12},
   {transform:at(.30,1+(endScale-1)*.30,rise),opacity:1,offset:.38},
   {transform:at(.82,1+(endScale-1)*.8,rise*.25),opacity:1,offset:.76},
   {transform:at(1,endScale),opacity:1,backgroundColor:'transparent',borderColor:'transparent'}
  ],{duration:flight,easing:'linear',fill:'both'},flightTiming);
 }
 const fadeSource=animateOnce(record,liftedTrap||source,[{opacity:1},{opacity:0,offset:.12},{opacity:0}],{duration:flight,easing:'linear',fill:'both'},flightTiming);
 if(liftedTrap)liftedTrap.dataset.freezePickup='true';
 try{
  await Promise.all([fadeSource,numberFlight,animateOnce(record,fly,[
   {transform:tr(ax,ay,k0),opacity:0},{transform:tr(ax,ay,k0),opacity:1,offset:.12},
   {transform:tr(ax+(bx-ax)*.28,ay+(by-ay)*.30-rise,k0+(k1-k0)*.3),opacity:1,offset:.38},
   {transform:tr(ax+(bx-ax)*.80,ay+(by-ay)*.82-rise*.25,k0+(k1-k0)*.8),opacity:1,offset:.76},
   {transform:tr(bx,by,k1),opacity:1}
  ],{duration:flight,easing:'linear',fill:'both'},flightTiming)]);
  if(generation!==record.generation){attached.remove();return}
  if(liftedTrap){
   // Remove the original map object before the avatar's status becomes
   // visible. Do not allow its number to reappear after the animation.
   liftedTrap.style.visibility='hidden';presentBoardItems(record,event.boardItems);
  }
  presentEffectState(record,event.effectState);
  const remain=Math.max(120,(event.motion?.startAtMs??serverNowMs())+duration-serverNowMs());
  const lateTiming=event.motion?{...event.motion,startAtMs:event.motion.startAtMs+lead+flight}:null;
  const durable=target.querySelector('.pawn-effect-badge[data-effect="'+cue.item+'"] .pawn-effect-icon');
  if(iconRect&&durable){
   attached.remove();
   if(liftedTrap){
    durable.closest('.pawn-effect-badge')?.classList.remove('pawn-effect-changed');
    // Keep the landed ice and new number visible through the small frost
    // accent instead of replacing the icon after the handoff.
    powerAccent(record,cue,target,Math.min(260,remain),lateTiming,durable,true);
   }else powerAccent(record,cue,target,Math.min(390,remain),lateTiming,durable);
  }else{
   attached.classList.replace('effect-attachment-anchor','effect-attachment');
   powerAccent(record,cue,target,Math.min(390,remain),lateTiming);
   const dashMove=cue.item==='dash'&&record.queue.find(e=>e.movement?.source==='Dash'&&e.movement?.playerId===cue.playerId);
   if(dashMove){
    // One-use Dash icon accompanies only this authoritative movement. It
    // is not a durable status and never survives a subsequent portal chain.
    record.dashAttachment?.node.remove();record.dashAttachment={id:cue.playerId,node:attached};
    attached.dataset.dashTravel='true';
    setTimeout(()=>{if(record.dashAttachment?.node===attached){record.dashAttachment=null;fadeRemove(attached)}},Math.max(100,((dashMove.motion?.startAtMs||serverNowMs())+(dashMove.motion?.durationMs||800))-serverNowMs()+150))
   }else if(cue.item==='gravity'){
    const gravityMove=record.queue.find(e=>e.movement?.source==='Gravity'&&e.movement?.playerId===cue.playerId);
    if(gravityMove){
     record.gravityAttachment?.node.remove();record.gravityAttachment={id:cue.playerId,node:attached};
     attached.dataset.gravityDirection=gravityMove.movement.to>gravityMove.movement.from?'up':'down';
     const finish=(gravityMove.motion?.startAtMs||serverNowMs())+(gravityMove.motion?.durationMs||800)+150;
     setTimeout(()=>{if(record.gravityAttachment?.node===attached){record.gravityAttachment=null;fadeRemove(attached)}},Math.max(100,finish-serverNowMs()));
    }else setTimeout(()=>fadeRemove(attached),Math.max(80,Math.min(remain,180)-110));
   }else setTimeout(()=>fadeRemove(attached),Math.max(80,Math.min(remain,durable?180:remain)-110));
  }
 }finally{if(liftedTrap){delete liftedTrap.dataset.freezePickup;if(generation!==record.generation)liftedTrap.style.removeProperty('visibility')}flightLayer.remove()}
}
// Placement uses the real authoritative trap from the same turn's next
// board snapshot, not a guessed location. The icon travels to a measured
// slot on the destination cell and materializes unarmed, never on the avatar.
async function placeTrapCue(record,event,notice,duration){
 const cue=event.effectCue;
 if(!cue||cue.origin!=='notice'||!['land-mine','freeze'].includes(cue.item)||gameMotionReduced()||document.hidden||!event.text.includes(' menggunakan '))return;
 const kind=cue.item==='land-mine'?'bomb':'freeze',field=kind==='bomb'?'bombs':'freezeTraps',cell=record.cells[cue.position];
 if(!cell)return;
 const snapshots=[event.boardItems,...record.queue.filter(x=>x.turn===event.turn).map(x=>x.boardItems)].filter(Boolean);
 const prior=record.presentedItems,trap=snapshots.map(x=>x[field]?.[cue.position]).find(t=>t&&!t.armed&&(!t.ownerId||t.ownerId===cue.playerId));
 if(!trap){powerAccent(record,cue,cell,duration,event.motion);return}
 const generation=record.generation,source=notice.querySelector('.motion-notice-icon');if(!source)return;
 const lead=Math.min(130,duration*.13),timing=event.motion?{...event.motion,startAtMs:event.motion.startAtMs+lead}:null;
 if(timing&&!await waitForSharedMotion(timing,record,generation))return;
 if(generation!==record.generation)return;
 // Reserve the actual authoritative tile node, hidden until its midair
 // handoff. The live node gives a more reliable size than a measuring clone,
 // especially when desktop glyph metrics and multiple grid slots coexist.
 const placement={...prior,[field]:{...prior[field],[cue.position]:trap}};
 presentBoardItems(record,placement);
 const landed=cell.querySelector('.board-item.'+kind),real=landed?.querySelector('.board-item-symbol'),badge=landed?.querySelector('.board-item-badge');
 if(!real)return;
 landed.style.visibility='hidden';if(badge)badge.style.visibility='hidden';
 const b=real.getBoundingClientRect(),a=source.getBoundingClientRect(),bounds=record.fx.getBoundingClientRect(),travelOpacity=Number.parseFloat(getComputedStyle(real).opacity)||.55;
 const fly=E('span','trap-placement-flight',kind==='bomb'?'💣':'🧊');fly.dataset.item=cue.item;fly.dataset.unarmed='true';fly.setAttribute('aria-hidden','true');const flightLayer=foregroundCueFlight(record,fly);
 const f=fly.getBoundingClientRect(),ax=a.left+a.width/2-bounds.left,ay=a.top+a.height/2-bounds.top,bx=b.left+b.width/2-bounds.left,by=b.top+b.height/2-bounds.top;
 const tr=(x,y,kx,ky)=>'translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) scale('+kx+','+ky+')',k0x=a.width/Math.max(1,f.width),k0y=a.height/Math.max(1,f.height),k1x=b.width/Math.max(1,f.width),k1y=b.height/Math.max(1,f.height),flight=Math.min(430,duration*.52);
 const arriveAt=Math.round(flight*.44),arriveFraction=arriveAt/flight,wx=ax+(bx-ax)*.46,wy=ay+(by-ay)*.46-3,started=performance.now();
 source.classList.add('cue-icon-launched');
 const handoff=async()=>{
  const handoffTiming=timing?{...timing,startAtMs:timing.startAtMs+arriveAt}:null;
  if(handoffTiming){if(!await waitForSharedMotion(handoffTiming,record,generation))return}
  else await new Promise(resolve=>setTimeout(resolve,arriveAt));
  if(generation!==record.generation)return;
  // Match the previous placement's intended full-size waypoint. The
  // server deadline can precede the browser's painted frame by 16 ms.
  const flightAnim=fly.getAnimations()[0];
  while(flightAnim&&Number(flightAnim.currentTime??0)<arriveAt&&generation===record.generation&&!document.hidden){
   await new Promise(resolve=>requestAnimationFrame(resolve));
   if(flightAnim.playState==='finished'||flightAnim.playState==='idle')break;
  }
  if(generation!==record.generation)return;
  // Sample the *actual composited* foreground position. A slow frame can
  // move the clone beyond the ideal halfway waypoint, so use its real
  // screen coordinate rather than restarting from a stale calculated point.
  const from=fly.getBoundingClientRect(),final=real.getBoundingClientRect(),dx=from.left+from.width/2-final.left-final.width/2,dy=from.top+from.height/2-final.top-final.height/2;
  const remaining=Math.max(0,flight-(timing?motionElapsed(timing):performance.now()-started));
  landed.style.removeProperty('visibility');landed.dataset.trapHandoff='true';
  try{
   if(remaining>0&&fly.getAnimations().length){
    const motion=animateOnce(record,real,[{transform:'translate3d('+dx+'px,'+dy+'px,0)',opacity:travelOpacity},{transform:'translate3d(0,0,0)',opacity:travelOpacity}],{duration:remaining,easing:'linear',fill:'both'},null);
    const startRect=real.getBoundingClientRect();
    landed.dataset.handoffCenterError=String(Math.hypot(from.left+from.width/2-startRect.left-startRect.width/2,from.top+from.height/2-startRect.top-startRect.height/2));
    landed.dataset.handoffSizeError=String(Math.max(Math.abs(from.width-startRect.width),Math.abs(from.height-startRect.height)));
    fly.style.visibility='hidden';
    // The tiny trap motif rides the real descending glyph and finishes at
    // its landing, rather than a second pulse growing behind the pawn.
    await Promise.all([motion,powerAccent(record,cue,real,Math.min(remaining,210),null)]);
   }else fly.style.visibility='hidden';
  }finally{delete landed.dataset.trapHandoff;if(badge)badge.style.removeProperty('visibility')}
 };
 try{
  await Promise.all([animateOnce(record,source,[{opacity:1},{opacity:0,offset:.12},{opacity:0}],{duration:flight},timing),
   animateOnce(record,fly,[{transform:tr(ax,ay,k0x,k0y),opacity:0},{transform:tr(ax,ay,k0x,k0y),opacity:travelOpacity,offset:.12},{transform:tr(wx,wy,k1x,k1y),opacity:travelOpacity,offset:arriveFraction},{transform:tr(bx,by,k1x,k1y),opacity:travelOpacity}],{duration:flight,easing:'linear',fill:'both'},timing),
   handoff()]);
  if(generation!==record.generation)return;
  // No second post-landing accent: the real trap is already at final size.
 }finally{landed.style.removeProperty('visibility');delete landed.dataset.trapHandoff;if(badge)badge.style.removeProperty('visibility');flightLayer.remove()}
}
// The underlying board and the authoritative status are never damaged by FX.
async function showProtectionImpact(record,event,duration){
 const cue=event.effectCue;if(cue?.origin!=='blocked'||gameMotionReduced()||document.hidden)return;
 const effectDuration=Math.min(360,duration);
 const elapsed=motionElapsed(event.motion);if(elapsed>=effectDuration)return;
 const target=cueTarget(record,cue.playerId);
 // A blocked action is presented only after the authoritative pawn has landed.
 if(!target||target.classList.contains('motion-moving')||record.visual.get(cue.playerId)!==cue.position)return;
 const phase=event.motion,animations=[];
 const impact=E('span','protection-impact');impact.dataset.item=cue.item;impact.setAttribute('aria-hidden','true');
 // Animate the actual small badge icon. When it is hidden in the +N group,
 // use a badge-sized fallback that still overlaps the avatar.
 const iconHost=target.querySelector('.pawn-effect-badge[data-effect="'+cue.item+'"] .pawn-effect-icon');
 if(iconHost){iconHost.classList.add('impact-icon-host');iconHost.append(impact)}else target.append(impact);
 const cleanup=()=>{impact.remove();iconHost?.classList.remove('impact-icon-host')};
 // All fragments use a bounded one-shot compositor animation and are removed.
 if(cue.item==='break-ladders'){
  const svg=svgEl('svg',{class:'shield-impact-art ladder-badge-impact',viewBox:'0 0 48 54','aria-hidden':'true'});
  const paths=['M14 3V24 M34 3V19 M14 8H34 M14 16H34','M14 30V51 M34 27V51 M14 36H34 M14 44H34'];
  paths.forEach((d,i)=>{const g=svgEl('g',{class:'ladder-badge-piece'});g.append(svgEl('path',{d,fill:'none',stroke:'#58331c','stroke-width':7,'stroke-linecap':'round'}),svgEl('path',{d,fill:'none',stroke:'#edbd79','stroke-width':4,'stroke-linecap':'round'}));svg.append(g);
   const dx=i?4:-4,dy=i?5:-4,rot=i?10:-10;
   animations.push(animateOnce(record,g,[{opacity:0,transform:'scale(.8)'},{opacity:1,transform:'scale(1)',offset:.18},{opacity:1,transform:'scale(1)',offset:.4},{opacity:.9,transform:'translate('+dx+'px,'+dy+'px) rotate('+rot+'deg)',offset:.65},{opacity:0,transform:'translate('+dx*1.6+'px,'+dy*1.6+'px) rotate('+rot*1.5+'deg)'}],{duration:effectDuration,easing:'linear'},phase))
  });
  const crack=svgEl('path',{d:'M9 23 L20 26 L16 20 L29 28 L26 22 L39 25',stroke:'#fff1aa','stroke-width':2.5,fill:'none','stroke-linecap':'round'});svg.append(crack);impact.append(svg);
  animations.push(animateOnce(record,crack,[{opacity:0},{opacity:0,offset:.14},{opacity:1,offset:.29},{opacity:0,offset:.66},{opacity:0}],{duration:effectDuration,easing:'linear'},phase));
  try{await Promise.all(animations)}finally{cleanup()}
  return;
 }
 const svg=svgEl('svg',{class:'shield-impact-art',viewBox:'0 0 48 54','aria-hidden':'true'});
 const shapes=['M24 3 L43 10 L40 26 L24 23 Z','M24 3 L5 10 L8 31 L24 23 Z','M24 23 L40 26 Q36 43 24 51 Z','M8 31 L24 23 L24 51 Q12 45 8 31 Z'];
 const vectors=[[5,-3,10],[-5,-3,-10],[4,4,12],[-4,4,-12]];
 const tint=cue.item==='shield-trap'?(event.text.includes('Freeze')?'#82d8ff':'#ffc96c'):'#8cf4dd';
 shapes.forEach((d,i)=>{const part=svgEl('path',{d,fill:tint,'fill-opacity':.68,stroke:'#fffce1','stroke-width':1.5,'stroke-linejoin':'round',class:'shield-impact-shard'});svg.append(part);
  const [dx,dy,rot]=vectors[i];animations.push(animateOnce(record,part,[{opacity:0,transform:'scale(.8)'},{opacity:1,transform:'scale(1)',offset:.18},{opacity:1,transform:'scale(1.08)',offset:.38},{opacity:.85,transform:'translate('+dx+'px,'+dy+'px) rotate('+rot+'deg)',offset:.63},{opacity:0,transform:'translate('+dx*1.7+'px,'+dy*1.7+'px) rotate('+rot*1.6+'deg)'}],{duration:effectDuration,easing:'linear'},phase));
 });
 const crack=svgEl('path',{d:'M24 3 L21 17 L26 23 L18 31 L24 51 M5 10 L24 23 L43 10 M8 31 L24 23 L40 26',fill:'none',stroke:'#fff','stroke-width':2.4,'stroke-linecap':'round'});svg.append(crack);
 animations.push(animateOnce(record,crack,[{opacity:0},{opacity:0,offset:.15},{opacity:1,offset:.28},{opacity:1,offset:.4},{opacity:0,offset:.7},{opacity:0}],{duration:effectDuration,easing:'linear'},phase));
 impact.append(svg);
 try{await Promise.all(animations)}finally{cleanup()}
}
async function showSharedNotice(record,event,overrideDuration=null){
 const duration=overrideDuration??(event.motion?.durationMs||1250),generation=record.generation;
 if(event.motion&&motionElapsed(event.motion)>=duration)return;
 const notice=paintMapNotice(record,event);
 const list=[animateOnce(record,notice,[{opacity:0,transform:'translateY(4px) scale(.96)'},{opacity:1,transform:'translateY(0) scale(1)',offset:.13},{opacity:1,transform:'translateY(0) scale(1)',offset:.87},{opacity:0,transform:'translateY(-3px) scale(1)'}],{duration,easing:'linear'},event.motion)];
 list.push(transferEffectCue(record,event,notice,duration),showProtectionImpact(record,event,duration),placeTrapCue(record,event,notice,duration));
 if(event.effectCue?.origin==='finish'){
  // Only the finishing pawn bounces, after arrival. Leave its board geometry
  // and other tokens untouched so clustered winners do not jump.
  const pawn=cueTarget(record,event.playerId)?.querySelector('.token');
  if(pawn)list.push(animateOnce(record,pawn,[{transform:'translateY(0)'},{transform:'translateY(-6px) scale(1.08)',offset:.36},{transform:'translateY(0) scale(.96)',offset:.66},{transform:'none'}],{duration:Math.min(520,duration),easing:'ease-out'},event.motion));
 }
 try{await Promise.all(list)}finally{if(generation===record.generation)notice.classList.add('hidden')}
}
function paintLiveEvents(record,items){
 record.liveTexts=items.filter((text,i)=>i===0||text!==items[i-1]).slice(-2);const el=$('latest-log');if(!el)return;
 const key=JSON.stringify(record.liveTexts);if(el.dataset.liveKey===key)return;el.dataset.liveKey=key;
 el.replaceChildren(...record.liveTexts.map((text,i)=>historyEvent(text,true,i===record.liveTexts.length-1)));
}
function publishMotionEvent(record,event){
 if(!event.text||event.effectCue?.origin==='roll-check'||event.text==='Jebakan aktif saat kontak')return;
 let text=event.text;
 const walk=event.type==='dice'?record.queue.find(e=>e.type==='move'&&e.movement.source==='dice'):event.type==='move'&&event.movement.source==='dice'?event:null;
 if(walk){
   const m=walk.movement,ix=event===walk?-1:record.queue.indexOf(walk);
   const hit=record.queue.slice(ix+1).find(e=>e.type==='move'||e.effectCue?.origin==='blocked');
   const portal=hit?.movement?.playerId===m.playerId&&hit.movement.from===m.to&&['Ular','Tangga'].includes(hit.movement.source)?hit.movement.source:
     hit?.effectCue?.playerId===m.playerId&&hit.effectCue.position===m.to&&hit.effectCue.origin==='blocked'?({shield:'Ular','break-ladders':'Tangga'}[hit.effectCue.item]):null;
   if(portal){
    const contact=profileText(record.players.find(p=>p.id===m.playerId))+' '+(portal==='Ular'?'kena ular':'kena tangga')+' di petak '+m.to;
    // The dice line already announced this contact. Do not add a duplicate
    // while the pawn walks; the subsequent portal/block owns the next row.
    if(event.type==='move'&&record.liveTexts?.at(-1)?.startsWith(contact+' · roll '))return;
    text=contact+(event.type==='dice'?' · roll '+event.value:'');
   }
 }
 if(event.type==='move'&&['Ular','Tangga'].includes(event.movement.source)){
   const m=event.movement;text=profileText(record.players.find(p=>p.id===m.playerId))+': '+(m.source==='Ular'?'Ular, turun ke ':'Tangga, naik ke ')+'petak '+m.to+' (dari '+m.from+')';
 }
 if(record.liveTexts?.at(-1)!==text)paintLiveEvents(record,[...(record.liveTexts||[]),text]);
}
// Sample a clockwise rounded rectangle by arc length. Flames are built on
// its outward normal, so a corner is the same continuous path as a flat edge.
let ffRimGeometry='',ffRimObserver=null;
const ffSvgNS='http://www.w3.org/2000/svg';
function layoutFriendlyFireRing(){
 const svg=$('ff-fire-ring'),board=$('game-board');
 if(!svg||!board||!svg.closest('.board-shell')?.classList.contains('ff-active'))return;
 const b=board.getBoundingClientRect(),s=svg.getBoundingClientRect();
 if(!b.width||!s.width)return;
 const pad=6.5,radius=parseFloat(getComputedStyle(board).borderTopLeftRadius)||10;
 const l=b.left-s.left-pad,t=b.top-s.top-pad,r=b.right-s.left+pad,bt=b.bottom-s.top+pad,rad=radius+pad;
 const key=[s.width,s.height,l,t,r,bt,rad].map(n=>n.toFixed(2)).join(',');
 if(key===ffRimGeometry)return;ffRimGeometry=key;
 svg.setAttribute('viewBox','0 0 '+s.width+' '+s.height);
 const n=v=>Number(v.toFixed(2)),pair=p=>n(p.x)+' '+n(p.y);
 const base=svg.querySelector('.ff-rim-base');
 base.setAttribute('d',`M ${n(l+rad)} ${n(t)} H ${n(r-rad)} A ${rad} ${rad} 0 0 1 ${r} ${t+rad} V ${bt-rad} A ${rad} ${rad} 0 0 1 ${r-rad} ${bt} H ${l+rad} A ${rad} ${rad} 0 0 1 ${l} ${bt-rad} V ${t+rad} A ${rad} ${rad} 0 0 1 ${l+rad} ${t} Z`);
 const segments=[],line=(x,y,dx,dy,nx,ny,len)=>segments.push({len,at:d=>({x:x+dx*d,y:y+dy*d,nx,ny,tx:dx,ty:dy})});
 const arc=(x,y,a)=>segments.push({len:rad*Math.PI/2,at:d=>{const th=a+d/rad,c=Math.cos(th),sn=Math.sin(th);return{x:x+rad*c,y:y+rad*sn,nx:c,ny:sn,tx:-sn,ty:c}}});
 line(l+rad,t,1,0,0,-1,r-l-2*rad);arc(r-rad,t+rad,-Math.PI/2);
 line(r,t+rad,0,1,1,0,bt-t-2*rad);arc(r-rad,bt-rad,0);
 line(r-rad,bt,-1,0,0,1,r-l-2*rad);arc(l+rad,bt-rad,Math.PI/2);
 line(l,bt-rad,0,-1,-1,0,bt-t-2*rad);arc(l+rad,t+rad,Math.PI);
 const total=segments.reduce((sum,q)=>sum+q.len,0);
 function at(distance){let d=((distance%total)+total)%total;for(const q of segments){if(d<=q.len)return q.at(d);d-=q.len}return segments[0].at(0)}
 const offset=(p,h,slide=0)=>({x:p.x+p.nx*h+p.tx*slide,y:p.y+p.ny*h+p.ty*slide});
 const count=Math.round(total/15),step=total/count;
 const values=Array.from({length:4},()=>({outer:['',''],inner:['','']}));
 function tongue(start,end,height,lean){
  const a=at(start),b=at(end),m=at((start+end)/2),u=at(start+(end-start)*.29),v=at(start+(end-start)*.68);
  const tip=offset(v,height,lean);
  // The lower body bulges, then curves into a narrow tilted tip. Different
  // phase heights and curves give the flame a lively hand-drawn silhouette.
  return 'M '+pair(a)+' C '+pair(offset(a,height*.38,-.5))+' '+pair(offset(u,height*.6,1))+' '+pair(offset(u,height*.44))+
   ' C '+pair(offset(u,height*.84,-.7))+' '+pair(offset(v,height*.53,-lean))+' '+pair(tip)+
   ' C '+pair(offset(v,height*.55,lean+1.2))+' '+pair(offset(b,height*.74,1))+' '+pair(b)+' Q '+pair(m)+' '+pair(a)+' Z ';

 }
 for(let i=0;i<count;i++){
  const start=i*step,end=(i+1)*step,g=values[i%4],h=5.3+(i*17%13)*.40,lean=((i*7%9)-4)*.59;
  for(let phase=0;phase<2;phase++){
   const height=phase?h*.67:h,drift=phase?-lean:lean;
   g.outer[phase]+=tongue(start,end,height,drift);
   g.inner[phase]+=tongue(start+step*.21,end-step*.12,height*.55,drift*.72);
  }
 }
 const flame=svg.querySelector('.ff-rim-flames');flame.replaceChildren();
 for(const [i,g] of values.entries())for(const layer of ['outer','inner']){
  const path=document.createElementNS(ffSvgNS,'path');path.classList.add('ff-rim-'+layer);path.setAttribute('d',g[layer][0]);path.dataset.alt=g[layer][1];path.dataset.phase=String(i);flame.append(path);
 }
 syncFriendlyFireFlames();
}
function syncFriendlyFireFlames(){
 const svg=$('ff-fire-ring');if(!svg)return;
 const active=svg.closest('.board-shell')?.classList.contains('ff-active'),full=active&&!gameMotionReduced();
 for(const path of svg.querySelectorAll('.ff-rim-flames path')){
  if(!full){path.getAnimations().forEach(a=>a.cancel());continue}
  if(path.getAnimations().length)continue;
  const phase=Number(path.dataset.phase),a=path.getAttribute('d'),b=path.dataset.alt;
  const frames=CSS.supports('d','path("M 0 0 L 1 1")')?[{d:`path("${a}")`,opacity:1},{d:`path("${b}")`,opacity:.86},{d:`path("${a}")`,opacity:1}]:[{opacity:1},{opacity:.73},{opacity:1}];
  path.animate(frames,{duration:780+phase*90,delay:-phase*210,iterations:Infinity,easing:'ease-in-out'});
 }
}
function renderFriendlyFire(global){
 const banner=$('ff');if(!banner)return;const value=Number(global)||0,previous=Number(banner.dataset.rolls)||0;
 banner.closest('.board-shell')?.classList.toggle('ff-active',value>0);
 if(!ffRimObserver&&typeof ResizeObserver==='function'){ffRimObserver=new ResizeObserver(layoutFriendlyFireRing);ffRimObserver.observe($('game-board'))}
 if(value>0)layoutFriendlyFireRing();syncFriendlyFireFlames();
 if(banner.dataset.rolls===String(value))return;
 banner.dataset.rolls=String(value);banner.getAnimations().forEach(a=>a.cancel());
 let counter=banner.querySelector('.ff-count');if(!counter){counter=E('span','ff-count');counter.style.display='inline-block';counter.style.fontVariantNumeric='tabular-nums';banner.replaceChildren(document.createTextNode('🔥 Friendly Fire'),E('span','ff-active-word',' aktif'),document.createTextNode(' · '),counter,document.createTextNode(' roll tersisa'))}
 counter.getAnimations().forEach(a=>a.cancel());counter.textContent=String(value);
 const motion=!gameMotionReduced()&&!document.hidden;
 if(value>0){banner.classList.remove('hidden');if(motion&&previous===0)banner.animate([{opacity:0,filter:'brightness(1.4)'},{opacity:1,filter:'none'}],{duration:220,easing:'ease-out'});
  else if(motion&&value<previous)counter.animate([{transform:'translateY(-3px)',opacity:.35},{transform:'none',opacity:1}],{duration:190,easing:'ease-out'});
 }else if(previous>0&&motion){const fade=banner.animate([{opacity:1},{opacity:0}],{duration:220,easing:'ease-out',fill:'forwards'});fade.finished.then(()=>{if(banner.dataset.rolls==='0')banner.classList.add('hidden');fade.cancel()}).catch(()=>{});}
 else banner.classList.add('hidden');
}
function presentEffectState(record,visual){
 if(!visual)return;
 record.presentedEffects=visual;if(record.layer.parentElement?.id==='game-board')renderFriendlyFire(visual.friendlyFire||0);
 const byId=new Map(visual.players.map(p=>[p.id,p]));
 for(const [id,t] of record.tokens){const p=byId.get(id);if(p){syncPawnPresentedFlags(t.el,{...record.players.find(x=>x.id===id),...p});updatePawnEffects(t.el.querySelector('.pawn-effects'),p,visual.friendlyFire||0)}}
 syncStartTokens(record);
 if(record.layer.parentElement?.id==='game-board'&&session&&state)renderPlayerPanels(record);
}
function presentBoardItems(record,items){
 if(!items)return;const key=JSON.stringify([items.boxes,items.bombs,items.freezeTraps]);
 if(record.itemKey===key)return;record.itemKey=key;record.presentedItems=items;renderBoardItems(record.cells,items,true);
}
function armDeparture(record,event){
 // Show only the trap at the owner's departure tile, not future chain results.
 const old=record.presentedItems;if(!old||!event.from)return;let changed=false;const next={...old,bombs:{...old.bombs},freezeTraps:{...old.freezeTraps}};
 for(const key of ['bombs','freezeTraps']){const t=next[key][event.from];if(t&&(!t.armed||t.ownerSafe)&&t.ownerId===event.playerId){next[key][event.from]={...t,armed:true,ownerSafe:false};changed=true}}
 if(changed)presentBoardItems(record,next);
}
async function runMotion(record){
 if(record.running||!record.queue.length)return;record.running=true;record.presentedEffects=presentedPower?.game||state;record.layer.parentElement?.setAttribute('data-motion-running','true');const generation=record.generation;
 try{
  refreshMotionControls();
  while(record.queue.length&&generation===record.generation){
   if(document.hidden||gameMotionReduced()||!record.layer.isConnected){record.queue.length=0;break}
   const event=record.queue.shift(),speed=event.motion?1:record.queue.length>8?.55:record.queue.length>4?.80:1;
   if(!await waitForSharedMotion(event.motion,record,generation))break;
   const previousRailActor=record.railTurnId;
   if(event.turn&&event.currentId){record.displayTurn={turn:event.turn,id:event.currentId};record.railTurnId=event.currentId;refreshMotionControls()}
   publishMotionEvent(record,event);
   if(event.type==='log'&&event.motion&&event.text?.startsWith('Giliran ')&&state?.settings?.hardcore){
    record.railTiming=event.motion;record.railRotation=previousRailActor;record.railLeadMs=0;
    syncStartTokens(record,true);record.railTiming=null;record.railRotation=null;record.railLeadMs=null;
    const remaining=event.motion.startAtMs+event.motion.durationMs-serverNowMs();
    if(remaining>0&&generation===record.generation)await new Promise(resolve=>setTimeout(resolve,remaining));
    presentBoardItems(record,event.boardItems);presentEffectState(record,event.effectState);continue;
   }
   if(event.type==='dice'){await applyDiceFace(event.value,true,record,event);presentBoardItems(record,event.boardItems);presentEffectState(record,event.effectState);continue}
   if(event.effectCue?.origin==='roll-check'){
    presentBoardItems(record,event.boardItems);presentEffectState(record,event.effectState);
    const duration=event.motion?.durationMs||260;const target=cueTarget(record,event.effectCue.playerId);
    if(target&&!gameMotionReduced()&&!document.hidden)await pulseExistingBadge(record,event.effectCue,target,duration,event.motion);
    continue;
   }
   if(event.type==='fx'){
    const following=record.queue[0];
    if(event.minePosition&&following?.movement?.source==='Land Mine'){
     // The mine is a contact detonation, not an attached status. Flash at
     // the tile and fade the consumed icon now; rebound on the shared clock.
     const tile=Number(event.minePosition);following.movement={...following.movement,mineBurstShown:true};
     showMineBurst(record,{from:tile},event.motion,560);
     presentBoardItems(record,event.boardItems);presentEffectState(record,event.effectState);
     const total=Math.min(1250,(event.motion?.durationMs??0)+(following.motion?.durationMs||820));
     showSharedNotice(record,event,total).catch(()=>{});
    }else if((event.effectCue?.origin==='collision'||event.text?.startsWith('Friendly Fire aktif pada'))&&following?.movement?.source==='Friendly Fire'){
     const target=cueTarget(record,following.movement.playerId);
     if(target&&!gameMotionReduced()&&!document.hidden){
      const fire=E('span','friendly-fire-contact','🔥');fire.setAttribute('aria-hidden','true');target.append(fire);
      animateOnce(record,fire,[{opacity:.1,transform:'translate(-50%,-50%) scale(.55)'},{opacity:1,transform:'translate(-50%,-50%) scale(1)',offset:.18},{opacity:.85,transform:'translate(-50%,-50%) scale(.9)',offset:.44},{opacity:0,transform:'translate(-50%,-64%) scale(.65)'}],{duration:Math.min(460,following.motion?.durationMs||740),easing:'ease-out'},following.motion).finally(()=>fire.remove());
     }
     showSharedNotice(record,event,Math.min(850,following.motion?.durationMs||740)).catch(()=>{});
     presentEffectState(record,event.effectState);
    }else {await showSharedNotice(record,event);presentBoardItems(record,event.boardItems);presentEffectState(record,event.effectState)}
    continue;
   }
   if(event.type==='move'){
    if(event.beforeItems)presentBoardItems(record,event.beforeItems);
    const next=record.queue[0];
    if(event.movement.source==='Swap'&&next?.type==='move'&&next.movement.source==='Swap'&&event.movement.from===next.movement.to&&event.movement.to===next.movement.from&&event.movement.playerId!==next.movement.playerId){record.queue.shift();publishMotionEvent(record,next);await Promise.all([moveToken(record,event.movement,speed,generation,event.motion),moveToken(record,next.movement,speed,generation,next.motion)]);presentBoardItems(record,next.boardItems||event.boardItems);presentEffectState(record,next.effectState||event.effectState)}
    else {await moveToken(record,event.movement,speed,generation,event.motion);presentBoardItems(record,event.boardItems);presentEffectState(record,event.effectState)}
    const settle=event.motion?Math.max(0,event.motion.startAtMs+event.motion.durationMs+(event.motion.settleMs??340)-serverNowMs()):340;
    if(settle>0&&generation===record.generation)await new Promise(resolve=>setTimeout(resolve,settle));
   }else {presentBoardItems(record,event.boardItems);presentEffectState(record,event.effectState)}
  }
 }catch(e){console.warn('Motion queue recovered',e);record.queue.length=0;renderDie(state?.dice??null)}finally{if(generation===record.generation){record.running=false;record.presentedEffects=null;record.layer.parentElement?.removeAttribute('data-motion-running');snapMotion(record);if(state?.matchId===record.matchId){presentBoardItems(record,state);presentEffectState(record,state);record.presentedEffects=null;paintLiveEvents(record,state.log||[]);if(presentedPower?.deferred)renderRoom()}refreshMotionControls();updateTimer()}}
}
function receiveMotion(record,game){
 record.tempoFactor=TEMPO_FACTOR[game.settings.tempo]||TEMPO_FACTOR.relaxed;record.tempo=game.settings.tempo||'relaxed';
 const frames=game.recentFrames||[],lastFrame=frames.at(-1),latestDice=[...frames].reverse().find(f=>f.dice!=null)?.dice??game.dice??null;
 if(game.matchId!==record.matchId||game.phase==='lobby'){
  cancelMotion(record,false);record.matchId=game.matchId;record.lastSeq=lastFrame?.seq||0;record.lastRoll=game.rollNumber;snapMotion(record);applyDiceFace(game.phase==='lobby'?null:latestDice);paintLiveEvents(record,game.log||[]);presentBoardItems(record,game);return;
 }
 if(gameMotionReduced()||document.hidden||selectedTab!=='play'||(frames.length===48&&record.lastSeq<frames[0].seq-1)){
  const fresh=frames.filter(f=>f.seq>record.lastSeq&&!f.movement).map(f=>noticeEvent(record,f)).filter(Boolean);
  if(record.running||record.queue.length||document.hidden||selectedTab!=='play')cancelMotion(record,false);
  record.lastSeq=lastFrame?.seq||record.lastSeq;record.lastRoll=game.rollNumber;snapMotion(record);applyDiceFace(latestDice);paintLiveEvents(record,game.log||[]);presentBoardItems(record,game);
  if(fresh.length&&!document.hidden&&selectedTab==='play')showStaticNotice(record,[...fresh].reverse().find(event=>event.itemUse)||fresh.at(-1));return;
 }
 for(const f of frames){if(f.seq<=record.lastSeq)continue;record.lastSeq=f.seq;
  const common={text:f.text,turn:f.turn,currentId:f.currentId,motion:f.motion,boardItems:f.boardItems,effectState:f.effectState,effectCue:f.effectCue};
  if(f.rollNumber>record.lastRoll&&f.dice!=null){record.lastRoll=f.rollNumber;record.queue.push({...common,type:'dice',value:f.dice,rollNumber:f.rollNumber});continue}
  if(f.movement)record.queue.push({...common,type:'move',movement:f.movement});
  else {const event=noticeEvent(record,f);record.queue.push({...common,...(event||{type:'log'})});}
 }
 if(record.queue.length>MOTION.maxQueue){cancelMotion(record,false);record.lastRoll=game.rollNumber;snapMotion(record);applyDiceFace(latestDice);paintLiveEvents(record,game.log||[]);presentBoardItems(record,game);return}
 if(record.queue.length)runMotion(record);else if(!record.running){snapMotion(record);paintLiveEvents(record,game.log||[]);presentBoardItems(record,game)}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){const record=boardCache.get($('game-board'));if(record)cancelMotion(record,true)}else{ensureLive();poll(true);updateTimer()}});
function boardItem(kind,icon,label,t=null){
 const el=E('span','board-item '+kind),symbol=E('span','board-item-symbol',icon);
 el.title=label;el.append(symbol);
 if(t){
  el.dataset.armed=String(!!t.armed);
  el.dataset.owner=t.ownerId||'';el.dataset.ownerSafe=String(t.ownerSafe??!t.armed);
  el.classList.toggle('unarmed',!t.armed);
  el.title+=t.armed?' · aktif (armed)':' · menunggu dadu berhenti atau kontak lawan';if(t.ownerSafe??!t.armed)el.title+=' · pemilik masih aman';
  if(t.remainingHits>0){
   const count=E('span','board-item-badge'),value=E('b','trap-hit-count',String(t.remainingHits));

   count.append(value);el.title+=' · '+t.remainingHits+' hit tersisa';
   el.setAttribute('aria-label',el.title);count.setAttribute('aria-label',t.remainingHits+' hit tersisa');el.append(count);
  }
 }
 return el;
}
function renderBoardItems(cells,game,animate=false){
 const gifts=new Set(game?.boxes||[]),bombs=game?.bombs||{},freezes=game?.freezeTraps||{};
 for(const [position,cell] of Object.entries(cells)){
  const entries=[];
  if(gifts.has(Number(position)))entries.push(['gift','🎁','Mystery Box',null]);
  if(bombs[position]?.remainingHits>0)entries.push(['bomb','💣','Land Mine',bombs[position]]);
  if(freezes[position]?.remainingHits>0)entries.push(['freeze','🧊','Freeze Trap',freezes[position]]);
  const key=JSON.stringify(entries);if(cell.dataset.itemKey===key)continue;
  const old=new Map([...cell.children].map(el=>[el.dataset.kind||['gift','bomb','freeze'].find(k=>el.classList.contains(k)),el]));
  const incoming=new Set(entries.map(x=>x[0]));
  for(const [kind,node] of old)if(!incoming.has(kind)){if(animate)fadeRemove(node);else node.remove()}
  for(const [kind,icon,label,trap] of entries){const fresh=boardItem(kind,icon,label,trap);let node=old.get(kind);
   if(!node){fresh.dataset.kind=kind;cell.append(fresh);if(animate&&kind==='gift'&&!gameMotionReduced()&&!document.hidden){fresh.classList.add('gift-spawning');setTimeout(()=>fresh.classList.remove('gift-spawning'),410)}continue}
   node.classList.remove('visual-fading','cue-collected');node.style.removeProperty('visibility');node.removeAttribute('aria-hidden');node.dataset.kind=kind;node.title=fresh.title;
   if(trap){node.dataset.owner=fresh.dataset.owner;node.dataset.ownerSafe=fresh.dataset.ownerSafe;node.dataset.armed=fresh.dataset.armed;node.classList.toggle('unarmed',!trap.armed);node.setAttribute('aria-label',fresh.getAttribute('aria-label'));const badge=node.querySelector('.board-item-badge'),newBadge=fresh.querySelector('.board-item-badge');if(badge&&newBadge){badge.replaceChildren(...newBadge.childNodes);badge.setAttribute('aria-label',newBadge.getAttribute('aria-label'))}else if(newBadge)node.append(newBadge);}
  }
  cell.dataset.itemKey=key;cell.dataset.count=String(entries.length);
 }
}
function board(container,map,players=[],game=null){
 const theme=themeFor(map),palette=map.palette||['#dbeafe','#bfdbfe','#2563eb'];let record=boardCache.get(container);
 const key=JSON.stringify([map.id,map.palette,map.snakes,map.ladders]);if(!record||record.key!==key){
  if(record?.layer){cancelMotion(record,false);record.observer?.disconnect()}
  container.dataset.theme=theme.type;container.style.setProperty('--frame-dark',theme.frame[0]);container.style.setProperty('--frame-light',theme.frame[1]);container.style.setProperty('--frame-deep',theme.frame[2]);container.replaceChildren();
  const cells={},textures=Array.from({length:6},(_,i)=>texture(theme,i,palette));
  for(let y=9;y>=0;y--)for(let x=0;x<10;x++){const n=y*10+(y%2?10-x:x+1),alt=(x+y)%2,variant=alt+2*((x*7+y*3)%3);const c=E('div','cell'+(alt?' alt':'')+(n===100?' finish':''));c.dataset.pos=n;c.style.setProperty('--tile-art',textures[variant]);c.style.setProperty('--cell-text',['lava','neon','jungle'].includes(theme.type)?'#fff9e8':colorLum(palette[alt])>140?'#173044':'#f7fafc');c.append(E('span','num',n===100?'🏁 100':String(n)));const layer=E('div','cell-dynamic');c.append(layer);container.append(c);cells[n]=layer}
  const svg=svgEl('svg',{viewBox:'0 0 1000 1000',class:'portal-svg','aria-hidden':'true'}),defs=svgEl('defs',{}),prefix='rung'+(++boardSerial)+'-';svg.append(defs);
  let k=0;const snakePaths=new Map();for(const [a,b] of Object.entries(map.ladders))ladderArtwork(svg,cellPos(+a),cellPos(+b),theme.ladder,k++);k=0;for(const [a,b] of Object.entries(map.snakes)){snakePaths.set(a+'>'+b,snakeArtwork(svg,defs,cellPos(+a),cellPos(+b),theme.snakes[k%theme.snakes.length],k,prefix));k++}
  container.append(svg);record={key,cells,snakePaths};boardCache.set(container,record);
 }
 const cells=record.cells;
 if(game && container.id==='game-board'){
  if(!record.layer)createMotionLayer(container,record);
  const icons=presentedPower?.matchId===game.matchId?presentedPower.game:game;if(!record.presentedItems||record.matchId!==game.matchId){record.presentedItems=icons;record.itemKey=JSON.stringify([icons.boxes,icons.bombs,icons.freezeTraps]);renderBoardItems(cells,icons)}
  ensureMotionTokens(record,players,record.running&&record.presentedEffects?record.presentedEffects:icons);receiveMotion(record,game);return;
 }
 renderBoardItems(cells,game);
 // Replay uses the same named pawn layout without animating historic frames.
 if(players.length||record.layer){if(!record.layer)createMotionLayer(container,record);ensureMotionTokens(record,players);snapMotion(record)}
}
function profileText(p){return p?.profile?.nickname||'Player'}
function roomMember(p){return !!p&&!p.forfeited&&!p.departed}
function winBadge(p){const wins=p.wins||0;if(wins<1)return document.createDocumentFragment();const badge=E('span','win-badge','🏆 '+wins+'×');badge.setAttribute('aria-label',wins+' kemenangan dalam sesi ini');return badge}
function effectList(p,global=0){return activeEffects(p,global).map(e=>{const badge=E('span','effect',names[e.id][0]+' '+e.count);badge.dataset.pending=String(!!e.pending);badge.title=effectDescription(e);badge.setAttribute('aria-label',badge.title);return badge})}
function hideMemberNotice(){clearTimeout(memberNoticeTimer);$('member-notice').classList.add('hidden')}
function announceMembership(previous,next){
 if(!previous||!session||previous.code!==next.code)return;
 const before=previous.players.filter(roomMember),after=next.players.filter(roomMember);
 const left=before.filter(p=>p.id!==session.playerId&&!after.some(q=>q.id===p.id)),joined=after.filter(p=>p.id!==session.playerId&&!before.some(q=>q.id===p.id));
 if(!left.length&&!joined.length)return;
 const summary=ps=>ps.slice(0,2).map(p=>p.profile.nickname).join(', ')+(ps.length>2?' +'+(ps.length-2):'');
 const parts=[];if(left.length)parts.push(summary(left)+' keluar room');if(joined.length)parts.push(summary(joined)+' bergabung');
 const notice=$('member-notice');clearTimeout(memberNoticeTimer);
 $('member-notice-icon').textContent=left.length?'🚪':'+';$('member-notice-text').textContent=parts.join(' · ');
 notice.dataset.event=left.length?'out':'join';notice.classList.remove('hidden');
 if(!reducedMotion())notice.animate([{opacity:0,transform:'translate(-50%,-5px)'},{opacity:1,transform:'translate(-50%,0)'}],{duration:165,easing:'ease-out'});
 memberNoticeTimer=setTimeout(hideMemberNotice,3200);
}
function applyState(newState){if(!newState)return;if(session&&newState.code!==session.code)return;if(state&&newState.version<state.version)return;const previous=state,changed=!state||state.version!==newState.version||state.matchId!==newState.matchId;state=newState;if(changed){renderRoom();announceMembership(previous,newState)}}
function sessionStart(data){const assigned=data.state.players.find(p=>p.id===data.playerId)?.profile,adjusted=assigned?.color!==profile.color,renamed=assigned&&assigned.nickname!==profile.nickname;if(inviteCode===data.code)clearInviteLink();session={code:data.code,token:data.token,playerId:data.playerId};writeLocal('rung-session',session);state=null;lastChat=-1;applyState(data.state);setTab('play');startLive();toast('Room '+data.code+' siap'+(renamed?' · Nama di room: '+assigned.nickname:'')+(adjusted?' · Warna pion otomatis disesuaikan':''))}
function resetSession(){cappedRewardKey=null;presentedPower=null;clearPendingChat(pendingChat);pendingChat=null;pendingAction=null;busy=false;cancelRewardReceiptTransition();stopLive();closeDiceSettings();const r=boardCache.get($('game-board'));if(r?.layer){cancelMotion(r,false);r.matchId=null}session=null;state=null;hideRewardFeedback();hideMemberNotice();$('leave-dialog').close();$('result-dialog').close();resultShown=null;$('item-dialog').close();inventoryDetail=null;clearAttachment();$('media-dialog').close();$('media-large').removeAttribute('src');writeLocal('rung-session',null);$('reward-dialog').close();lastChat=-1;for(const url of mediaUrls.values())URL.revokeObjectURL(url);mediaUrls.clear();$('chat-feed').replaceChildren();setTab('play');if(inviteCode)checkInvite()}
async function createRoom(){if(entryBusy||$('create').disabled)return;entryBusy=true;$('join').disabled=true;const clear=markButtonBusy($('create'),'Membuat…');try{updateProfile();const m=selectedMap();sessionStart(await api('/api/rooms','POST',{profile:getProfile(),settings:settings(),mapId:m.id,customMap:customMaps.find(x=>x.id===m.id)||null}));}catch(e){toast(e.message,true)}finally{clear();entryBusy=false;$('join').disabled=false}}
async function joinRoom(fromInvite=false){
 const button=$(fromInvite?'invite-join':'join');if(entryBusy||session||button.disabled)return;
 entryBusy=true;$('create').disabled=true;const clear=markButtonBusy(button,'Masuk…');updateInviteControls();
 $('invite-error').classList.add('hidden');
 try{updateProfile();const code=fromInvite?inviteCode:$('join-code').value.trim().toUpperCase();
  if(!/^[0-9A-F]{6}$/.test(code||''))throw new Error('Kode room harus 6 karakter');
  if(!profile.nickname)throw new Error('Isi nickname terlebih dahulu');
  sessionStart(await api('/api/join/'+code,'POST',{profile:getProfile()}));
 }catch(e){if(fromInvite){await checkInvite();if(['lobby','playing'].includes(inviteStatus)){$('invite-error').textContent=e.message;$('invite-error').classList.remove('hidden')}}else toast(e.message,true)}
 finally{clear();entryBusy=false;$('create').disabled=false;updateInviteControls()}
}
// One private state stream per tab. REST remains the sole mutation path.
// Tickets are short-lived, one-use, never placed in the URL or localStorage.
const realtime={socket:null,connecting:false,ready:false,retry:null,ping:null,deadline:null,generation:0,failures:0,lastPacket:0,seq:0,pendingPing:null,queued:null,lastRtt:0};
function liveStatus(mode){
 const el=$('server-status');el.dataset.transport=mode;
 el.title='Status koneksi permainan';
}
function clearLiveTimers(){
 clearTimeout(realtime.deadline);clearInterval(realtime.ping);
 realtime.deadline=null;realtime.ping=null;realtime.pendingPing=null;
}
function stopLive(){
 realtime.generation++;clearTimeout(realtime.retry);clearLiveTimers();
 const old=realtime.socket;realtime.socket=null;realtime.connecting=false;realtime.ready=false;realtime.retry=null;realtime.queued=null;realtime.failures=0;
 if(old){old.onclose=null;try{old.close(1000)}catch{}}
 liveStatus('http');
}
function liveHealthy(){
 return realtime.ready&&realtime.socket?.readyState===WebSocket.OPEN&&performance.now()-realtime.lastPacket<18000;
}
let pendingAction=null,pendingChat=null,cappedRewardKey=null;
function rewardIdentity(){const p=state?.pending;return p&&p.kind==='reward'?[state.code,state.matchId,state.turn,state.rollNumber,p.number||0,p.playerId].join(':'):null}
function acknowledgeAction(p,receipt=null,next=null){
 if(!p||p.session!==session)return;
 p.confirmed=true;
 clearPendingChat(p);
 if(receipt&&!p.receiptShown){p.receiptShown=true;beginRewardReceipt(receipt,next)}
}
function applyLiveState(next){
 if(!next||next.code!==session?.code||!Number.isSafeInteger(next.version))return;
 if(pendingChat&&pendingChat.session===session&&next.ackChatId===pendingChat.id)acknowledgeAction(pendingChat);
 if(busy){
  if(pendingAction&&pendingAction.session===session&&next.ackActionId===pendingAction.id){
   acknowledgeAction(pendingAction,next.ackRewardReceipt,next);applyState(next);return;
  }
  // Chat-only snapshots cannot invalidate or preempt a gameplay request.
  if(next.gameplayVersion!==undefined&&next.gameplayVersion===state?.gameplayVersion){applyState(next);return}
  if(!realtime.queued||next.version>realtime.queued.version)realtime.queued=next;return;
 }
 applyState(next);
}
function flushLiveState(){
 const next=realtime.queued;realtime.queued=null;
 if(next&&next.code===session?.code)applyState(next);
}
function scheduleLiveRetry(generation){
 if(!session||generation!==realtime.generation||realtime.retry)return;
 const delay=Math.min(15000,650*2**Math.min(realtime.failures++,5))+Math.random()*250;
 realtime.retry=setTimeout(()=>{realtime.retry=null;connectLive()},delay);
}
function pingLive(socket){
 if(socket!==realtime.socket||socket.readyState!==WebSocket.OPEN||!realtime.ready)return;
 if(realtime.pendingPing&&performance.now()-realtime.pendingPing.at>12000){socket.close();return}
 if(realtime.pendingPing)return;
 realtime.seq=(realtime.seq+1)>>>0;realtime.pendingPing={seq:realtime.seq,at:performance.now()};
 try{socket.send(JSON.stringify({type:'ping',seq:realtime.seq}))}catch{socket.close()}
}
async function connectLive(){
 if(config?.realtime!=='websocket-v1'||typeof WebSocket!=='function'||!session||realtime.connecting||realtime.socket)return;
 const active=session,generation=realtime.generation;realtime.connecting=true;
 try{
  const response=await api('/api/live-ticket/'+active.code,'POST',{},true);
  if(active!==session||generation!==realtime.generation)return;
  if(typeof response.ticket!=='string'||!(/^[0-9a-f]{32}$/i.test(response.ticket)))throw new Error('Ticket realtime tidak valid');
  const target=new URL('/api/live/'+active.code,location.origin);target.protocol=location.protocol==='https:'?'wss:':'ws:';
  const socket=new WebSocket(target);realtime.socket=socket;
  const current=()=>socket===realtime.socket&&active===session&&generation===realtime.generation;
  realtime.deadline=setTimeout(()=>{if(current()&&!realtime.ready)socket.close()},8000);
  socket.onopen=()=>{if(!current()){socket.close();return}socket.send(JSON.stringify({type:'auth',ticket:response.ticket}))};
  socket.onmessage=event=>{
   if(!current())return;
   let message;try{message=JSON.parse(event.data)}catch{socket.close();return}
   if(message.type==='state'){
    if(message.playerId!==active.playerId||message.state?.code!==active.code||!Number.isSafeInteger(message.state?.version)){socket.close();return}
    realtime.lastPacket=performance.now();
    if(!realtime.ready){
     realtime.ready=true;realtime.failures=0;clearTimeout(realtime.deadline);realtime.deadline=null;
     $('server-status').textContent='Server online';liveStatus('wss');
     realtime.ping=setInterval(()=>pingLive(socket),5000);pingLive(socket);
    }
    const received=performance.now();syncServerClock(message.state.serverTimeMs,received-realtime.lastRtt,received,false);
    applyLiveState(message.state);return;
   }
   if(!realtime.ready){socket.close();return}
   if(message.type==='pong'){
    const pending=realtime.pendingPing;
    if(!pending||message.seq!==pending.seq||!Number.isFinite(message.serverTimeMs))return;
    const received=performance.now();realtime.lastPacket=received;realtime.lastRtt=Math.min(1000,received-pending.at);
    realtime.pendingPing=null;syncServerClock(message.serverTimeMs,pending.at,received);
   }else if(message.type==='heartbeat'){
    realtime.lastPacket=performance.now();if(Number.isSafeInteger(message.version)&&message.version>(state?.version??0)&&!busy)poll(true);
   }else socket.close();
  };
  socket.onerror=()=>{if(current())socket.close()};
  socket.onclose=()=>{
   if(!current())return;
   clearLiveTimers();realtime.socket=null;realtime.ready=false;liveStatus('http');
   if(session===active){scheduleLiveRetry(generation);poll(true)}
  };
 }catch{
  if(active===session&&generation===realtime.generation){liveStatus('http');scheduleLiveRetry(generation)}
 }finally{if(generation===realtime.generation)realtime.connecting=false}
}
function startLive(){stopLive();connectLive()}
function ensureLive(){
 if(!session)return;
 if(realtime.socket&&realtime.ready&&!liveHealthy()){try{realtime.socket.close()}catch{}}
 else if(!realtime.socket&&!realtime.connecting&&!realtime.retry)connectLive();
}

let pollBackoffUntil=0,pollBackoffSession=null;
async function poll(force=false){
 if(pollBackoffSession!==session){pollBackoffSession=session;pollBackoffUntil=0}
 if(!session||busy||polling||Date.now()<pollBackoffUntil)return;ensureLive();if(!force&&liveHealthy())return;
 const active=session;polling=true;
 try{
  const res=await api('/api/state/'+active.code+(state?'?since='+state.version:''),'GET',null,true);
  if(session!==active)return;
  $('server-status').textContent='Server online';liveStatus(liveHealthy()?'wss':'http');applyLiveState(res.state);
 }catch(e){
  if(session!==active)return;
  if(e.status===429){pollBackoffUntil=Date.now()+Math.max(1,Math.min(60,Number(e.retryAfter)||2))*1000;$('server-status').textContent='Menunggu koneksi…';return}
  $('server-status').textContent='Reconnect…';
  if(e.status===401||e.status===404){const ended=state?.phase==='game_over'&&state.continueDeadline&&serverNowMs()>=state.continueDeadline*1000;resetSession();toast(ended?'Waktu Continue habis. Kembali ke Home.':e.message,!ended)}
 }finally{polling=false}
}
async function actChat(action,trigger,label){
 if(!session||!state||pendingChat)return false;
 const active=session,clear=markButtonBusy(trigger,label),p={id:uniqueId(),session:active,type:action.type,confirmed:false,chatNode:null};
 pendingChat=p;showPendingChat(p,action);updateAttachmentControls();
 try{
  const r=await api('/api/action/'+active.code,'POST',{actionId:p.id,matchId:state.matchId,version:state.version,action},true);
  if(session!==active)return false;
  acknowledgeAction(p);applyLiveState(r.state);return true;
 }catch(e){
  if(session!==active)return false;
  if(p.confirmed)return true;
  toast(e.message,true);if(e.status===401||e.status===404)resetSession();return false;
 }finally{
  clearPendingChat(p);if(pendingChat===p)pendingChat=null;clear();updateAttachmentControls();poll()
 }
}
async function act(action,trigger=null,label='Proses…'){
 if(['chat','emote','media'].includes(action.type))return actChat(action,trigger,label);
 if(!session||!state)return false;if(busy){showActionError('Aksi sebelumnya masih diproses.');return false}
 clearActionError();busy=true;const active=session,clear=markButtonBusy(trigger,label),p={id:uniqueId(),session:active,type:action.type,confirmed:false,receiptShown:false,chatNode:null};pendingAction=p;refreshMotionControls();
 try{
  const r=await api('/api/action/'+active.code,'POST',{actionId:p.id,matchId:state.matchId,version:state.version,action},true);
  if(session!==active)return false;
  if(r.left){resetSession();toast(inviteCode?'Undangan room '+inviteCode+' siap dibuka':'Kembali ke Home');return true}
  acknowledgeAction(p,r.rewardReceipt??r.state?.ackRewardReceipt,r.state);applyState(r.state);return true;
 }catch(e){if(p.confirmed&&session===active)return true;if(session===active){if(action.type==='decision'&&action.choice==='use'&&/batas maksimum|hadiah tetap tersedia;/i.test(e.message))cappedRewardKey=rewardIdentity();showActionError(e.message);if(e.status===401||e.status===404){resetSession();toast(e.message,true)}}return false}
 finally{if(pendingAction===p){pendingAction=null;busy=false;flushLiveState()}clear();if(session&&state){refreshMotionControls();syncInventoryDetail()}poll()}
}
let presentedPower=null;
function powerPresentation(){
 const record=boardCache.get($('game-board'));
 const same=presentedPower?.code===state.code&&presentedPower?.matchId===state.matchId;
 const newMotion=(state.recentFrames||[]).some(f=>f.seq>(record?.lastSeq||0)&&f.motion?.durationMs>0);
 const defer=same&&!gameMotionReduced()&&!document.hidden&&((record?.running&&presentedPower.deferred)||(newMotion&&sharedMotionLocked()));
 if(defer){presentedPower.deferred=true;return presentedPower.game}
 presentedPower={code:state.code,matchId:state.matchId,game:state,deferred:false};return state;
}
const TURN_OPENING_MS=2600;
let openingMatch=null;
function openingActive(){return !!(state&&session&&state.turn===1&&state.rollNumber===0&&state.phase==='pre_roll'&&state.openingUntilMs&&state.motionUntilMs>=state.openingUntilMs&&serverNowMs()<state.openingUntilMs)}
function renderTurnOpening(){
 const panel=$('turn-opening');if(!openingActive()){panel.classList.add('hidden');return}
 if(openingMatch===state.matchId&&!panel.classList.contains('hidden'))return;
 openingMatch=state.matchId;const order=state.players.filter(roomMember),list=$('turn-opening-list');
 $('turn-opening-mode').textContent=state.settings.turnOrder==='join'?'SESUAI URUTAN JOIN':'HASIL ACAKAN SERVER';
 $('turn-opening-first').textContent='Giliran pertama · '+profileText(order[0]);list.replaceChildren();
 for(const [i,p] of order.entries()){const card=E('div','opening-player'+(i===0?' opening-first':''));card.dataset.playerId=p.id;card.append(E('span','opening-number',String(i+1)),hardcoreAvatar(p.profile,!!p.locked),E('b',null,profileText(p)));list.append(card)}
 panel.classList.remove('hidden');const elapsed=Math.max(0,TURN_OPENING_MS-(state.openingUntilMs-serverNowMs()));
 if(!gameMotionReduced()&&!document.hidden){for(const [i,card] of [...list.children].entries()){const delay=100+i*140-elapsed;if(delay+320>0)card.animate([{opacity:0,transform:'translateY(12px) scale(.9)'},{opacity:1,transform:'translateY(-2px) scale(1.025)',offset:.78},{opacity:1,transform:'none'}],{duration:320,delay,fill:'backwards',easing:'ease-out'})}}
}
function renderPlayerPanels(record=boardCache.get($('game-board'))){
 if(!state||!session)return;
 const lobby=state.phase==='lobby',me=state.players.find(p=>p.id===session.playerId);
 if(!me)return;
 const isHost=state.hostId===me.id;
 const presenting=!lobby&&!gameMotionReduced()&&!document.hidden&&record?.matchId===state.matchId&&(record.running||record.queue?.length||sharedMotionLocked());
 const visualPower=presenting?(record.presentedEffects||presentedPower?.game||state):state;
 const players=state.players.map(p=>{
  const prior=presenting?visualPower.players?.find(x=>x.id===p.id):null;
  return prior?{...p,...prior,position:record.visual.get(p.id)??prior.position??p.position}:p;
 });
 const displayCurrent=presenting?(record.displayTurn?.id||visualPower.currentId||state.currentId):state.currentId;
 const end=state.phase==='game_over'&&!presenting;
 const rankings=presenting?(visualPower.rankings||state.rankings.filter(id=>players.find(p=>p.id===id)?.winner)):state.rankings;
 const members=players.filter(roomMember),out=players.filter(p=>!roomMember(p));
 const panelKey=JSON.stringify([state.code,state.matchId,lobby,end,displayCurrent,rankings,state.forfeitRank,players.map(p=>[p.id,p.profile,p.position,p.rolls,p.ready,p.winner,p.locked,p.wins,p.departed,p.forfeited,p.boxes,p.used,p.snakes,p.ladders,p.traps,p.skipped,p.shield,p.trapShield,p.breakLadder,p.freeze,p.anchor,p.charm,p.heavy,p.reverse,p.extra,p.extraNext,p.extraReady]),visualPower.friendlyFire,state.continueDeadline,me.continuing,busy]);
 if($('players').dataset.presentationKey===panelKey)return;
 $('players').dataset.presentationKey=panelKey;
 $('player-count').textContent=members.length+'/'+state.settings.maxPlayers;setButtonLabel($('mobile-players'),'♟ Pemain '+members.length+'/'+state.settings.maxPlayers);$('players').replaceChildren();$('out-players').classList.toggle('hidden',!out.length);$('out-players').textContent=out.length?'OUT · '+out.map(p=>p.profile.nickname).join(', '):'';
 $('players-heading').title=lobby?'Host dan urutan bergabung':'Urutan giliran pertandingan';const orderedMembers=lobby?[...members].sort((a,b)=>Number(b.id===state.hostId)-Number(a.id===state.hostId)||Number(a.bot)-Number(b.bot)||(a.joinOrder||0)-(b.joinOrder||0)):members;
 for(const [seat,p] of orderedMembers.entries()){const card=E('div','player-card'+(p.id===displayCurrent?' current':'')+(p.winner?' winner':'')+(p.locked?' hardcore-locked':''));card.dataset.playerId=p.id;const seatNumber=E('span','seat-number'+(p.id===state.hostId?' seat-host':''),String(seat+1));seatNumber.title=lobby?(p.id===state.hostId?'Host room':'Urutan bergabung'):'Giliran ke-'+(seat+1);card.append(seatNumber,hardcoreAvatar(p.profile,!!p.locked));const info=E('div','info');const name=E('b',null,profileText(p)+(p.id===me.id?' (You)':'')+(p.bot?' 🤖':''));name.title=profileText(p);info.append(name);const playerStatus=E('small','player-status');if(p.id===state.hostId)playerStatus.append(E('span','host-badge','HOST'));if(p.locked)playerStatus.append(E('span','hardcore-status','🔒 Terkunci'));playerStatus.append(E('span',null,p.winner?'🏆 '+(rankings.includes(p.id)?'#'+(rankings.indexOf(p.id)+1)+' · ':'')+'Finis':lobby?(p.id===state.hostId?'':p.ready?'✓ Ready':'Waiting'):'Petak '+p.position+' · '+p.rolls+' roll'));info.append(playerStatus);const ef=E('div','effects');for(const effect of effectList(p,visualPower.friendlyFire||0))ef.append(effect);info.append(ef);card.append(info,winBadge(p));if(lobby&&isHost&&p.id!==me.id){const kick=E('button','ghost','×');kick.title='Kick '+p.profile.nickname;kick.addEventListener('click',()=>act({type:'kick',player_id:p.id},kick,''));card.append(kick)}$('players').append(card)}
 $('ranking').replaceChildren();if(!rankings.length)$('ranking').append(E('small','muted','Belum ada pemenang.'));rankings.forEach((id,i)=>{const p=players.find(x=>x.id===id);if(p){const r=E('div','rank-item');r.append(E('span',null,['🥇','🥈','🥉'][i]||'#'+(i+1)),token(p.profile),E('span',null,p.profile.nickname+(end&&!p.winner?(i===0?' · Menang WO':' · Kalah'):'') ));$('ranking').append(r)}});for(const id of [...(state.forfeitRank||[])].reverse()){const p=players.find(x=>x.id===id);if(p)$('ranking').append(E('div','rank-item',p.profile.nickname+' · OUT (Forfeit)'))}if(end){const details=E('div','tip');for(const p of players){details.append(E('b',null,p.profile.nickname),E('p',null,p.rolls+' roll · '+p.boxes+' box · '+p.used+' item · '+p.snakes+' ular · '+p.ladders+' tangga · '+p.traps+' trap · '+p.skipped+' skip'))}$('ranking').append(details)}
 $('rematch').classList.toggle('hidden',!end||me.forfeited||me.continuing||!state.continueDeadline);$('match-result-open').classList.toggle('hidden',!end);$('replay-open').disabled=!state.replayCount||isButtonBusy($('replay-open'));
}
function renderRoom(){
 if(!state||!session)return;const visualPower=powerPresentation();syncRoomClass();const me=state.players.find(x=>x.id===session.playerId);if(!me){resetSession();return}const lobby=state.phase==='lobby',end=state.phase==='game_over',isHost=state.hostId===me.id,myTurn=state.currentId===me.id&&state.phase==='pre_roll'&&!me.winner&&!me.forfeited;const members=state.players.filter(roomMember),out=state.players.filter(p=>!roomMember(p));
 $('room-title').textContent='Room '+state.code;$('room-mode').textContent=state.settings.mode==='classic'?'CLASSIC':'POWER UPS';$('board-mode').textContent=$('room-mode').textContent;$('room-sub').textContent=customMapLabel(state.map)+' · '+levelLabel(state.map.difficulty)+' · '+members.length+'/'+state.settings.maxPlayers+' players · '+(state.settings.turnOrder==='join'?'Urutan join':'Acak')+' · '+(TEMPO_LABEL[state.settings.tempo]||'Santai')+(state.settings.hardcore?' · HARDCORE':'');
 $('lobby-banner').classList.toggle('hidden',!lobby);$('edit-profile').classList.toggle('hidden',!lobby);setButtonLabel($('ready'),me.ready?'✓ Ready':'Ready');$('ready').classList.toggle('hidden',isHost);$('start').classList.toggle('hidden',!isHost);$('start').disabled=state.players.length<2||state.players.some(p=>p.id!==state.hostId&&!p.ready);$('lobby-message').textContent=(state.players.length<2?'Butuh minimal dua pemain.':state.players.every(p=>p.ready||p.id===state.hostId)?'Semua siap. Host dapat mulai.':(members.filter(p=>p.ready||p.id===state.hostId).length+'/'+members.length+' siap · Menunggu pemain lain.'))+(state.continuedSession?' · Lanjutan ronde sebelumnya':'')+(me.inventory.length?' · 🎁 '+me.inventory.length+' hadiah dibawa':'');
 $('map-name').textContent=customMapLabel(state.map);$('turn-label').textContent=lobby?'Siap di lobby':end?'Pertandingan selesai':'Turn '+state.turn+' · '+profileText(state.players.find(p=>p.id===state.currentId));renderFriendlyFire(boardCache.get($('game-board'))?.presentedEffects?.friendlyFire??visualPower.friendlyFire??0);
 board($('game-board'),state.map,state.players,state);renderPlayerPanels();syncStartTokens(boardCache.get($('game-board')));renderTurnOpening();$('roll').disabled=!myTurn;$('mobile-roll').disabled=!myTurn;
 const inv=state.settings.mode==='powerups'&&state.settings.tacticalInventory&&!lobby;$('inventory-panel').classList.toggle('hidden',!inv);$('mobile-inventory').disabled=!inv;
 const inventoryCount=me.inventory.length,inventoryBadge=$('mobile-inventory-count');inventoryBadge.textContent=String(inventoryCount);inventoryBadge.classList.toggle('hidden',!inv||!inventoryCount);$('mobile-inventory').setAttribute('aria-label','Inventory · '+inventoryCount+'/3 hadiah tersimpan');$('clear-inventory').disabled=!myTurn||!(me.inventory.length||state.deferredMineCount);$('inventory-slots').replaceChildren();
 for(let i=0;i<3;i++){
  const item=me.inventory[i],slot=E('button','inventory-slot'+(item?' filled':''));
  if(item){
   slot.append(E('b',null,'🎁'),E('span',null,'Hadiah '+(i+1)));slot.title='Buka detail hadiah '+(i+1);slot.setAttribute('aria-label','Detail hadiah '+(i+1));slot.addEventListener('click',()=>openInventoryDetail(i));
  }else slot.textContent='Empty';
  slot.disabled=!item||busy||!myTurn||!Object.hasOwn(names,item);$('inventory-slots').append(slot)
 }
 renderActivityLog();
 renderChat();refreshMotionControls();updateTimer();
}
// Keep chronological rows and preserve the reader's position when old entries expire.
const historyReaders=new WeakMap();
function historyReader(feed){
 let r=historyReaders.get(feed);if(r)return r;
 const nearBottom=()=>feed.scrollHeight-feed.scrollTop-feed.clientHeight<=16;
 r={follow:true,height:feed.clientHeight};historyReaders.set(feed,r);
 feed.addEventListener('scroll',()=>{if(feed.clientHeight===r.height)r.follow=nearBottom()});
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>{if(r.follow)feed.scrollTop=feed.scrollHeight;r.height=feed.clientHeight}).observe(feed);
 return r;
}
// Semantic history icons are decorative; raw event text is retained for stable
// deduplication and anchoring, and labels are rendered safely as text nodes.
function historyEvent(text,live=false,latest=false){
 const roll=/^(.*?) roll ([1-6])$/.exec(text),move=/^(.+?): (\d+) (→) (\d+) \((.+)\)$/.exec(text);
 const used=text.lastIndexOf(' menggunakan '),item=used>=0&&Object.hasOwn(names,text.slice(used+13))?names[text.slice(used+13)]:null;
 const movements={dice:['🎲','roll','Dadu'],Ular:['🐍','danger','Ular'],Tangga:['🪜','success','Tangga'],'Land Mine':['💥','danger','Land Mine'],Teleport:['🌀','reward','Teleport'],Swap:['🔀','reward','Swap'],Dash:['⚡','success','Dash'],Gravity:['↕️','reward','Gravity'],'Friendly Fire':['🔥','danger','Friendly Fire']};
 let icon='',kind='neutral',source;
 if(roll){icon='🎲';kind='roll'}
 else if(move){source=movements[move[5]];[icon,kind]=source||['↔️','neutral']}
 else if(item){icon=item[0];kind='reward'}
 else if(/freeze/i.test(text)){icon='🧊';kind='danger'}
 else if(/shield|memblokir/i.test(text)){icon='🛡️';kind='success'}
 else if(/land mine|bom/i.test(text)){icon='💣';kind='danger'}
 else if(/friendly fire/i.test(text)){icon='🔥';kind='danger'}
 else if(/reverse dice/i.test(text)){icon='↩️';kind='reward'}
 else if(/double dice/i.test(text)){icon='🎲';kind='reward'}
 else if(/heavy dice/i.test(text)){icon='🧱';kind='reward'}
 else if(/swap/i.test(text)){icon='🔀';kind='reward'}
 else if(/gravity/i.test(text)){icon='↕️';kind='reward'}
 else if(/teleport/i.test(text)){icon='🌀';kind='reward'}
 else if(/mystery box|hadiah|inventory|gift|reward|menyimpan item|membuang item/i.test(text)){icon='🎁';kind='reward'}
 else if(/ular|snake|mundur|overshoot/i.test(text)){icon='🐍';kind='danger'}
 else if(/tangga|naik/i.test(text)){icon='🪜';kind='success'}
 else if(/hardcore|^🔓/i.test(text)){icon='🔓';kind='success'}
 else if(/giliran|turn/i.test(text)){icon='⏳';kind='status'}
 else if(/ready/i.test(text)){icon='✓';kind='success'}
 else if(/bergabung/i.test(text)){icon='👋';kind='status'}
 else if(/keluar|forfeit/i.test(text)){icon='🚪';kind='status'}
 else if(/menang|juara|finish|finis/i.test(text)){icon='🏆';kind='success'}
 else if(/continue|host|pertandingan/i.test(text)){icon='🏁';kind='status'}
 const row=E('div','history-entry history-'+kind+(live?' live-entry':'')+(latest?' latest-highlight':''));
 row.dataset.eventText=text;
 if(live)row.title=playerProtectionCopy(text);
 if(icon){const glyph=E('span','history-icon',icon);glyph.setAttribute('aria-hidden','true');row.append(glyph)}
 const content=E('span','history-copy');row.append(content);
 if(roll){content.append(E('strong','history-name',roll[1]),document.createTextNode(' roll '),E('strong','history-number',roll[2]));return row}
 if(move){content.append(E('strong','history-name',move[1]),document.createTextNode(': '),E('strong','history-number',move[2]),document.createTextNode(' '+move[3]+' '),E('strong','history-number',move[4]),document.createTextNode(' ('+(source?.[2]||move[5])+')'));return row}
 if(item){content.append(E('strong','history-name',text.slice(0,used)),document.createTextNode(' memakai '),E('strong','history-number',item[1]));return row}
 const namesByLength=(state?.players||[]).map(p=>p.profile.nickname).filter(Boolean).sort((a,b)=>b.length-a.length);
 const name=namesByLength.find(n=>text.startsWith(n+' ')||text.startsWith(n+':'));
 if(name){content.append(E('strong','history-name',name),document.createTextNode(playerProtectionCopy(text).slice(name.length)));return row}
 const turnPrefix='Giliran ',turnName=text.startsWith(turnPrefix)?text.slice(turnPrefix.length):null;
 if(turnName){content.append(document.createTextNode(turnPrefix),E('strong','history-name',turnName));return row}
 content.textContent=playerProtectionCopy(text);return row;
}
function renderActivityLog(){
 const feed=$('activity-log'),reader=historyReader(feed),items=state.log||[],key=state.code;
 const old=Array.from(feed.children),fresh=feed.dataset.room!==key;
 if(fresh){feed.replaceChildren();feed.dataset.room=key;reader.follow=true}
 if(!fresh&&old.length===items.length&&old.every((node,i)=>node.dataset.eventText===items[i]))return;
 const atBottom=fresh||feed.scrollHeight-feed.scrollTop-feed.clientHeight<=16||(reader.follow&&reader.height!==feed.clientHeight);
 const previous=fresh?[]:old;
 let drop=0,overlap=0;
 for(let start=0;start<previous.length;start++){
  const count=previous.length-start;
  if(count<=items.length&&previous.slice(start).every((node,i)=>node.dataset.eventText===items[i])){drop=start;overlap=count;break}
 }
 if(!overlap)drop=previous.length;
 const removed=previous.slice(0,drop).reduce((sum,node)=>sum+node.getBoundingClientRect().height,0);
 const scroll=feed.scrollTop;
 previous.slice(0,drop).forEach(node=>node.remove());
 for(const item of items.slice(overlap))feed.append(historyEvent(item));
 feed.scrollTop=atBottom?feed.scrollHeight:Math.max(0,scroll-removed);reader.follow=atBottom;reader.height=feed.clientHeight;
 // Live Events are rendered separately by the shared motion queue. History remains complete.
}
// Cosmetic preferences never appear in a room action or profile payload.
const DIE_DEFAULT=Object.freeze({shape:'rounded',color:'#edc783',material:'storybook',pips:'round',pipColor:'auto'});
const DIE_PRESETS=[
 ['Maple','#edc783'],['Ivory','#e1c79c'],['Chalk','#f4f0e6'],['Ruby','#c85b5b'],
 ['Jade','#4f9c83'],['Sapphire','#597bc4'],['Obsidian','#353c48'],['Gold','#d8a23f'],['Fuchsia','#e64d9e'],['Turquoise','#1eb9ba'],
];
const DIE_SHAPES=['classic','beveled','rounded','pebble','crystal'];
const DIE_MATERIALS=['storybook','bone','resin','metal','neon'],DIE_PIPS=['round','bars','hex','diamond'];
function validDieStyle(value){
 return{shape:DIE_SHAPES.includes(value?.shape)?value.shape:DIE_DEFAULT.shape,color:/^#[0-9a-f]{6}$/i.test(value?.color||'')?value.color.toLowerCase():DIE_DEFAULT.color,material:DIE_MATERIALS.includes(value?.material)?value.material:DIE_DEFAULT.material,pips:DIE_PIPS.includes(value?.pips)?value.pips:DIE_DEFAULT.pips,pipColor:/^#[0-9a-f]{6}$/i.test(value?.pipColor||'')?value.pipColor.toLowerCase():'auto'};
}
let diceStyle=validDieStyle(readLocal('rung-dice-style',DIE_DEFAULT)),draftDiceStyle={...diceStyle};
function mixDiceColor(hex,target,amount){
 const n=parseInt(hex.slice(1),16),t=parseInt(target.slice(1),16);
 const channels=[16,8,0].map(shift=>Math.round(((n>>shift)&255)*(1-amount)+((t>>shift)&255)*amount));
 return '#'+channels.map(c=>c.toString(16).padStart(2,'0')).join('');
}
function setDieAppearance(scene,style){
 const {shape,color,material,pips,pipColor}=validDieStyle(style);
 scene.dataset.dieMaterial=material;scene.dataset.diePips=pips;scene.dataset.dieLowContrast=String(pipColor!=='auto'&&Math.abs(colorLum(pipColor)-colorLum(color))<64);
 scene.dataset.dieShape=shape;scene.dataset.dieCustom=String(color!==DIE_DEFAULT.color||pipColor!=='auto'||material==='neon');
 scene.style.setProperty('--custom-die-light',mixDiceColor(color,'#ffffff',.17));
 scene.style.setProperty('--custom-die-dark',mixDiceColor(color,'#16100b',.18));
 scene.style.setProperty('--custom-die-side',mixDiceColor(color,'#16100b',.25));
 scene.style.setProperty('--custom-die-bevel',mixDiceColor(color,'#ffffff',.28));
 scene.style.setProperty('--custom-die-pip',pipColor==='auto'?(material==='neon'?'#55ffb8':colorLum(color)<125?'#fff5e3':'#33251c'):pipColor);
 scene.style.setProperty('--custom-die-pip-shadow',colorLum(color)<125?'#9f8359':'#1b120e');
}
function renderDiceSettings(){
 const draft=draftDiceStyle;renderDie(Number($('dice-preview').dataset.value)||5,$('dice-preview'),draft);
 applyPreviewPose(true);
 $('dice-preview-name').textContent=(DIE_PRESETS.find(p=>p[1]===draft.color)?.[0]||'Custom')+' · '+draft.shape[0].toUpperCase()+draft.shape.slice(1);
 $('dice-custom-color').value=draft.color;$('dice-custom-hex').textContent=draft.color.toUpperCase();
 $('dice-pip-color').value=draft.pipColor==='auto'?(draft.material==='neon'?'#55ffb8':colorLum(draft.color)<125?'#fff5e3':'#33251c'):draft.pipColor;
 $('dice-pip-auto').setAttribute('aria-pressed',String(draft.pipColor==='auto'));
 for(const b of $('dice-shapes').children)b.setAttribute('aria-pressed',String(b.dataset.diceShape===draft.shape));
 for(const b of $('dice-colors').children)b.setAttribute('aria-pressed',String(b.dataset.diceColor===draft.color));
 for(const b of $('dice-materials').children)b.setAttribute('aria-pressed',String(b.dataset.diceMaterial===draft.material));
 for(const b of $('dice-pips').children)b.setAttribute('aria-pressed',String(b.dataset.dicePips===draft.pips));
}
function openDiceSettings(){
 if(busy||document.querySelector('dialog[open]'))return;
 draftDiceStyle={...diceStyle};resetPreviewPose(false);$('dice-custom-running').classList.toggle('hidden',!session||state?.phase==='lobby'||state?.phase==='game_over');
 renderDiceSettings();$('dice-settings-dialog').showModal();applyPreviewPose(true);$('dice-render-note').classList.toggle('hidden',!DIE_RENDERERS.get($('dice-preview'))?.lost);
}
function closeDiceSettings(){const dialog=$('dice-settings-dialog');if(dialog.open)dialog.close()}
function bindDiceSettings(){
 for(const [label,color] of DIE_PRESETS){
  const b=E('button','dice-color-option');b.type='button';b.dataset.diceColor=color;b.setAttribute('aria-pressed','false');
  const swatch=E('span','dice-color-swatch');swatch.style.backgroundColor=color;b.append(swatch,E('span',null,label));
  b.onclick=()=>{draftDiceStyle.color=color;renderDiceSettings()};$('dice-colors').append(b);
 }
 for(const b of $('dice-shapes').children)b.onclick=()=>{draftDiceStyle.shape=b.dataset.diceShape;renderDiceSettings()};
 for(const b of $('dice-materials').children)b.onclick=()=>{draftDiceStyle.material=b.dataset.diceMaterial;renderDiceSettings()};
 for(const b of $('dice-pips').children)b.onclick=()=>{draftDiceStyle.pips=b.dataset.dicePips;renderDiceSettings()};
 $('dice-preview-next').onclick=()=>resetPreviewPose();bindDicePreviewGestures();
 $('dice-custom-color').oninput=event=>{draftDiceStyle.color=event.target.value;renderDiceSettings()};
 $('dice-pip-color').oninput=event=>{draftDiceStyle.pipColor=event.target.value;renderDiceSettings()};
 $('dice-pip-auto').onclick=()=>{draftDiceStyle.pipColor='auto';renderDiceSettings()};
 $('home-dice-settings').onclick=openDiceSettings;$('dice-settings').onclick=openDiceSettings;$('dice-settings-close').onclick=closeDiceSettings;
 $('dice-settings-reset').onclick=()=>{draftDiceStyle={...DIE_DEFAULT};resetPreviewPose(false);renderDiceSettings()};
 $('dice-settings-save').onclick=()=>{diceStyle=validDieStyle(draftDiceStyle);writeLocal('rung-dice-style',diceStyle);renderDie(Number($('dice').dataset.value)||0,$('dice'),diceStyle);closeDiceSettings();toast('Tampilan dadu disimpan')};
 setDieAppearance($('dice'),diceStyle);
}
// Cosmetic-only 3D orbit. Pointer capture confines touch gestures to the preview;
// rendering stops as soon as the pointer/pose settles. The game dice is untouched.
const previewGesture={x:0,y:0,hx:0,hy:0,shownX:0,shownY:0,frame:0,drag:null};
function previewBasePose(){
 const scene=$('dice-preview'),value=Number(scene.dataset.value)||5;
 return diePose(value,DIE_RENDERERS.get(scene)?.lost&&draftDiceStyle.shape==='crystal'?{...draftDiceStyle,shape:'rounded'}:draftDiceStyle);
}
function applyPreviewPose(immediate=false){
 const g=previewGesture,scene=$('dice-preview'),cube=scene.querySelector('.die-cube');
 if(!cube)return;const [bx,by]=previewBasePose(),tx=g.x+g.hx,ty=g.y+g.hy;
 if(immediate||reducedMotion()){g.shownX=tx;g.shownY=ty}
 cube.style.transform=dieTransform(bx+g.shownX,by+g.shownY);
 drawDieMesh(scene);
}
function schedulePreviewPose(){
 const g=previewGesture;if(g.frame)return;
 let last=0,interval=0;
 function step(now){
  if(!$('dice-settings-dialog').open){g.frame=0;return}
  if(last&&now-last<interval){g.frame=requestAnimationFrame(step);return}
  last=now;const tx=g.x+g.hx,ty=g.y+g.hy,dx=tx-g.shownX,dy=ty-g.shownY;
  const settled=Math.abs(dx)+Math.abs(dy)<.18;
  if(settled||reducedMotion()){g.shownX=tx;g.shownY=ty}else{g.shownX+=dx*.40;g.shownY+=dy*.40}
  const t=performance.now();applyPreviewPose(false);interval=performance.now()-t>10?30:0;
  if(settled||reducedMotion())g.frame=0;else g.frame=requestAnimationFrame(step);
 }
 g.frame=requestAnimationFrame(step);
}
function resetPreviewPose(draw=true){
 const g=previewGesture,scene=$('dice-preview');cancelAnimationFrame(g.frame);g.frame=0;
 if(g.drag&&scene.hasPointerCapture(g.drag.id))scene.releasePointerCapture(g.drag.id);
 Object.assign(g,{x:0,y:0,hx:0,hy:0,shownX:0,shownY:0,drag:null});scene.classList.remove('is-dragging');
 if(draw)applyPreviewPose(true);
}
function bindDicePreviewGestures(){
 const scene=$('dice-preview'),g=previewGesture,dialog=$('dice-settings-dialog');
 scene.addEventListener('pointerdown',e=>{
  if(g.drag||!e.isPrimary||(e.pointerType==='mouse'&&e.button!==0))return;
  g.drag={id:e.pointerId,x:e.clientX,y:e.clientY};g.hx=0;g.hy=0;
  scene.setPointerCapture(e.pointerId);scene.classList.add('is-dragging');schedulePreviewPose();
 });
 scene.addEventListener('pointermove',e=>{
  if(g.drag){
   if(e.pointerId!==g.drag.id)return;
   g.x+=(e.clientY-g.drag.y)*.95;g.y+=(e.clientX-g.drag.x)*.95;g.drag.x=e.clientX;g.drag.y=e.clientY;
   schedulePreviewPose();return;
  }
  // A gentle, bounded tilt when the pointer hovers; no synthetic hover on touch.
  if(e.pointerType!=='mouse'||reducedMotion())return;
  const r=scene.getBoundingClientRect();g.hx=-(e.clientY-r.top-r.height/2)/Math.max(1,r.height/2)*14;g.hy=(e.clientX-r.left-r.width/2)/Math.max(1,r.width/2)*17;
  g.hx=Math.max(-14,Math.min(14,g.hx));g.hy=Math.max(-17,Math.min(17,g.hy));schedulePreviewPose();
 });
 function release(e){
  if(g.drag?.id!==e.pointerId)return;g.drag=null;scene.classList.remove('is-dragging');
  if(scene.hasPointerCapture(e.pointerId))scene.releasePointerCapture(e.pointerId);g.hx=g.hy=0;schedulePreviewPose();
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])scene.addEventListener(event,release);
 scene.addEventListener('pointerleave',()=>{if(!g.drag){g.hx=g.hy=0;schedulePreviewPose()}});
 scene.addEventListener('keydown',e=>{
  const dir={ArrowUp:[-18,0],ArrowDown:[18,0],ArrowLeft:[0,-18],ArrowRight:[0,18]}[e.key];
  if(e.key==='Home'){e.preventDefault();resetPreviewPose();return}
  if(!dir)return;e.preventDefault();g.x+=dir[0];g.y+=dir[1];g.hx=g.hy=0;applyPreviewPose(true);
 });
 dialog.addEventListener('close',()=>resetPreviewPose(false));
}
const PIP_MAP={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
function paintDicePips(face,value){const active=PIP_MAP[value||6]||[];Array.from(face.children).forEach((pip,i)=>pip.classList.toggle('on',active.includes(i)))}
function addDieBevels(cube){
 const bevel=(kind,rotation,flip=false)=>{
  const facet=E('span','die-bevel '+kind+(flip?' die-corner-flip':''));facet.style.setProperty('--bevel-rotation',rotation);facet.setAttribute('aria-hidden','true');cube.append(facet);
 };
 // Along a cube edge two plane normals bisect at 45 degrees.
 for(const angle of [45,135,225,315]){
  bevel('die-edge-v','rotateY('+angle+'deg)');
  bevel('die-edge-h','rotateX('+angle+'deg)');
  bevel('die-edge-h','rotateZ('+angle+'deg) rotateY(90deg)');
 }
 // Corner plane normals: equal projections on all three axes.
 for(const yaw of [45,135,225,315])for(const pitch of [35.264,-35.264]){
  bevel('die-corner','rotateY('+yaw+'deg) rotateX('+pitch+'deg)',pitch<0);
 }
}
function renderDie(value,scene=$('dice'),appearance=diceStyle){
 const actual=Number(value)||0,shown=actual||1;setDieAppearance(scene,appearance);
 let cube=scene.querySelector('.die-cube');
 if(!cube){
  const view=E('div','die-view'),shadow=E('span','die-shadow');cube=E('div','die-cube');
  for(const [n,side] of [[1,'front'],[2,'top'],[3,'right'],[4,'left'],[5,'bottom'],[6,'back']]){
   const face=E('div','die-face die-'+side);face.dataset.face=String(n);for(let i=0;i<9;i++)face.append(E('span','pip'));paintDicePips(face,n);cube.append(face)
  }
  addDieBevels(cube);view.append(cube);scene.replaceChildren(shadow,view);
 }
 const [x,y]=diePose(shown,appearance);cube.style.transform=dieTransform(x,y);
 scene.dataset.value=String(actual);scene.classList.toggle('die-waiting',!actual);
 if(scene.id!=='dice-preview')scene.setAttribute('aria-label',actual?'Hasil dadu '+actual:'Belum roll');
 updateDieMesh(scene,appearance);
 if(appearance.shape==='crystal'&&DIE_RENDERERS.get(scene)?.lost){const [fx,fy]=DIE_POSES[shown]||DIE_POSES[1];cube.style.transform=dieTransform(fx,fy)}
}
// Compact native GPU renderer: one full-screen quad, no textures or library downloads.
// Rounded box is a continuous signed-distance surface, not disconnected CSS facets.
// The CSS cube remains an accessible, low-power fallback and supplies the motion matrix.
const DIE_RENDERERS=new WeakMap();
const DIE_GEOMETRY={classic:.065,beveled:.16,rounded:.30,pebble:.55,crystal:.06};
const DIE_VERTEX=`attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const DIE_FRAGMENT=`
precision highp float;
uniform vec2 uSize;
uniform float uScale,uBounce,uRadius,uCrystal,uMaterial,uPip;
uniform vec3 uBody,uInk;
uniform mat3 uRot;
vec3 local(vec3 v){return vec3(dot(v,uRot[0]),dot(v,uRot[1]),dot(v,uRot[2]));}
vec3 crystalNormal(int i){
 float angle=(float(i-1)*2.0943951)+1.04719755;
 float side=i<=3?-1.:1.;
 return vec3(.909* cos(angle),side*.417,.909*sin(angle));
}
float softMax(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}
float surface(vec3 p){
 if(uCrystal>.5){float d=-5.;for(int i=1;i<=6;i++){d=softMax(d,dot(p,crystalNormal(i))-.50,.105);}return d;}
 vec3 q=abs(p)-vec3(1.-uRadius);
 return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-uRadius;
}
vec3 norm(vec3 p){vec2 e=vec2(.003,0);return normalize(vec3(surface(p+e.xyy)-surface(p-e.xyy),surface(p+e.yxy)-surface(p-e.yxy),surface(p+e.yyx)-surface(p-e.yyx)));}
float sdRect(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float pipShape(vec2 p,float r){
 if(uPip>1.5&&uPip<2.5){vec2 a=abs(p);return max(a.x*.866+a.y*.5,a.y)-r*.90;}
 if(uPip>2.5){return (abs(p.x)+abs(p.y)-r*1.23)*.707;}
 return length(p)-r;
}
float bars(vec2 p,int value,float sz){
 float d=10.;for(int i=0;i<6;i++){if(i>=value)continue;float col=value>3&&i>=3?1.:0.;
 float ctr=value>3?(col==0.?-.25:.25):0.;
 int count=value>3?(col==0.?3:value-3):value;
 float row=float(i)-(col==1.?3.:0.)-(float(count)-1.)*.5;
 d=min(d,sdRect((p-vec2(ctr,row*.28*sz))/sz,vec2(value>3?.18:.44,.075),.035)*sz);}return d;
}
float pipDist(vec2 uv,int v,float space,float r){
 if(uPip>.5&&uPip<1.5)return bars(uv,v,uCrystal>.5?.80:1.);
 float d=10.;
 for(int i=0;i<9;i++){
  bool on=false;
  if(i==4)on=(v==1||v==3||v==5);
  if(i==0||i==8)on=v>=2;
  if(i==2||i==6)on=v>=4;
  if(i==3||i==5)on=v==6;
  if(on){vec2 q=vec2(float(i-3*(i/3))-1.,float(i/3)-1.)*space;d=min(d,pipShape(uv-q,r));}
 }
 return d;
}
float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){
 vec2 pixel=(gl_FragCoord.xy-uSize*.5)/uScale;pixel.y=-pixel.y+uBounce;
 vec3 ro=local(vec3(pixel,4.5)),rd=local(vec3(0,0,-1));
 float t=0.;bool hit=false;vec3 p=ro;
 for(int step=0;step<52;step++){p=ro+rd*t;float d=surface(p);if(d<.005){hit=true;break;}t+=max(.004,d*.95);if(t>8.)break;}
 if(!hit){gl_FragColor=vec4(0.);return;}
 vec3 n=norm(p),wn=uRot*n;
 int value=1;vec2 uv;float faceness=1.;
 if(uCrystal>.5){
  float best=-100.;vec3 fn=vec3(0,0,1);
  for(int i=1;i<=6;i++){vec3 q=crystalNormal(i);float a=dot(p,q);if(a>best){best=a;fn=q;value=i;}}
  vec3 right=normalize(vec3(fn.z,0.,-fn.x)),down=cross(fn,right);
  vec3 center=vec3(fn.x*.39,fn.y*.91,fn.z*.39);
  uv=vec2(dot(p-center,right),dot(p-center,down));faceness=dot(fn,n);
 }else{
  vec3 a=abs(p);
  if(a.z>=a.x&&a.z>=a.y){value=p.z>0.?1:6;uv=vec2(p.z>0.?p.x:-p.x,p.y);faceness=abs(n.z);}
  else if(a.y>=a.x){value=p.y<0.?2:5;uv=vec2(p.x,p.y<0.?p.z:-p.z);faceness=abs(n.y);}
  else{value=p.x>0.?3:4;uv=vec2(p.x>0.?-p.z:p.z,p.y);faceness=abs(n.x);}
 }
 float spacing=uCrystal>.5?.245:mix(.49,.29,smoothstep(.05,.55,uRadius));
 float pr=uCrystal>.5?.078:mix(.145,.105,smoothstep(.05,.55,uRadius));
 if(uMaterial>3.5)pr*=1.12;
 float pd=pipDist(uv,value,spacing,pr);
 float mark=(1.-smoothstep(-.005,.02,pd))*smoothstep(.80,.97,faceness);
 vec3 L=normalize(vec3(-.48,-.65,.80)),V=vec3(0,0,1),H=normalize(L+V);
 float diffuse=max(dot(wn,L),0.),rim=pow(1.-max(wn.z,0.),2.);
 float coarse=noise(p*5.),fine=noise(p*44.);
 vec3 base=uBody;
 if(uMaterial<.5){base*=.88+.18*coarse+.06*fine;float patina=smoothstep(.42,.7,coarse)*.15;base=mix(base,base*vec3(.7,.53,.32),patina);}
 else if(uMaterial<1.5){base*=.92+.10*coarse;}
 else if(uMaterial<2.5){base*=.85+.09*noise(vec3(p.x*9.,p.y*135.,p.z*9.));}
 else if(uMaterial<3.5){base*=.68+.15*coarse;}
 else{float grain=noise(vec3(p.x*3.6,p.y*19.,p.z*3.6));base*=.95+.08*coarse+.035*grain;}
 float spec=pow(max(dot(wn,H),0.),uMaterial<.5?22.:uMaterial<1.5?48.:uMaterial<2.5?14.:32.);
 vec3 rgb=base*(.40+.64*diffuse)+vec3(spec*(uMaterial<.5?.14:uMaterial<1.5?.53:uMaterial<2.5?.45:.11))+base*.10*rim;
 if(uMaterial>3.5){
  // Hand-painted board-game look: broad soft shading bands, warm matte
  // surface, fine brush grain, and a narrow dark illustrated outline.
  float band=.62+.20*smoothstep(.15,.35,diffuse)+.21*smoothstep(.55,.75,diffuse);
  rgb=base*band+vec3(.09,.055,.025)*smoothstep(.72,.96,diffuse);
  float outline=1.-smoothstep(.04,.21,max(wn.z,0.));
  rgb=mix(rgb,mix(base*.42,vec3(.22,.14,.09),.45),outline*.82);
 }
 vec3 ink=uInk;
 if((uMaterial>2.5&&uMaterial<3.5)||uPip>.5&&uPip<1.5){rgb=mix(rgb,ink*.90+vec3(.01),mark);}
 else{
  float edge=(1.-smoothstep(.0,.024,abs(pd)))*smoothstep(.85,.99,faceness);
  vec3 inset=ink*(.61+.26*diffuse)+vec3(.025);
  rgb=mix(rgb,inset,mark);rgb=mix(rgb,base*.65+vec3(.09)*diffuse,edge*.42);
  if(uMaterial>3.5){rgb=mix(rgb,ink*.43,edge*.56);}
 }
 gl_FragColor=vec4(clamp(rgb,0.,1.),1.);
}`;
function diePose(value,appearance=diceStyle){
 if(appearance.shape!=='crystal')return DIE_POSES[value]||DIE_POSES[1];
 const v=Number(value)||1,theta=(v-1)*120+60;
 return[(v<=3?-1:1)*Math.atan2(.417,.909)*180/Math.PI,theta-90];
}
function colorVector(hex){const n=parseInt(hex.slice(1),16);return[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]}
function createDieRenderer(scene){
 const canvas=E('canvas','die-mesh');canvas.setAttribute('aria-hidden','true');
 let gl;try{gl=canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:false,depth:false,stencil:false,preserveDrawingBuffer:true,failIfMajorPerformanceCaveat:false})}catch{return null}
 if(!gl)return null;
 const compile=(type,src)=>{const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){gl.deleteShader(sh);return null}return sh};
 const vert=compile(gl.VERTEX_SHADER,DIE_VERTEX),frag=compile(gl.FRAGMENT_SHADER,DIE_FRAGMENT);if(!vert||!frag)return null;
 const program=gl.createProgram();gl.attachShader(program,vert);gl.attachShader(program,frag);gl.linkProgram(program);gl.deleteShader(vert);gl.deleteShader(frag);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
 gl.useProgram(program);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
 const attrib=gl.getAttribLocation(program,'a');gl.enableVertexAttribArray(attrib);gl.vertexAttribPointer(attrib,2,gl.FLOAT,false,0,0);
 const uniforms=Object.fromEntries(['uSize','uScale','uBounce','uRadius','uCrystal','uMaterial','uPip','uBody','uInk','uRot'].map(key=>[key,gl.getUniformLocation(program,key)]));
 gl.clearColor(0,0,0,0);
 const record={canvas,gl,program,uniforms,appearance:DIE_DEFAULT,raf:0,lost:false};
 canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();record.lost=true;scene.classList.remove('mesh-ready')});
 canvas.addEventListener('webglcontextrestored',()=>{record.lost=true;record.observer?.disconnect();cancelAnimationFrame(record.raf);DIE_RENDERERS.delete(scene);canvas.remove();scene.classList.remove('mesh-ready')});
 scene.append(canvas);
 const observer=new ResizeObserver(()=>drawDieMesh(scene));observer.observe(scene);record.observer=observer;
 DIE_RENDERERS.set(scene,record);return record;
}
function drawDieMesh(scene){
 const r=DIE_RENDERERS.get(scene);if(!r||r.lost||!scene.isConnected||!scene.clientWidth||!scene.clientHeight)return;
 const {canvas,gl,program,uniforms:u,appearance}=r,cube=scene.querySelector('.die-cube');if(!cube)return;
 const dpr=Math.min(scene.id==='dice-preview'?2:1.6,devicePixelRatio||1),w=Math.max(1,Math.round(canvas.clientWidth*dpr)),h=Math.max(1,Math.round(canvas.clientHeight*dpr));
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h)}
 const edge=parseFloat(getComputedStyle(scene).getPropertyValue('--die-edge'))||37;
 const pose=new DOMMatrix(getComputedStyle(cube).transform),view=new DOMMatrix().rotate(-12,16,0),orientation=view.multiply(pose);
 const a=appearance,ink=a.pipColor==='auto'?(a.material==='neon'?'#55ffb8':colorLum(a.color)<125?'#fff5e3':'#2c211c'):a.pipColor,material=['bone','resin','metal','neon','storybook'].indexOf(a.material),pips=['round','bars','hex','diamond'].indexOf(a.pips);
 gl.useProgram(program);gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform2f(u.uSize,w,h);gl.uniform1f(u.uScale,edge*dpr*.5);gl.uniform1f(u.uBounce,-pose.m42*2/edge);
 gl.uniform1f(u.uRadius,DIE_GEOMETRY[a.shape]??.3);gl.uniform1f(u.uCrystal,a.shape==='crystal'?1:0);
 gl.uniform1f(u.uMaterial,Math.max(0,material));gl.uniform1f(u.uPip,Math.max(0,pips));gl.uniform3fv(u.uBody,colorVector(a.color));gl.uniform3fv(u.uInk,colorVector(ink));
 gl.uniformMatrix3fv(u.uRot,false,new Float32Array([orientation.m11,orientation.m12,orientation.m13,orientation.m21,orientation.m22,orientation.m23,orientation.m31,orientation.m32,orientation.m33]));
 gl.drawArrays(gl.TRIANGLE_STRIP,0,4);scene.classList.add('mesh-ready');
}
function updateDieMesh(scene,appearance){
 let r=DIE_RENDERERS.get(scene);if(!r){r=createDieRenderer(scene);if(!r){DIE_RENDERERS.set(scene,{lost:true});return}}
 if(r.lost)return;
 r.appearance=validDieStyle(appearance);drawDieMesh(scene);
}
function followDieMesh(scene){
 const r=DIE_RENDERERS.get(scene);if(!r||r.lost)return ()=>{};
 let active=true,last=0,interval=16;const loop=(stamp=performance.now())=>{if(!active||!scene.isConnected)return;if(stamp-last>=interval){const start=performance.now();drawDieMesh(scene);last=stamp;if(performance.now()-start>10)interval=33}r.raf=requestAnimationFrame(loop)};
 loop();return()=>{active=false;cancelAnimationFrame(r.raf);drawDieMesh(scene)};
}

function updateContinueTimer(){const deadline=state?.continueDeadline;$('result-timer').textContent=deadline?'Pilih dalam '+secondsRemaining(deadline)+' detik · tidak memilih = Exit':'';}
function updateTimer(){
 if(!openingActive()&&!$('turn-opening').classList.contains('hidden'))$('turn-opening').classList.add('hidden');
 if(presentedPower?.deferred&&state&&(gameMotionReduced()||(!sharedMotionLocked()&&!boardCache.get($('game-board'))?.running)))renderRoom();
 if(session&&state&&lastMotionGate!==sharedMotionLocked())refreshMotionControls();
 updateContinueTimer();updateRewardTimeout();
 const timer=$('timer'),deadline=state?.deadline,record=boardCache.get($('game-board'));
 const status=(label,title)=>{timer.textContent=label;timer.classList.remove('timer-urgent');timer.classList.add('timer-status');timer.title=title};
 if(openingActive()){status('Siap…','Menampilkan urutan giliran');return}
 if(rollAnticipation||$('dice').classList.contains('dice-tumbling')){status('Roll…','Dadu sedang bergulir');return}
 if(record?.running||sharedMotionLocked()){status('Aksi…','Menampilkan rangkaian gerakan');return}
 if(state?.phase==='pre_roll'&&state.players.find(p=>p.id===state.currentId)?.bot){status('Bot…','Bot sedang memilih aksi');return}
 timer.classList.remove('timer-status');
 if(!deadline){timer.textContent='–';timer.classList.remove('timer-urgent');timer.removeAttribute('title');return}
 const shown=secondsRemaining(deadline);
 timer.textContent=shown+'s';timer.classList.toggle('timer-urgent',shown<=5);
 timer.title=serverClock?'Sisa waktu giliran':'Menyesuaikan waktu giliran';
}
function hideRewardFeedback(){
 clearTimeout(rewardFeedbackTimer);const card=$('reward-feedback');card.classList.add('hidden');document.body.append(card);
}
function placeRewardFeedback(){
 const card=$('reward-feedback'),dialog=document.querySelector('dialog[open]:not(#reward-dialog)');
 if(card.classList.contains('hidden'))return;
 const destination=dialog||document.body;
 if(card.parentElement!==destination)destination.append(card);
}
function showRewardFeedback(receipt){
 if(receipt?.outcome==='used')return;
 const kept=receipt?.outcome==='kept',info=kept?['🎁','Hadiah tersimpan']:names[receipt?.item];if(!info)return;
 const card=$('reward-feedback');clearTimeout(rewardFeedbackTimer);
 card.dataset.outcome=receipt.outcome;
 $('feedback-icon').textContent=kept?'🎁':info[0];
 const origin=receipt.number?' · #'+receipt.number+(receipt.source==='Lucky'?' Lucky':receipt.source==='Board'?' Petak':''):receipt.source==='Inventory'?' · Inventory':'';
 $('feedback-kicker').textContent=(({kept:'DISIMPAN',used:'DIPAKAI',discarded:'DIBUANG'})[receipt.outcome]||'HADIAH')+origin;
 $('feedback-title').textContent=kept?'Hadiah tersimpan':info[1];
 $('feedback-detail').textContent=playerProtectionCopy(receipt.detail)+(receipt.remaining?' · '+receipt.remaining+' box lagi':'');
 $('feedback-description').textContent='';
 card.classList.remove('hidden');placeRewardFeedback();
 if(!reducedMotion())card.animate([{opacity:0,transform:'translate(-50%,-6px)'},{opacity:1,transform:'translate(-50%,0)'}],{duration:150,easing:'ease-out'});
 rewardFeedbackTimer=setTimeout(hideRewardFeedback,2800);
}
// Presentation only: never modify the authoritative server deadline, queue, or outcome.
let rewardReceiptTransition=null;
function cancelRewardReceiptTransition(){
 if(rewardReceiptTransition){clearTimeout(rewardReceiptTransition.showTimer);clearTimeout(rewardReceiptTransition.nextTimer);rewardReceiptTransition.cleanup?.();rewardReceiptTransition=null}
}
// The owner's single gift glyph morphs into the actual item after its ACK.
// An immediate item lands in the original shared notice's reserved icon slot;
// a queued item lands in a private, actor-anchored receipt, never an active cue.
var ownerRewardFlight=null;
function connectRewardUseToNotice(event,notice){
 const flight=ownerRewardFlight;if(!flight)return;
 if(flight.privateNotice){flight.cleanup();return} // no two balloons overlap
 if(event.seq!==flight.seq||event.playerId!==flight.playerId)return;
 if(flight.arrived)return;
 const icon=notice.querySelector('.motion-notice-icon');if(!icon)return;
 // If the viewport changed during the short flight, use the real notice now
 // rather than masking it behind a misplaced animation.
 const r=icon.getBoundingClientRect();
 if(Math.abs(r.left+r.width/2-flight.tx)>8||Math.abs(r.top+r.height/2-flight.ty)>8){flight.cleanup();return}
 icon.classList.add('reward-receipt-icon-pending');flight.linked=icon;
}
function showRewardUseReveal(receipt,gate,next=null,source=null,fontSize=null,fromIcon='🎁'){
 const info=Object.hasOwn(names,receipt.item)?names[receipt.item]:null,record=boardCache.get($('game-board')),playerId=session?.playerId;
 if(!info||!record?.layer||!playerId||document.hidden||selectedTab!=='play')return 0;
 ownerRewardFlight?.cleanup();
 const fresh=(next?.recentFrames||[]).filter(f=>f.seq>record.lastSeq);
 const frame=receipt.item==='double-dice'?null:fresh.find(f=>{const e=noticeEvent(record,f);const use=e?.itemUse||(f.effectCue?.item===receipt.item&&f.effectCue?.origin==='notice');return use&&e?.playerId===playerId&&e.notice[1]===info[1]&&f.motion});
 const shared=frame?noticeEvent(record,frame):null;
 // Reduced motion keeps the same single canonical notice for immediate items.
 if(shared&&gameMotionReduced())return 0;
 const deferred=/giliran pribadi berikutnya/i.test(receipt.detail||'');
 const event=shared||{playerId,notice:[info[0],info[1],playerProtectionCopy(receipt.detail||'Hadiah dipakai')]};
 const shell=$('motion-notice').parentElement,balloon=E('span','motion-notice reward-use-private');
 // Shared geometry is measured using the exact existing notice shape, but
 // the temporary node never paints or interferes with the public balloon.
 if(shared)balloon.classList.remove('reward-use-private');
 balloon.style.visibility='hidden';shell.append(balloon);
 fillMapNotice(balloon,event,shared?'':deferred?'Giliran berikutnya':(['reverse-dice','heavy-dice'].includes(receipt.item)?'Roll mendatang':'Hadiah dipakai'));
 positionMapNotice(record,event,balloon);
 const target=balloon.querySelector('.motion-notice-icon'),b=target.getBoundingClientRect(),tx=b.left+b.width/2,ty=b.top+b.height/2;
 if(!b.width||!b.height){balloon.remove();return 0}
 if(shared)balloon.remove();
 const ms=shared?Math.max(0,Math.min(670,shared.motion.startAtMs+95-serverNowMs())):440;
 // Late frames use the ordinary authoritative notice immediately. The target
 // is never delayed just to make room for a local flourish.
 if(shared&&(!source||ms<145||ms>600))return 0;
 const before=state?.players.find(p=>p.id===playerId),after=next?.players.find(p=>p.id===playerId);
 const delayedBadge=!shared&&['double-dice','reverse-dice','heavy-dice'].includes(receipt.item)&&activeEffects(after,next?.friendlyFire||0).some(e=>e.id===receipt.item);
 const hadBadge=activeEffects(before,state?.friendlyFire||0).some(e=>e.id===receipt.item);
 const maskBadge=!!(delayedBadge&&source&&!gameMotionReduced()&&!hadBadge);
 const prev=gate.cleanup,flight={seq:shared?.seq,playerId,tx,ty,privateNotice:shared?null:balloon,linked:null,arrived:false,badgeItem:delayedBadge?receipt.item:null,maskBadge,badgeLanded:false,hiddenBadges:new Set()};
 let fly=null,badgeFly=null,animations=[],arriveTimer=null,hideTimer=null,badgeTimer=null,badgeEndTimer=null;
 const unmaskBadge=()=>{flight.badgeLanded=true;for(const badge of flight.hiddenBadges)badge.classList.remove('reward-receipt-badge-pending');flight.hiddenBadges.clear()};
 const cleanup=()=>{
  clearTimeout(arriveTimer);clearTimeout(hideTimer);clearTimeout(badgeTimer);clearTimeout(badgeEndTimer);
  for(const a of animations)try{a.cancel()}catch{}
  fly?.remove();badgeFly?.remove();balloon.remove();flight.linked?.classList.remove('reward-receipt-icon-pending');unmaskBadge();
  if(ownerRewardFlight===flight)ownerRewardFlight=null;
 };
 flight.cleanup=cleanup;ownerRewardFlight=flight;gate.cleanup=()=>{cleanup();prev?.()};
 if(!shared){balloon.dataset.item=receipt.item;balloon.setAttribute('role','status');balloon.style.visibility='visible';}
 // The private queued notice has no public transfer event yet. Continue its
 // one glyph into the actual badge slot (or the +N group, if crowded) after
 // a brief readable beat. The server count and due turn never change here.
 const landPrivateBadge=()=>{
  if(ownerRewardFlight!==flight||!balloon.isConnected)return;
  const avatar=cueTarget(record,playerId),badge=avatar?.querySelector('.pawn-effect-badge[data-effect="'+receipt.item+'"]:not(.visual-fading)'),more=avatar?.querySelector('.pawn-effect-more:not(.visual-fading)');
  const dest=badge?.querySelector('.pawn-effect-icon')||more;
  if(!dest||gameMotionReduced()||document.hidden){unmaskBadge();return}
  if(hadBadge){unmaskBadge();pulseExistingBadge(record,{item:receipt.item,playerId},avatar,360,null);return}
  const a=target.getBoundingClientRect(),b=dest.getBoundingClientRect();
  if(!a.width||!b.width){unmaskBadge();return}
  badgeFly=E('span','reward-receipt-flight reward-use-badge-flight',info[0]);badgeFly.dataset.item=receipt.item;badgeFly.dataset.destination=badge?'badge':'more';badgeFly.setAttribute('aria-hidden','true');
  const sx=a.left+a.width/2,sy=a.top+a.height/2,dx=b.left+b.width/2-sx,dy=b.top+b.height/2-sy;
  Object.assign(badgeFly.style,{left:sx+'px',top:sy+'px',fontSize:getComputedStyle(target).fontSize});document.body.append(badgeFly);
  const k=b.height/Math.max(1,badgeFly.getBoundingClientRect().height),tr=(x,y,scale)=>'translate(-50%,-50%) translate('+x+'px,'+y+'px) scale('+scale+')';
  target.classList.add('reward-receipt-icon-pending');
  animations.push(badgeFly.animate([{transform:tr(0,0,1)},{transform:tr(dx*.50,dy*.45-4,(1+k)/2),offset:.52},{transform:tr(dx,dy,k)}],{duration:310,easing:'ease-in-out',fill:'both'}));
  badgeEndTimer=setTimeout(()=>{badgeFly?.remove();unmaskBadge();if(badge&&badge.isConnected)animations.push(badge.animate([{opacity:.6},{opacity:1}],{duration:110,easing:'ease-out'}));},310);
 };
 const arrive=()=>{
  flight.arrived=true;fly?.remove();flight.linked?.classList.remove('reward-receipt-icon-pending');
  if(!shared)target.classList.remove('reward-receipt-icon-pending');
  if(flight.badgeItem&&source&&!gameMotionReduced())badgeTimer=setTimeout(landPrivateBadge,260);
  // Public notice and its subsequent transfer use the original shared timing.
  if(shared&&ownerRewardFlight===flight)ownerRewardFlight=null;
 };
 if(gameMotionReduced()||!source){
  arrive();hideTimer=setTimeout(cleanup,900);return 900;
 }
 fly=E('span','reward-receipt-flight reward-use-reveal');fly.dataset.item=receipt.item;fly.dataset.outcome='used';fly.setAttribute('aria-label',info[1]);fly.setAttribute('role','status');
 const gift=E('span','reward-morph-from',fromIcon),power=E('span','reward-morph-to',info[0]);gift.setAttribute('aria-hidden','true');power.setAttribute('aria-hidden','true');fly.append(gift,power);
 const sx=source.left+source.width/2,sy=source.top+source.height/2;
 Object.assign(fly.style,{left:sx+'px',top:sy+'px',fontSize:fontSize||'34px'});document.body.append(fly);
 if(!shared)target.classList.add('reward-receipt-icon-pending');
 const rect=fly.getBoundingClientRect(),k=Math.min(1,Math.max(.18,b.height/Math.max(1,rect.height))),dx=tx-sx,dy=ty-sy;
 const tr=(x,y,scale)=>'translate(-50%,-50%) translate('+x+'px,'+y+'px) scale('+scale+')';
 const run=(node,frames,options)=>animations.push(node.animate(frames,options));
 run(gift,[{opacity:1},{opacity:1,offset:.16},{opacity:0,offset:.34},{opacity:0}],{duration:ms,fill:'both'});
 run(power,[{opacity:0},{opacity:0,offset:.16},{opacity:1,offset:.34},{opacity:1}],{duration:ms,fill:'both'});
 run(fly,[{transform:tr(0,0,1)},{transform:tr(0,0,.76),offset:.25},{transform:tr(dx*.42,dy*.42-9,.85+(k-.85)*.42),offset:.58},{transform:tr(dx,dy,k)}],{duration:ms,easing:'linear',fill:'both'});
 arriveTimer=setTimeout(arrive,ms);
 if(!shared)hideTimer=setTimeout(cleanup,ms+780);
 return shared?ms:ms+780;
}
// Private, server-confirmed receipt choreography. The real modal immediately
// becomes noninteractive; the visual exit copy has no IDs, focus or clicks.
// The acknowledged blind Use has a readable local reveal, and neither local
// animation nor reveal modifies authoritative shared movement/deadlines.
function animateRewardDecision(receipt,gate,next=null){
 const reveal=receipt.outcome==='used';
 if(document.hidden)return 0;
 if(gameMotionReduced()){if(receipt.source==='Inventory'&&reveal)closeRoomDrawers();return reveal?showRewardUseReveal(receipt,gate,next):0;}
 const dialog=['reward-dialog','item-dialog'].map($).find(d=>d.open);
 if(!dialog)return reveal?showRewardUseReveal(receipt,gate,next):0;
 const icon=dialog.querySelector('.reward-icon'),inner=dialog.querySelector('.modal-inner');
 if(!icon||!inner)return 0;
 const box=dialog.getBoundingClientRect(),r=icon.getBoundingClientRect(),skin=getComputedStyle(dialog),iconStyle=getComputedStyle(icon);
 if(!box.width||!r.width)return 0;
 const ghost=E('div','reward-exit-ghost');ghost.setAttribute('aria-hidden','true');ghost.inert=true;
 Object.assign(ghost.style,{left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px',background:skin.background,border:skin.border,borderRadius:skin.borderRadius,boxShadow:skin.boxShadow});
 const clone=inner.cloneNode(true),originals=[inner,...inner.querySelectorAll('*')],copies=[clone,...clone.querySelectorAll('*')];
 copies.forEach((node,i)=>{const c=getComputedStyle(originals[i]);node.removeAttribute('id');for(const k of ['display','padding','margin','fontSize','fontWeight','lineHeight','color','textAlign','gap','borderRadius','backgroundColor'])node.style[k]=c[k];if(node.matches('button,input,select,textarea'))node.disabled=true});
 clone.querySelector('.reward-icon').style.visibility='hidden';ghost.append(clone);document.body.append(ghost);
 // For a blind Use the revealed item itself is the one private exit element.
 // The generic gift flight is retained only for Keep/Discard and inventory.
 const fly=reveal?null:E('span','reward-receipt-flight',icon.textContent||'🎁');
 if(fly){fly.dataset.outcome=receipt.outcome;fly.setAttribute('aria-hidden','true');Object.assign(fly.style,{left:r.left+r.width/2+'px',top:r.top+r.height/2+'px',fontSize:iconStyle.fontSize});document.body.append(fly)}
 const nodes=fly?[ghost,fly]:[ghost],animations=[];
 const cleanup=()=>{for(const a of animations)try{a.cancel()}catch{};for(const el of nodes)el.remove()};
 gate.cleanup=cleanup;
 const run=(el,frames,opts)=>{const a=el.animate(frames,opts);animations.push(a);return a.finished.catch(()=>{})};
 const me=session?.playerId,record=boardCache.get($('game-board')),avatar=record&&cueTarget(record,me),target=avatar?.getBoundingClientRect();
 const sx=r.left+r.width/2,sy=r.top+r.height/2;
 const t=(x,y,k=1,rot=0)=>'translate(-50%,-50%) translate('+x+'px,'+y+'px) scale('+k+') rotate('+rot+'deg)';
 const outcome=receipt.outcome,ms=outcome==='kept'?520:outcome==='discarded'?330:220;
 run(ghost,[{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.985)'}],{duration:160,easing:'ease-out',fill:'both'}).then(()=>ghost.remove());
 if(reveal){
  if(receipt.source==='Inventory'){closeRoomDrawers();return showRewardUseReveal(receipt,gate,next,r,iconStyle.fontSize,icon.textContent||'🎁')}
  return showRewardUseReveal(receipt,gate,next,r,iconStyle.fontSize);
 }
 let frames;
 if(outcome==='kept'){
  const mobile=$('mobile-inventory'),slots=$('inventory-slots'),count=state?.players.find(p=>p.id===me)?.inventory?.length||0;
  const slot=slots.children[Math.min(2,count)]||slots;
  const visible=el=>el&&el.getBoundingClientRect().width>0&&getComputedStyle(el).visibility!=='hidden';
  const dest=(visible(mobile)?mobile:visible(slot)?slot:avatar)?.getBoundingClientRect();
  const ax=target?target.left+target.width*.73-sx:0,ay=target?target.top+target.height*.18-sy:0;
  const dx=dest?dest.left+dest.width/2-sx:ax,dy=dest?dest.top+dest.height/2-sy:ay;
  frames=[{transform:t(0,0),opacity:1},{transform:t(ax,ay,.36),opacity:1,offset:.49},{transform:t(ax,ay,.36),opacity:1,offset:.60},{transform:t(dx,dy,.27),opacity:1,offset:.89},{transform:t(dx,dy,.16),opacity:0}];
 }else if(outcome==='discarded'){
  // Discard is a small downward toss, not an inventory animation or fake Use.
  frames=[{transform:t(0,0),opacity:1},{transform:t(-4,-6,.94,-9),opacity:1,offset:.22},{transform:t(10,18,.65,16),opacity:.85,offset:.65},{transform:t(18,36,.35,26),opacity:0}];
 }else{
  // Use hands off to the authoritative shared on-map power-up cue. No second
  // toast and no local fake result in the observer's browser.
  frames=[{transform:t(0,0),opacity:1},{transform:t(0,-7,1.05),opacity:1,offset:.3},{transform:t(0,5,.75),opacity:0}];
 }
 run(fly,frames,{duration:ms,easing:'cubic-bezier(.3,.1,.25,1)',fill:'both'}).then(()=>fly.remove());
 return ms;
}
function beginRewardReceipt(receipt,next=null){
 ownerRewardFlight?.cleanup();cancelRewardReceiptTransition();hideRewardFeedback();
 const current=session,gate={showTimer:null,nextTimer:null};rewardReceiptTransition=gate;
 const transitionMs=animateRewardDecision(receipt,gate,next);
 // Successful server acknowledgement: remove the resolved box before any toast or next box.
 for(const id of ['reward-dialog','item-dialog']){const dialog=$(id);if(dialog.open){dialog.close();dialog.classList.add('receipt-resolved')}}
 gate.showTimer=setTimeout(()=>{
  if(rewardReceiptTransition!==gate||session!==current)return;
  // The blind Use's exit reveal already identifies the item privately. No
  // second feedback toast; shared motion continues independently.
  if(receipt.outcome==='used'){rewardReceiptTransition=null;refreshMotionControls();updateRewardTimeout();return}
  const show=()=>{
  if(rewardReceiptTransition!==gate||session!==current)return;
  showRewardFeedback(receipt);
  const pending=state?.pending,nextForMe=!!pending&&pending.playerId===session?.playerId;
  const seconds=state?.deadline?secondsRemaining(state.deadline):30;
  const hold=nextForMe?Math.min(1000,Math.max(0,(seconds-2)*1000)):0;
  const finish=()=>{
   if(rewardReceiptTransition!==gate)return;
   const next=state?.pending;
   if(next&&next.playerId===session?.playerId)hideRewardFeedback();
   rewardReceiptTransition=null;
   if(session&&state){refreshMotionControls();updateRewardTimeout()}
  };
  if(hold>0)gate.nextTimer=setTimeout(finish,hold);else finish();
  };
  show();
 },Math.max(reducedMotion()?0:32,transitionMs));
}
function updateRewardTimeout(){
 const p=state?.pending,el=$('reward-timeout'),deadline=state?.deadline,own=p&&session&&p.playerId===session.playerId&&p.kind==='reward'&&deadline;
 el.classList.toggle('hidden',!own);if(!own)return;
 const count=state.players.find(x=>x.id===session.playerId)?.inventory?.length||0;
 $('reward-timeout-label').textContent=count>=3?'Waktu habis: otomatis buang':'Waktu habis: otomatis simpan';
 const remaining=secondsRemaining(deadline);
 const seconds=$('reward-timeout-seconds');if(seconds.textContent!==remaining+'s')seconds.textContent=remaining+'s';
 el.classList.toggle('urgent',remaining<=5);
}
function canInspectInventory(me){
 return !!me&&!!session&&state?.currentId===me.id&&state.phase==='pre_roll'&&!me.winner&&!me.forfeited&&!me.departed&&!state.pending&&!sharedMotionLocked();
}
function hideInventoryDetail(){
 const dialog=$('item-dialog');inventoryDetail=null;dialog.querySelector('.action-error')?.remove();if(dialog.open)dialog.close();
 $('item-detail-icon').textContent='🎁';$('item-detail-title').textContent='Hadiah tersegel';$('item-detail-desc').textContent='';$('item-use-help').textContent='Hadiah hanya bisa dibuka saat giliranmu.';$('item-use').disabled=true;
}
function syncInventoryDetail(){
 if(!inventoryDetail)return;
 const me=state?.players.find(p=>p.id===session?.playerId);
 if(!canInspectInventory(me)||me.inventory[inventoryDetail.slot]!==inventoryDetail.item||state.matchId!==inventoryDetail.matchId){hideInventoryDetail();return}
 const allowed=!boardCache.get($('game-board'))?.running&&!busy;
 const tile=me.position,atFoot=Object.hasOwn(state.map.ladders||{},tile),mine=inventoryDetail.item==='land-mine',freeze=inventoryDetail.item==='freeze',trap=mine||freeze;
 const invalid=mine?(tile===0||tile===100?'START/FINISH':Object.hasOwn(state.map.snakes||{},tile)?'kepala ular':!state.settings.bombLanding&&Object.hasOwn(state.bombs||{},tile)?'sudah berisi bom':''):'';
 const freezeBlocked=freeze&&(tile===0||tile===100||Object.hasOwn(state.freezeTraps||{},tile));
 const cap=state.inventoryUseProblems?.[inventoryDetail.slot]||'';
 $('item-use').disabled=!allowed||!!invalid||!!cap;$('item-use-help').textContent=!allowed?'Tunggu aksi dan gerakan selesai.':invalid?'Petak tidak valid ('+invalid+'). Land Mine tetap tersimpan.':cap?cap:freezeBlocked?'Di petak ini, Freeze akan membuatmu melewatkan giliran.':atFoot&&trap?'Kaki tangga: jebakan hanya kena jika pemain gagal naik.':'Pakai sekarang atau simpan untuk giliran berikutnya.';
}
function openInventoryDetail(slot){
 const me=state?.players.find(p=>p.id===session?.playerId);
 if(!canInspectInventory(me)||busy||boardCache.get($('game-board'))?.running)return;
 const item=me.inventory[slot],info=Object.hasOwn(names,item)?names[item]:null;if(!info)return;
 const origin=$('inventory-slots').children[slot]?.querySelector('b'),sourceRect=origin?.getBoundingClientRect();
 $('item-dialog').querySelector('.action-error')?.remove();inventoryDetail={slot,item,matchId:state.matchId,sourceRect};
 $('item-detail-icon').textContent=info[0];$('item-detail-title').textContent=info[1];$('item-detail-desc').textContent=info[2];syncInventoryDetail();
 if(inventoryDetail&&!$('item-dialog').open){const dialog=$('item-dialog');dialog.classList.remove('receipt-resolved');dialog.showModal();if(!gameMotionReduced()){dialog.animate([{opacity:0,transform:'translateY(8px) scale(.97)'},{opacity:1,transform:'none'}],{duration:200,easing:'ease-out'});const target=$('item-detail-icon'),b=target.getBoundingClientRect();if(sourceRect?.width&&b.width){const dx=sourceRect.left+sourceRect.width/2-b.left-b.width/2,dy=sourceRect.top+sourceRect.height/2-b.top-b.height/2;target.animate([{transform:'translate('+dx+'px,'+dy+'px) scale(.65)',opacity:.5},{transform:'none',opacity:1}],{duration:260,easing:'cubic-bezier(.2,.8,.3,1)'})}}}
}
$('item-dialog').addEventListener('close',()=>{if(!$('item-dialog').open)hideInventoryDetail()});
$('item-close').onclick=()=>$('item-dialog').close();
$('item-use').onclick=async()=>{if(inventoryDetail&&!$('item-use').disabled&&await act({type:'use_item',slot:inventoryDetail.slot},$('item-use'),'Memakai…'))$('item-dialog').close()};
$('feedback-close').onclick=hideRewardFeedback;
$('reward-dialog').addEventListener('close',placeRewardFeedback);
matchMedia('(min-width: 900px) and (min-height: 560px)').addEventListener('change',placeRewardFeedback);
function renderMatchResult(force=false){
 if(state?.phase==='game_over')closeDiceSettings();
 const dialog=$('result-dialog');
 if(!state||!session||state.phase!=='game_over'){if(dialog.open)dialog.close();resultShown=null;return}
 if(!force&&resultShown===state.matchId&&!dialog.open)return;
 if(boardCache.get($('game-board'))?.running||sharedMotionLocked()||$('reward-dialog').open||rewardReceiptTransition)return;
 const ids=[...state.rankings,...[...(state.forfeitRank||[])].reverse().filter(id=>!state.rankings.includes(id))];
 const top=state.players.find(p=>p.id===ids[0]),rank=ids.indexOf(session.playerId)+1;
 $('result-title').textContent=rank===1?'Kamu menang!':'Match selesai';
 $('result-subtitle').textContent=top?top.profile.nickname+' juara · Peringkatmu #'+rank:'Peringkat akhir';
 $('result-ranks').replaceChildren();
 ids.forEach((id,i)=>{const p=state.players.find(x=>x.id===id);if(!p)return;const row=E('div','result-row'+(id===session.playerId?' result-you':''));
  const details=E('div','result-person');details.append(E('strong',null,p.profile.nickname+(id===session.playerId?' (You)':'')),E('small',null,(p.forfeited?'Out · Forfeit':p.winner?'Finis di 100':i===0?'Menang walkover':'Kalah · petak '+p.position)+(p.continuing?' · ✓ Continue':p.departed?' · Exit':'')));
  row.append(E('span','result-rank',['🥇','🥈','🥉'][i]||'#'+(i+1)),token(p.profile),details,winBadge(p));$('result-ranks').append(row)});
 const me=state.players.find(p=>p.id===session.playerId),eligible=state.players.filter(p=>!p.forfeited&&!p.departed),ready=eligible.filter(p=>p.continuing).length;
 $('result-rematch').classList.toggle('hidden',!!me?.forfeited||!state.continueDeadline);$('result-rematch').disabled=busy||!!me?.continuing;
 setButtonLabel($('result-rematch'),me?.continuing?'✓ Continue':'Continue');
 $('result-hint').textContent=me?.forfeited?'Kamu sudah keluar dari match.':!state.continueDeadline?'Sesi selesai. Continue membutuhkan minimal dua peserta dari ronde ini.':me?.continuing?'Menunggu pilihan pemain lain.':'Continue untuk membawa hadiah tersisa ke match berikutnya.';
 $('result-continue-count').textContent=ready+'/'+eligible.length+' siap lanjut · minimal 2 pemain'+(me?.inventory.length?' · 🎁 '+me.inventory.length+' tersisa':'');
 updateContinueTimer();
 resultShown=state.matchId;if(!dialog.open){hideRewardFeedback();dialog.showModal()}updateRewardTimeout();placeRewardFeedback();
}
$('match-result-open').onclick=()=>renderMatchResult(true);
$('result-close').onclick=()=>$('result-dialog').close();
$('result-rematch').onclick=()=>act({type:'continue'},$('result-rematch'),'Menunggu…');
function openLeaveDialog(){
 if(!session||!state||busy)return;
 const me=state.players.find(p=>p.id===session.playerId),playing=state.phase!=='lobby'&&state.phase!=='game_over'&&!me?.winner;
 $('leave-arena').textContent=state.map.name;
 $('leave-desc').textContent=playing?'Kamu dianggap OUT dan tidak bisa mengulang ronde ini. Hadiah tersisa dan win sesi tidak dibawa.':state.phase==='game_over'?'Keluar ke Home dan akhiri sesi. Hadiah serta win tidak dibawa.':'Kamu akan kembali ke Home dan keluar dari lobby.';
 if(!$('leave-dialog').open)$('leave-dialog').showModal();
}
$('result-leave').onclick=openLeaveDialog;
$('leave-cancel').onclick=()=>$('leave-dialog').close();
$('leave-confirm').onclick=()=>act({type:'leave'},$('leave-confirm'),'Keluar…');
$('leave-dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
$('leave-dialog').addEventListener('close',placeRewardFeedback);
$('result-dialog').addEventListener('close',placeRewardFeedback);
$('item-dialog').addEventListener('close',placeRewardFeedback);
function renderReward(){
 if(!state||!session)return;
 const motion=boardCache.get($('game-board')),p=state.pending,dialog=$('reward-dialog');
 if(rewardReceiptTransition){if(dialog.open)dialog.close();return}
 if(motion?.running){if(dialog.open)dialog.close();placeRewardFeedback();return}
 if(!p||p.playerId!==session.playerId){if(dialog.open)dialog.close();placeRewardFeedback();return}
 closeDiceSettings();
 const blind=p.kind==='reward';
 const item=blind?['🎁','Mystery Box','Pilih aksi. Isi hadiah masih rahasia.']:(names[p.item]||['🧊','Freeze','Efek Freeze dipilih secara acak.']);
 $('reward-icon').textContent=item[0];$('reward-title').textContent=item[1]+(p.kind==='freeze'?' — hasil acak':'');$('reward-desc').textContent=item[2];$('reward-origin').textContent=blind?(p.number?'HADIAH #'+p.number+' · ':'')+(p.source==='Lucky'?'Lucky Roll':p.source==='Board'?'Dari petak':'Mystery Box')+(' · '+(1+(p.remaining||0))+' box tersisa'):'HASIL ACAK';
 const inventory=state.players.find(x=>x.id===session.playerId)?.inventory||[];
 $('reward-capacity').classList.toggle('hidden',!blind);$('reward-capacity').textContent=inventory.length>=3?'Inventory 3/3 penuh · Keep tidak tersedia':'Inventory '+inventory.length+'/3 slot terisi';
 const key=p.kind+'-'+state.turn+'-'+state.rollNumber+'-'+(p.number||0)+'-'+inventory.length;
 if($('reward-actions').dataset.key!==key){
  if(dialog.open&&!reducedMotion())dialog.querySelector('.modal-inner').animate([{opacity:.65,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:150,easing:'ease-out'});
  dialog.querySelector('.action-error')?.remove();
  $('reward-actions').dataset.key=key;$('reward-actions').replaceChildren();
  const actions=p.kind==='freeze'?[['use','Resolve Freeze']]:[['use','Use Now'],['keep','Keep'],['discard','Discard']];
  for(const [choice,label] of actions){
   const b=E('button',choice==='use'||choice==='trap'?'primary':choice==='discard'?'danger':'secondary',label);b.dataset.choice=choice;b.addEventListener('click',()=>act({type:'decision',choice},b,({use:'Membuka…',keep:'Menyimpan…',discard:'Membuang…',self:'Memakai…',trap:'Memasang…'})[choice]));
   if(choice==='keep'&&inventory.length>=3){b.title='Inventory penuh'}
   $('reward-actions').append(b)
  }
 }
 const capped=blind&&cappedRewardKey!==null&&cappedRewardKey===rewardIdentity();
 for(const b of $('reward-actions').children){
  b.disabled=busy||(b.dataset.choice==='keep'&&inventory.length>=3)||(b.dataset.choice==='use'&&capped);
  if(b.dataset.choice==='keep'){const promote=capped&&inventory.length<3;b.classList.toggle('primary',promote);b.classList.toggle('secondary',!promote)}
  if(b.dataset.choice==='use'&&capped)b.title=inventory.length>=3?'Item tidak bisa dipakai sekarang. Inventory penuh; pilih Discard.':'Item tidak bisa dipakai sekarang. Pilih Keep atau Discard.';
 }
 if($('item-dialog').open)$('item-dialog').close();
 if(!dialog.open){hideRewardFeedback();dialog.classList.remove('receipt-resolved');dialog.showModal()}updateRewardTimeout();placeRewardFeedback();
}
$('reward-dialog').addEventListener('cancel',e=>e.preventDefault());
// Keep existing chat nodes and object URLs stable so animated emotes do not restart on every message.
async function loadMedia(img,id){
 const current=session?.code,token=session?.token,feed=$('chat-feed');
 const show=url=>{if(!img.isConnected)return;img.src=url;img.closest('button').disabled=false;};
 if(mediaUrls.has(id)){show(mediaUrls.get(id));return}
 try{
  const r=await fetch('/api/media/'+current+'/'+id,{headers:{Authorization:'Bearer '+token}});
  if(!r.ok)throw new Error('Media tidak tersedia');
  const blob=await r.blob();
  if(!session||session.code!==current||session.token!==token||!state?.chat.some(c=>c.mediaId===id)||!img.isConnected)return;
  const url=URL.createObjectURL(blob);mediaUrls.set(id,url);
  img.addEventListener('load',()=>{if(feed.scrollHeight-feed.scrollTop-feed.clientHeight<250)feed.scrollTop=feed.scrollHeight},{once:true});
  show(url);
 }catch{if(img.isConnected){const parent=img.closest('button');parent.replaceChildren(E('span','muted','Media tidak tersedia'));parent.disabled=true;}}
}
function openChatImage(img){
 if(!img.src)return;
 $('media-large').src=img.src;$('media-large').alt=img.alt;
 if(!$('media-dialog').open)$('media-dialog').showModal();
}
function showPendingChat(p,action){
 if(!['chat','emote','media'].includes(action.type))return;
 const feed=$('chat-feed'),nearBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<75;
 const me=state?.players.find(x=>x.id===session?.playerId),row=E('div','chat-item chat-pending');
 row.dataset.pending='true';row.append(E('b',null,(me?.profile.avatar||'')+' '+profileText(me)));
 if(action.type==='chat')row.append(E('span',null,action.text));
 else if(action.type==='emote'){const img=E('img','chat-emote');img.alt=action.name;img.src='/emotes/'+action.name+'.gif';row.append(img)}
 else if(attachment?.url){const img=E('img','chat-image');img.src=attachment.url;img.alt='Gambar menunggu kirim';row.append(img)}
 else row.append(E('span',null,'GIF / WebP'));
 row.append(E('small','chat-pending-label','Mengirim…'));p.chatNode=row;
 feed.querySelector(':scope > .muted')?.remove();feed.append(row);if(nearBottom)feed.scrollTop=feed.scrollHeight;
}
function clearPendingChat(p){
 if(!p?.chatNode)return;const feed=$('chat-feed');p.chatNode.remove();p.chatNode=null;
 if(!feed.children.length&&!state?.chat.length)feed.append(E('div','muted','Chat masih kosong. Kirim pesan atau gambar!'));
}
function renderChat(){
 const newest=state.chat.length?state.chat.at(-1).id:0;if(newest===lastChat)return;lastChat=newest;
 const feed=$('chat-feed'),isBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<75;
 const ids=new Set(state.chat.map(c=>String(c.id))),activeMedia=new Set(state.chat.map(c=>c.mediaId).filter(Boolean));
 for(const node of Array.from(feed.children))if(!node.dataset.pending&&!ids.has(node.dataset.chatId))node.remove();
 for(const [id,url] of mediaUrls)if(!activeMedia.has(id)){if($('media-large').src===url)$('media-dialog').close();URL.revokeObjectURL(url);mediaUrls.delete(id)}
 if(!state.chat.length){if(!feed.querySelector('[data-pending]'))feed.append(E('div','muted','Chat masih kosong. Kirim pesan atau gambar!'));return}
 const existing=new Set(Array.from(feed.children).map(node=>node.dataset.chatId));
 for(const c of state.chat){
  if(existing.has(String(c.id)))continue;
  const row=E('div','chat-item');row.dataset.chatId=c.id;row.append(E('b',null,c.avatar+' '+c.sender));
  if(c.kind==='text')row.append(E('span',null,c.text));
  else if(c.kind==='emote'){const img=E('img','chat-emote');img.alt=c.text;img.src='/emotes/'+c.text+'.gif';row.append(img)}
  else if(c.kind==='media'&&c.mediaId){
   const button=E('button','chat-media');button.type='button';button.setAttribute('aria-label','Perbesar gambar dari '+c.sender);button.disabled=true;
   const img=E('img','chat-image');img.alt='Gambar dari '+c.sender;img.decoding='async';button.append(img);
   button.onclick=()=>openChatImage(img);row.append(button);feed.append(row);loadMedia(img,c.mediaId);continue;
  }
  feed.append(row);
 }
 const pending=feed.querySelector('[data-pending]');if(pending)feed.append(pending);
 if(isBottom||feed.scrollHeight<feed.clientHeight+100)feed.scrollTop=feed.scrollHeight;
}
function drawQuickChat(){const el=$('quick-chats');el.replaceChildren();const custom=readLocal('rung-quick-chat',[]);for(const text of ['GG!','Aduh!','Nice!','Waduh ular 😂','Semangat!',...custom]){const b=E('button',null,text);b.addEventListener('click',()=>act({type:'chat',text},b,'Kirim…'));el.append(b)}const add=E('button',null,'+ Custom');add.addEventListener('click',()=>{const msg=prompt('Quick chat baru (maks. 40 karakter)', '');if(msg&&msg.trim()&&msg.trim().length<=40){custom.push(msg.trim());writeLocal('rung-quick-chat',custom.slice(-6));drawQuickChat();toast('Quick chat disimpan')}});el.append(add);updateAttachmentControls()}
function setupChat(){drawQuickChat();for(const e of config.emotes){const b=E('button');const img=E('img');img.src='/emotes/'+e+'.gif';img.alt=e;b.title=e;b.append(img);b.addEventListener('click',()=>act({type:'emote',name:e},b,''));$('emote-row').append(b)}}
const CHAT_MAX_BYTES=5_000_000,CHAT_MAX_DIMENSION=2048,CHAT_MAX_SOURCE=30_000_000;
const CHAT_INPUT_TYPES=new Set(['image/png','image/jpeg','image/webp','image/gif','image/bmp','image/avif']);
let attachmentJob=0,attachmentProcessing=false,attachmentSending=false,attachmentFileBusyClear=null,attachmentSendBusyClear=null;
function updateAttachmentControls(){
 const send=$('send-chat'),attach=$('attach-file');
 if(attachmentProcessing&&!attachmentFileBusyClear)attachmentFileBusyClear=markButtonBusy(attach,'');
 if(!attachmentProcessing&&attachmentFileBusyClear){attachmentFileBusyClear();attachmentFileBusyClear=null}
 send.disabled=!!pendingChat||attachmentProcessing||attachmentSending||isButtonBusy(send)||(!attachment&&!$('chat-input').value.trim());
 for(const button of document.querySelectorAll('#quick-chats button:not(:last-child),#emote-row button'))button.disabled=!!pendingChat||attachmentSending||isButtonBusy(button);
 attach.disabled=attachmentSending||attachmentProcessing||isButtonBusy(attach);
 $('attachment-clear').disabled=attachmentSending;
}
function clearAttachment(){
 attachmentJob++;attachmentProcessing=false;attachmentSending=false;
 if(attachmentSendBusyClear){attachmentSendBusyClear();attachmentSendBusyClear=null}
 if(attachment?.url)URL.revokeObjectURL(attachment.url);
 attachment=null;$('attachment').classList.add('hidden');$('attachment-preview').removeAttribute('src');
 $('attachment-preview').classList.add('hidden');$('attachment-name').textContent='';$('media-input').value='';updateAttachmentControls();
}
function readableSize(bytes){return bytes>=1_000_000?(bytes/1_000_000).toFixed(2)+' MB':Math.max(1,Math.round(bytes/1000))+' KB'}
function encodeCanvas(canvas,quality){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob&&blob.type==='image/webp'?resolve(blob):reject(new Error('Browser tidak mendukung konversi WebP')),'image/webp',quality))}
async function prepareChatImage(file){
 if(!CHAT_INPUT_TYPES.has(file.type))throw new Error('Pilih PNG, JPG, WebP, GIF, BMP atau AVIF.');
 if(!file.size||file.size>CHAT_MAX_SOURCE)throw new Error('Gambar sumber maksimal 30 MB. Perkecil dahulu.');
 const source=URL.createObjectURL(file),img=new Image();
 try{
  img.src=source;await img.decode();
  const width=img.naturalWidth,height=img.naturalHeight;
  if(!width||!height||width*height>40_000_000)throw new Error('Resolusi sumber terlalu besar (maksimal 40 megapiksel).');
  const isAnimatedWebp=file.type==='image/webp'&&await file.slice(12,21).arrayBuffer().then(buffer=>{
   const b=new Uint8Array(buffer);return b.length===9&&String.fromCharCode(...b.slice(0,4))==='VP8X'&&!!(b[8]&2)
  });
  // Preserve original GIF and animated WebP frames; canvas would flatten animation.
  if(file.type==='image/gif'||isAnimatedWebp){
   if(file.size>CHAT_MAX_BYTES||Math.max(width,height)>CHAT_MAX_DIMENSION)throw new Error('GIF/WebP animasi maksimal 5 MB dan 2048 px agar animasi tetap utuh.');
   return {blob:file,width,height};
  }
  if(file.type==='image/webp'&&file.size<=CHAT_MAX_BYTES&&Math.max(width,height)<=CHAT_MAX_DIMENSION)return {blob:file,width,height};
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Konversi gambar tidak tersedia.');
  let scale=Math.min(1,CHAT_MAX_DIMENSION/Math.max(width,height));
  for(let attempt=0;attempt<5;attempt++){
   canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
   ctx.drawImage(img,0,0,canvas.width,canvas.height);
   for(const quality of [.88,.72,.55]){
    const blob=await encodeCanvas(canvas,quality);
    if(blob.size<=CHAT_MAX_BYTES)return {blob,width:canvas.width,height:canvas.height};
   }
   scale*=.75;
  }
  throw new Error('Gambar tidak bisa dikompres hingga 5 MB.');
 }finally{img.removeAttribute('src');URL.revokeObjectURL(source)}
}
async function setAttachment(file){
 if(attachmentSending)return;
 clearAttachment();const job=attachmentJob;attachmentProcessing=true;
 $('attachment').classList.remove('hidden');$('attachment-name').textContent='Menyiapkan gambar…';updateAttachmentControls();
 try{
  const result=await prepareChatImage(file);
  if(job!==attachmentJob||!session)return;
  const url=URL.createObjectURL(result.blob);attachment={...result,url};
  $('attachment-preview').src=url;$('attachment-preview').classList.remove('hidden');
  $('attachment-name').textContent=result.blob.type==='image/gif'?'GIF · '+readableSize(result.blob.size):'WebP · '+readableSize(result.blob.size);
  $('attachment-name').title=result.width+' × '+result.height+' px · '+(file.name||'Clipboard');
 }catch(e){if(job===attachmentJob){clearAttachment();toast(e.message||'Gambar tidak dapat diproses.',true)}}
 finally{if(job===attachmentJob){attachmentProcessing=false;updateAttachmentControls()}}
}
function pastedImage(e){
 const clipboard=e.clipboardData;
 const file=Array.from(clipboard?.files||[]).find(f=>f.type.startsWith('image/'))||Array.from(clipboard?.items||[]).find(i=>i.kind==='file'&&i.type.startsWith('image/'))?.getAsFile();
 if(file){e.preventDefault();setAttachment(file);return}
 const text=clipboard?.getData('text/plain')||'';
 const match=/^data:(image\/(?:png|jpeg|webp|gif|bmp|avif));base64,/i.exec(text);
 if(!match)return;
 e.preventDefault();
 if(text.length>Math.ceil(CHAT_MAX_SOURCE/3)*4+100){toast('Gambar sumber maksimal 30 MB.',true);return}
 try{
  const raw=atob(text.slice(match[0].length)),bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  setAttachment(new File([bytes],'Clipboard',{type:match[1].toLowerCase()}));
 }catch{toast('Data gambar tidak valid.',true)}
}
$('attach-file').addEventListener('click',()=>$('media-input').click());
$('media-input').addEventListener('change',()=>{const f=$('media-input').files[0];if(f)setAttachment(f)});
$('chat-input').addEventListener('paste',pastedImage);
$('attachment-clear').addEventListener('click',clearAttachment);
$('media-close').onclick=()=>$('media-dialog').close();
$('media-dialog').addEventListener('close',()=>$('media-large').removeAttribute('src'));
function toBase64(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Gagal membaca gambar'));reader.readAsDataURL(blob)})}
async function sendChat(){
 if(pendingChat||attachmentProcessing||attachmentSending||isButtonBusy($('send-chat')))return;
 if(attachment){
  const current=attachment,job=attachmentJob;attachmentSending=true;const clearSend=markButtonBusy($('send-chat'),'Mengirim…');attachmentSendBusyClear=clearSend;updateAttachmentControls();
  try{
   const data=await toBase64(current.blob);
   if(job!==attachmentJob||!session)return;
   // A media upload must not hold the gameplay action lock or pause polling.
   const active=session;
   const ok=await actChat({type:'media',mime:current.blob.type,data},null,'');
   if(ok&&session===active&&job===attachmentJob)clearAttachment();
  }catch(e){if(job===attachmentJob)toast(e.message,true)}
  finally{clearSend();if(attachmentSendBusyClear===clearSend)attachmentSendBusyClear=null;if(job===attachmentJob)attachmentSending=false;updateAttachmentControls()}
 }else{const active=session,text=$('chat-input').value.trim();if(text&&await act({type:'chat',text},$('send-chat'),'Mengirim…')&&session===active){if($('chat-input').value.trim()===text)$('chat-input').value='';updateAttachmentControls()}}
}
$('chat-input').addEventListener('input',updateAttachmentControls);
$('chat-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendChat()}});
function parsePairs(text){const pairs={};for(const line of text.split(/[\n,;]/)){if(!line.trim())continue;const m=line.trim().match(/^(\d{1,3})\s*(?:>|→|-)\s*(\d{1,3})$/);if(!m)throw new Error('Format salah: '+line);const a=+m[1],b=+m[2];if(a<1||a>99||b<1||b>100||pairs[a]!==undefined)throw new Error('Petak salah atau duplikat: '+a);pairs[a]=b}return pairs}
function editorMap(){return{id:'custom-draft',name:$('custom-name').value.trim(),difficulty:$('editor-level').value?'custom-'+$('editor-level').value:'custom',theme:$('custom-theme').value.trim(),palette:[$('pal-1').value,$('pal-2').value,$('pal-3').value],ladders:parsePairs($('custom-ladders').value),snakes:parsePairs($('custom-snakes').value)}}
let editorPreviewJob=0;
function updateEditorLevel(){
 const value=$('editor-level').value;$('editor-level-summary').textContent=levelCount(value,true);$('editor-generate').disabled=!value||isButtonBusy($('editor-generate'));
}
async function generateEditorLevel(){
 const difficulty=$('editor-level').value;if(!LEVELS[difficulty])return;
 const button=$('editor-generate');if(isButtonBusy(button))return;const clear=markButtonBusy(button,'Mengacak…');
 try{
  const r=await api('/api/map/random','POST',{difficulty,themeId:null}),m=r.map;
  const format=pairs=>Object.entries(pairs).map(([a,b])=>a+'>'+b).join('\n');
  $('custom-ladders').value=format(m.ladders);$('custom-snakes').value=format(m.snakes);
  await previewEditor();
 }catch(e){toast(e.message,true)}finally{clear();button.disabled=!$('editor-level').value}
}
async function previewEditor(){
 const job=++editorPreviewJob;
 try{
  const m=editorMap();
  for(const [a,b] of Object.entries(m.ladders))if(+a>=b||m.snakes[a]!==undefined)throw new Error('Tangga harus naik & trigger tidak boleh sama');
  for(const [a,b] of Object.entries(m.snakes))if(+a<=b)throw new Error('Ular harus turun');
  $('editor-result').textContent='Memvalidasi layout…';
  const r=await api('/api/map/validate','POST',{map:m});if(job!==editorPreviewJob)return;
  board($('editor-board'),r.map,[],previewArena(r.map,'powerups'));
  $('editor-result').textContent='✓ '+levelLabel(r.map.difficulty)+' valid'+(m.difficulty!=='custom'?' · '+(r.map.startingMines||[]).length+' bom · '+(r.map.startingFreezeTraps||[]).length+' freeze.':'')+' Simpan jika cocok.';
 }catch(e){if(job===editorPreviewJob)$('editor-result').textContent=e.message}
}
function refreshSavedMaps(){const el=$('saved-maps');el.replaceChildren();for(const m of customMaps){const row=E('div','saved-map-row');row.append(E('b',null,customMapLabel(m)));const btn=E('button','ghost','Hapus lokal');btn.addEventListener('click',()=>{customMaps=customMaps.filter(x=>x.id!==m.id);writeLocal('rung-maps',customMaps);refreshSavedMaps();refreshMaps()});row.append(btn);el.append(row)}}
async function saveCustom(){try{const m=editorMap();const r=await api('/api/map/validate','POST',{map:m});customMaps.push(r.map);customMaps=customMaps.slice(-20);writeLocal('rung-maps',customMaps);refreshMaps();refreshSavedMaps();$('map-select').value=r.map.id;renderHomeBoard();$('editor-result').textContent='✓ Map valid, tersimpan di browser.';board($('editor-board'),r.map,[],previewArena(r.map,'powerups'));toast('Map baru berhasil disimpan')}catch(e){$('editor-result').textContent=e.message;toast(e.message,true)}}
function buildCodex(){const grid=$('codex-grid');grid.replaceChildren();for(const item of config.powerups.items){const [icon,title,desc]=names[item.id];const card=E('article','panel codex-card');card.append(E('span','codex-icon',icon),E('h2',null,title),E('p',null,desc));grid.append(card)}}
async function openReplay(){try{replay=await api('/api/replay/'+session.code,'GET',null,true);if(!replay.frames.length)throw new Error('Replay belum tersedia');$('replay-slider').max=replay.frames.length-1;$('replay-slider').value=0;drawReplay();$('replay-dialog').showModal()}catch(e){toast(e.message,true)}}
function drawReplay(){if(!replay)return;const frame=replay.frames[+$('replay-slider').value];if(!frame)return;const positions=new Map(frame.positions);board($('replay-board'),replay.map,replay.players.map(p=>({...p,position:positions.get(p.id)||0})));$('replay-label').textContent='Event '+(+ $('replay-slider').value+1)+'/'+replay.frames.length+' · Turn '+frame.turn+' · '+frame.text;}
function stopReplay(){clearInterval(replayTimer);replayTimer=null;$('replay-play').textContent='Play'}
function toggleReplay(){if(replayTimer){stopReplay();return}$('replay-play').textContent='Pause';replayTimer=setInterval(()=>{let n=+$('replay-slider').value;if(n>=replay.frames.length-1){stopReplay();return}$('replay-slider').value=n+1;drawReplay()},500)}
function downloadReplay(){if(!replay)return;const url=URL.createObjectURL(new Blob([JSON.stringify(replay,null,2)],{type:'application/json'}));const a=E('a');a.href=url;a.download='rung-replay-'+replay.matchId.slice(0,8)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}
function editProfile(){const p=state.players.find(p=>p.id===session.playerId).profile;$('edit-name').value=p.nickname;setSelect($('edit-avatar'),config.avatars);setSelect($('edit-shape'),config.shapes);$('edit-avatar').value=p.avatar;syncProfileColor('edit-color',p.color);$('edit-shape').value=p.shape;$('profile-dialog').showModal()}
function requestRoll(){
 const me=state?.players.find(p=>p.id===session?.playerId),r=boardCache.get($('game-board'));
 if(!me||state.phase!=='pre_roll'||state.currentId!==me.id||me.winner||me.forfeited||busy||r?.running||sharedMotionLocked()||document.querySelector('dialog[open]')||$('roll').disabled)return false;
 closeRoomDrawers();
 const pending=startRollAnticipation();
 return act({type:'roll'},null).then(ok=>{if(rollAnticipation===pending&&(!ok||!(state?.rollNumber>=pending.nextRoll)&&!boardCache.get($('game-board'))?.running)){stopRollAnticipation(pending);refreshMotionControls()}return ok});
}
function handleRollShortcut(event){
 if(event.code!=='Space'||event.defaultPrevented||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return;
 if(!session||!state||selectedTab!=='play'||document.querySelector('dialog[open]')||ROOM_DRAWERS.some(cls=>document.body.classList.contains(cls)))return;
 const target=event.target;
 // Respect text entry and native keyboard activation of focused controls.
 if(target instanceof Element&&(target.isContentEditable||target.closest('input,textarea,select,button,a[href],summary,[role="button"],[role="textbox"]')))return;
 const roll=$('roll');
 if(roll.disabled||busy)return;
 event.preventDefault();
 if(!event.repeat)requestRoll();
}
function bind(){
 $('edit-color').addEventListener('input',event=>syncProfileColor('edit-color',event.target.value));
 bindDiceSettings();
 $('motion-toggle').onclick=toggleMotionPreference;syncMotionPreference();
 matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{if(motionPreference==='auto'){syncMotionPreference();if(gameMotionReduced()){stopRollAnticipation();const r=boardCache.get($('game-board'));if(r?.running)cancelMotion(r,true);refreshMotionControls()}}});
 document.addEventListener('keydown',handleRollShortcut);
 // Landing shortcuts use the existing form and its validation, not duplicate actions.
 for(const key of SETUP_TABS){
  const tab=$('setup-tab-'+key);
  tab.onclick=()=>chooseSetupTab(key,false,true);
  tab.onkeydown=event=>{const i=SETUP_TABS.indexOf(key),next=event.key==='ArrowRight'?SETUP_TABS[(i+1)%3]:event.key==='ArrowLeft'?SETUP_TABS[(i+2)%3]:event.key==='Home'?SETUP_TABS[0]:event.key==='End'?SETUP_TABS[2]:null;if(next){event.preventDefault();chooseSetupTab(next,true,true)}};
 }
 $('bots').addEventListener('change',updateSetupSummary);
 $('setup-home-back').onclick=()=>window.scrollTo({top:0,behavior:reducedMotion()?'instant':'smooth'});
 const jumpHome=(id,field)=>{const target=$(id);target.scrollIntoView({behavior:reducedMotion()?'instant':'smooth',block:'start'});if(field)$(field).focus({preventScroll:true})};
 $('home-quick-solo').onclick=()=>{refreshBots();$('bots').value=String(+$('max-players').value-1);updateSetupSummary();chooseSetupTab('arena');jumpHome('home-game-setup')};
 $('home-quick-create').onclick=()=>{$('bots').value='0';updateSetupSummary();chooseSetupTab('arena');jumpHome('home-game-setup')};
 $('home-quick-join').onclick=()=>jumpHome('home-join-panel','join-code');
 $('home-quick-profile').onclick=()=>jumpHome('home-profile-panel','nickname');
 $('home-quick-dice').onclick=openDiceSettings;
 $('home-quick-guide').onclick=()=>setTab('guide');
 $('join-code').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();joinRoom()}});
 $('guide-back').onclick=()=>setTab('play');$('home-guide').onclick=()=>setTab('guide');
 document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>setTab(b.dataset.tab)));document.querySelector('.brand').addEventListener('click',event=>{if(session){event.preventDefault();setTab('play')}});$('mode-classic').onclick=()=>setMode('classic');$('mode-powerups').onclick=()=>setMode('powerups');$('max-players').onchange=refreshBots;$('map-select').onchange=renderHomeBoard;$('random-map').onclick=generateRandomMap;$('map-level').onchange=generateRandomMap;$('random-theme').onchange=generateRandomMap;$('editor-level').onchange=updateEditorLevel;$('editor-generate').onclick=generateEditorLevel;$('map-preview-jump').onclick=()=>$('home-board').scrollIntoView({behavior:reducedMotion()?'instant':'smooth',block:'center'});$('bomb-opt').onchange=()=> $('bomb-limit-label').classList.toggle('hidden',!$('bomb-opt').checked);$('bomb-limit').oninput=()=>$('bomb-value').value=$('bomb-limit').value;$('create').onclick=createRoom;$('join').onclick=()=>joinRoom();$('invite-form').addEventListener('submit',e=>{e.preventDefault();joinRoom(true)});$('save-preset').onclick=savePreset;$('preset-select').onchange=loadPreset;
 $('roll').onclick=requestRoll;$('mobile-roll').onclick=requestRoll;$('dice').onclick=requestRoll;$('mobile-inventory').onclick=()=>toggleRoomDrawer('inventory');$('mobile-chat').onclick=()=>toggleRoomDrawer('chat');$('mobile-players').onclick=()=>toggleRoomDrawer('players');$('mobile-lobby-history').onclick=()=>toggleRoomDrawer('history',true);$('mobile-history-back').onclick=()=>toggleRoomDrawer('players',true);document.querySelectorAll('[data-close-drawer]').forEach(b=>b.addEventListener('click',closeRoomDrawers));matchMedia('(max-width:899px)').addEventListener('change',syncRoomClass);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&ROOM_DRAWERS.some(cls=>document.body.classList.contains(cls)))closeRoomDrawers()});$('ready').onclick=()=>{const me=state?.players.find(x=>x.id===session?.playerId);if(state?.phase==='lobby'&&me&&!me.ready&&me.id!==state.hostId&&!$('ready').disabled)act({type:'ready',ready:true},$('ready'),'Memproses…')};$('start').onclick=()=>act({type:'start'},$('start'),'Mulai…');$('leave').onclick=openLeaveDialog;$('rematch').onclick=()=>act({type:'continue'},$('rematch'),'Menunggu…');$('clear-inventory').onclick=()=>{if(confirm('Hapus semua item?'))act({type:'clear_inventory'},$('clear-inventory'),'Menghapus…')};
 $('copy-room').onclick=()=>withButtonBusy($('copy-room'),'Menyalin…',async()=>{const link=location.origin+'/?room='+state.code;try{await navigator.clipboard.writeText(link);toast('Invite link disalin')}catch{prompt('Copy invite link:',link)}});
 $('send-chat').onclick=sendChat;$('editor-preview').onclick=()=>withButtonBusy($('editor-preview'),'Memeriksa…',previewEditor);$('editor-save').onclick=()=>withButtonBusy($('editor-save'),'Menyimpan…',saveCustom);$('replay-open').onclick=()=>withButtonBusy($('replay-open'),'Memuat…',openReplay);$('replay-close').onclick=()=>{$('replay-dialog').close();stopReplay()};$('replay-dialog').addEventListener('close',stopReplay);$('replay-slider').oninput=drawReplay;$('replay-play').onclick=toggleReplay;$('replay-download').onclick=downloadReplay;$('edit-profile').onclick=editProfile;$('profile-cancel').onclick=()=>$('profile-dialog').close();$('profile-save').onclick=async()=>{const chosen=$('edit-name').value.trim(),previous=state.players.find(p=>p.id===session.playerId).profile.nickname,preferred=chosen===previous?profile.nickname:chosen;if(await act({type:'update_profile',profile:{nickname:$('edit-name').value,avatar:$('edit-avatar').value,color:$('edit-color').value,shape:$('edit-shape').value}},$('profile-save'),'Menyimpan…')){const assigned=state.players.find(p=>p.id===session.playerId).profile;profile={...assigned,nickname:preferred};const adjustments=[];if(assigned.nickname!==chosen)adjustments.push('Nama di room: '+assigned.nickname);if(assigned.color!==$('edit-color').value)adjustments.push('Warna pion disesuaikan');if(adjustments.length)toast(adjustments.join(' · '));$('nickname').value=profile.nickname;$('shape').value=profile.shape;writeLocal('rung-profile',profile);renderProfile();$('profile-dialog').close()}};
}
async function init(){ if(location.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname)){location.replace('https:'+location.href.slice(location.protocol.length));return} $('invite-home').onclick=()=>{clearInviteLink();$('join-code').value='';setTab('play')};$('invite-retry').onclick=()=>checkInvite(true);try{readInviteLink();if(inviteCode&&!session){setTab('play');checkInvite()}config=await api('/api/config');board($('home-cover-board'),config.maps[0],[],null);$('server-status').textContent='Server online';initProfile();for(const m of config.maps)option($('random-theme'),m.id,m.name);updateEditorLevel();refreshMaps();refreshBots();refreshPresets();refreshSavedMaps();buildCodex();setupChat();bind();if(session){await poll(true);if(session&&state&&inviteCode===session.code)clearInviteLink();else if(session&&state&&inviteCode)toast('Keluar dari room sekarang untuk membuka undangan '+inviteCode+'.');setTab('play')}else setTab('play');document.addEventListener('visibilitychange',()=>{if(!document.hidden&&inviteCode&&!session&&!entryBusy)checkInvite()});setInterval(poll,650);setInterval(updateTimer,150);setInterval(()=>{if(!document.hidden&&selectedTab==='play'&&inviteCode&&!session&&!entryBusy&&!invitePending&&!['invalid','missing','closed'].includes(inviteStatus))checkInvite(false,true)},6000)}catch(e){$('server-status').textContent='Offline';toast('Server tidak tersedia: '+e.message,true)}}
init();

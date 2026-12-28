'use strict';
const $=id=>document.getElementById(id);
const E=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const names={
 'friendly-fire':['🔥','Friendly Fire','Global 5–16 turn: mendarat dari roll pada pemain lain mengirim mereka ke 0.'],
 'shield':['🛡️','Shield','Lindungi dari ular selama 1–2 personal turn. Bukan bom atau Friendly Fire.'],
 'shield-trap':['⚙️','Shield Trap','Lindungi dari Land Mine dan Freeze Trap selama 1–2 personal turn.'],
 'swap-place':['🔀','Swap Place','Tukar posisi dengan target acak yang sah. Winner dan Anchor tidak dipilih.'],
 'teleport':['🌀','Teleport','Maju maksimal 30 atau mundur maksimal 50; tujuan langsung maksimum 90.'],
 'freeze':['🧊','Freeze','Lewati satu roll, atau pasang Freeze Trap untuk pemain yang mendarat.'],
 'break-ladders':['🪜','Break Ladders','Tidak dapat naik tangga selama dua roll berikutnya.'],
 'gravity':['🪨','Gravity','Arah tersembunyi; saat dipakai, efek dan jarak diacak hingga 35 petak.'],
 'reverse-dice':['↩️','Reverse Dice','Dadu bergerak mundur selama 2 roll.'],
 'double-dice':['🎲','Double Dice','Dapat satu roll tambahan terpisah; masing-masing bisa memicu Lucky Box.'],
 'land-mine':['💣','Land Mine','Pasang bom di petak saat ini; aktif setelah ditinggalkan, korban mundur 10.'],
 'dash':['⚡','Dash','Maju 3–8 petak, maksimum langsung 94. Tidak membuka Hardcore Lock.'],
 'anchor':['⚓','Anchor','Cegah menjadi target Swap sampai awal giliran sendiri berikutnya.'],
 'lucky-charm':['🍀','Lucky Charm','Tambahan 10 poin persentase Lucky Mystery Box untuk 2 roll berikutnya.'],
 'heavy-dice':['🧱','Heavy Dice','75% peluang dadu 1–3 untuk satu roll berikutnya.'],
 'cleanse':['✨','Cleanse','Hapus Reverse, Break Ladders, Heavy Dice, dan satu pending Freeze.']
};
const readLocal=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const writeLocal=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{toast('Penyimpanan lokal penuh',true)}};
let config,randomMap=null,customMaps=readLocal('rung-maps',[]),presets=readLocal('rung-presets',[]),profile=readLocal('rung-profile',null),roomMode='powerups',session=readLocal('rung-session',null),state=null,busy=false,polling=false,lastChat=-1,attachment=null,replay=null,replayTimer=null,toastTimer=null,mediaUrls=new Map(),selectedTab='play';
function toast(msg,error=false){const el=$('toast');el.textContent=msg;el.classList.toggle('error',error);el.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.add('hidden'),3500)}
async function api(url,method='GET',body=null,authorized=false){
 const headers={Accept:'application/json'};if(body!==null)headers['Content-Type']='application/json';if(authorized&&session)headers.Authorization='Bearer '+session.token;
 const res=await fetch(url,{method,headers,body:body===null?undefined:JSON.stringify(body)});let data;
 try{data=await res.json()}catch{data={error:'Request tidak valid ('+res.status+')'}}
 if(!res.ok){const err=new Error(data.error||'HTTP '+res.status);err.status=res.status;throw err}return data;
}
function uniqueId(){if(crypto.randomUUID)return crypto.randomUUID();const arr=new Uint8Array(16);crypto.getRandomValues(arr);return Array.from(arr,x=>x.toString(16).padStart(2,'0')).join('')}
function roomMaps(){return [...config.maps,...customMaps,...(randomMap?[randomMap]:[])]}
function selectedMap(){return roomMaps().find(m=>m.id===$('map-select').value)||config.maps[0]}
function syncRoomClass(){const active=selectedTab==='play'&&!!session&&!!state;document.body.classList.toggle('in-room',active);document.body.classList.toggle('game-active',active&&state.phase!=='lobby');if(active){document.body.dataset.mapTheme=themeFor(state.map).type}else{delete document.body.dataset.mapTheme;document.body.classList.remove('drawer-inventory','drawer-chat')}}
function setTab(tab){selectedTab=tab;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('navactive',b.dataset.tab===tab));$('home').classList.toggle('hidden',tab!=='play'||!!session);$('room-screen').classList.toggle('hidden',tab!=='play'||!session);$('editor-screen').classList.toggle('hidden',tab!=='editor');$('codex-screen').classList.toggle('hidden',tab!=='codex');$('guide-screen').classList.toggle('hidden',tab!=='guide');if(tab==='editor')previewEditor();if(tab!=='play'){const r=boardCache.get($('game-board'));if(r?.layer)cancelMotion(r,true)}syncRoomClass();window.scrollTo(0,0)}
function option(el,value,label=value){const op=E('option',null,label);op.value=value;el.append(op)}
function setMode(mode){roomMode=mode;$('mode-classic').classList.toggle('selected',mode==='classic');$('mode-powerups').classList.toggle('selected',mode==='powerups');$('power-options').classList.toggle('hidden',mode==='classic');$('bomb-limit-label').classList.toggle('hidden',!$('bomb-opt').checked);if(config&&$('map-select').value)renderHomeBoard()}
function refreshBots(){const max=+$('max-players').value,old=+$('bots').value||0;$('bots').replaceChildren();option($('bots'),0,'0 — main dengan teman');for(let i=1;i<max;i++)option($('bots'),i,i+' bot');$('bots').value=Math.min(old,max-1)}
const mapIcons={'emerald-meadow':'🌿','jungle-ruins':'🏛️','frozen-peaks':'❄️','neon-district':'✦','volcanic-forge':'🌋'};
function refreshMaps(){const old=$('map-select').value;$('map-select').replaceChildren();for(const m of roomMaps())option($('map-select'),m.id,m.name+' · '+m.difficulty);if(roomMaps().some(m=>m.id===old))$('map-select').value=old;renderMapPresets();renderHomeBoard()}
const LEVELS={easy:{label:'Easy',factor:1},medium:{label:'Medium',factor:2},hard:{label:'Hard',factor:3},very_hard:{label:'Very Hard',factor:4},extreme:{label:'Extreme',factor:5}};
function levelLabel(difficulty){return LEVELS[difficulty?.replace(/^custom-/,'')]?.label||difficulty||'Manual'}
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
 return{boxes:[],bombs:Object.fromEntries((map.startingMines||[]).map(p=>[p,{armed:true,remainingHits:1}])),freezeTraps:Object.fromEntries((map.startingFreezeTraps||[]).map(p=>[p,{armed:true}]))}
}
function renderHomeBoard(){
 const m=selectedMap();board($('home-board'),m,[],previewArena(m));board($('preset-board'),m,[],previewArena(m));
 $('home-map-label').textContent=m.name+' / '+levelLabel(m.difficulty);updatePresetSelection(m);
 const levelled=m.id.startsWith('random-')||m.difficulty.startsWith('custom-');
 $('map-summary').textContent=(levelled?levelLabel(m.difficulty)+' · ':'')+m.name+' · '+Object.keys(m.snakes).length+' ular · '+Object.keys(m.ladders).length+' tangga'+(levelled?(roomMode==='powerups'?' · '+(m.startingMines||[]).length+' bom · '+(m.startingFreezeTraps||[]).length+' freeze':' · Classic tanpa jebakan'):'');
}
async function generateRandomMap(){
 const b=$('random-map');if(b.disabled)return false;
 const difficulty=$('map-level').value,themeId=$('random-theme').value||null;
 const controls=[b,$('map-level'),$('random-theme'),$('create')];controls.forEach(c=>c.disabled=true);
 b.setAttribute('aria-busy','true');b.querySelector('.random-action').textContent='Mengacak…';
 try{
  const r=await api('/api/map/random','POST',{difficulty,themeId});randomMap=r.map;refreshMaps();$('map-select').value=randomMap.id;renderHomeBoard();
  toast(levelLabel(r.map.difficulty)+' siap. Acak lagi untuk layout lain.');return true
 }catch(e){toast(e.message,true);return false}
 finally{controls.forEach(c=>c.disabled=false);b.removeAttribute('aria-busy');updatePresetSelection(selectedMap())}
}
function getProfile(){return{nickname:$('nickname').value.trim(),avatar:profile.avatar,color:profile.color,shape:$('shape').value}}
function token(p){const x=E('div','token '+p.shape,p.avatar);x.style.setProperty('--tokenColor',p.color);x.title=p.nickname||'';return x}
function updateProfile(){profile=getProfile();writeLocal('rung-profile',profile);renderProfile()}
function renderProfile(){const preview=$('profile-preview');preview.replaceChildren(token(profile),E('b',null,profile.nickname||'Player'));for(const b of $('avatars').children)b.classList.toggle('selected',b.dataset.value===profile.avatar);for(const b of $('colors').children)b.classList.toggle('selected',b.dataset.value===profile.color)}
function setSelect(el,values){el.replaceChildren();for(const v of values)option(el,v)}
function initProfile(){
 if(!profile||!config.avatars.includes(profile.avatar)||!config.colors.includes(profile.color)||!config.shapes.includes(profile.shape))profile={nickname:'Player',avatar:config.avatars[0],color:config.colors[0],shape:config.shapes[0]};
 $('nickname').value=profile.nickname;setSelect($('shape'),config.shapes);$('shape').value=profile.shape;
 for(const a of config.avatars){const b=E('button',null,a);b.dataset.value=a;b.addEventListener('click',()=>{profile.avatar=a;updateProfile()});$('avatars').append(b)}
 for(const c of config.colors){const b=E('button');b.style.background=c;b.dataset.value=c;b.setAttribute('aria-label','Warna '+c);b.addEventListener('click',()=>{profile.color=c;updateProfile()});$('colors').append(b)}
 $('nickname').addEventListener('input',updateProfile);$('shape').addEventListener('change',updateProfile);renderProfile();
}
function settings(){return {mode:roomMode,maxPlayers:+$('max-players').value,hardcore:$('hardcore').checked,tacticalInventory:roomMode==='powerups'&&$('inventory-opt').checked,bombLanding:roomMode==='powerups'&&$('bomb-opt').checked,bombLandingLimit:+$('bomb-limit').value,bots:+$('bots').value||0,tempo:$('tempo-select').value}}
function refreshPresets(){const el=$('preset-select');el.replaceChildren();option(el,'','Load preset');presets.forEach((p,i)=>option(el,String(i),p.name))}
function savePreset(){const p={name:selectedMap().name+' · '+roomMode+' · '+$('max-players').value+'P',mapId:selectedMap().id.startsWith('random-')?'random':selectedMap().id,difficulty:$('map-level').value,themeId:$('random-theme').value,settings:settings()};presets.unshift(p);presets=presets.slice(0,12);writeLocal('rung-presets',presets);refreshPresets();toast('Preset disimpan')}
async function loadPreset(){const p=presets[+$('preset-select').value];if(!p||$('preset-select').value==='')return;const s=p.settings;setMode(s.mode);$('max-players').value=s.maxPlayers;refreshBots();$('bots').value=s.bots;$('tempo-select').value=s.tempo||'relaxed';$('hardcore').checked=s.hardcore;$('inventory-opt').checked=s.tacticalInventory;$('bomb-opt').checked=s.bombLanding;$('bomb-limit').value=s.bombLandingLimit;$('bomb-value').value=s.bombLandingLimit;$('bomb-limit-label').classList.toggle('hidden',!s.bombLanding);if(p.mapId==='random'){$('map-level').value=LEVELS[p.difficulty]?p.difficulty:'medium';$('random-theme').value=p.themeId||'';if(!await generateRandomMap())return}else if(roomMaps().some(m=>m.id===p.mapId))$('map-select').value=p.mapId;renderHomeBoard();toast('Preset dimuat')}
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
const MOTION={step:205,dice:640,snake:1120,ladder:730,teleport:440,swap:520,other:540,mine:820,maxQueue:18};
const reducedMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const posPoint=n=>n===0?{x:50,y:985}:cellPos(n);
function createMotionLayer(container,record){
 const layer=E('div','motion-token-layer'),fx=E('div','motion-fx-layer');container.append(layer,fx);
 Object.assign(record,{layer,fx,tokens:new Map(),visual:new Map(),authoritative:new Map(),queue:[],running:false,generation:0,animations:new Set(),lastSeq:0,lastRoll:0,matchId:null,itemKey:null,players:[]});
 if(typeof ResizeObserver==='function'){record.observer=new ResizeObserver(()=>{if(!record.layer.isConnected)return;if(record.running)cancelMotion(record,true);else positionAll(record)});record.observer.observe(layer)}
}
function pixel(record,p){const w=record.layer.clientWidth,h=record.layer.clientHeight;return{x:p.x*w/1000,y:p.y*h/1000}}
function transformAt(record,point,scale=1,scaleY=scale){const p=pixel(record,point);return 'translate3d('+p.x.toFixed(2)+'px,'+p.y.toFixed(2)+'px,0) translate(-50%,-50%) scale('+scale+','+scaleY+')'}
function ensureMotionTokens(record,players){
 const ids=new Set(players.map(p=>p.id));
 for(const [id,t] of record.tokens){if(!ids.has(id)){t.el.remove();record.tokens.delete(id);record.visual.delete(id)}}
 for(const p of players){let t=record.tokens.get(p.id),profileKey=JSON.stringify(p.profile);if(!t){const el=E('div','motion-token');el.dataset.playerId=p.id;el.append(token(p.profile));record.layer.append(el);t={el,profileKey};record.tokens.set(p.id,t);record.visual.set(p.id,p.position)}else if(t.profileKey!==profileKey){t.el.replaceChildren(token(p.profile));t.profileKey=profileKey;}
 t.el.title=p.profile.nickname;t.el.classList.toggle('motion-winner',!!p.winner);t.el.classList.toggle('motion-forfeit',!!p.forfeited);if(p.forfeited)t.el.classList.add('motion-hidden');
 }
 record.players=players;record.authoritative=new Map(players.map(p=>[p.id,p.position]));
}
function clusteredPoint(record,id,pos){
 const base=posPoint(pos);const others=Array.from(record.visual).filter(([key,p])=>p===pos&&record.tokens.has(key)&&!record.players.find(x=>x.id===key)?.forfeited).map(([key])=>key).sort();
 if(others.length<=1)return{point:base,scale:1};
 const i=others.indexOf(id),cols=others.length>3?3:others.length,rows=Math.ceil(others.length/cols),row=Math.floor(i/cols),col=i%cols;
 return{point:{x:base.x+(col-(cols-1)/2)*24,y:base.y+(row-(rows-1)/2)*25},scale:others.length>3?.55:.69}
}
function positionAll(record){
 if(!record.layer||!record.layer.isConnected)return;
 for(const [id,t] of record.tokens){const p=record.visual.get(id)??0,cluster=clusteredPoint(record,id,p),player=record.players.find(x=>x.id===id);t.el.style.transform=transformAt(record,cluster.point,cluster.scale);t.el.style.opacity='1';t.el.dataset.position=String(p);t.el.classList.toggle('motion-hidden',p===0||!!player?.forfeited)}
}
function snapMotion(record){record.visual=new Map(record.authoritative);positionAll(record)}
function cancelMotion(record,snap){record.generation++;record.queue.length=0;for(const a of record.animations){try{a.cancel()}catch{}}record.animations.clear();for(const t of record.tokens.values()){t.el.classList.remove('motion-moving');delete t.el.dataset.motionSource}record.running=false;record.layer.parentElement?.removeAttribute('data-motion-running');record.fx.replaceChildren();if(snap){snapMotion(record);if(state&&record.matchId===state.matchId){const last=[...(state.recentFrames||[])].reverse().find(f=>f.dice!=null);renderDie(state.phase==='lobby'?null:last?.dice??state.dice??null)}}refreshMotionControls()}
function animateOnce(record,element,keyframes,options){if(!element.animate||reducedMotion()||document.hidden)return Promise.resolve();const a=element.animate(keyframes,options);record.animations.add(a);return a.finished.catch(()=>{}).finally(()=>{record.animations.delete(a);try{a.cancel()}catch{}})}
// One anticipation–takeoff–apex–landing arc per numbered square.
function hopFrames(record,event){
 const dir=event.to>event.from?1:-1,count=Math.abs(event.to-event.from),frames=[];
 if(!count)return [{transform:transformAt(record,posPoint(event.from)),offset:0},{transform:transformAt(record,posPoint(event.to)),offset:1}];
 for(let i=0;i<count;i++){
  const a=posPoint(event.from+dir*i),b=posPoint(event.from+dir*(i+1));
  const arc=Math.min(38,Math.max(27,Math.hypot(b.x-a.x,b.y-a.y)*.34));
  const sample=(time,u,height,sx,sy)=>frames.push({offset:(i+time)/count,transform:transformAt(record,{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u-height},sx,sy),opacity:1});
  if(i===0)sample(0,0,0,1,1);
  sample(.13,0,-3,1.12,.82); // crouch
  sample(.27,.18,arc*.62,.89,1.12); // spring off the tile
  sample(.46,.46,arc,.94,1.07);
  sample(.64,.75,arc*.72,1,1.02);
  sample(.82,1,0,1.15,.84); // contact
  sample(1,1,0,1,1); // settle before next hop
 }
 return frames;
}
function pathFrames(record,points){
 const distances=[0];
 for(let i=1;i<points.length;i++)distances.push(distances[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));
 const total=distances.at(-1)||1;
 return points.map((p,i)=>({transform:transformAt(record,p),opacity:1,offset:distances[i]/total}));
}
function movementPoints(record,event){
 const a=posPoint(event.from),b=posPoint(event.to),source=event.source;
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
 if(!label||reducedMotion()||document.hidden||!record.layer.isConnected)return;record.fx.replaceChildren();const badge=E('div','motion-fx',label);if(point){const p=pixel(record,point);badge.style.left=Math.max(55,Math.min(record.layer.clientWidth-55,p.x))+'px';badge.style.top=Math.max(24,Math.min(record.layer.clientHeight-20,p.y-30))+'px';badge.classList.add('near-token')}record.fx.append(badge);
 animateOnce(record,badge,[{opacity:0,transform:'translate(-50%,5px) scale(.96)'},{opacity:1,transform:'translate(-50%,-5px) scale(1)',offset:.2},{opacity:1,transform:'translate(-50%,-10px)',offset:.78},{opacity:0,transform:'translate(-50%,-17px)'}],{duration:Math.min(1150,650*(record.tempoFactor||1.75)),easing:'ease-out'}).then(()=>badge.remove());
}
async function moveToken(record,event,speed,generation){
 const t=record.tokens.get(event.playerId);if(!t)return;const {points,duration,teleport}=movementPoints(record,event);record.visual.set(event.playerId,event.from);t.el.classList.remove('motion-hidden');t.el.classList.add('motion-moving');t.el.style.transform=transformAt(record,points[0]);t.el.style.opacity='1';t.el.dataset.motionSource=event.source;
 const fx=event.source==='Gravity'?'🪨 Gravity '+(event.to>event.from?'↑':'↓'):motionLabels[event.source];if(fx)showMotionFx(record,fx,points[0]);
 let keyframes;
 if(teleport){keyframes=[{transform:transformAt(record,points[0],1),opacity:1},{transform:transformAt(record,points[0],.78),opacity:0,offset:.38},{transform:transformAt(record,points[1],.78),opacity:0,offset:.42},{transform:transformAt(record,points[1],1),opacity:1}]}
 else if(event.source==='dice'){keyframes=hopFrames(record,event)}
 else if(event.source==='Ular'){keyframes=pathFrames(record,points)}
 else{keyframes=points.map((p,i)=>({transform:transformAt(record,p),offset:i/Math.max(1,points.length-1),opacity:1}))}
 await animateOnce(record,t.el,keyframes,{duration:Math.max(65,duration*speed*(record.tempoFactor||1.75)),easing:event.source==='dice'?'linear':event.source==='Ular'?'cubic-bezier(.38,.08,.65,.98)':'cubic-bezier(.32,.05,.25,1)',fill:'none'});
 if(generation!==record.generation)return;record.visual.set(event.playerId,event.to);t.el.classList.remove('motion-moving');delete t.el.dataset.motionSource;t.el.style.opacity='1';positionAll(record);
}
async function applyDiceFace(value,animate=false,record=null){
 if(!animate||!record||reducedMotion()||document.hidden){renderDie(value);return}
 const generation=record.generation,duration=MOTION.dice*(record.tempoFactor||TEMPO_FACTOR.relaxed);
 // Intermediate faces are purely decorative; announce only the server's final result.
 renderDie(1);const die=$('dice').firstElementChild;if(!die)return;
 $('dice').setAttribute('aria-label','Dadu sedang bergulir');
 die.classList.add('dice-tumbling');
 const faces=[3,6,2,5,4],timers=[];
 for(let i=0;i<faces.length;i++)timers.push(setTimeout(()=>{if(generation===record.generation&&die.isConnected)paintDicePips(die,faces[i])},duration*[.10,.23,.38,.55,.73][i]));
 timers.push(setTimeout(()=>{if(generation===record.generation&&die.isConnected)paintDicePips(die,value)},duration*.87));
 try{
  await animateOnce(record,die,[
   {transform:'perspective(160px) translateY(0) rotate(0) rotateX(0) scale(1)',offset:0},
   {transform:'perspective(160px) translateY(-7px) rotate(-38deg) rotateX(58deg) scale(.91)',offset:.19},
   {transform:'perspective(160px) translateY(-3px) rotate(91deg) rotateX(-40deg) scale(1.08)',offset:.39},
   {transform:'perspective(160px) translateY(-6px) rotate(183deg) rotateX(33deg) scale(.94)',offset:.61},
   {transform:'perspective(160px) translateY(1px) rotate(351deg) rotateX(0) scale(1.06,.91)',offset:.88},
   {transform:'perspective(160px) translateY(0) rotate(360deg) rotateX(0) scale(1)',offset:1}
  ],{duration,easing:'linear'});
 }finally{
  timers.forEach(clearTimeout);
  if(generation===record.generation)renderDie(value);
 }
}
function refreshMotionControls(){
 if(!state||!session)return;const record=boardCache.get($('game-board')),busyMotion=!!record?.running,me=state.players.find(p=>p.id===session.playerId);
 const allowed=!!me&&state.currentId===me.id&&state.phase==='pre_roll'&&!me.winner&&!me.forfeited&&!busyMotion;
 $('roll').disabled=!allowed;$('mobile-roll').disabled=!allowed;$('clear-inventory').disabled=!allowed||!me?.inventory.length;
 Array.from($('inventory-slots').children).forEach((el,i)=>{el.disabled=!allowed||!me?.inventory[i]});
 if(busyMotion){$('roll-help').textContent='Menampilkan gerakan…';if(record.displayTurn)$('turn-label').textContent='Turn '+record.displayTurn.turn+' · '+profileText(state.players.find(p=>p.id===record.displayTurn.id));}
 else $('turn-label').textContent=state.phase==='lobby'?'Siap di lobby':state.phase==='game_over'?'Pertandingan selesai':'Turn '+state.turn+' · '+profileText(state.players.find(p=>p.id===state.currentId));
 if(!busyMotion&&allowed)$('roll-help').textContent='Giliranmu, gunakan item atau roll.';
 else if(!busyMotion&&state.phase==='decision')$('roll-help').textContent='Menunggu keputusan item';
 else if(!busyMotion&&state.phase==='game_over')$('roll-help').textContent='Game Over';
 else if(!busyMotion&&state.phase==='lobby')$('roll-help').textContent='Game belum dimulai';
 else if(!busyMotion&&me?.winner)$('roll-help').textContent='Kamu sudah finis!';
 else if(!busyMotion)$('roll-help').textContent='Menunggu '+profileText(state.players.find(p=>p.id===state.currentId));
 if(!busyMotion)renderReward();
}
async function runMotion(record){
 if(record.running||!record.queue.length)return;record.running=true;record.layer.parentElement?.setAttribute('data-motion-running','true');const generation=record.generation;refreshMotionControls();
 try{
  while(record.queue.length&&generation===record.generation){
   if(document.hidden||reducedMotion()||!record.layer.isConnected){record.queue.length=0;break}
   const speed=record.queue.length>8?.55:record.queue.length>4?.80:1,event=record.queue.shift();
   if(event.turn&&event.currentId){record.displayTurn={turn:event.turn,id:event.currentId};refreshMotionControls()} 
   if(event.type==='dice'){await applyDiceFace(event.value,true,record);continue}
   if(event.type==='fx'){showMotionFx(record,event.label);continue}
   if(event.type==='move'){
    const next=record.queue[0];
    if(event.movement.source==='Swap'&&next?.type==='move'&&next.movement.source==='Swap'&&event.movement.from===next.movement.to&&event.movement.to===next.movement.from&&event.movement.playerId!==next.movement.playerId){record.queue.shift();await Promise.all([moveToken(record,event.movement,speed,generation),moveToken(record,next.movement,speed,generation)])}
    else await moveToken(record,event.movement,speed,generation);
    if(record.tempo==='relaxed'&&record.queue.length<5&&generation===record.generation)await new Promise(resolve=>setTimeout(resolve,110));
   }
  }
 }finally{if(generation===record.generation){record.running=false;record.layer.parentElement?.removeAttribute('data-motion-running');snapMotion(record);refreshMotionControls();updateTimer()}}
}
function receiveMotion(record,game){
 record.tempoFactor=TEMPO_FACTOR[game.settings.tempo]||TEMPO_FACTOR.relaxed;record.tempo=game.settings.tempo||'relaxed';
 const frames=game.recentFrames||[],lastFrame=frames.at(-1),latestDice=[...frames].reverse().find(f=>f.dice!=null)?.dice??game.dice??null;
 if(game.matchId!==record.matchId||game.phase==='lobby'){
  cancelMotion(record,false);record.matchId=game.matchId;record.lastSeq=lastFrame?.seq||0;record.lastRoll=game.rollNumber;snapMotion(record);applyDiceFace(game.phase==='lobby'?null:latestDice);return;
 }
 if(reducedMotion()||document.hidden||selectedTab!=='play'||(frames.length===48&&record.lastSeq<frames[0].seq-1)){
  cancelMotion(record,false);record.lastSeq=lastFrame?.seq||record.lastSeq;record.lastRoll=game.rollNumber;snapMotion(record);applyDiceFace(latestDice);return;
 }
 for(const f of frames){if(f.seq<=record.lastSeq)continue;record.lastSeq=f.seq;
  if(f.rollNumber>record.lastRoll&&f.dice!=null){record.lastRoll=f.rollNumber;record.queue.push({type:'dice',value:f.dice,turn:f.turn,currentId:f.currentId})}
  if(f.movement)record.queue.push({type:'move',movement:f.movement,turn:f.turn,currentId:f.currentId});
  else if(f.text.includes('Mystery Box')&&f.text.includes('memperoleh'))record.queue.push({type:'fx',label:'🎁 Mystery Box'});
  else if(f.text.includes('Freeze Trap aktif'))record.queue.push({type:'fx',label:'🧊 Freeze Trap'});
  else if(f.text.includes('memblokir'))record.queue.push({type:'fx',label:'🛡️ Terlindungi'});
  else {const item=Object.keys(names).find(id=>f.text.endsWith(' menggunakan '+id));if(item)record.queue.push({type:'fx',label:names[item][0]+' '+names[item][1]});}
 }
 if(record.queue.length>MOTION.maxQueue){cancelMotion(record,false);record.lastRoll=game.rollNumber;snapMotion(record);applyDiceFace(latestDice);return}
 if(record.queue.length)runMotion(record);else if(!record.running)snapMotion(record);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){const record=boardCache.get($('game-board'));if(record)cancelMotion(record,true)}});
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
  const itemKey=JSON.stringify([game.boxes,game.bombs,game.freezeTraps]);if(record.itemKey!==itemKey){record.itemKey=itemKey;for(const c of Object.values(cells))c.replaceChildren();for(const n of game.boxes||[])cells[n]?.append(E('span','board-item gift','🎁'));for(const [n,t] of Object.entries(game.bombs||{})){const el=E('span','board-item bomb',(t.armed?'💣':'⚫')+(t.remainingHits>1?t.remainingHits:''));el.title='Land Mine';cells[n]?.append(el)}for(const n of Object.keys(game.freezeTraps||{})){const el=E('span','board-item freeze','🧊');el.title='Freeze Trap';cells[n]?.append(el)}}
  ensureMotionTokens(record,players);receiveMotion(record,game);return;
 }
 for(const c of Object.values(cells))c.replaceChildren();
 if(game){for(const [n,t] of Object.entries(game.bombs||{})){const el=E('span','board-item bomb','💣');el.title='Jebakan ranjau awal';cells[n]?.append(el)}for(const n of Object.keys(game.freezeTraps||{})){const el=E('span','board-item freeze','🧊');el.title='Jebakan beku awal';cells[n]?.append(el)}}
 const groups={};for(const p of players){if(p.position>0&&!p.forfeited)(groups[p.position]??=[]).push(p)}for(const [position,ps] of Object.entries(groups)){const stack=E('div','token-stack');stack.dataset.count=ps.length;ps.forEach(p=>stack.append(token(p.profile)));cells[position]?.append(stack)}
}
function profileText(p){return p?.profile?.nickname||'Player'}
function effectList(p){return [[p.locked,'🔒 Lock'],[p.shield,'🛡️ '+p.shield],[p.trapShield,'⚙️ '+p.trapShield],[p.reverse,'↩️ '+p.reverse],[p.breakLadder,'🪜 '+p.breakLadder],[p.freeze,'🧊 '+p.freeze],[p.extra,'🎲 '+p.extra],[p.anchor,'⚓'],[p.charm,'🍀 '+p.charm],[p.heavy,'🧱 '+p.heavy]].filter(x=>x[0]).map(x=>x[1])}
function applyState(newState){if(!newState)return;if(state&&newState.matchId===state.matchId&&newState.version<state.version)return;const changed=!state||state.version!==newState.version||state.matchId!==newState.matchId;state=newState;if(changed)renderRoom();}
function sessionStart(data){session={code:data.code,token:data.token,playerId:data.playerId};writeLocal('rung-session',session);state=null;lastChat=-1;applyState(data.state);setTab('play');toast('Room '+data.code+' siap')}
function resetSession(){const r=boardCache.get($('game-board'));if(r?.layer){cancelMotion(r,false);r.matchId=null}session=null;state=null;clearAttachment();$('media-dialog').close();$('media-large').removeAttribute('src');writeLocal('rung-session',null);$('reward-dialog').close();lastChat=-1;for(const url of mediaUrls.values())URL.revokeObjectURL(url);mediaUrls.clear();$('chat-feed').replaceChildren();setTab('play')}
async function createRoom(){try{$('create').disabled=true;updateProfile();const m=selectedMap();sessionStart(await api('/api/rooms','POST',{profile:getProfile(),settings:settings(),mapId:m.id,customMap:customMaps.find(x=>x.id===m.id)||null}));}catch(e){toast(e.message,true)}finally{$('create').disabled=false}}
async function joinRoom(){try{$('join').disabled=true;updateProfile();const code=$('join-code').value.trim().toUpperCase();if(!/^[0-9A-F]{6}$/.test(code))throw new Error('Kode room harus 6 karakter');sessionStart(await api('/api/join/'+code,'POST',{profile:getProfile()}));}catch(e){toast(e.message,true)}finally{$('join').disabled=false}}
async function poll(){if(!session||busy||polling)return;polling=true;try{const res=await api('/api/state/'+session.code+(state?'?since='+state.version:''),'GET',null,true);$('server-status').textContent='Rust online';applyState(res.state)}catch(e){$('server-status').textContent='Reconnect…';if(e.status===401||e.status===404){toast(e.message,true);resetSession()}}finally{polling=false}}
async function act(action){if(!session||!state||busy)return false;busy=true;try{const r=await api('/api/action/'+session.code,'POST',{actionId:uniqueId(),matchId:state.matchId,version:state.version,action},true);if(r.left){resetSession();return true}applyState(r.state);return true}catch(e){toast(e.message,true);if(e.status===401||e.status===404)resetSession();return false}finally{busy=false;poll()}}
function renderRoom(){
 if(!state||!session)return;syncRoomClass();const me=state.players.find(x=>x.id===session.playerId);if(!me){resetSession();return}const lobby=state.phase==='lobby',end=state.phase==='game_over',isHost=state.hostId===me.id,myTurn=state.currentId===me.id&&state.phase==='pre_roll'&&!me.winner&&!me.forfeited;
 $('room-title').textContent='Room '+state.code;$('room-mode').textContent=state.settings.mode==='classic'?'CLASSIC':'POWER UPS';$('board-mode').textContent=$('room-mode').textContent;$('room-sub').textContent=state.map.name+' · '+levelLabel(state.map.difficulty)+' · '+state.players.length+'/'+state.settings.maxPlayers+' players · '+(TEMPO_LABEL[state.settings.tempo]||'Santai')+(state.settings.hardcore?' · HARDCORE':'');
 $('lobby-banner').classList.toggle('hidden',!lobby);$('edit-profile').classList.toggle('hidden',!lobby);$('ready').textContent=me.ready?'Unready':'Ready';$('ready').classList.toggle('hidden',isHost);$('start').classList.toggle('hidden',!isHost);$('start').disabled=state.players.length<2||state.players.some(p=>p.id!==state.hostId&&!p.ready);$('lobby-message').textContent=state.players.length<2?'Butuh minimal dua pemain.':'Tunggu semua pemain non-host ready.';
 $('player-count').textContent=state.players.length+'/'+state.settings.maxPlayers;$('players').replaceChildren();
 for(const p of state.players){const card=E('div','player-card'+(p.id===state.currentId?' current':'')+(p.winner?' winner':''));card.append(token(p.profile));const info=E('div','info');info.append(E('b',null,profileText(p)+(p.id===me.id?' (You)':'')+(p.id===state.hostId?' ♛':'')+(p.bot?' 🤖':'')));info.append(E('small',null,p.winner?'🏆 Spectator':p.forfeited?'Forfeited':lobby?(p.ready?'✓ Ready':p.id===state.hostId?'Host':'Waiting'):'Petak '+p.position+' · '+p.rolls+' roll'));const ef=E('div','effects');for(const effect of effectList(p))ef.append(E('span','effect',effect));info.append(ef);card.append(info);if(lobby&&isHost&&p.id!==me.id){const kick=E('button','ghost','×');kick.title='Kick '+p.profile.nickname;kick.addEventListener('click',()=>act({type:'kick',player_id:p.id}));card.append(kick)}$('players').append(card)}
 $('ranking').replaceChildren();if(!state.rankings.length)$('ranking').append(E('small','muted','Belum ada pemenang.'));state.rankings.forEach((id,i)=>{const p=state.players.find(x=>x.id===id);if(p){const r=E('div','rank-item');r.append(E('span',null,['🥇','🥈','🥉'][i]||'#'+(i+1)),token(p.profile),E('span',null,p.profile.nickname));$('ranking').append(r)}});for(const id of state.forfeitRank||[]){const p=state.players.find(x=>x.id===id);if(p)$('ranking').append(E('div','rank-item',p.profile.nickname+' · Forfeit'))}if(end){const details=E('div','tip');for(const p of state.players){details.append(E('b',null,p.profile.nickname),E('p',null,p.rolls+' roll · '+p.boxes+' box · '+p.used+' item · '+p.snakes+' ular · '+p.ladders+' tangga · '+p.traps+' trap · '+p.skipped+' skip'))}$('ranking').append(details)}
 $('rematch').classList.toggle('hidden',!end||!isHost);$('replay-open').disabled=!state.replayCount;
 $('map-name').textContent=state.map.name;$('turn-label').textContent=lobby?'Siap di lobby':end?'Pertandingan selesai':'Turn '+state.turn+' · '+profileText(state.players.find(p=>p.id===state.currentId));$('ff').classList.toggle('hidden',!state.friendlyFire);$('ff').textContent='🔥 Friendly Fire aktif · '+state.friendlyFire+' turn tersisa';
 board($('game-board'),state.map,state.players,state);$('start-tokens').replaceChildren(E('span',null,'START:'));for(const p of state.players.filter(p=>p.position===0&&!p.forfeited))$('start-tokens').append(token(p.profile));$('roll').disabled=!myTurn;$('mobile-roll').disabled=!myTurn;$('roll-help').textContent=lobby?'Game belum dimulai':end?'Game Over':me.winner?'Kamu sudah finis!':state.phase==='decision'?'Menunggu keputusan item':myTurn?'Giliranmu, gunakan item atau roll.':'Menunggu '+profileText(state.players.find(p=>p.id===state.currentId));
 const inv=state.settings.mode==='powerups'&&state.settings.tacticalInventory&&!lobby;$('inventory-panel').classList.toggle('hidden',!inv);$('mobile-inventory').disabled=!inv;$('clear-inventory').disabled=!myTurn||!me.inventory.length;$('inventory-slots').replaceChildren();
 for(let i=0;i<3;i++){
  const item=me.inventory[i],slot=E('button','inventory-slot'+(item?' filled':''));
  if(item){
   const label=names[item]?.[1]||item;slot.append(E('b',null,names[item]?.[0]||'🎁'),E('span',null,label));slot.title=names[item]?.[2]||item;slot.addEventListener('click',()=>act({type:'use_item',slot:i}));
  }else slot.textContent='Empty';
  slot.disabled=!item||!myTurn;$('inventory-slots').append(slot)
 }
 $('activity-log').replaceChildren(...state.log.map(x=>E('div',null,x)));$('activity-log').scrollTop=$('activity-log').scrollHeight;$('latest-log').replaceChildren(...state.log.slice(-3).reverse().map((x,i)=>E('div',i===0?'latest-highlight':'',x)));
 renderChat();refreshMotionControls();updateTimer();
}
const PIP_MAP={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
function paintDicePips(face,value){const active=PIP_MAP[value||6]||[];Array.from(face.children).forEach((pip,i)=>pip.classList.toggle('on',active.includes(i)))}
function renderDie(value){const die=$('dice'),face=E('div','die-face'+(!value?' waiting':''));for(let i=0;i<9;i++)face.append(E('span','pip'));paintDicePips(face,value);die.replaceChildren(face);die.setAttribute('aria-label',value?'Hasil dadu '+value:'Belum roll')}
function updateTimer(){if(boardCache.get($('game-board'))?.running){$('timer').textContent='···';return}if(!state||!state.deadline){$('timer').textContent='–';return}const seconds=Math.max(0,state.deadline-Math.floor(Date.now()/1000));$('timer').textContent=seconds+'s'}
function renderReward(){
 if(!state||!session)return;
 const motion=boardCache.get($('game-board')),p=state.pending,dialog=$('reward-dialog');
 if(motion?.running){if(dialog.open)dialog.close();return}
 if(!p||p.playerId!==session.playerId){if(dialog.open)dialog.close();return}
 const blind=p.kind==='reward';
 const item=blind?['🎁','Mystery Box','Isi hadiah dirahasiakan. Use Now membuka dan memakai item, Keep membuka dan menyimpannya, Discard membuang tanpa mengetahui isinya.']:(names[p.item]||['🧊','Freeze','Pilih efek Freeze yang akan digunakan.']);
 $('reward-icon').textContent=item[0];$('reward-title').textContent=item[1]+(p.kind==='freeze'?' — pilih efek':'');$('reward-desc').textContent=item[2];
 const inventory=state.players.find(x=>x.id===session.playerId)?.inventory||[];
 const key=p.kind+'-'+state.turn+'-'+state.rollNumber+'-'+inventory.length;
 if($('reward-actions').dataset.key!==key){
  $('reward-actions').dataset.key=key;$('reward-actions').replaceChildren();
  const actions=p.kind==='freeze'?[['self','Self Freeze'],['trap','Freeze Trap']]:[['use','Use Now'],['keep','Keep'],['discard','Discard']];
  for(const [choice,label] of actions){
   const b=E('button',choice==='use'||choice==='trap'?'primary':'secondary',label);b.addEventListener('click',()=>act({type:'decision',choice}));
   if(choice==='keep'&&inventory.length>=3){b.disabled=true;b.title='Inventory penuh'}
   $('reward-actions').append(b)
  }
 }
 if(!dialog.open)dialog.showModal()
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
function renderChat(){
 const newest=state.chat.length?state.chat.at(-1).id:0;if(newest===lastChat)return;lastChat=newest;
 const feed=$('chat-feed'),isBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<75;
 const ids=new Set(state.chat.map(c=>String(c.id))),activeMedia=new Set(state.chat.map(c=>c.mediaId).filter(Boolean));
 for(const node of Array.from(feed.children))if(!ids.has(node.dataset.chatId))node.remove();
 for(const [id,url] of mediaUrls)if(!activeMedia.has(id)){if($('media-large').src===url)$('media-dialog').close();URL.revokeObjectURL(url);mediaUrls.delete(id)}
 if(!state.chat.length){feed.append(E('div','muted','Chat masih kosong. Kirim pesan atau gambar!'));return}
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
 if(isBottom||feed.scrollHeight<feed.clientHeight+100)feed.scrollTop=feed.scrollHeight;
}
function drawQuickChat(){const el=$('quick-chats');el.replaceChildren();const custom=readLocal('rung-quick-chat',[]);for(const text of ['GG!','Aduh!','Nice!','Waduh ular 😂','Semangat!',...custom]){const b=E('button',null,text);b.addEventListener('click',()=>act({type:'chat',text}));el.append(b)}const add=E('button',null,'+ Custom');add.addEventListener('click',()=>{const msg=prompt('Quick chat baru (maks. 40 karakter)', '');if(msg&&msg.trim()&&msg.trim().length<=40){custom.push(msg.trim());writeLocal('rung-quick-chat',custom.slice(-6));drawQuickChat();toast('Quick chat disimpan')}});el.append(add)}
function setupChat(){drawQuickChat();for(const e of config.emotes){const b=E('button');const img=E('img');img.src='/emotes/'+e+'.gif';img.alt=e;b.title=e;b.append(img);b.addEventListener('click',()=>act({type:'emote',name:e}));$('emote-row').append(b)}}
const CHAT_MAX_BYTES=5_000_000,CHAT_MAX_DIMENSION=2048,CHAT_MAX_SOURCE=30_000_000;
const CHAT_INPUT_TYPES=new Set(['image/png','image/jpeg','image/webp','image/gif','image/bmp','image/avif']);
let attachmentJob=0,attachmentProcessing=false,attachmentSending=false;
function updateAttachmentControls(){
 $('send-chat').disabled=attachmentProcessing||attachmentSending;
 $('send-chat').textContent=attachmentSending?'Mengirim…':'Kirim';
 $('attach-file').disabled=attachmentSending;
 $('attachment-clear').disabled=attachmentSending;
}
function clearAttachment(){
 attachmentJob++;attachmentProcessing=false;attachmentSending=false;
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
 if(attachmentProcessing||attachmentSending)return;
 if(attachment){
  const current=attachment,job=attachmentJob;attachmentSending=true;updateAttachmentControls();
  try{
   const data=await toBase64(current.blob);
   if(job!==attachmentJob||!session)return;
   // A media upload must not hold the gameplay action lock or pause polling.
   const active=session;
   const result=await api('/api/action/'+active.code,'POST',{actionId:uniqueId(),matchId:state.matchId,version:state.version,action:{type:'media',mime:current.blob.type,data}},true);
   if(session===active&&job===attachmentJob){applyState(result.state);clearAttachment();}
  }catch(e){if(job===attachmentJob)toast(e.message,true)}
  finally{if(job===attachmentJob){attachmentSending=false;updateAttachmentControls()}}
 }else{const text=$('chat-input').value.trim();if(text&&await act({type:'chat',text}))$('chat-input').value=''}
}
$('chat-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendChat()}});
function parsePairs(text){const pairs={};for(const line of text.split(/[\n,;]/)){if(!line.trim())continue;const m=line.trim().match(/^(\d{1,3})\s*(?:>|→|-)\s*(\d{1,3})$/);if(!m)throw new Error('Format salah: '+line);const a=+m[1],b=+m[2];if(a<1||a>99||b<1||b>100||pairs[a]!==undefined)throw new Error('Petak salah atau duplikat: '+a);pairs[a]=b}return pairs}
function editorMap(){return{id:'custom-draft',name:$('custom-name').value.trim(),difficulty:$('editor-level').value?'custom-'+$('editor-level').value:'custom',theme:$('custom-theme').value.trim(),palette:[$('pal-1').value,$('pal-2').value,$('pal-3').value],ladders:parsePairs($('custom-ladders').value),snakes:parsePairs($('custom-snakes').value)}}
let editorPreviewJob=0;
function updateEditorLevel(){
 const value=$('editor-level').value;$('editor-level-summary').textContent=levelCount(value,true);$('editor-generate').disabled=!value;
}
async function generateEditorLevel(){
 const difficulty=$('editor-level').value;if(!LEVELS[difficulty])return;
 const button=$('editor-generate');button.disabled=true;
 try{
  const r=await api('/api/map/random','POST',{difficulty,themeId:null}),m=r.map;
  const format=pairs=>Object.entries(pairs).map(([a,b])=>a+'>'+b).join('\n');
  $('custom-ladders').value=format(m.ladders);$('custom-snakes').value=format(m.snakes);
  await previewEditor();
 }catch(e){toast(e.message,true)}finally{button.disabled=!$('editor-level').value}
}
async function previewEditor(){
 const job=++editorPreviewJob;
 try{
  const m=editorMap();
  for(const [a,b] of Object.entries(m.ladders))if(+a>=b||m.snakes[a]!==undefined)throw new Error('Tangga harus naik & trigger tidak boleh sama');
  for(const [a,b] of Object.entries(m.snakes))if(+a<=b)throw new Error('Ular harus turun');
  if(m.difficulty!=='custom'){
   $('editor-result').textContent='Memvalidasi layout level…';
   const r=await api('/api/map/validate','POST',{map:m});if(job!==editorPreviewJob)return;
   board($('editor-board'),r.map,[],previewArena(r.map,'powerups'));$('editor-result').textContent='✓ '+levelLabel(r.map.difficulty)+' valid · '+r.map.startingMines.length+' bom · '+r.map.startingFreezeTraps.length+' freeze. Simpan jika cocok.';
  }else{board($('editor-board'),m,[]);$('editor-result').textContent='Preview lokal. Simpan untuk validasi server.'}
 }catch(e){if(job===editorPreviewJob)$('editor-result').textContent=e.message}
}
function refreshSavedMaps(){const el=$('saved-maps');el.replaceChildren();for(const m of customMaps){const row=E('div','saved-map-row');row.append(E('b',null,m.name));const btn=E('button','ghost','Hapus lokal');btn.addEventListener('click',()=>{customMaps=customMaps.filter(x=>x.id!==m.id);writeLocal('rung-maps',customMaps);refreshSavedMaps();refreshMaps()});row.append(btn);el.append(row)}}
async function saveCustom(){try{const m=editorMap();const r=await api('/api/map/validate','POST',{map:m});customMaps.push(r.map);customMaps=customMaps.slice(-20);writeLocal('rung-maps',customMaps);refreshMaps();refreshSavedMaps();$('map-select').value=r.map.id;renderHomeBoard();$('editor-result').textContent='✓ Map valid, tersimpan di browser.';board($('editor-board'),r.map,[],previewArena(r.map,'powerups'));toast('Map baru berhasil disimpan')}catch(e){$('editor-result').textContent=e.message;toast(e.message,true)}}
function buildCodex(){const grid=$('codex-grid');grid.replaceChildren();for(const item of config.powerups.items){const [icon,title,desc]=names[item.id];const card=E('article','panel codex-card');card.append(E('span','codex-icon',icon),E('h2',null,title),E('span','pill','Weight '+item.weight),E('p',null,desc));grid.append(card)}}
async function openReplay(){try{replay=await api('/api/replay/'+session.code,'GET',null,true);if(!replay.frames.length)throw new Error('Replay belum tersedia');$('replay-slider').max=replay.frames.length-1;$('replay-slider').value=0;drawReplay();$('replay-dialog').showModal()}catch(e){toast(e.message,true)}}
function drawReplay(){if(!replay)return;const frame=replay.frames[+$('replay-slider').value];if(!frame)return;const positions=new Map(frame.positions);board($('replay-board'),replay.map,replay.players.map(p=>({...p,position:positions.get(p.id)||0})));$('replay-label').textContent='Event '+(+ $('replay-slider').value+1)+'/'+replay.frames.length+' · Turn '+frame.turn+' · '+frame.text;}
function stopReplay(){clearInterval(replayTimer);replayTimer=null;$('replay-play').textContent='Play'}
function toggleReplay(){if(replayTimer){stopReplay();return}$('replay-play').textContent='Pause';replayTimer=setInterval(()=>{let n=+$('replay-slider').value;if(n>=replay.frames.length-1){stopReplay();return}$('replay-slider').value=n+1;drawReplay()},500)}
function downloadReplay(){if(!replay)return;const url=URL.createObjectURL(new Blob([JSON.stringify(replay,null,2)],{type:'application/json'}));const a=E('a');a.href=url;a.download='rung-replay-'+replay.matchId.slice(0,8)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}
function editProfile(){const p=state.players.find(p=>p.id===session.playerId).profile;$('edit-name').value=p.nickname;setSelect($('edit-avatar'),config.avatars);setSelect($('edit-color'),config.colors);setSelect($('edit-shape'),config.shapes);$('edit-avatar').value=p.avatar;$('edit-color').value=p.color;$('edit-shape').value=p.shape;$('profile-dialog').showModal()}
function bind(){
 $('guide-back').onclick=()=>setTab('play');
 document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>setTab(b.dataset.tab)));$('mode-classic').onclick=()=>setMode('classic');$('mode-powerups').onclick=()=>setMode('powerups');$('max-players').onchange=refreshBots;$('map-select').onchange=renderHomeBoard;$('random-map').onclick=generateRandomMap;$('map-level').onchange=generateRandomMap;$('random-theme').onchange=generateRandomMap;$('editor-level').onchange=updateEditorLevel;$('editor-generate').onclick=generateEditorLevel;$('map-preview-jump').onclick=()=>$('home-board').scrollIntoView({behavior:reducedMotion()?'instant':'smooth',block:'center'});$('bomb-opt').onchange=()=> $('bomb-limit-label').classList.toggle('hidden',!$('bomb-opt').checked);$('bomb-limit').oninput=()=>$('bomb-value').value=$('bomb-limit').value;$('create').onclick=createRoom;$('join').onclick=joinRoom;$('save-preset').onclick=savePreset;$('preset-select').onchange=loadPreset;
 $('roll').onclick=()=>act({type:'roll'});$('mobile-roll').onclick=()=>{document.body.classList.remove('drawer-chat','drawer-inventory');act({type:'roll'})};$('mobile-inventory').onclick=()=>{document.body.classList.remove('drawer-chat');document.body.classList.toggle('drawer-inventory')};$('mobile-chat').onclick=()=>{document.body.classList.remove('drawer-inventory');document.body.classList.toggle('drawer-chat')};document.querySelectorAll('[data-close-drawer]').forEach(b=>b.addEventListener('click',()=>document.body.classList.remove('drawer-chat','drawer-inventory')));$('ready').onclick=()=>act({type:'ready',ready:!state.players.find(x=>x.id===session.playerId).ready});$('start').onclick=()=>act({type:'start'});$('leave').onclick=()=>{if(confirm('Keluar dari room?'))act({type:'leave'})};$('rematch').onclick=()=>act({type:'rematch'});$('clear-inventory').onclick=()=>{if(confirm('Hapus semua item?'))act({type:'clear_inventory'})};
 $('copy-room').onclick=async()=>{const link=location.origin+'/?room='+state.code;try{await navigator.clipboard.writeText(link);toast('Invite link disalin')}catch{prompt('Copy invite link:',link)}};
 $('send-chat').onclick=sendChat;$('editor-preview').onclick=previewEditor;$('editor-save').onclick=saveCustom;$('replay-open').onclick=openReplay;$('replay-close').onclick=()=>{$('replay-dialog').close();stopReplay()};$('replay-dialog').addEventListener('close',stopReplay);$('replay-slider').oninput=drawReplay;$('replay-play').onclick=toggleReplay;$('replay-download').onclick=downloadReplay;$('edit-profile').onclick=editProfile;$('profile-cancel').onclick=()=>$('profile-dialog').close();$('profile-save').onclick=async()=>{if(await act({type:'update_profile',profile:{nickname:$('edit-name').value,avatar:$('edit-avatar').value,color:$('edit-color').value,shape:$('edit-shape').value}}))$('profile-dialog').close()};
}
async function init(){try{config=await api('/api/config');$('server-status').textContent='Rust online';initProfile();for(const m of config.maps)option($('random-theme'),m.id,m.name);updateEditorLevel();refreshMaps();refreshBots();refreshPresets();refreshSavedMaps();buildCodex();setupChat();bind();const code=new URLSearchParams(location.search).get('room');if(code)$('join-code').value=code;if(session){await poll();setTab('play')}else setTab('play');setInterval(poll,800);setInterval(updateTimer,250)}catch(e){$('server-status').textContent='Offline';toast('Server tidak tersedia: '+e.message,true)}}
init();

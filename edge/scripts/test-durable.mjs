// Real local workerd (SQLite-backed Durable Objects), not a mock D1/R2 test.
// Run after a Durable Objects build. Install miniflare or point DICE_MINIFLARE
// at the version bundled in the pinned Wrangler installation.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const {Miniflare}=await import(process.env.DICE_MINIFLARE||'miniflare');
const root=resolve(import.meta.dirname,'..'),base=resolve(root,'dist/durable'),name='dice-cube-edge';
const config={name,compatibilityDate:'2026-12-17',manifest:{mainModule:'index.mjs',modulesRoot:base,modules:{
 'index.mjs':{type:'esm',contents:readFileSync(resolve(base,'index.mjs'),'utf8')},
 'durable-store.mjs':{type:'esm',contents:readFileSync(resolve(base,'durable-store.mjs'),'utf8')},
 'rung.wasm':{type:'wasm',contents:new Uint8Array(readFileSync(resolve(base,'rung.wasm')))}
}},env:{
 GAME_STORE:{type:'durable-object',worker:name,exportName:'GameStore'},
 MEDIA_STORE:{type:'durable-object',worker:name,exportName:'MediaStore'}
},exports:{GameStore:{type:'durable-object',storage:'sqlite'},MediaStore:{type:'durable-object',storage:'sqlite'}}};
const mf=new Miniflare({workers:[{config}],port:0,enableDevRegistry:false,unsafeInspectDurableObjects:true});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function request(p,b,t,status=200,raw=false){
 const res=await mf.dispatchFetch('http://worker.local'+p,{method:b===undefined?'GET':'POST',headers:{...(b===undefined?{}:{'content-type':'application/json'}),...(t?{authorization:'Bearer '+t}:{})},...(b===undefined?{}:{body:JSON.stringify(b)})});
 if(res.status!==status)throw new Error(p+' got '+res.status+' expected '+status+': '+(await res.text()).slice(0,200));
 return raw?Buffer.from(await res.arrayBuffer()):res.json();
}
try{
 assert.equal((await request('/health',undefined,undefined,200,true)).toString(),'ok');
 for(const [p,f] of [['/','index.html'],['/app.js','app.js'],['/style.css','style.css']])assert((await request(p,undefined,undefined,200,true)).equals(readFileSync(resolve(root,'web',f))));
 const cfg=await request('/api/config');
 assert.equal(cfg.realtime,'polling-v1');assert.equal(cfg.maps.length,5);assert.equal(cfg.powerups.items.length,16);
 const profile=i=>({nickname:i<2?'Same name':'DO QA '+i,avatar:cfg.avatars[i],color:cfg.colors[i],shape:cfg.shapes[i]});
 const settings={mode:'powerups',maxPlayers:6,hardcore:false,tacticalInventory:true,bombLanding:false,bombLandingLimit:20,bots:0,tempo:'relaxed',turnOrder:'join'};

 const portalGroup=(groups,n=6)=>Object.fromEntries(groups.flatMap(([start,end])=>Array.from({length:n},(_,i)=>[start+i+1,end])));
 const forced={...cfg.maps[0],id:'custom-draft',name:'Emerald Meadow',difficulty:'custom',startingMines:[],startingFreezeTraps:[],ladders:portalGroup([[0,41],[41,82],[82,100]]),snakes:{}};
 const almost={...forced,ladders:portalGroup([[0,30],[30,60],[60,100]],5)};
 const late={...forced,ladders:portalGroup([[0,40],[40,81],[60,100]]),snakes:portalGroup([[81,74],[74,67],[67,60]])};
 for(const [map,message] of [[forced,'kemenangan cepat'],[almost,'kemenangan cepat'],[late,'terlalu terkunci']]){
  const denied=await request('/api/map/validate',{map},undefined,400);
  assert(denied.error.includes(message),JSON.stringify(denied));
  const createDenied=await request('/api/rooms',{profile:profile(0),settings,mapId:'emerald-meadow',customMap:map},undefined,400);
  assert(createDenied.error.includes(message),JSON.stringify(createDenied));
 }
 const fair={...forced,ladders:{6:36,42:70,76:100}};
 const valid=await request('/api/map/validate',{map:fair});
 assert(valid.map.id.startsWith('custom-'));
 console.log('PASS: exact and near funnels denied by preview and direct Create; rare shortcut accepted');
 const random=await request('/api/map/random',{difficulty:'extreme',themeId:'frozen-peaks'});
 const host=await request('/api/rooms',{profile:profile(0),settings,mapId:random.map.id,customMap:null});
 const code=host.code,players=[host];
 for(let i=1;i<6;i++)players.push(await request('/api/join/'+code,{profile:profile(i)}));
 assert.equal(players[1].state.players[1].profile.nickname,'Same name 2');
 const state=async p=>(await request('/api/state/'+code,undefined,p.token)).state;
 async function action(p,a,s,id=crypto.randomUUID(),status=200){
  s=s||await state(p);return request('/api/action/'+code,{actionId:id,matchId:s.matchId,version:s.version,action:a},p.token,status);
 }
 const initial=await state(host);assert.equal(initial.players.length,6);assert(initial.players.every(p=>!('token' in p)));
 await request('/api/state/'+code,undefined,'0'.repeat(32),401);
 for(const p of players.slice(1))await action(p,{type:'ready',ready:true});
 const started=(await action(host,{type:'start'})).state;
 await pause(Math.max(0,started.openingUntilMs-Date.now(),started.motionUntilMs-Date.now())+150);
 const current=players.find(p=>p.playerId===started.currentId),other=players.find(p=>p!==current);
 await action(other,{type:'roll'},null,undefined,400);
 const s=await state(current),aid=crypto.randomUUID(),after=(await action(current,{type:'roll'},s,aid)).state;
 assert.equal(after.rollNumber,1);
 const duplicate=(await action(current,{type:'roll'},s,aid)).state;assert.equal(duplicate.rollNumber,1);
 const peer=await state(other);assert.equal(peer.rollNumber,1);
 assert.deepEqual(peer.recentFrames.filter(f=>f.movement).map(f=>f.movement),duplicate.recentFrames.filter(f=>f.movement).map(f=>f.movement));
 console.log('PASS workerd: unchanged UI, random map, six sessions, duplicate names, private tokens, ready/start, authoritative roll and idempotency');
 // Simultaneous chat must not overwrite unrelated state updates.
 const chats=await Promise.all(players.slice(0,3).map((p,i)=>action(p,{type:'chat',text:'parallel '+i})));
 assert(chats.every(c=>c.state));
 const allChat=(await state(host)).chat.map(c=>c.text);
 assert([0,1,2].every(i=>allChat.includes('parallel '+i)));
 const gif=readFileSync(resolve(root,'web/emotes/gg.gif'));
 await action(host,{type:'media',mime:'image/gif',data:gif.toString('base64')});
 let msg=(await state(other)).chat.at(-1);
 assert((await request('/api/media/'+code+'/'+msg.mediaId,undefined,other.token,200,true)).equals(gif));
 await request('/api/media/'+code+'/'+msg.mediaId,undefined,'0'.repeat(32),401);
 await action(host,{type:'media',mime:'image/gif',data:Buffer.from('<html>not gif</html>').toString('base64')},null,undefined,400);
 // Test a valid large GIF with a long comment extension, preserving the
 // original image. It spans multiple durable SQLite chunks.
 const target=4_900_000,parts=[gif.subarray(0,-1),Buffer.from([0x21,0xfe])];
 let rest=target-gif.length-3;
 while(rest>1){const n=Math.min(255,rest-1);parts.push(Buffer.from([n]),Buffer.alloc(n,65));rest-=n+1;}
 parts.push(Buffer.from([0,0x3b]));
 const large=Buffer.concat(parts);assert(large.length>4_800_000&&large.length<=5_000_000);
 await action(host,{type:'media',mime:'image/gif',data:large.toString('base64')});
 msg=(await state(other)).chat.at(-1);
 assert((await request('/api/media/'+code+'/'+msg.mediaId,undefined,other.token,200,true)).equals(large));
 await mf.unsafeEvictDurableObject(name,'GameStore',{name:'dice-cube-game-v1'});
 await mf.unsafeEvictDurableObject(name,'MediaStore',{name:code});
 assert.equal((await state(other)).rollNumber,1);
 assert((await request('/api/media/'+code+'/'+msg.mediaId,undefined,other.token,200,true)).equals(large));
 console.log('PASS workerd: parallel chat, GIF privacy, fake media rejected, 4.9 MB GIF chunked correctly; room and bytes survive both object evictions');
 const replays=await request('/api/replay/'+code,undefined,host.token);assert(replays.frames.length>=3);
 // Independent media room is not authorized to retrieve the first room's data.
 const solo=await request('/api/rooms',{profile:profile(0),settings:{...settings,mode:'classic',maxPlayers:2,bots:1,tacticalInventory:false},mapId:'emerald-meadow'});
 await request('/api/media/'+code+'/'+msg.mediaId,undefined,solo.token,401);
 console.log('PASS workerd: replay and cross-room media isolation');
 const db=await mf.unsafeGetDurableObjectStorage(name,'GameStore',{name:'dice-cube-game-v1'});
 const media=await mf.unsafeGetDurableObjectStorage(name,'MediaStore',{name:code});
 assert((await media.exec('SELECT COUNT(*) AS n FROM media'))[0].n>=2);
 for(const p of players){
  const r=await action(p,{type:'leave'});assert(r.left);
 }
 await request('/api/state/'+code,undefined,host.token,404);
 assert.equal((await db.exec('SELECT COUNT(*) AS n FROM rooms WHERE code=?',code))[0].n,0);
 assert.equal((await media.exec('SELECT COUNT(*) AS n FROM media'))[0].n,0);
 assert.equal((await media.exec('SELECT COUNT(*) AS n FROM media_chunks'))[0].n,0);
 assert.equal((await db.exec('SELECT COUNT(*) AS n FROM pending_media_cleanup WHERE code=?',code))[0].n,0);
 console.log('PASS workerd: last human leaves; room, tokens, chat/replay and all media chunks immediately removed');
 // Deterministic real-DO alarm test: advance the persisted heartbeat to
 // 299 seconds ago, then issue a public invite peek (does not refresh it).
 await db.exec('UPDATE rooms SET touched=? WHERE code=?',Math.floor(Date.now()/1000)-299,solo.code);
 await request('/api/invite/'+solo.code);
 await pause(2200);
 assert.equal((await db.exec('SELECT COUNT(*) AS n FROM rooms WHERE code=?',solo.code))[0].n,0);
 await request('/api/state/'+solo.code,undefined,solo.token,404);
 console.log('PASS workerd: 5-minute idle alarm removes room without client polling');
 // Put an isolated room into the last second of the normal Continue window.
 const a=await request('/api/rooms',{profile:profile(0),settings:{...settings,maxPlayers:2},mapId:'emerald-meadow'});
 const b=await request('/api/join/'+a.code,{profile:profile(1)});
 const saved=JSON.parse((await db.exec('SELECT state FROM rooms WHERE code=?',a.code))[0].state);
 saved.room.phase='game_over';saved.room.continueDeadline=Math.floor(Date.now()/1000)+1;
 saved.room.players.forEach(p=>p.continuing=false);
 await db.exec('UPDATE rooms SET state=?,revision=revision+1 WHERE code=?',JSON.stringify(saved),a.code);
 await request('/api/invite/'+a.code);
 await pause(2200);
 assert.equal((await db.exec('SELECT COUNT(*) AS n FROM rooms WHERE code=?',a.code))[0].n,0);
 await request('/api/state/'+a.code,undefined,b.token,404);
 console.log('PASS workerd: expired Continue window closes the inactive match with no polling');
 const c=await request('/api/rooms',{profile:profile(0),settings:{...settings,maxPlayers:2},mapId:'emerald-meadow'});
 const d=await request('/api/join/'+c.code,{profile:profile(1)});
 const s1=(await request('/api/state/'+c.code,undefined,c.token)).state;
 await request('/api/action/'+c.code,{actionId:crypto.randomUUID(),matchId:s1.matchId,version:s1.version,action:{type:'chat',text:'Keep this chat across Continue'}},c.token);
 const nextSaved=JSON.parse((await db.exec('SELECT state FROM rooms WHERE code=?',c.code))[0].state);
 nextSaved.room.phase='game_over';nextSaved.room.continueDeadline=Math.floor(Date.now()/1000)+1;
 nextSaved.room.players.forEach(p=>p.continuing=true);
 await db.exec('UPDATE rooms SET state=?,revision=revision+1 WHERE code=?',JSON.stringify(nextSaved),c.code);
 await request('/api/invite/'+c.code);
 await pause(2200);
 const continued=(await request('/api/state/'+c.code,undefined,d.token)).state;
 assert.equal(continued.phase,'lobby');
 assert(continued.chat.some(x=>x.text==='Keep this chat across Continue'));
 console.log('PASS workerd: two continuing players retain the lobby and chat rather than deleting it');

 // New security QA uses a separate room and genuine session tokens. The
 // ordinary player must remain unaffected when another player abuses polling.
 const guardA=await request('/api/rooms',{profile:profile(2),settings:{...settings,maxPlayers:2},mapId:'emerald-meadow'});
 const guardB=await request('/api/join/'+guardA.code,{profile:profile(3)});
 const guardState='/api/state/'+guardA.code;
 let banned=null;
 for(let i=0;i<90;i++){
  const res=await mf.dispatchFetch('http://worker.local'+guardState,{headers:{authorization:'Bearer '+guardA.token}});
  const data=await res.json();if(res.status===429&&data.retryAfter>=50){banned=data;break}
  assert([200,429].includes(res.status));
 }
 assert(banned,'excessive polling must trigger session cooldown');
 const healthy=(await request(guardState,undefined,guardB.token)).state;
 const sendGuard=(p,s,a,status=200)=>request('/api/action/'+guardA.code,{actionId:crypto.randomUUID(),matchId:s.matchId,version:s.version,action:a},p.token,status);
 await sendGuard(guardA,healthy,{type:'start'},429);
 const ready=(await sendGuard(guardB,healthy,{type:'ready',ready:true})).state;
 await sendGuard(guardA,ready,{type:'leave'});
 const remaining=(await request(guardState,undefined,guardB.token)).state;
 await sendGuard(guardB,remaining,{type:'leave'});
 await request(guardState,undefined,guardB.token,404);
 console.log('PASS workerd: repeated polling blocked temporarily, other session works, leave and deletion preserved');
}finally{await mf.dispose()}

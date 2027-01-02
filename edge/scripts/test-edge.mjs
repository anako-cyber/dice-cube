import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {makeWorker} from '../worker/runtime.mjs';
import assert from 'node:assert/strict';
const sqlite=new DatabaseSync(':memory:');
// Virtual time only inside isolated HTTP harness; preserve real production scheduler.
const realNow=Date.now.bind(Date);let clockAdvance=0;Date.now=()=>realNow()+clockAdvance;
const settle=s=>{clockAdvance+=Math.max(0,(s.motionUntilMs||0)-Date.now(),(s.openingUntilMs||0)-Date.now())+30};
for(const f of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(sql){const stmt=sqlite.prepare(sql);return {bind(...values){return {async first(){return stmt.get(...values)||null},async all(){return {results:stmt.all(...values)}},async run(){return {meta:{changes:Number(stmt.run(...values).changes)}}}}}}}};
const blobs=new Map(),bucket={
 async put(key,bytes,opts){blobs.set(key,{body:new Uint8Array(bytes),opts})},
 async get(key){return blobs.get(key)||null},
 async delete(keys){for(const key of Array.isArray(keys)?keys:[keys])blobs.delete(key)},
 async list({prefix}){return{objects:[...blobs.keys()].filter(x=>x.startsWith(prefix)).map(key=>({key}))}}
};
const env={DB:db,BUCKET:bucket},ctx={waitUntil(p){p.catch(()=>{})}};
const wasm=new WebAssembly.Module(readFileSync('target/wasm32-unknown-unknown/release/rung_edge.wasm'));
const worker=makeWorker(wasm,{},Date.now()+3600000);
const api=async(path,body,token,expected=200,raw=false)=>{
 const headers={};if(body!==undefined)headers['content-type']='application/json';if(token)headers.authorization='Bearer '+token;
 const response=await worker.fetch(new Request('https://test.invalid'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 if(response.status!==expected)throw Error(path+' expected '+expected+' got '+response.status+' '+await response.text());
 return raw?new Uint8Array(await response.arrayBuffer()):await response.json()
};
const cfg=await api('/api/config');
assert.equal(cfg.maps.length,5);
assert.equal(cfg.realtime,'polling-v1');
const random=await api('/api/map/random',{difficulty:'extreme',themeId:'frozen-peaks'});
assert.equal(Object.keys(random.map.snakes).length,15);
const prof=i=>({nickname:'Tester '+i,avatar:cfg.avatars[i],color:cfg.colors[i],shape:cfg.shapes[i]});
const settings={mode:'powerups',maxPlayers:6,hardcore:false,tacticalInventory:true,bombLanding:false,bombLandingLimit:20,bots:0,tempo:'relaxed'};
const host=await api('/api/rooms',{profile:prof(0),settings,mapId:random.map.id,customMap:null});
const code=host.code,players=[host];
for(let i=1;i<6;i++)players.push(await api('/api/join/'+code,{profile:i===1?{...prof(i),nickname:'Tester 0'}:prof(i)}));
assert.equal(players[1].state.players.find(p=>p.id===players[1].playerId).profile.nickname,'Tester 0 2');
const invitation=await api('/api/invite/'+code);
assert.equal(invitation.room.players.length,6);assert.equal(invitation.room.availableSlots,0);
assert(invitation.room.players.every(p=>!('token' in p)&&!('inventory' in p)));
const state=async p=>(await api('/api/state/'+code,undefined,p.token)).state;
const action=async(p,a,expected=200,prior=null,id=crypto.randomUUID())=>{
 const st=prior||await state(p);return api('/api/action/'+code,{actionId:id,matchId:st.matchId,version:st.version,action:a},p.token,expected)
};
let s=await state(host);
assert.equal(s.players.length,6);
assert(s.players.every(p=>!('token'in p)&&!('rate'in p)&&!('lastSeen'in p)&&!('actionReceipt'in p)&&!('browserId'in p)&&!('deferredMines'in p)&&!('luckyChance'in p)));
assert(!('replay'in s)&&!('queue'in s)&&!('current'in s)&&!('touched'in s));
await api('/api/state/'+code,undefined,'0'.repeat(32),401);
for(const p of players.slice(1))await action(p,{type:'ready',ready:true});
s=(await action(host,{type:'start'})).state;
assert.equal(Object.keys(s.bombs).length,10);assert.equal(Object.keys(s.freezeTraps).length,5);
settle(s);
const current=players.find(p=>p.playerId===s.currentId),other=players.find(p=>p!==current);
await action(other,{type:'roll'},400);
await action(current,{type:'roll',position:100,dice:6},422);
const aid=crypto.randomUUID(),before=await state(current),after=(await action(current,{type:'roll'},200,before,aid)).state;
assert.equal(after.rollNumber,1);
const again=(await action(current,{type:'roll'},200,before,aid)).state;
assert.equal(again.rollNumber,1);
const delta=await api('/api/state/'+code+'?since='+again.version,undefined,current.token);
assert(delta.unchanged);
await action(host,{type:'chat',text:'hello from host'});
assert.equal((await state(other)).chat.at(-1).text,'hello from host');
const gif=readFileSync('web/emotes/gg.gif');
await action(host,{type:'media',mime:'image/gif',data:gif.toString('base64')});
let msg=(await state(other)).chat.at(-1);
const remote=await api('/api/media/'+code+'/'+msg.mediaId,undefined,other.token,200,true);
assert(Buffer.from(remote).equals(gif));
await api('/api/media/'+code+'/'+msg.mediaId,undefined,'0'.repeat(32),401);
await action(host,{type:'media',mime:'image/gif',data:Buffer.from('<html>fake gif</html>').toString('base64')},400);
// Deterministic storage fixture in isolated test DB, never exposed in public runtime.
const persisted=JSON.parse(sqlite.prepare('SELECT state FROM rooms WHERE code=?').get(code).state);
const ownerIndex=persisted.room.players.findIndex(p=>p.id===host.playerId);
persisted.room.current=ownerIndex;persisted.room.phase='decision';persisted.room.pending={playerId:host.playerId,item:'shield',kind:'reward',source:'box',number:1};
persisted.room.motionUntilMs=Date.now();persisted.room.openingUntilMs=Date.now();
persisted.room.players[ownerIndex].freeze=0;persisted.room.resumeRoll=false;persisted.room.acted=false;persisted.room.queue=[];persisted.room.deadline=Math.floor(Date.now()/1000)+60;persisted.room.version++;
sqlite.prepare('UPDATE rooms SET state=?,revision=revision+1 WHERE code=?').run(JSON.stringify(persisted),code);
assert.equal((await state(host)).pending.item,null);assert.equal((await state(players[1])).pending.item,null);
const kept=(await action(host,{type:'decision',choice:'keep'})).state;
assert(kept.players.find(p=>p.id===host.playerId).inventory.includes('shield'));
settle(kept);
assert.equal((await state(players[1])).players.find(p=>p.id===host.playerId).inventory.length,0);
await action(host,{type:'discard_item',slot:0},422);
await action(players[1],{type:'clear_inventory'},400);
const cleared=(await action(host,{type:'clear_inventory'})).state;
assert.equal(cleared.players.find(p=>p.id===host.playerId).inventory.length,0);
console.log('PASS: blind reward on owner/guest reconnect, Keep reveals only owner, single discard rejected, Clear All only');
const replay=await api('/api/replay/'+code,undefined,host.token);
assert(replay.frames.length>=3);
const classic=await api('/api/rooms',{profile:prof(0),settings:{...settings,mode:'classic',maxPlayers:2,bots:1,tacticalInventory:false},mapId:random.map.id,customMap:null});
const c=await api('/api/action/'+classic.code,{actionId:crypto.randomUUID(),matchId:classic.state.matchId,version:classic.state.version,action:{type:'start'}},classic.token);
assert.equal(Object.keys(c.state.bombs).length,0);
assert.equal(Object.keys(c.state.freezeTraps).length,0);
await api('/api/state/'+code,undefined,classic.token,401);
console.log('PASS: Rust WASM/D1 CAS adapter, 6 sessions, private tokens/state, exact random difficulty, ready/start, authoritative roll/idempotency, delta sync, chat/GIF R2, fake media rejection, replay, Classic isolation');
// Legacy room data persists across deploy. Exercise V8 field shape without
// replacing tokens, inventory or existing player identity.
const legacy=await api('/api/rooms',{profile:prof(0),settings,mapId:'emerald-meadow',customMap:null});
const saved=JSON.parse(sqlite.prepare('SELECT state FROM rooms WHERE code=?').get(legacy.code).state);
for(const key of ['continueDeadline','continuedSession','gameplayVersion','motionUntilMs','openingUntilMs','originalHostId','presentedItems','previousParticipants'])delete saved.room[key];
for(const p of saved.room.players)for(const key of ['actionReceipt','browserId','chatActionIds','chatRate','continuing','deferredMines','departed','extraNext','heavyNoticePending','joinOrder','reverseNoticePending','wins'])delete p[key];
sqlite.prepare('UPDATE rooms SET state=?,revision=revision+1 WHERE code=?').run(JSON.stringify(saved),legacy.code);
const legacyState=(await api('/api/state/'+legacy.code,undefined,legacy.token)).state;
assert.equal(legacyState.players[0].id,legacy.playerId);
assert(!('token' in legacyState.players[0]));
const linked=await api('/api/join/'+legacy.code,{profile:prof(1)});
assert.equal(linked.state.players[0].id,legacy.playerId);
assert.equal(linked.state.players.length,2);
console.log('PASS: legacy V8 room schema resumes and preserves original identity and private token');

// Local abuse regression with actual Rust/Wasm API and simulated time.
const guardA=await api('/api/rooms',{profile:prof(0),settings:{...settings,maxPlayers:2},mapId:'emerald-meadow'});
const guardB=await api('/api/join/'+guardA.code,{profile:prof(1)});
const guardState='/api/state/'+guardA.code;
let banned=null;
for(let i=0;i<90;i++){
 const r=await worker.fetch(new Request('https://test.invalid'+guardState,{headers:{authorization:'Bearer '+guardA.token}}),env,ctx);
 const d=await r.json();assert([200,429].includes(r.status));
 if(r.status===429&&d.retryAfter>=50){banned=d;break}
}
assert(banned);
const healthy=(await api(guardState,undefined,guardB.token)).state;
const sendGuard=(p,s,a,status=200)=>api('/api/action/'+guardA.code,{actionId:crypto.randomUUID(),matchId:s.matchId,version:s.version,action:a},p.token,status);
await sendGuard(guardA,healthy,{type:'start'},429);
await sendGuard(guardB,healthy,{type:'ready',ready:true});
clockAdvance+=61000;
const recovered=(await api(guardState,undefined,guardA.token)).state;
assert(recovered);
await sendGuard(guardA,recovered,{type:'leave'});
const remaining=(await api(guardState,undefined,guardB.token)).state;
await sendGuard(guardB,remaining,{type:'leave'});
console.log('PASS Edge: temporary block applies to session and gameplay, unrelated player and recovery remain functional');
const rig={...cfg.maps[0],id:'custom-draft',name:'Emerald Meadow',ladders:Object.fromEntries([1,2,3,4,5,6].map(n=>[n,100])),snakes:{}};
await api('/api/map/validate',{map:rig},undefined,400);
await api('/api/rooms',{profile:prof(0),settings,mapId:'emerald-meadow',customMap:rig},undefined,400);
console.log('PASS Edge: rigged custom map rejected by validation and creation');

 const portalGroup=(groups,n=6)=>Object.fromEntries(groups.flatMap(([start,end])=>Array.from({length:n},(_,i)=>[start+i+1,end])));
 const forced={...cfg.maps[0],id:'custom-draft',name:'Emerald Meadow',difficulty:'custom',startingMines:[],startingFreezeTraps:[],ladders:portalGroup([[0,41],[41,82],[82,100]]),snakes:{}};
 const almost={...forced,ladders:portalGroup([[0,30],[30,60],[60,100]],5)};
 const late={...forced,ladders:portalGroup([[0,40],[40,81],[60,100]]),snakes:portalGroup([[81,74],[74,67],[67,60]])};
 for(const [map,message] of [[forced,'kemenangan cepat'],[almost,'kemenangan cepat'],[late,'terlalu terkunci']]){
  const denied=await api('/api/map/validate',{map},undefined,400);
  assert(denied.error.includes(message),JSON.stringify(denied));
  const createDenied=await api('/api/rooms',{profile:prof(0),settings,mapId:'emerald-meadow',customMap:map},undefined,400);
  assert(createDenied.error.includes(message),JSON.stringify(createDenied));
 }
 const fair={...forced,ladders:{6:36,42:70,76:100}};
 const valid=await api('/api/map/validate',{map:fair});
 assert(valid.map.id.startsWith('custom-'));
 console.log('PASS: exact and near funnels denied by preview and direct Create; rare shortcut accepted');

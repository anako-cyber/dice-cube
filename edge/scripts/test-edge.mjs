import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {makeWorker} from '../worker/runtime.mjs';
import assert from 'node:assert/strict';
const sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(sql){const stmt=sqlite.prepare(sql);return {bind(...values){return {async first(){return stmt.get(...values)||null},async all(){return {results:stmt.all(...values)}},async run(){return {meta:{changes:Number(stmt.run(...values).changes)}}}}}}}};
const blobs=new Map(),bucket={
 async put(key,bytes,opts){blobs.set(key,{body:new Uint8Array(bytes),opts})},
 async get(key){return blobs.get(key)||null},
 async delete(keys){for(const key of Array.isArray(keys)?keys:[keys])blobs.delete(key)},
 async list({prefix}){return{objects:[...blobs.keys()].filter(x=>x.startsWith(prefix)).map(key=>({key}))}}
};
const env={DB:db,BUCKET:bucket},ctx={waitUntil(p){p.catch(()=>{})}};
const wasm=new WebAssembly.Module(readFileSync('dist/server/rung.wasm'));
const worker=makeWorker(wasm,{},Date.now()+3600000);
const api=async(path,body,token,expected=200,raw=false)=>{
 const headers={};if(body!==undefined)headers['content-type']='application/json';if(token)headers.authorization='Bearer '+token;
 const response=await worker.fetch(new Request('https://test.invalid'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx);
 if(response.status!==expected)throw Error(path+' expected '+expected+' got '+response.status+' '+await response.text());
 return raw?new Uint8Array(await response.arrayBuffer()):await response.json()
};
const cfg=await api('/api/config');
assert.equal(cfg.maps.length,5);
const random=await api('/api/map/random',{difficulty:'extreme',themeId:'frozen-peaks'});
assert.equal(Object.keys(random.map.snakes).length,15);
const prof=i=>({nickname:'Tester '+i,avatar:cfg.avatars[i],color:cfg.colors[i],shape:cfg.shapes[i]});
const settings={mode:'powerups',maxPlayers:6,hardcore:false,tacticalInventory:true,bombLanding:false,bombLandingLimit:20,bots:0,tempo:'relaxed'};
const host=await api('/api/rooms',{profile:prof(0),settings,mapId:random.map.id,customMap:null});
const code=host.code,players=[host];
for(let i=1;i<6;i++)players.push(await api('/api/join/'+code,{profile:prof(i)}));
const state=async p=>(await api('/api/state/'+code,undefined,p.token)).state;
const action=async(p,a,expected=200,prior=null,id=crypto.randomUUID())=>{
 const st=prior||await state(p);return api('/api/action/'+code,{actionId:id,matchId:st.matchId,version:st.version,action:a},p.token,expected)
};
let s=await state(host);
assert.equal(s.players.length,6);
assert(s.players.every(p=>!('token'in p)&&!('rate'in p)&&!('lastSeen'in p)));
assert(!('replay'in s)&&!('queue'in s)&&!('current'in s)&&!('touched'in s));
await api('/api/state/'+code,undefined,'0'.repeat(32),401);
for(const p of players.slice(1))await action(p,{type:'ready',ready:true});
s=(await action(host,{type:'start'})).state;
assert.equal(Object.keys(s.bombs).length,10);assert.equal(Object.keys(s.freezeTraps).length,5);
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
persisted.room.current=ownerIndex;persisted.room.phase='decision';persisted.room.pending={playerId:host.playerId,item:'shield',kind:'reward'};
persisted.room.players[ownerIndex].freeze=0;persisted.room.resumeRoll=false;persisted.room.queue=[];persisted.room.deadline=Math.floor(Date.now()/1000)+60;persisted.room.version++;
sqlite.prepare('UPDATE rooms SET state=?,revision=revision+1 WHERE code=?').run(JSON.stringify(persisted),code);
assert.equal((await state(host)).pending.item,null);assert.equal((await state(players[1])).pending.item,null);
const kept=(await action(host,{type:'decision',choice:'keep'})).state;
assert(kept.players.find(p=>p.id===host.playerId).inventory.includes('shield'));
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

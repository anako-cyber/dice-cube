"""End-to-end HTTP integration against a compiled RUNG binary. Requires Python 3."""
import base64, json, os, pathlib, subprocess, sys, time, urllib.request, urllib.error, uuid, socket
root=pathlib.Path(__file__).resolve().parents[1]
binary=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else root/'target/debug/ular-tangga-v3'
with socket.socket() as s:
 s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
proc=subprocess.Popen([str(binary.resolve())],env={**os.environ,'BIND':f'127.0.0.1:{port}'},stdout=subprocess.DEVNULL)
base=f'http://127.0.0.1:{port}'
def http(path,data=None,token=None,expected=200,raw=False):
 hdr={'Accept':'application/json'}
 if token:hdr['Authorization']='Bearer '+token
 if data is not None:hdr['Content-Type']='application/json'
 req=urllib.request.Request(base+path,data=json.dumps(data).encode() if data is not None else None,headers=hdr)
 try:
  with urllib.request.urlopen(req,timeout=4) as r:
   b=r.read()
   assert r.status==expected,(path,r.status,expected,b[:100])
   return b if raw else json.loads(b)
 except urllib.error.HTTPError as e:
  b=e.read()
  assert e.code==expected,(path,e.code,expected,b[:250])
  return b
def state(p): return http('/api/state/'+p['code'],token=p['token'])['state']
def act(p,action,expected=200,aid=None,snap=None):
 st=snap or state(p)
 return http('/api/action/'+p['code'],{'actionId':aid or uuid.uuid4().hex,'matchId':st['matchId'],'version':st['version'],'action':action},p['token'],expected)
def create(profile,capacity=6,mode='classic',bots=0,custom=None,map_id='emerald-meadow',tempo='relaxed'):
 return http('/api/rooms',{'profile':profile,'settings':{'mode':mode,'maxPlayers':capacity,'hardcore':False,'tacticalInventory':mode=='powerups','bombLanding':False,'bombLandingLimit':20,'bots':bots,'tempo':tempo},'mapId':map_id,'customMap':custom})
try:
 for _ in range(100):
  try:
   urllib.request.urlopen(base+'/health',timeout=.2).close();break
  except Exception:time.sleep(.05)
 else:raise RuntimeError("server did not start")
 c=http('/api/config');assert len(c['maps'])==5 and len(c['powerups']['items'])==16
 def profile(i,n=None):return {'nickname':n or 'Tester '+str(i),'avatar':c['avatars'][i%len(c['avatars'])],'color':c['colors'][i%6],'shape':c['shapes'][i%6]}
 host=create(profile(0));code=host['code'];players=[host]
 for i in range(1,6):players.append(http('/api/join/'+code,{'profile':profile(i)}))
 http('/api/join/'+code,{'profile':profile(0,'Seventh')},expected=400)
 assert len(state(host)['players'])==6
 assert state(players[-1])['players'][-1]['id']==players[-1]['playerId']
 http('/api/state/'+code,token='0'*32,expected=401)
 for p in players[1:]:act(p,{'type':'ready','ready':True})
 started=act(host,{'type':'start'})['state'];assert started['phase']=='pre_roll'
 assert started['settings']['turnOrder']=='random' and started['openingUntilMs']==started['motionUntilMs']
 preview_current=next(p for p in players if p['playerId']==started['currentId'])
 act(preview_current,{'type':'roll'},expected=409)
 time.sleep(max(0,(started['openingUntilMs']-time.time()*1000)/1000)+.12)
 http('/api/join/'+code,{'profile':profile(0,'Late join')},expected=400)
 current=next(p for p in players if p['playerId']==started['currentId'])
 wrong=next(p for p in players if p['playerId']!=started['currentId'])
 act(wrong,{'type':'roll'},expected=400)
 # The client cannot supply forged dice, position, item, sender, or extra fields.
 st=state(current)
 act(current,{'type':'roll','dice':6,'position':100},expected=422,snap=st)
 act(current,{'type':'use_item','slot':0},expected=400)
 # replaying exact same action envelope is idempotent, no second roll.
 aid=uuid.uuid4().hex;pre=state(current)
 chat_id=uuid.uuid4().hex
 chat=act(current,{'type':'chat','text':'Concurrent chat'},aid=chat_id,snap=pre)['state']
 assert chat['version']>pre['version'] and chat['gameplayVersion']==pre['gameplayVersion']
 assert chat['ackChatId']==chat_id and chat['ackActionId']==pre['ackActionId']
 # Roll was composed before chat arrived; it is still authoritative and valid.
 after=act(current,{'type':'roll'},aid=aid,snap=pre)['state']
 assert after['ackActionId']==aid and after['ackChatId']==chat_id
 assert after['gameplayVersion']>pre['gameplayVersion']
 again=act(current,{'type':'roll'},aid=aid,snap=pre)['state'];assert after['rollNumber']==again['rollNumber']==1
 assert 1<=next(p for p in after['players'] if p['id']==current['playerId'])['position']<=100
 motion=[f['movement'] for f in after['recentFrames'] if f.get('movement')]
 assert motion and motion[0]['playerId']==current['playerId'] and motion[0]['from']==0
 assert motion[0]['source']=='dice' and 1<=motion[0]['to']<=6
 assert len(after['recentFrames'])<=48
 assert after['deadline']>=int(time.time())+31, 'Animation should not consume the next human clock'
 quiet=http('/api/state/'+code+'?since='+str(after['version']),token=current['token'])
 assert quiet['unchanged'] is True and quiet['version']==after['version']
 print('Sample state JSON bytes:',len(json.dumps(after,ensure_ascii=False,separators=(',',':')).encode()),'vs unchanged response:',len(json.dumps(quiet,separators=(',',':')).encode()))

 act(current,{'type':'roll'},expected=409,snap=pre)
 assert not after['boxes'] and not after['bombs']
 act(host,{'type':'chat','text':'Hello <img src=x onerror=alert(1)>'})
 act(host,{'type':'emote','name':'gg'})
 gif=(root/'web/emotes/gg.gif').read_bytes()
 act(host,{'type':'media','mime':'image/gif','data':base64.b64encode(gif).decode()})
 st=state(players[1]);message=st['chat'][-1];assert message['kind']=='media'
 assert http('/api/media/'+code+'/'+message['mediaId'],token=players[1]['token'],raw=True)==gif
 http('/api/media/'+code+'/'+message['mediaId'],token='0'*32,expected=401)
 act(host,{'type':'media','mime':'image/gif','data':base64.b64encode(b'<html>fake gif file</html>').decode()},expected=400)
 # Small lossless WebP generated in valid RIFF/VP8L form, bundled test fixture.
 webp=(root/'tests/sample.webp').read_bytes()
 act(host,{'type':'media','mime':'image/webp','data':base64.b64encode(webp).decode()})
 msg=state(players[1])['chat'][-1];assert http('/api/media/'+code+'/'+msg['mediaId'],token=players[1]['token'],raw=True)==webp
 # Exactly 5 MB, realistic RIFF container with ignorable metadata/padding.
 def padded_webp(size):
  n=size-len(webp)-8
  assert n>=0 and n%2==0
  payload=webp+b'JUNK'+n.to_bytes(4,'little')+b'\0'*n
  return payload[:4]+(len(payload)-8).to_bytes(4,'little')+payload[8:]
 big=padded_webp(5_000_000)
 act(host,{'type':'media','mime':'image/webp','data':base64.b64encode(big).decode()})
 msg=state(players[1])['chat'][-1]
 assert http('/api/media/'+code+'/'+msg['mediaId'],token=players[1]['token'],raw=True)==big
 too_big=padded_webp(5_000_002)
 act(host,{'type':'media','mime':'image/webp','data':base64.b64encode(too_big).decode()},expected=400)
 assert state(players[1])['chat'][-1]['mediaId']==msg['mediaId']
 print('PASS: exact 5 MB authenticated media round-trip; >5 MB rejected.')
 replay=http('/api/replay/'+code,token=host['token']);assert len(replay['frames'])>=3
 for p in state(host)['players']:assert 'token' not in p
 custom={**c['maps'][0],'id':'draft','name':'Test Map'}
 valid=http('/api/map/validate',{'map':custom})['map'];assert valid['id'].startswith('custom-')
 custom['ladders']['1']=2;custom['snakes']['2']=1
 http('/api/map/validate',{'map':custom},expected=400)
 # Reject both the reported map and nontrivial variants at both real HTTP
 # entry points, even with a forged official map identifier.
 def portals(groups,n=6):
  return {str(start+d):end for start,end in groups for d in range(1,n+1)}
 forced={**valid,'id':'emerald-meadow','difficulty':'custom','ladders':portals([(0,41),(41,82),(82,100)]),'snakes':{}}
 almost={**forced,'ladders':portals([(0,30),(30,60),(60,100)],5)}
 late={**forced,'ladders':portals([(0,40),(40,81),(60,100)]),'snakes':portals([(81,74),(74,67),(67,60)])}
 for bad_map,reason in [(forced,'kemenangan cepat'),(almost,'kemenangan cepat'),(late,'terlalu terkunci')]:
  error=json.loads(http('/api/map/validate',{'map':bad_map},expected=400))
  assert reason in error['error'],error
  error=json.loads(http('/api/rooms',{'profile':profile(3),'settings':{'mode':'classic','maxPlayers':2,'bots':1,'hardcore':False,'tacticalInventory':False,'bombLanding':False,'bombLandingLimit':20,'turnOrder':'join'},'mapId':'emerald-meadow','customMap':bad_map},expected=400))
  assert reason in error['error'],error
 fair={**forced,'ladders':{'6':36,'42':70,'76':100}}
 assert http('/api/map/validate',{'map':fair})['map']['id'].startswith('custom-')
 print('PASS: forced, near-forced and six-roll funnels rejected; rare shortcut allowed.')
 # Separate two-player Power Ups room with a bot; rooms share no records.
 solo=create(profile(3,'Practice'),2,'powerups',1,valid)
 assert len(state(solo)['players'])==2 and state(solo)['players'][1]['bot']
 assert len(state(solo)['chat'])==0
 http('/api/state/'+code,token=solo['token'],expected=401)
 st=act(solo,{'type':'start'})['state'];assert len(st['boxes'])==5
 assert state(solo)['map']['name']=='Test Map'
 # Random preset is previewed by server, then the exact layout is locked into room.
 rand1=http('/api/map/random',{})['map'];rand2=http('/api/map/random',{})['map']
 assert rand1['id']!=rand2['id'] and (rand1['snakes'],rand1['ladders'])!=(rand2['snakes'],rand2['ladders'])
 assert rand1['difficulty']=='medium' and len(rand1['snakes'])==6 and len(rand1['ladders'])==8
 assert len(rand1['startingMines'])==4 and len(rand1['startingFreezeTraps'])==2
 rp=create(profile(0,'Random Power'),2,'powerups',1,map_id=rand1['id'],tempo='relaxed')
 assert rp['state']['map']==rand1 and rp['state']['settings']['tempo']=='relaxed'
 rs=act(rp,{'type':'start'})['state']
 assert set(map(int,rs['bombs']))==set(rand1['startingMines'])
 assert set(map(int,rs['freezeTraps']))==set(rand1['startingFreezeTraps'])
 assert all(t['armed'] for t in rs['bombs'].values())
 currentp=next(p for p in rs['players'] if p['id']==rs['currentId'])
 # V20 shortened bot think time from six seconds to two (Relaxed).
 # Check the budget AFTER the shared opening, not wall-clock/network delay;
 # whole-second timestamps permit one second of rounding.
 expected=2 if currentp['bot'] else 30
 after_open=rs['deadline']-rs['openingUntilMs']//1000
 assert expected<=after_open<=expected+1, (currentp['bot'], after_open, expected)
 rc=create(profile(1,'Random Classic'),2,'classic',1,map_id=rand2['id'],tempo='fast')
 cs=act(rc,{'type':'start'})['state'];assert not cs['bombs'] and not cs['freezeTraps'] and not cs['boxes']
 assert cs['settings']['tempo']=='fast'
 # A client passing a copied generated map as custom cannot inject hazards.
 forged=create(profile(2,'Custom Attempt'),2,'powerups',1,custom=rand1)
 assert not forged['state']['map'].get('startingMines') and forged['state']['map']['id'].startswith('custom-')
 # Every level on every selectable theme has exact multipliers and a valid starting snapshot.
 levels=['easy','medium','hard','very_hard','extreme']
 for i,level in enumerate(levels,1):
  for theme in c['maps']:
   layout=http('/api/map/random',{'difficulty':level,'themeId':theme['id']})['map']
   assert layout['id'].startswith('random-'+theme['id']+'-') and layout['difficulty']==level
   assert len(layout['snakes'])==3*i and len(layout['ladders'])==8
   assert len(layout['startingMines'])==2*i and len(layout['startingFreezeTraps'])==i
  match=create(profile(0,'Level '+str(i)),2,'powerups',1,map_id=layout['id'])
  start=act(match,{'type':'start'})['state']
  assert start['map']==layout and len(start['bombs'])==2*i and len(start['freezeTraps'])==i
 # Template custom map preserves exact server-computed hazards from preview, never the ones submitted by the client.
 custom_level={**layout,'id':'draft','name':'Custom Extreme','difficulty':'custom-extreme','startingMines':[1,100]}
 validated=http('/api/map/validate',{'map':custom_level})['map']
 assert len(validated['startingMines'])==10 and len(validated['startingFreezeTraps'])==5
 assert not set(validated['startingMines'])&{1,100}
 forged_level={**validated,'startingMines':[1,100]}
 custom_room=create(profile(1,'Template'),2,'powerups',1,custom=forged_level)
 match=act(custom_room,{'type':'start'})['state']
 assert match['map']['startingMines']==validated['startingMines']
 assert match['map']['startingFreezeTraps']==validated['startingFreezeTraps']
 assert len(match['bombs'])==10 and len(match['freezeTraps'])==5
 classic_template=create(profile(2,'Classic Template'),2,'classic',1,custom=validated)
 statect=act(classic_template,{'type':'start'})['state'];assert not statect['bombs'] and not statect['freezeTraps']
 http('/api/map/validate',{'map':{**custom_level,'difficulty':'custom-easy'}},expected=400)
 http('/api/map/random',{'difficulty':'impossible'},expected=422)
 http('/api/map/random',{'difficulty':'easy','themeId':'unknown'},expected=400)
 print('PASS: 25 level/theme combinations; exact 1x–5x snakes/mines/freezes; custom preview parity; forged traps stripped/recomputed; Classic no traps.')
 print('PASS: Random preview/room parity, reroll variation, tempo deadlines, traps only Power Ups, forged custom trap fields stripped.')

 print('PASS: authoritative motion frames, unchanged-state delta, 6 independent HTTP sessions, capacity + reconnect, exact server roll, idempotency, stale/out-of-turn/forged requests rejected, room isolation, private sessions, GIF/WebP round-trip, invalid media rejection, chat, replay, custom map and 2-player practice.')
finally:
 proc.terminate()
 try:proc.wait(timeout=5)
 except subprocess.TimeoutExpired:proc.kill()

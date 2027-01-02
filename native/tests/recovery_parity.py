"""Local-only contract tests for recovered native and preserved original executable."""
import sys, time, asyncio
from urllib.parse import urlparse
import urllib.request as url, urllib.error, http.cookiejar, json,uuid,time,sys,types
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8781'
orig=base
class Client:
 def __init__(self,n):
  self.s=url.build_opener(url.HTTPCookieProcessor(http.cookiejar.CookieJar()));self.n=n;self.token=None;self.id=None;self.code=None
 def req(self,method,path,data=None,origin=True):
  h={'Origin':orig} if origin else {}
  if self.token:h['Authorization']='Bearer '+self.token
  h['Accept']='application/json'
  if data is not None:h['Content-Type']='application/json'
  q=url.Request(base+path,headers=h,method=method,data=None if data is None else json.dumps(data).encode())
  try:response=self.s.open(q,timeout=4)
  except urllib.error.HTTPError as e:response=e
  with response:
   raw=response.read();r=types.SimpleNamespace(status_code=response.code,ok=response.code<300,headers=response.headers)
  try:d=json.loads(raw)
  except:d=raw.decode(errors='replace')
  return r,d
 def profile(self,name=None,color='#abcdef'):
  return {'nickname':name or self.n,'avatar':'🐱','color':color,'shape':'circle'}
 def create(self,cap=4,mode='powerups',hard=False,tempo='relaxed'):
  r,d=self.req('POST','/api/rooms',{'profile':self.profile(),'settings':{'mode':mode,'maxPlayers':cap,'hardcore':hard,'tacticalInventory':mode=='powerups','bombLanding':False,'bombLandingLimit':20,'bots':0,'tempo':tempo},'mapId':'emerald-meadow','customMap':None})
  assert r.ok,(r.status_code,d);self.token=d['token'];self.id=d['playerId'];self.code=d['code'];return r,d
 def join(self,code):
  r,d=self.req('POST','/api/join/'+code,{'profile':self.profile()})
  if r.ok:self.token=d['token'];self.id=d['playerId'];self.code=d['code']
  return r,d
 def state(self):return self.req('GET','/api/state/'+self.code)[1]['state']
 def act(self,t,**args):
  s=self.state()
  if t in ('roll','continue','rematch','decision','use_item','clear_inventory') and s.get('motionUntilMs',0)>int(time.time()*1000):
   time.sleep(max(0,(s['motionUntilMs']-time.time()*1000)/1000)+.04);s=self.state()
  return self.req('POST','/api/action/'+self.code,{'actionId':uuid.uuid4().hex,'matchId':s['matchId'],'version':s['version'],'action':{'type':t,**args}})
def red(d):
 if isinstance(d,dict):return {k:red(v) for k,v in d.items() if k not in ['token','ticket','session']}
 if isinstance(d,list):return [red(x) for x in d]
 return d
def show(tag,r,d):
 print(tag,r.status_code, json.dumps(red(d if not isinstance(d,dict) or 'state' not in d else {k:v for k,v in d.items() if k!='state'}),ensure_ascii=False)[:500],flush=True)
assert urlparse(base).hostname in ('127.0.0.1','localhost','::1'), 'Local QA only'
def ok(result):
 r,d=result
 assert r.ok,(r.status_code,d)
 return d
def denied(result):
 r,d=result
 assert not r.ok,(r.status_code,d)
def player(state,c):
 return next(p for p in state['players'] if p['id']==c.id)
a,b,c,x=[Client(n) for n in ['A','B','C','X']]
r,d=a.create(3,mode='classic')
cookie=r.headers.get('Set-Cookie','')
assert all(s in cookie for s in ['HttpOnly','Secure','SameSite=Strict','Path=/api'])
assert 'token' not in d['state']['players'][0]
assert ok(x.req('GET','/api/invite/'+a.code))['status']=='lobby'
ok(b.join(a.code))
assert len({p['profile']['color'] for p in a.state()['players']})==2
denied(a.act('ready',ready=True))
denied(b.act('ready',ready=False))
ok(b.act('ready',ready=True))
denied(b.act('ready',ready=False))
ok(b.act('update_profile',profile=b.profile('B_new','#123456')))
assert player(a.state(),b)['ready']
s=ok(a.act('start'))['state']
assert s['phase']=='pre_roll' and s['openingUntilMs']==s['motionUntilMs']
# The original 30-second timer begins only after the shared turn-order opening.
assert 28<=s['deadline']-s['openingUntilMs']/1000<=31
ok(c.join(a.code))
assert player(a.state(),c)['ready'] and player(a.state(),c)['position']==0
ok(c.act('leave'))
assert player(a.state(),c)['departed']
assert ok(x.req('GET','/api/invite/'+a.code))['status']=='playing'
ok(a.act('leave'))
assert b.state()['phase']=='game_over'
assert ok(x.req('GET','/api/invite/'+b.code))['status']=='ended'
ok(b.act('leave'))
assert ok(x.req('GET','/api/invite/'+b.code))['status']=='missing'
print('PASS admission/Ready/profile/late join/forfeit/cleanup')
# Continue: a quick, varied legal custom map; all rolls remain real.
# The former deterministic QA funnel is now covered by rejection tests.
a,b,c,x=[Client(n) for n in ['A','B','C','X']]
m={'id':'test','name':'QA Finish','difficulty':'manual','theme':'test','palette':['#ffffff','#eeeeee','#123456'],'ladders':{str(start+d):destination for start,destination in [(0,30),(30,60),(60,100)] for d in range(1,5)},'snakes':{}}
d=ok(a.req('POST','/api/rooms',{'profile':a.profile(),'settings':{'mode':'classic','maxPlayers':4,'hardcore':False,'tacticalInventory':False,'bombLanding':False,'bombLandingLimit':20,'bots':0,'tempo':'fast'},'mapId':'test','customMap':m}))
a.token,a.id,a.code=d['token'],d['playerId'],d['code']
ok(b.join(a.code));ok(c.join(a.code));ok(b.act('ready',ready=True));ok(c.act('ready',ready=True));ok(a.act('start'))
for _ in range(240):
 s=a.state()
 if s['phase']=='game_over':break
 time.sleep(max(0,(s.get('motionUntilMs',0)-time.time()*1000)/1000)+.08)
 s=a.state()
 ok(next(p for p in [a,b,c] if p.id==s['currentId']).act('roll'))
s=a.state();match=s['matchId']
assert s['phase']=='game_over'
assert sum(p['wins'] for p in s['players'])==1
ok(a.act('continue'));ok(b.act('continue'))
assert a.state()['phase']=='game_over'
ok(c.act('leave'));s=a.state()
assert s['phase']=='lobby' and s['continuedSession'] and s['matchId']==match
assert len(s['players'])==2 and all(p['ready'] for p in s['players'])
ok(x.join(a.code));assert not player(a.state(),x)['ready']
print('PASS same-room Continue, original players and newcomer seat')
# Rotation is capped; departed records remain in running match for history.
a,b=Client('A'),Client('B');a.create(3,mode='classic');ok(b.join(a.code));ok(b.act('ready',ready=True));ok(a.act('start'))
for i in range(10):
 c=Client('X'+str(i));ok(c.join(a.code));ok(c.act('leave'))
denied(Client('Extra').join(a.code))
assert len(a.state()['players'])==12
assert ok(x.req('GET','/api/invite/'+a.code))['status']=='rotation_limit'
print('PASS bounded departed player history')
# WSS ticket authentication and private server-pushed state.
a=Client('Socket');r,d=a.create();cookie=r.headers.get('Set-Cookie','').split(';')[0]
denied(a.req('POST','/api/live-ticket/'+a.code,{}))
def issue(cookie_value=cookie,origin=orig):
 q=url.Request(base+'/api/live-ticket/'+a.code,headers={'Origin':origin,'Cookie':cookie_value,'Authorization':'Bearer '+a.token,'Content-Type':'application/json'},data=b'{}',method='POST')
 try:
  with url.urlopen(q,timeout=3) as response:return json.load(response)
 except urllib.error.HTTPError as e:return e.code
assert isinstance(issue(cookie_value='dice_browser='+'0'*32),int)
assert isinstance(issue(origin='https://evil.invalid'),int)
import websockets
async def test_ws():
 address=base.replace('http','ws')+'/api/live/'+a.code
 ticket=issue()
 assert isinstance(ticket,dict) and 'ticket' in ticket
 async with websockets.connect(address,origin=orig,additional_headers={'Cookie':cookie},open_timeout=3) as ws:
  await ws.send(json.dumps({'type':'auth','ticket':ticket['ticket']}))
  m=json.loads(await asyncio.wait_for(ws.recv(),3))
  assert m['type']=='state' and m['playerId']==a.id
  await ws.send(json.dumps({'type':'ping','seq':17}))
  m=json.loads(await asyncio.wait_for(ws.recv(),3))
  assert m['type']=='pong' and m['seq']==17 and m['serverTimeMs']>0
  ok(a.act('chat',text='socket QA'))
  m=json.loads(await asyncio.wait_for(ws.recv(),3))
  assert m['type']=='state' and m['state']['chat'][-1]['text']=='socket QA'
 try:
  async with websockets.connect(address,origin=orig,additional_headers={'Cookie':cookie},open_timeout=3) as ws:
   await ws.send(json.dumps({'type':'auth','ticket':ticket['ticket']}))
   m=json.loads(await asyncio.wait_for(ws.recv(),3))
   assert m.get('type')!='state', 'ticket replay authenticated'
 except websockets.exceptions.ConnectionClosed:pass
asyncio.run(test_ws())
print('PASS cookie/origin, one-use WSS ticket, heartbeat, private state push')

import json, pathlib, random, statistics
from collections import defaultdict, deque
data=json.loads(pathlib.Path('maps.json').read_text())
assert data['boardSize']==100 and data['rows']*data['columns']==100
ids=set()
for m in data['newMaps']:
    assert m['id'] not in ids; ids.add(m['id'])
    ladders={int(a):b for a,b in m['ladders'].items()}
    snakes={int(a):b for a,b in m['snakes'].items()}
    assert set(ladders).isdisjoint(snakes)
    assert all(1<=a<b<=100 for a,b in ladders.items())
    assert all(1<=b<a<100 for a,b in snakes.items())
    portals=ladders|snakes
    def landing(p):
        visited=set()
        while p in portals:
            assert p not in visited, (m['id'],p,'loop')
            visited.add(p); p=portals[p]
        return p
    for p in range(101): landing(p)
    def move(p,d):
        if p==100 or p+d>100: return p
        return landing(p+d)
    inverse=defaultdict(set)
    for p in range(100):
      for d in range(1,7): inverse[move(p,d)].add(p)
    reach={100}; q=deque([100])
    while q:
      p=q.popleft()
      for pred in inverse[p]-reach:
        reach.add(pred); q.append(pred)
    assert len(reach)==101, (m['id'],set(range(101))-reach)
    rng=random.Random(20261228)
    trials=[]
    for _ in range(3000):
      p=0; rolls=0
      while p<100 and rolls<20000:
        p=move(p,rng.randint(1,6)); rolls+=1
      assert p==100
      trials.append(rolls)
    print(f"{m['name']}: {len(ladders)} ladders, {len(snakes)} snakes; 101/101 reach exact 100; {len(trials)} simulations completed; mean {statistics.mean(trials):.1f}, median {statistics.median(trials):.0f}, P95 {sorted(trials)[2849]} rolls")

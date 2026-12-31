from pathlib import Path
import csv,json,statistics as st,math
def read(f):return json.loads(Path(f+'.json').read_text())
rows=read('pooling')
assert len(rows)==256
if Path('pooling-reference.json').exists():
 more=read('pooling-more')
 assert len(more)==60
 rows+=more
variants=read('pooling-options')
assert len(variants)==96
rows+=variants
matched=read('pooling-matched')
assert len(matched)==156
for r in matched:
 if r['name']=='limited':
  other=next(x for x in rows if x['name']=='limited' and x['scenario']==r['scenario'] and x['id']==r['id'])
  for k in ['share','served','rideExtra','wait','v']:assert other['target'][k]==r['target'][k]
 r['scenario']='paired-'+r['scenario']
rows+=matched
refs=read('operations')
for x in rows:
 if x['scenario'] in ('central','slower') and x['name'] in ('solo','current'):
  old=next(r for r in refs if r['id']==x['id'] and r['mph']==x['mph'] and r['seats']==(1 if x['name']=='solo' else 6))
  # Only the central run shares the original 22 mph fixed fleet. Slower runs use the 18 mph fleet.
  for a in (['target','fixed'] if x['mph']==22 else ['target']):
   for b,c in [('v','v'),('share','shared'),('wait','wait'),('hours','hours')]:
    assert math.isclose(x[a][b],old[a][c])
 for a in ['target','fixed']:
  q=x[a]
  if x['name'] in ('limited','strict','locked'):assert q['overBoth']==0
  if a=='target':assert q['served']>=.95 and q['wait']<=15
  assert 0<=q['timeShare']<=1 and 0<=q['share']<=1
 f=x['fixed']
 assert math.isclose(f['paired']+f['only'],x['requests']*f['served'])
def save(filename,table):
 with open(filename+'.csv','w',newline='',encoding='utf8') as out:
  w=csv.DictWriter(out,fieldnames=list(table[0]))
  w.writeheader()
  w.writerows([{k:round(v,6) if isinstance(v,float) else v for k,v in r.items()}for r in table])
def summary(g):
 def total(key,case='target'):return sum(x[case][key] for x in g)
 def weighted(key,case='target',paired=False):
  def weight(x):return x[case]['paired'] if paired else x['requests']*x[case]['served']
  return sum(weight(x)*x[case][key]for x in g)/sum(weight(x)for x in g)
 def completion(a):return sum(x['requests']*x[a]['served']for x in g)/sum(x['requests']for x in g)
 return dict(targetFleet=total('v'),hours=total('hours'),zonesSaving=sum(x['target']['v']<solo[x['id']] for x in g),**{k:weighted(k) for k in ['share','rideExtra','over5','overHalf','slip2','slip5','overBoth','wait','elapsed']},targetCompletion=completion('target'),fixedFleet=total('v','fixed'),fixedCompletion=completion('fixed'),fixedWait=weighted('wait','fixed'),paired=total('paired','fixed'),only=total('only','fixed'),lost=total('lost','fixed'),delta=weighted('delta','fixed',True),slower5=weighted('slower5','fixed',True))
def select(s,n):return [x for x in rows if x['name']==n and x['scenario']==('ratio' if n=='ratio' else s)]
table=[]
for s in sorted({r['scenario']for r in rows if r['scenario']!='ratio'}):
 solo={x['id']:x['target']['v'] for x in select(s,'off' if s.startswith('paired-') or s in ('options','dwell') else 'solo')}
 for n in ['off','ratio2','solo','strict','limited','locked','ratio','rideOnly','pickupOnly','priorTest','current']:
  if n=='ratio' and s!='central':continue
  g=select(s,n)
  if not g:continue
  assert len(g)==len(solo)
  table.append(dict(scenario=s,policy=n,**summary(g)))
  if s=='central' and n=='solo':print(*table[-1])
  vals=list(table[-1].values())
  print(*[round(t,3) if isinstance(t,float) else t for t in (vals if s in ('options','dwell','central') else vals[:6])])
save('sharing-summary',table)
save('sharing-zones',[dict(zone=x['id'],scenario=x['scenario'],policy=x['name'],trips=x['requests'],span=x['span'],days=x['num'],**{k:v for k,v in x['target'].items()if k not in ('paired','only','lost','delta','slower5')},**{'fixed_'+k:v for k,v in x['fixed'].items()}) for x in rows])
assert len(rows)==568
if len(rows)==568:
 ref=read('pooling-reference')
 assert len(ref)==70
 for name in ['current','ratio','limited','strict','solo']:
  g=[r for r in ref if r['name']==name]
  print(name,*[round(v,3) for v in (st.median(abs(r['target']/r['inService']-1)for r in g if r['hasHours']),st.median(r['fixed']['wait']-r['reported']for r in g if r['reported']),g[5]['fixed']['timeShare'],g[6]['fixed']['timeShare'],g[10]['fixed']['share'])])
 print('PASS: 568 mapped comparisons and 70 historical checks')

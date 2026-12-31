from pathlib import Path
import csv,json,statistics as st,math
def rows(f):return list(csv.DictReader(open(f,encoding='utf8')))
def obj(f):return json.loads(Path(f).read_text(encoding='utf8'))
def save(name,data):
 with open(name,'w',newline='',encoding='utf8') as file:
  w=csv.DictWriter(file,fieldnames=list(data[0]))
  w.writeheader()
  w.writerows([{k:round(v,6) if isinstance(v,float) else v for k,v in r.items()} for r in data])
def total(x,k):return sum(r[k] for r in x)
files=sorted(Path('.').glob('chicago-2024-*.csv'))
assert len(files)==4
rides=[]
for f in files:
 block=rows(f)
 assert 0<len(block)<50000
 for r in block:
  if 6<=int(r['hr'])<20:
   rides.append(dict(week=f.stem[-10:],area=int(r['area']),hr=int(r['hr']),band=int(r['band']),matched=r['matched'],trips=int(r['trips']),seconds=int(r['seconds']),miles=float(r['miles'])))
samp=[r for r in rides if r['matched']=='false']
print('all',total(rides,'trips'),'unmatched',total(samp,'trips'),'matched',total([r for r in rides if r['matched']=='true'],'trips'))
speeds=[]
def observe(label,values):
 n=total(values,'trips')
 miles=total(values,'miles')
 minutes=total(values,'seconds')/60
 row=dict(sample=label,trips=n,miles=miles,minutes=minutes,mph=60*miles/minutes)
 speeds.append(row)
 print(label,n,round(row['mph'],2),round(miles/n,2))
observe('All',samp)
for f in files:observe(f.stem,[r for r in samp if r['week']==f.stem[-10:]])
for band in range(1,8):observe('mile '+str(band),[r for r in samp if r['band']==band])
three=[r for r in samp if r['band']==3]
for low,high in [(6,9),(9,15),(15,19),(19,20)]:
 observe('3 mi hours '+str(low)+'-'+str(high),[r for r in three if low<=r['hr']<high])
for area in [32,8,6,1,77,41,49,76]:
 observe('3 mi area '+str(area),[r for r in three if r['area']==area])
z=[]
for area in range(1,78):
 subset=[r for r in three if r['area']==area]
 if total(subset,'trips')>=500:
  z.append(60*60*total(subset,'miles')/total(subset,'seconds'))
print('areas',len(z),st.quantiles(z,n=10,method='inclusive'),min(z),max(z))
save('rideshare.csv',speeds)
for title,minutes,miles,tm,mi in [('Twin Cities',25.35,10.97,[29.5,57.7],[23.8,71.7]),('Greater MN',22.78,7.82,[34,45.9],[34.3,57.2])]:
 print(title,[(minutes*t/100,miles*m/100,60*miles*m/(minutes*t))for t,m in zip(tm,mi)])
for r in rows('ntd-dr.csv'):
 if r['time_period']=='Annual Total' and r['report_year']=='2024':
  m,h,p=[float(r[v]) for v in ['actual_vehicles_passenger_car_revenue_miles','actual_vehicles_passenger_car_revenue_hours','unlinked_passenger_trips_upt']]
  print(r['agency'],*[round(v,3)for v in (m/h,p/h,m/(h-p/30),1-m/(22*h)-p/(30*h))])
data=obj('operations.json')
tight=obj('short-detours.json')
assert len(data)==108 and len(tight)==24
ref=obj('simulations.json')
out=[]
for r in data+tight:
 policy='tight' if r in tight else {1:'solo',2:'two',6:'standard'}[r['seats']]
 n=round(r['count'])
 for case in ['target','fixed']:
  t=r[case]
  assert 0<t['completed']<=n and 0<=t['shared']<=1 and 0<=t['sharedTime']<=1
  assert math.isclose(t['miles']/r['mph']+t['completed']/30,t['hours']*(1-t['idle']))
  if case=='target':assert t['wait']<=15 and t['completed']/n>=.95
  if policy=='solo':assert t['shared']==0 and t['sharedTime']==0
  if policy=='standard' and r['mph']==22:
   b=ref[r['id']]['2']
   assert t['v']==b['required'] and math.isclose(t['completed']/n,b['fixed'][str(t['v'])]['served'])
  expected=r['count']*t['completed']/n
  out.append(dict(expectedRequests=r['count'],expectedRides=expected,zone=r['id'],mph=r['mph'],policy=policy,case=case,requests=n,**t,completion=t['completed']/n,productivity=expected/t['hours'],costPerRide=t['hours']*90/expected))
save('fleet-by-zone.csv',out)
print('speed | policy | v | hrs | served | wait | share | shared time | riders/hr | idle | empty miles fraction | fixed completion,wait,pass | LA completed, productivity, mph revenue, shared,median abs % gap')
for mph,policy in sorted(set((r['mph'],r['policy']) for r in out)):
 select=lambda k:[r for r in out if r['mph']==mph and r['policy']==policy and r['case']==k]
 t=select('target')
 f=select('fixed')
 assert len(t)==len(f)==12
 def avg(x,k):return sum(r[k]*r['completed']for r in x)/total(x,'completed')
 group=[r['la'] for r in (tight if policy=='tight' else data) if r['mph']==mph and 'la'in r and r['seats']=={'tight':6,'standard':6,'solo':1,'two':2}[policy]]
 def mix(r,k):return sum(w*(a[k] if isinstance(k,str) else k(a)) for a,w in [(r['lo'],1-r['weightHi']),(r['hi'],r['weightHi'])])
 def S(k):return sum(mix(r,k)for r in group)
 assert len(group)==8
 print(mph,policy,*[round(v,3)for v in (total(t,'v'),total(t,'hours'),total(t,'expectedRides'),avg(t,'wait'),avg(t,'shared'),sum(r['sharedTime']*r['ride']*r['completed'] for r in t)/sum(r['ride']*r['completed'] for r in t),total(t,'expectedRides')/total(t,'hours'),sum(r['hours']*r['idle']for r in t)/total(t,'hours'),total(t,'empty')/total(t,'miles'),total(f,'expectedRides')/total(f,'expectedRequests'),avg(f,'wait'),sum(r['wait']<=15 and r['completion']>=.95 for r in f),S('completed'),S('completed')/S('hours'),S('miles')/S('hours'),S(lambda a:a['shared']*a['completed'])/S('completed'),st.median(abs(mix(r,'completed')/r['observed']-1)for r in group))])
 if mph==22 and policy=='standard':
  print(total(t,'expectedRequests'),[(r['zone'],round(r['shared'],2),round(r['productivity'],2),round(r['direct'],2))for r in t])
  print('LA peers',[round(mix(r,'completed')/r['observed'],2)for r in group])
for k in [1,2,3]:
 group=[r for r in obj('workload.json') if r['k']==k]
 assert len(group)==8
 rides=sum(mix(r,'completed')*r['count']/round(r['count']) for r in group)
 check=next(t for t in obj('supply.json')['summary'] if t['mph']==22 and t['k']==k)
 assert math.isclose(rides,check['mix'][0])
 print('LA',k,*[round(v,4)for v in (rides,S('hours'),rides/S('hours'),S('miles')/S('hours'),S(lambda a:a['shared']*a['completed'])/S('completed'),S(lambda a:a['idle']*a['hours'])/S('hours'))])
for row in obj('reference.json'):
 a=row['results']
 assert len(a)==14
 if row['mph']==22 and row['policy']=='standard':assert round(st.median(x['wait']-x['reported'] for x in a if x['reported']),1)==-4.2
print('PASS: 132 fleet experiments, 264 zone comparisons, four rideshare weeks')

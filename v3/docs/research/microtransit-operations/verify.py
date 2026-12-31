from pathlib import Path
import json, csv, re, math
def get(f):return json.loads(Path(f).read_text(encoding='utf8'))
d=get('results.json')
s=get('simulations.json')
assert len(list(csv.DictReader(open('zones.csv',encoding='utf8'))))==len(d['data'])==19
assert len(set(x['agency'] for x in d['data']))==8
assert d['totals']['pooled']['bins']==[5,10,4]
assert [round(x,2) for x in d['totals']['pooled']['quart']]==[.97,1.59,2.76]
report=Path('V3-microtransit-study.md').read_text(encoding='utf8')
for row in d['data']:
 assert math.isclose(row['y'],row['rate']*row['share']*(row['jobs']+row['residents'])/1000)
 assert f"{row['m']:,.0f} |" in report
assert len(s)==12 and sum(r['2']['prior']!=r['2']['required'] for r in s.values())==1
for key in s:
 for k in ['1','2','3']:
  r=s[key][k]
  assert len(r['fixed'])==len(s[key]['3']['fixed'])
  valid=[int(n) for n,v in r['fixed'].items() if v['served']>=.95 and v['averageWait']<=15]
  assert min(valid)==r['required']
  assert all(0<=v['served']<=1 for v in r['fixed'].values())
a=s['davis']['2']
assert a['required']==6
for v,riders,wait in [(3,195,16),(4,242,14.4),(5,272,12.5),(6,283,10.8)]:
 x=a['fixed'][str(v)]
 assert round(a['count']*x['served'])==riders and round(x['averageWait'],1)==wait
supply=get('supply.json')
assert len(supply['outputs'])==48
assert [round(x['mix'][0]) for x in supply['summary']]==[2060,3080,3555,1761,2457,2761]
assert all(round(x[k][0])>=0 for k in ['mix','count'] for x in supply['summary'])
for a in supply['outputs']:
 base=s[a['id']][str(a['k'])]
 assert a['count']==base['count']
 if a['mph']==22:
  for col,v in [('low',a['lo']),('high',a['hi'])]:
   assert math.isclose(a[col],base['fixed'][str(v)]['served']*a['count'])
for f in [report,Path('README.md').read_text(encoding='utf8')]:
 for link in re.findall(r'\]\(([^)]+)\)',f):
  if not link.startswith('https://'):assert Path(link).is_file(),link
html=Path('Demand-and-fleet.html').read_text(encoding='utf8')
packed=json.loads(html.split('const data=',1)[1].split(';\n',1)[0])
assert {r['id']:r['s'] for r in packed}==s
print('PASS: 19 observations, 36 demand scenarios, 48 supply experiments, local links and demo inputs')

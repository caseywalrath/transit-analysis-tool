from pathlib import Path
import csv,json,statistics as st
rows=Path('ntd-dr.csv')
if not rows.exists():
 with open('dot.csv',encoding='utf8') as src,rows.open('w',newline='') as dst:
  out=csv.writer(dst)
  for i,r in enumerate(csv.reader(src)):
   if not i or (r[3] in ('90154','50519','60101','50518') and r[6] in ('2023','2024','2025') and (r[10]=='PT' if r[3]!='90154' else r[10]=='DO' and r[6]!='2025') and ' - ' not in r[19]):
    out.writerow([r[k] for k in [0,3,6,8,10,19,24,32,50,52]])
data={}
for row in list(csv.reader(rows.open()))[1:]:
 agency,id,year,mode,tos,time,miles,hours,riders,ada=row
 data.setdefault((id,year),{})[time.split()[-1]]=float(riders or 0)
assert data['60101','2024']['Total']==863104
assert data['50519','2024']['Total']==158446
assert data['90154','2024']['Total']==762757
dart=[r for k,r in json.load(open('weekend.json')).items() if 'Zone to Zone' not in k]
sums=[sum(x) for x in zip(*dart)]
def share(d):
 return [d[k]/d['Weekday'] for k in ['Saturday','Sunday']]
series=[share(data[id,'2024'])for id in ('90154','50519','60101')]+[[x/sums[0] for x in sums[1:]]]
print('Dallas',sums)
print('2024 plus Dallas',series)
def compare(s):
 for vals,old,new in zip(zip(*s),[.35,.25],[.6,.5]):
  print('median and average absolute gap, old and new',*(round(x*100,2)for x in (st.median(vals),st.mean(abs(v-old) for v in vals),st.mean(abs(v-new) for v in vals))))
compare(series)
other=[share(d) for (id,year),d in data.items()if year!='2024' and id!='50518']
print('cross-check',other)
compare(other)
print('Saturday-only sensitivity',[(year,share(data['50518',year])[0]) for year in ('2023','2024','2025')])
print('annual effect',(255+52*.6+58*.5)/(255+52*.35+58*.25)-1)

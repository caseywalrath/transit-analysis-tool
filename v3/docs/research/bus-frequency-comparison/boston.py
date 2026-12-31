"""Reduce the MBTA's public Fall trip files to anonymous route-level statistics (standard library only).
python boston.py path/to/mbta-data.zip
"""
import sys,zipfile,csv,io,statistics,json,collections,hashlib
from pathlib import Path
path = Path(sys.argv[1])
out = []
with zipfile.ZipFile(path) as z:
    for year in [2016,2017,2018,2019,2022,2023,2024,2025]:
        name = next(n for n in z.namelist() if n.endswith(f'_Fall_{year}.csv'))
        routes=collections.defaultdict(lambda:collections.defaultdict(dict))
        with io.TextIOWrapper(z.open(name), encoding='utf-8-sig',newline='') as f:
            reader=csv.reader(f)
            header=next(reader)
            fields = ('GTFS route_id','Route/Variant','GTFS direction_id','trip start time','Day Type','Boardings','GTFS stop_id','stop sequence') if year==2025 else ('route_id','route_variant','direction_id','trip_start_time','day_type_name','boardings','stop_id','stop_sequence')
            idx=[header.index(k) for k in fields]
            duplicates=0
            for row in reader:
                if row[idx[4]].lower() not in ('weekday','wkdy'): continue
                route,variant,direction,time,kind,boarding,stop,seq=(row[i] for i in idx)
                if boarding in ('','NULL'): continue
                if ':' in time:
                    h,m,s=map(int,time.split(':'))
                    start=h*3600+m*60+s
                else:
                    start=round(float(time)*86400)
                if start<10800: start+=86400
                trips=routes[route][direction,start,variant]
                if seq in trips: duplicates+=1
                trips.setdefault(seq,[]).append((stop,float(boarding)))
        records={}
        for route,trips in routes.items():
            times=[start for d,start,v in trips]
            stops={stop for trip in trips.values() for seq in trip.values() for stop,b in seq}
            riders=sum(b for trip in trips.values() for seq in trip.values() for stop,b in seq)
            records[route]=dict(trips=len(trips),riders=round(riders,5),span=max(times)-min(times),stops=sorted(stops),directions=len(set(d for d,start,v in trips)),perTrip=statistics.mean(map(len,trips.values())),collisions=sum(len(seq)-1 for trip in trips.values() for seq in trip.values()))
        print(year,len(records),sum(r['trips'] for r in records.values()),duplicates,round(sum(r['riders'] for r in records.values())))
        if year not in (2016,2022):
            for route in sorted(set(prev) & set(records)):
                a,b=prev[route],records[route]
                def compact(row):
                    return [row['trips'],row['riders'],row['span'],len(row['stops']),row['directions'],round(row['perTrip'],4),row['collisions']]
                out.append([route,year-1,compact(a),compact(b),len(set(a['stops']) & set(b['stops']))])
        prev=records
Path('boston.json').write_text(json.dumps(dict(source='https://www.arcgis.com/home/item.html?id=8daf4a33925a4df59183f860826d29ee',sha256=hashlib.sha256(path.read_bytes()).hexdigest(),columns=['route','starting fall','before','after','shared stop IDs'],fields=['observed departures','summed average boardings','last minus first start, seconds','stop count','direction count','mean stop sequences per trip','repeated sequence rows'],cases=out),separators=(',',':')))

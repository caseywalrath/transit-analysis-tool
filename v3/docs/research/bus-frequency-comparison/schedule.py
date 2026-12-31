"""Third Wednesday of October. Read local copies of the eight MBTA schedule archives."""
import zipfile,csv,io,json,collections,hashlib
from pathlib import Path
dates={'20160922':'20161019','20171012':'20171018','20181004':'20181017','20191014':'20191016','20221019':'20221019','20231011':'20231018','20241014':'20241016','20251014':'20251015'}
out={}
for feed,day in dates.items():
    path=Path(f'mbta-{feed}.zip')
    with zipfile.ZipFile(path) as z:
        def read(name):
            with io.TextIOWrapper(z.open(name+'.txt'),encoding='utf-8-sig',newline='') as f:
                yield from csv.DictReader(f)
        service={r['service_id'] for r in read('calendar') if r['start_date']<=day<=r['end_date'] and r['wednesday']=='1'}
        for r in read('calendar_dates'):
            if r['date']==day:
                (service.add if r['exception_type']=='1' else service.discard)(r['service_id'])
        buses={r['route_id'] for r in read('routes') if r['route_type']=='3'}
        trips=collections.Counter(r['route_id'] for r in read('trips') if r['route_id'] in buses and r['service_id'] in service)
        if 'frequencies.txt' in z.namelist():
            ids={r['trip_id'] for r in read('frequencies')}
            excluded={r['route_id'] for r in read('trips') if r['trip_id'] in ids and r['service_id'] in service and r['route_id'] in buses}
            for r in excluded: trips.pop(r,None)
            print('Excluded frequency-based buses',excluded)
        print(day,len(trips),sum(trips.values()))
        out[day[:4]]=dict(date=day,url=f'https://cdn.mbtace.com/archive/{feed}.zip',sha256=hashlib.sha256(path.read_bytes()).hexdigest(),trips=trips)
Path('schedule.json').write_text(json.dumps(out,indent=2))

"""Download only grouped rideshare counts and totals from Chicago's open data API."""
import requests,datetime as dt,concurrent.futures as futures
from pathlib import Path
def week(d):
 if Path("chicago-"+d+".csv").exists():return
 end=(dt.date.fromisoformat(d)+dt.timedelta(days=5)).isoformat()
 sel='pickup_community_area as area, date_extract_hh(trip_start_timestamp) as hr, floor(trip_miles) as band, shared_trip_match as matched, count(*) as trips, sum(trip_miles) as miles, sum(trip_seconds) as seconds'
 where=f"trip_start_timestamp >= '{d}T00:00:00' and trip_start_timestamp < '{end}T00:00:00' and pickup_community_area between 1 and 77 and dropoff_community_area between 1 and 77 and trip_miles >= 1 and trip_miles < 8 and trip_seconds >= 60 and trip_seconds <= 3600 and trip_miles*3600 <= 65*trip_seconds"
 r=requests.get('https://data.cityofchicago.org/resource/n26f-ihde.csv',params={'$select':sel,'$where':where,'$group':'pickup_community_area,date_extract_hh(trip_start_timestamp),floor(trip_miles),shared_trip_match','$limit':50000},timeout=360)
 print(d,r.status_code,len(r.content),r.text[:300],flush=True)
 r.raise_for_status()
 Path('chicago-'+d+'.csv').write_bytes(r.content)
with futures.ThreadPoolExecutor(2) as p:list(p.map(week,['2024-01-22','2024-04-15','2024-07-15','2024-10-14']))

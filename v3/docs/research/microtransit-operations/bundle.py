from pathlib import Path
import zipfile
import verify
files='README.md V3-microtransit-study.md Demand-and-fleet.html observations.json zones.csv weekend.json ntd-dr.csv results.json simulations.json supply.json new.geojson simulation-blocks.json cars.json compare.mjs weekend.py simulate.mjs supply.mjs demo.mjs template.html check.cjs refresh.mjs collect.mjs cars.mjs blocks.mjs verify.py bundle.py'.split()+sorted(p.name for p in Path('.').glob('*-total.json'))
import speed
files+='Speed-and-productivity.html fleet-by-zone.csv rideshare.csv operations.json short-detours.json workload.json reference.json operations.mjs reference.mjs speed.py explorer.py chicago.py check-speed.cjs'.split()
files+=sorted(p.name for p in Path('.').glob('chicago-2024-*.csv'))
import pooling
files+='pooling.mjs pooling.py pooling.json pooling-more.json pooling-reference.json pooling-matched.json pooling-options.json sharing-summary.csv sharing-zones.csv sharing-view.py Shared-rides.html check-sharing.cjs'.split()
files.append('reduce-chicago.py')
assert len(files)==68
assert len(files)==len(set(files))
for name in files:
 body=Path(name).read_text(encoding='utf8')
 assert not any(t in body for t in [str(Path.home()),Path.home().as_posix(),str(Path.cwd()),'key='+'AIza']),name
z='V3-microtransit-research.zip'
with zipfile.ZipFile(z,'w',compression=zipfile.ZIP_DEFLATED) as out:
 for name in files:out.write(name)
with zipfile.ZipFile(z) as out:assert out.testzip()==None and len(out.namelist())==len(files)
print(z,len(files),Path(z).stat().st_size)

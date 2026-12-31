import csv,json
from pathlib import Path
def get(f):return Path(f).read_text(encoding='utf8')
base=get('template.html').split('</style>')[0].replace('Weekday demand and fleet size','Operating speed and fleet productivity')
rows=list(csv.DictReader(open('fleet-by-zone.csv')))
assert len(rows)==264
data=[{k:(v if k in ['zone','policy','case'] else float(v))for k,v in r.items()}for r in rows if r['policy'] in ('standard','solo')]
names={r['id']:r['name'] for r in json.loads(get('observations.json')) if any(q['zone']==r['id'] for q in data)}
assert len(data)==192 and len(names)==12
page=base+'''
h2{font-size:19px;margin:0 0 7px;letter-spacing:-.3px}.bar{display:flex;height:18px;overflow:hidden;border-radius:4px;margin:12px 0}
#budget{display:flex;gap:6px 15px;flex-wrap:wrap;font-size:13px}.dot{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px}
#stats{margin-top:9px;font-size:14px}.switch button{height:auto;min-height:39px}#day{font-weight:500;margin-bottom:15px}#status{margin-bottom:15px}#facts{font-variant-numeric:tabular-nums}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:15px}#hours{margin-top:6px}#zone{margin-bottom:10px}
@media(max-width:610px){.cols{grid-template-columns:1fr;gap:8px}.switch{margin-top:2px}#facts{font-size:13px}.numbers{gap:9px}.nums:first-child{grid-column:auto}.nums:last-child{grid-column:1/-1}.bar{margin:8px 0}h2{font-size:17px}}
</style></head><body><main>
<header><strong>V3 · Microtransit study</strong>Weekday operations · Simulation</header>
<h1>How speed changes fleet needs</h1>
<label>Service area<select id="zone"></select></label>
<div class="cols"><div><span class="caption">Driving speed</span><div class="switch" id="speed"></div></div>
<div><span class="caption">Passenger overlap</span><div class="switch" id="pool"></div></div></div>
<article><div id="day"></div>
<div class="switch" id="mode"></div>
<div id="facts" aria-live="polite"><div class="status" id="status"></div>
<div class="numbers"><div class="nums"><span class="label">In service</span><b id="fleet"></b><small id="hours"></small></div>
<div class="nums"><span class="label">Rides served</span><b id="served"></b><small id="miss"></small></div>
<div class="nums"><span class="label">Average wait</span><b id="wait"></b><small>For passengers picked up</small></div></div>
<div class="grid"><p><b id="pph"></b><span id="cost"></span></p><p><b id="pooling"></b><span id="load"></span></p></div>
</div></article>
<article><h2>Where each vehicle-hour goes</h2><p class="soft">Average minutes per hour in service, including time to finish late trips.</p>
<div class="bar" id="bar"></div><div id="budget"></div>
<p id="stats"></p></article>
<article><h2 id="tableTitle"></h2><table><thead><tr><th>Speed</th><th>Vehicles</th><th>Served</th><th>Wait</th><th>Rides/hr</th></tr></thead><tbody id="body"></tbody></table></article>
<footer>Planning examples at 2 weekday requests per 1,000 residents and jobs, adjusted for hours. Geography and schedules are approximations. Each speed uses the same requests. The fixed fleet is the model's 22 mph shared fleet. The target requires at least 95% served and a mean pickup wait of 15 minutes or less. Figures are rounded for display. These are hypothetical plans for separate zones. They do not describe actual staffing or dispatch decisions.</footer></main><script>
const data=DATA, names=NAMES;
const el=id=>document.getElementById(id),put=(id,value)=>el(id).textContent=value,fmt=x=>x.toFixed(1),pct=x=>fmt(x*100)+'%';
const state={speed:18,pool:'standard',mode:'fixed'};
for(const [id,label]of Object.entries(names))el('zone').add(new Option(label,id));
el('zone').value='davis';el('zone').onchange=show;
for(const [k,choices]of Object.entries({speed:[15,18,22,26].map(x=>[x,x+' mph']),pool:[['standard','Sharing allowed'],['solo','Ride alone']],mode:[['fixed','Keep fleet'],['target','Meet both goals']]})){
 for(const [v,l] of choices){
  const b=document.createElement('button'); b.textContent=l;b.dataset.val=v;b.onclick=()=>{state[k]=v;show()};el(k).append(b)
 }
}
function show(){
 for(const k of Object.keys(state))for(const b of el(k).children)b.setAttribute('aria-pressed',b.dataset.val===String(state[k]));
 const rows=data.filter(a=>a.zone===el('zone').value&&a.policy===state.pool)
 const r=rows.find(a=>a.mph===state.speed&&a.case===state.mode),base=rows.find(a=>a.case==='fixed'),goal=rows.find(a=>a.mph===state.speed&&a.case==='target')
 el('mode').firstChild.textContent='Keep '+base.v+' vehicles'
 put('day',r.requests+' weekday requests · '+pct(r.completion)+' served')
 const ok=r.completion>=.95&&r.wait<=15
 el('status').className='status'+(ok?' ok':'')
 put('status', (ok?'Both goals met. ':r.wait<=15?'Wait goal met. Fewer than 95% get a ride. ':r.completion>=.95?'Wait exceeds 15 minutes. ':'Both goals missed. ')+'Smallest qualifying fleet at '+r.mph+' mph is '+goal.v+'.')
 put('fleet',r.v);put('hours',fmt(r.hours)+' vehicle-hours');put('served',Math.round(r.expectedRides));put('miss',(r.requests-Math.round(r.expectedRides))+' unserved');put('wait',fmt(r.wait)+' min')
 put('pph',r.productivity.toFixed(2)+' rides per vehicle-hour');put('cost','$'+r.costPerRide.toFixed(2)+' per ride at $90 per hour')
 put('pooling',pct(r.shared)+' of passengers shared');put('load',fmt(r.ride)+' min average time aboard')
 const parts=[['With riders','#096c68',(r.miles-r.empty)*60/r.mph/r.hours],['Empty driving','#619dc2',r.empty*60/r.mph/r.hours],['At stops','#d58e47',2*r.completed/r.hours],['Idle','#c7d3d6',r.idle*60]]
 el('bar').innerHTML=parts.map(([s,c,v])=>'<div style="background:'+c+';flex:'+v+'"></div>').join('')
 el('budget').innerHTML=parts.map(([s,c,v])=>'<span><i class="dot" style="background:'+c+'"></i>'+s+' <b>'+fmt(v)+'</b></span>').join('')
 put('stats',r.mph+' mph between stops yields '+fmt(r.miles/r.hours)+' miles per vehicle-hour. Empty driving includes approaching pickups. Idle time is available time without an assignment.')
 put('tableTitle',state.mode==='fixed'?'With '+base.v+' vehicles in service':'Smallest fleet meeting both goals')
 el('body').innerHTML=rows.filter(a=>a.case===state.mode).map(a=>'<tr class="'+(a.mph===r.mph?'on':'')+'"><td>'+a.mph+' mph</td><td>'+a.v+'</td><td>'+pct(a.completion)+'</td><td>'+fmt(a.wait)+' min</td><td>'+a.productivity.toFixed(2)+'</td></tr>').join('')
}
show()
</script></body></html>'''
Path('Speed-and-productivity.html').write_text(page.replace('DATA',json.dumps(data)).replace('NAMES',json.dumps(names)),encoding='utf8')

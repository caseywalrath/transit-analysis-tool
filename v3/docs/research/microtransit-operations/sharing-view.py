import json,csv
from pathlib import Path
def text(path):return Path(path).read_text(encoding='utf8')
names={x['id']:x['name'] for x in json.loads(text('observations.json'))}
data={}
for r in csv.DictReader(text('sharing-zones.csv').splitlines()):
 if r['scenario']!='options' and r['scenario']!='dwell' and not r['scenario'].startswith('paired-'):continue
 if r['policy']=='ratio2':continue
 name={'off':'Off','limited':'Limited','pickupOnly':'Flexible'}[r['policy']]
 zone=data.setdefault(r['zone'],{'name':names[r['zone']],'cases':{}})
 zone['cases'].setdefault(r['scenario'],{})[name]={k:float(r[k]) for k in 'trips v share wait served hours rideExtra over5'.split()}
assert sum(len(v['cases']) for v in data.values())==76
html=text('template.html').split('</style>')[0].replace('Weekday demand and fleet size','Shared rides')+"""
h2{font-size:19px;letter-spacing:-.4px;margin:0 0 8px}#choices{max-width:430px}.intro{margin:0 0 17px}.picks>label{min-width:0;flex:1 1 280px}select{font-weight:400}
#note{margin:9px 0 14px;font-size:14px;color:#425f68}
#brief{font-size:16px;line-height:1.48}.strip{display:grid;grid-template-columns:1fr 1fr;gap:23px;margin-top:18px}.meter{height:10px;background:#e6edee;border-radius:3px;overflow:hidden;margin:6px 0}.ink{height:100%;background:#14756e}#penalty{background:#bc662a}.strip p{font-size:14px}.strip strong{display:block;font-size:23px;line-height:1.3}.label{letter-spacing:.8px}td,th{padding:8px 4px}#why{margin:10px 0 0}.cap{margin:0 0 4px;font-size:14px}.case{font-size:13px;font-weight:500}.result{border-top:1px solid #d6e0e1;padding-top:13px;margin-top:12px}#rule{margin:8px 0 14px;font-size:14px;color:#415a62}.picks{gap:10px}
@media(max-width:610px){.strip{grid-template-columns:1fr;gap:9px}.strip strong{font-size:19px}th,td{padding:6px 2px}.numbers{grid-template-columns:1fr 1fr 1fr;gap:4px}.nums:first-child{grid-column:1}.nums b{font-size:23px}.label{letter-spacing:0;font-size:10px}.nums small{font-size:12px}}
</style></head><body><main>
<header><strong>V3 · Study mockup</strong>Weekday microtransit · Anywhere</header>
<h1>When does sharing save a vehicle?</h1>
<p class="intro soft">The same requests are dispatched one at a time. Each option must serve at least 95% of riders and keep the average pickup wait within 15 minutes.</p>
<div class="picks"><label>Zone<select id="zone"></select></label><label>Study scenario<select id="scenario"></select></label></div>
<p id="note"></p>
<article>
<div class="caption">Shared rides</div>
<div id="choices" class="switch" role="group" aria-label="Shared rides"><button>Off</button><button>Limited</button><button>Flexible</button></div>
<p id="rule"></p>
<div aria-live="polite">
<div class="numbers"><div class="nums"><span class="label">Vehicles</span><b id="fleet"></b><small>In service</small></div><div class="nums"><span class="label">Served</span><b id="served"></b><small id="miss"></small></div><div class="nums"><span class="label">Avg. wait</span><b id="wait"></b><small>Picked up</small></div></div>
<div class="strip"><div><strong id="shared"></strong><div class="meter"><div class="ink" id="share"></div></div><p>Riders with another passenger aboard for some part of their ride</p></div><div><strong id="late"></strong><div class="meter"><div class="ink" id="penalty"></div></div><p>Riders whose time aboard grew by more than five minutes</p></div></div>
<div class="result" id="brief"></div></div></article>
<article><h2>Fleet and rider tradeoffs</h2><table><thead><tr><th>Sharing</th><th>Vehicles</th><th>Rides/hr</th><th>Shared</th><th>Extra ride</th></tr></thead><tbody id="rows"></tbody></table>
<p class="soft" id="why">Extra ride is the average time added to a direct ride across all passengers served. It excludes waiting for pickup. Rides per vehicle-hour include time to finish late trips.</p></article>
<footer>Only the Shared rides selector is proposed for the app. The scenarios are research examples and do not reflect actual operations. Each request represents one passenger. Later bookings can delay a pickup by at most two minutes from its first estimate. Simulated traffic and stop times are deterministic.</footer>
</main><script>
const data=SNAPSHOT;
const e=id=>document.getElementById(id),put=(id,s)=>e(id).textContent=s,pc=x=>(100*x).toFixed(1)+'%',buttons=[...document.querySelectorAll('button')];
const titles={options:'Typical weekday','paired-low':'Half the demand','paired-slower':'Slower roads','paired-hard15':'15 min maximum pickup wait',dwell:'Longer stops','paired-n20':'20 requests','paired-n50':'50 requests','paired-n100':'100 requests','paired-n200':'200 requests'};
let pick='Limited';
for(const [id,z]of Object.entries(data))e('zone').add(new Option(z.name,id))
e('zone').value='southvalley'
function setup(){
 const saved=e('scenario').value
 const group=data[e('zone').value].cases
 e('scenario').replaceChildren()
 for(const [id,title]of Object.entries(titles))if(group[id])e('scenario').add(new Option(title,id))
 if(group[saved])e('scenario').value=saved
 render()
}
function render(){
 const id=e('scenario').value,group=data[e('zone').value].cases[id],r=group[pick],saved=group.Off.v-r.v
 for(const b of buttons)b.setAttribute('aria-pressed',b.textContent===pick)
 put('note',r.trips+' requests · '+(id==='paired-slower'?18:22)+' mph · '+(id==='dwell'?'2 minutes':'1 minute')+' per stop · '+(id==='paired-hard15'?15:25)+' min pickup limit')
 put('rule',{Off:'One request at a time per vehicle.',Limited:'Add at most half the direct ride time, up to five minutes.',Flexible:'Allow up to 1.5 times the direct ride plus five minutes.'}[pick])
 put('fleet',r.v);put('served',pc(r.served));put('miss',Math.round(r.trips*(1-r.served))+' unserved');put('wait',r.wait.toFixed(1)+' min')
 put('shared',pc(r.share)+' shared');put('late',pc(r.over5)+' delayed >5 min')
 e('share').style.width=pc(r.share);e('penalty').style.width=pc(r.over5)
 put('brief',pick==='Off'?'The solo fleet is the comparison for both shared options.':saved===0?'Sharing saves no whole vehicle in this scenario.':(Math.abs(saved)+' '+(Math.abs(saved)===1?'vehicle ':'vehicles ')+(saved>0?'saved':'added')+' compared with solo rides.'))
 e('rows').innerHTML=buttons.map(b=>{const n=b.textContent,x=group[n];return '<tr class="'+(n===pick?'on':'')+'"><td>'+n+'</td><td>'+x.v+'</td><td>'+(x.trips*x.served/x.hours).toFixed(2)+'</td><td>'+pc(x.share)+'</td><td>'+Math.abs(x.rideExtra).toFixed(1)+' min</td></tr>'}).join('')
}
for(const b of buttons)b.onclick=()=>{pick=b.textContent;render()}
e('zone').onchange=setup;e('scenario').onchange=render;setup()
</script></body></html>"""
Path('Shared-rides.html').write_text(html.replace('SNAPSHOT',json.dumps(data)),encoding='utf8')

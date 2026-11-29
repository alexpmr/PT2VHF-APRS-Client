import importlib.util, random, sys, tempfile, json
from pathlib import Path
from datetime import datetime, timezone, timedelta
sys.path.insert(0,'/home/user/PT2VHF-APRS-Client')
from pt2vhf_aprs import database as db
import pt2vhf_aprs.spacetime_topology as new
spec=importlib.util.spec_from_file_location('pt2vhf_aprs.st_old','/tmp/claude-0/st_old.py')
old=importlib.util.module_from_spec(spec); old.__package__='pt2vhf_aprs'; spec.loader.exec_module(old)
def clean(ev):
    ev=dict(ev); ev.pop('elapsed_ms',None); return ev
def run(m, metric, mh, lim):
    evs=[]; cc=[0]
    def cancel():
        cc[0]+=1; return False
    r=m._route_records_uncached(24, limit=lim, max_hops=mh, metric=metric, progress_callback=lambda p: evs.append(clean(p)), deadline_seconds=None, cancel_check=cancel)
    return json.dumps(r, sort_keys=True, default=str), json.dumps(evs, sort_keys=True, default=str), cc[0]
diffs=0; total=0; nonempty=0
for seed in range(int(sys.argv[1]) if len(sys.argv)>1 else 40):
    rnd=random.Random(seed)
    with tempfile.TemporaryDirectory() as td:
        db.DB_PATH=Path(td)/'t.db'; db.init_db()
        now=datetime.now(timezone.utc).replace(microsecond=0)
        n=rnd.randint(3,22); calls=[f"PT{i}X" for i in range(n)]
        with db.connection() as conn:
            for c in calls:
                if rnd.random()<0.9:
                    conn.execute("INSERT INTO stations(callsign,last_heard,latitude,longitude) VALUES(?,?,?,?)",(c,now.isoformat(),rnd.uniform(-20,-10),rnd.uniform(-50,-40)))
            for _ in range(rnd.randint(2,n*3)):
                a,b=rnd.sample(calls,2); t=(now-timedelta(minutes=rnd.randint(0,600))).isoformat()
                k=rnd.choice(["rf","rf","rf","igate"]); pc=rnd.randint(1,30)
                try:
                    conn.execute("INSERT INTO topology_edges(source,target,kind,packet_count,first_seen,last_seen,igate,rf_transport_count) VALUES(?,?,?,?,?,?,?,?)",(a,b,k,pc,t,t,None,pc))
                except Exception: pass
            for _ in range(rnd.randint(0,n*6)):
                a,b=rnd.sample(calls,2)
                ts=rnd.choice([(now-timedelta(minutes=rnd.randint(0,2000))).isoformat(),"lixo",""])
                def pos(): return rnd.choice([(rnd.uniform(-20,-10),rnd.uniform(-50,-40))]*6+[(None,None),(95.0,10.0)])
                sp,tp=pos(),pos()
                conn.execute("INSERT INTO topology_events(timestamp,source,target,kind,medium,evidence_level,source_lat,source_lon,target_lat,target_lon,raw,rx_fingerprint) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                    (ts,rnd.choice([a,a.lower()+'-1',a+'*']),b,rnd.choice(['rf','rf','igate']),rnd.choice(['RF','',None]),rnd.choice(['direct','inferred','legacy','',None,'xx']),sp[0],sp[1],tp[0],tp[1],'raw',None))
        for hrs in (0, 3, 24):
            ga=json.dumps(old._build_route_graph_uncached(hrs), sort_keys=True, default=str); gb=json.dumps(new._build_route_graph_uncached(hrs), sort_keys=True, default=str)
            total+=1
            if ga!=gb: diffs+=1; print('GRAPH DIFF', seed, hrs)
        for metric in ("direct","path"):
            for mh,lim in ((6,20),(2,5),(10,50)):
                a=run(old,metric,mh,lim); b=run(new,metric,mh,lim); total+=1
                nonempty+= a[0]!='[]'
                if a!=b:
                    diffs+=1; print('DIFF seed',seed,metric,mh,lim)
print('cases',total,'nonempty',nonempty,'diffs',diffs)

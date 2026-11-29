import importlib.util, random, sys, contextlib, copy
sys.path.insert(0,'/home/user/PT2VHF-APRS-Client')
import pt2vhf_aprs.database as new
spec=importlib.util.spec_from_file_location('pt2vhf_aprs.database_old','/tmp/claude-0/database_old.py')
old=importlib.util.module_from_spec(spec); old.__package__='pt2vhf_aprs'; spec.loader.exec_module(old)
base=dict(new.DEFAULT_CONFIG); base['callsign']='PY2ABC'; base['language_user_set']=0
captured={}
class FakeConn:
    def execute(self, sql, vals): captured['v']=list(vals[:-1]); captured['sql']=sql
@contextlib.contextmanager
def fake(): yield FakeConn()
for m in (old,new):
    m.get_config=lambda: dict(base); m.connection=fake
    m.os_language.system_language=lambda: 'en'
pool=["",None,0,1,-1,2,5,7,10,15,16,20,25,30,55,60,90,100,101,150,200,300,1000,3000,9000,9001,70000,
      "0","1","abc","1.5","3","0.10",0.1,0.05,0.25,0.5,1.0,1.35,2.5,float('nan'),float('inf'),"#AABBCC","#xyz","#00d9ef",
      "OSM","topo","sat","light","dark","bold","Normal","system","arial","comic","pt-BR","en","xx","imperial","Metric",
      "beep","CHIME","foo","gpsd","serial","COM3",True,False,"off","false","manual","geolocation","PY2XYZ","pqp2tf","texto\nlinha","/",">>",4800,9600,1234]
keys=list(new.DEFAULT_CONFIG)
def run(m,d):
    captured.clear()
    try:
        m.save_config(copy.deepcopy(d)); return ('ok',captured.get('v'),captured.get('sql'))
    except Exception as e: return ('err',type(e).__name__,str(e))
random.seed(2); diff=0; errs=0
for i in range(60000):
    d={k:random.choice(pool) for k in random.sample(keys, random.randint(1,2))}
    a,b=run(old,d),run(new,d)
    same = repr(a)==repr(b)
    if not same:
        diff+=1
        if diff<5: print('DIFF',d,a[:2] if a[0]=='err' else a[0],b[:3] if b[0]=='err' else b[0])
    errs+= a[0]=='err'
# all-keys single variations
for k in keys:
    for v in pool:
        d={k:v}; a,b=run(old,d),run(new,d)
        if repr(a)!=repr(b):
            diff+=1
            if diff<10: print('DIFF1',k,repr(v),a[:3] if a[0]=='err' else 'ok',b[:3] if b[0]=='err' else 'ok')
print('diffs',diff,'errors',errs)

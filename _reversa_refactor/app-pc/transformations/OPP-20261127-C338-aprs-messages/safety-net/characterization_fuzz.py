import importlib.util, random, sys, json
sys.path.insert(0,'/home/user/PT2VHF-APRS-Client')
import pt2vhf_aprs.aprs_service as new
import pt2vhf_aprs.tnc_service as tnc
spec=importlib.util.spec_from_file_location('pt2vhf_aprs.aprs_old','/tmp/claude-0/aprs_old.py')
old=importlib.util.module_from_spec(spec); old.__package__='pt2vhf_aprs'; sys.modules['pt2vhf_aprs.aprs_old']=old; spec.loader.exec_module(old)

LOG=[]
class FakeDB:
    def __init__(s, rnd): s.rnd=rnd; s.cfg={}; s.msg=None
    def __getattr__(s, name):
        def f(*a, **k):
            LOG.append((name, repr(a), repr(sorted(k.items()))))
            if name=='get_config': return dict(s.cfg)
            if name=='get_message': return None if s.msg is None else dict(s.msg)
            if name=='add_incoming_message_once': return (1, s.rnd.random()<0.3)
            if name=='add_outgoing_message_parts': return list(range(len(a[0])))
            if name=='mark_message_retry_sent': return s.rnd.random()<0.8
            if name=='resolve_aprs_query_response': return s.rnd.random()<0.5
            if name=='mark_message_status': return s.rnd.random()<0.5
            if name=='utc_now_iso': return 'T'
            return None
        return f
class FakeTNC:
    def __init__(s, st, fail): s.st=st; s.fail=fail
    def status(s): LOG.append(('tnc.status',)); return dict(s.st)
    def queue_local_message(s,*a):
        LOG.append(('tnc.queue',)+a)
        if s.fail: raise RuntimeError('tnc fail')
        return {"raw":"RAW:"+"|".join(map(str,a))}
calls=["PY2ABC","PY2ABC-7","PU1XYZ","bad call","","BLN1","PY2ABC-15","ALL"]
texts=["ack001","REJ12","ackTOOLONG","hello{123","?APRSP","?aprsd{5","PY2X>APRS,WIDE1:","DIRECTS= A B","X HEARD: a","",
       "texto com acento é","AUTO-REPLY: x","a"*150]
def setup(m, rnd, scen):
    fdb=FakeDB(rnd); fdb.cfg=scen['cfg']; fdb.msg=scen['msg']
    m.db=fdb
    m.diag.log_event=lambda n,**k: LOG.append(('diag',n,repr(sorted(k.items()))))
    m._play_windows_message_sound=lambda *a: LOG.append(('sound',)+a)
    m._notify_personal_message=lambda *a: LOG.append(('notify',)+a)
    tnc.service=FakeTNC(scen['tnc_status'], scen['tnc_fail'])
    tnc.get_tnc_config=lambda: dict(scen['tnc_cfg'])
    svc=m.APRSService()
    svc._msg_counter=7
    svc.status=lambda: dict(scen['aprs_status'])
    svc._send_raw=lambda line: LOG.append(('send_raw',line))
    svc.send_rf_ack=lambda *a: LOG.append(('rf_ack',)+a)
    svc.send_ack=lambda *a: LOG.append(('ack',)+a)
    svc._handle_directed_query=lambda *a: LOG.append(('query',)+a)
    svc._ensure_tx_worker=lambda: LOG.append(('ensure_worker',))
    return svc
def run(m, seed, op):
    rnd=random.Random(seed); r2=random.Random(seed*7+1)
    scen={
     'cfg':{"callsign":r2.choice(["PY2ABC","PU1XYZ"]),"ssid":r2.choice([0,7]),"message_retry_attempts":r2.choice([0,3,3,3,"",None]),
            "strip_message_accents":r2.choice([0,1]),"sound_on_message_ack":r2.choice([0,1]),"sound_on_personal_message":r2.choice([0,1]),
            "auto_reply_enabled":r2.choice([0,1]),"auto_reply_text":r2.choice(["fora","",None])},
     'msg': r2.choice([None]+[{"id":5,"direction":r2.choice(["out"]*5+["in"]),"message_type":r2.choice(["message"]*5+["bulletin"]),"status":r2.choice(["Enviada","ACK","rej","Cancelada",""]),
             "retry_count":r2.choice([0,0,0,1,2,5,None]),"tx_medium":r2.choice(["RF","APRS-IS","",None]),"tx_path":r2.choice(["WIDE1-1","",None,"  "]),
             "to_call":r2.choice(calls),"message":"oi","msg_id":r2.choice(["001","ab","TOOLONG","",None])}]*6),
     'tnc_status':{"connected":r2.random()<0.7,"tx_paused":r2.random()<0.2},
     'tnc_cfg':{"auto_tx_enabled":r2.random()<0.7,"tx_confirmed":r2.random()<0.7},
     'tnc_fail':r2.random()<0.2,
     'aprs_status':{"connected":r2.random()<0.7,"verified":r2.random()<0.7},
    }
    LOG.clear()
    svc=setup(m, rnd, scen)
    try:
        if op=='handle':
            res=svc._handle_message({"from":r2.choice(calls),"to":r2.choice(calls+["py2abc-7"]),"text":r2.choice(texts)}, "RAW", via_rf=r2.random()<0.5)
        elif op=='queue':
            res=svc.queue_message_parts(r2.choice(calls), r2.choice(texts), route=r2.choice(["auto","APRSIS","rf","rf-direto","rf_personalizado","automático","x",None]), path=r2.choice(["","WIDE1-1","WIDE1-1,WIDE2-1","bad path!"]), automated=r2.random()<0.5)
            if isinstance(res,dict): res.pop('group_id',None)
        else:
            res=svc.retry_message(5, route=r2.choice(["auto","aprs_is","rf","rf_personalizado","rf_custom","x",None]), path=r2.choice(["","WIDE2-1","bad!"]), automatic=r2.random()<0.5)
        out=('ok',repr(res))
    except Exception as e:
        out=('err',type(e).__name__,str(e))
    q=[]
    while not svc._tx_queue.empty():
        item=svc._tx_queue.get(); item.pop('group_id',None); q.append(item)
    log=[tuple(x) for x in LOG]
    # group_id contains time: strip
    s=json.dumps([out,log,q],default=str)
    import re
    return re.sub(r'\d{13}-\d{3}','GID',s)
diffs=0; n=0
for op in ('handle','queue','retry'):
    for seed in range(int(sys.argv[1]) if len(sys.argv)>1 else 4000):
        a=run(old,seed,op); b=run(new,seed,op); n+=1
        if a!=b:
            diffs+=1
            if diffs<4: print('DIFF',op,seed,'\n',a[:600],'\n',b[:600])
print('cases',n,'diffs',diffs)

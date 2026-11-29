import importlib.util, random, sys, json, socket as _socket
sys.path.insert(0,'/home/user/PT2VHF-APRS-Client')
import pt2vhf_aprs.tnc_service as new
spec=importlib.util.spec_from_file_location('pt2vhf_aprs.tnc_old','/tmp/claude-0/tnc_old.py')
old=importlib.util.module_from_spec(spec); old.__package__='pt2vhf_aprs'; sys.modules['pt2vhf_aprs.tnc_old']=old; spec.loader.exec_module(old)
pool={
 "transport":["tcp","serial","agwpe","TCP","x","",None],
 "serial_port":["","COM3","/dev/ttyUSB0",None],
 "serial_baud":[9600,1200,"4800",115200,230400,123,"",None,"abc"],
 "device_profile":["generic_kiss","kenwood_tm_d710","kantronics","bad","",None,"AGWPE"],
 "serial_protocol":["kiss","terminal","agwpe","auto","bad","",None],
 "serial_dtr":["default","on","off","x",None],"serial_rts":["default","ON","off","y",None],
 "packet_rf_baud":[1200,9600,300,"",None],
 "tcp_host":["127.0.0.1","",None,"  host "],"tcp_port":[8001,0,70000,"",None,"22"],
 "agwpe_host":["127.0.0.1","",None],"agwpe_port":[8000,0,99999,None],"agwpe_radio_port":[0,-3,300,"",None,"2"],
 "auto_connect":[True,False,"1","0",None],"auto_tx_enabled":[True,False,"1","0",None],"tx_confirmed":[True,False,"true",None],
 "digi_enabled":[True,False,None,"1"],"igate_rx_enabled":[True,False],"igate_tx_enabled":[True,False,None,"on"],
 "role":["monitor","station","digi","bad","",None],"digi_profile":["fill","wide","custom","x",None],
 "digi_aliases":["WIDE1,WIDE2","wide1-1;relay;BAD ALIAS;TOOLONGALIAS","",None,"WIDE1,WIDE1"],
 "digi_max_hops":[0,3,9,"",None],"duplicate_window_seconds":[1,30,999,None],"source_rate_limit_per_minute":[0,30,1000,None],
 "igate_heard_window_minutes":[0,30,999,None],"igate_rf_path":["WIDE1-1","wide1-1,wide2-2,","BAD PATH","",None,",WIDE1-1"],
 "optimizer_mode":["off","observe","automatic","x",None],"retention_days":[0,14,30,"abc",None,99999,-5],
 "retention_permanent_v11458":[True,False,None],
}
def run(m,d,strict):
    try: return ('ok',json.dumps(m.normalize_tnc_config(dict(d),strict=strict),sort_keys=True,default=str))
    except Exception as e: return ('err',type(e).__name__,str(e))
rnd=random.Random(5); diffs=0; n=0; oks=0
keys=list(pool)
for i in range(80000):
    d={k:rnd.choice(pool[k]) for k in rnd.sample(keys,rnd.randint(0,len(keys)))}
    for strict in (True,False):
        a,b=run(old,d,strict),run(new,d,strict); n+=1; oks+=a[0]=='ok'
        if a!=b:
            diffs+=1
            if diffs<5: print('DIFF',d,strict,a,b)
# probe_transport with fakes
class FakeSerial:
    def __init__(self,data): self.data=data; self.in_waiting=len(data); self.closed=False
    def read(self,n): return self.data[:n]
    def close(self): self.closed=True
class FakeSock:
    def __init__(self,data,exc=None): self.data=data; self.exc=exc
    def settimeout(self,t): pass
    def recv(self,n):
        if self.exc: raise self.exc
        return self.data
    def close(self): pass
class FakeAGW:
    def __init__(self,h,p,timeout=0): pass
    def sendall(self,b): pass
    def close(self): pass
class Live:
    def __init__(self,st): self.st=st
    def status(self):
        if self.st=='raise': raise RuntimeError('x')
        return self.st
kiss=b'\xc0\x00'+b'A'*20+b'\xc0'
logs={}
for m in (old,new):
    pass
datas=[b'',kiss,b'hello\r\n',b'\x00\xff'*100]
lives=[None,{},'raise',{"connected":True,"kiss_frames_rx":2,"transport_bytes_rx":5,"endpoint":"e"},{"connected":True,"transport_bytes_rx":3},{"connected":False}]
for trans in ("serial","tcp","agwpe"):
  for proto in ("kiss","terminal"):
    for data in datas:
      for live in lives:
        for port in ("COM1",""):
          outs=[]
          for m in (old,new):
            m.service = Live(live) if live is not None else None
            if live is None: m.__dict__.pop('service',None)
            m.open_serial_port=lambda cfg,timeout=0,write_timeout=0,data=data: FakeSerial(data)
            m.serial_line_summary=lambda h: {"dtr":"x"}
            m.socket.create_connection=(lambda addr,timeout=0,data=data: FakeSock(data, _socket.timeout() if data==b'' else None))
            m.AGWPETransport=FakeAGW
            r=m.probe_transport({"transport":trans,"serial_protocol":proto,"serial_port":port})
            r.pop('elapsed_ms',None); outs.append(json.dumps(r,sort_keys=True,default=str))
          n+=1
          if outs[0]!=outs[1]:
            diffs+=1; print('PROBE DIFF',trans,proto,data[:5],live,port)
print('cases',n,'ok',oks,'diffs',diffs)

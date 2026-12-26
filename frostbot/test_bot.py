import os,tempfile
tmp=tempfile.TemporaryDirectory()
os.environ['FROST_DATA']=tmp.name
import bot as b
b.init()
t=1800000000
s={}
def test(i,c):
 n=t+300*i
 return b.incidents(s,n,(n,i,i+1,c),False,False)
assert test(0,9)
assert not test(1,9.3)
assert "تشدید" in test(2,12)[0]
assert not test(3,10)
assert "ادامه" in test(8,10)[0]
assert "رفع" in test(9,4)[0]
assert not b.incidents(s,t,None,True,False)
assert b.incidents(s,t,None,True,False)
now=int(b.time.time())
b.store([(now-120*i,2,3,(i%20)/5+2) for i in range(90)])
assert b.graph(now).startswith(b'\x89PNG')
sent=[]
b.send=lambda *args:sent.append(args)
for k in b.BUTTONS.values():b.command(7,'/'+k)
b.command(7,'/stop')
assert len(sent)==10 and not b.state("users",[])
import gc
gc.collect()
print("Passed commands, report, PNG, subscription, alerts and recovery")
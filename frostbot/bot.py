"""Private Bale worker. Run one instance, outside the web root."""
import os, time, io, json, sqlite3, statistics, threading, queue, uuid
from datetime import datetime, timezone, timedelta
from urllib.request import urlopen, Request
from urllib.parse import urlencode
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

TZ=timezone(timedelta(hours=3,minutes=30))
ROOT="https://hivaindbackup.ir/wil/"
URL=os.getenv("FROST_URL","")
TOKEN=os.getenv("BALE_TOKEN","")
HOME=Path(os.getenv("FROST_DATA",Path.home()/".frost1112"))
HOME.mkdir(mode=0o700,parents=True,exist_ok=True)
DB=HOME/"monitor.db"
def conn():
    return sqlite3.connect(DB,timeout=4,isolation_level=None)
def init():
    with conn() as db:
        db.executescript("""pragma journal_mode=WAL;
        create table if not exists log(t integer primary key,a real,b real,c real);
        create table if not exists runs(t integer primary key,ms integer,status text,reports integer,alerts integer);
        create table if not exists kv(k text primary key,v text);""")
def state(key,default):
    with conn() as db:
        r=db.execute("select v from kv where k=?",(key,)).fetchone()
        return json.loads(r[0]) if r else default
def save(key,val):
    conn().execute("insert or replace into kv values(?,?)",(key,json.dumps(val)))
def dt(t):return datetime.fromtimestamp(t,TZ)
def clock(t):return dt(t).strftime("%H:%M")
def dur(s):return f"{max(0,int(s))//3600} ساعت و {max(0,int(s))//60%60} دقیقه"
def temp(x):
    try:
        n=float(x)
        if n==-153:return None
        if -5500<=n<8500:return n/100
    except (ValueError,TypeError):pass
def val(x):return "—" if x is None else f"{x:.2f}°C"
def stamp(s):return int(datetime.strptime(s,"%Y-%m-%d %H:%M:%S").replace(tzinfo=TZ).timestamp())
def remote(path):
    with urlopen(ROOT+path,timeout=8) as r:return json.load(r)
def live():
    d=remote("loglastjson81.php?id=1112")
    if str(d.get("clientID"))!="1112":raise ValueError()
    return (stamp(d["time_date"]),*[temp(d.get("input"+x)) for x in "ABC"])
def archive():
    def read(k):return remote("arrayjsonv4.php?tname=test81mini&row=5&id=1112&in="+k)[k]
    with ThreadPoolExecutor(4) as pool:
        times,*cols=pool.map(read,["TiME_DATE","inputA","inputB","inputC"])
    rows=[]
    for i,block in enumerate(times):
        day,ts=block.removeprefix("H:").split(" ")
        values=[x[i].split(",") for x in cols if len(x)==len(times)]
        if len(values)!=3 or any(len(x)!=len(ts.split(",")) for x in values):continue
        for j,s in enumerate(ts.split(",")):rows.append((stamp(day+" "+s),*[temp(x[j]) for x in values]))
    return rows
def store(rows):
    with conn() as db:
        db.execute("begin")
        db.executemany("insert or replace into log values(?,?,?,?)",rows)
def readings(now,secs):
    return conn().execute("select * from log where t>? and t<=? order by t",(now-secs,now)).fetchall()
def level(c):
    if c is None:return "نامعتبر"
    return ("بالا" if c>8 else "پایین" if c<2 else "عادی")+(" · بحرانی" if c>11 or c< -1 else "")
def gauge(c):
    if c is None:return "—"
    i=max(0,min(10,round(c)))
    return "۰  "+"─"*i+"●"+"─"*(10-i)+"  ۱۰°C"
def segments(rows):
    on=None
    for a,b in zip(rows,rows[1:]):
        if None in (a[3],b[3]) or not 0<b[0]-a[0]<=180:
            on=None
            continue
        diff=b[3]-a[3]
        on=True if diff<=-.12 else False if diff>=.05 else on
        yield a,b,on
def energy(rows):
    secs=work=0
    for a,b,on in segments(rows):
        if on is None:continue
        secs+=b[0]-a[0]
        if on:work+=b[0]-a[0]
    return f"برق تخمینی {(work*180+(secs-work)*8)/3600000:.4f} kWh · پوشش {secs//60} دقیقه" if secs else "برق تخمینی در دسترس نیست"
def report(now):
    rows=readings(now,1200)
    valid=[r for r in rows if r[3] is not None]
    coverage=len({(now-r[0]-1)//120 for r in valid if r[0]<now})*10
    lines=[f"گزارش ۲۰ دقیقه‌ای | {clock(now-1200)} تا {clock(now)}",f"{len(valid)} ثبت معتبر · پوشش {coverage}٪"+(" · پوشش کم" if coverage<75 else ""),"میانگین  /  کمینه  /  بیشینه"]
    for i,k in enumerate("ABC",1):
        a=[r[i] for r in rows if r[i]!=None]
        lines.append(k+"   "+("  /  ".join(val(fn(a)) for fn in (statistics.mean,min,max)) if a else "بدون داده"))
    if valid:
        c=statistics.mean(r[3] for r in valid)
        lines.append("میانگین کابین "+val(c)+" · "+level(c))
    return "\n".join(lines+[energy(rows),"فرض توان کار و استراحت ۱۸۰ و ۸ وات"])
def graph(now):
    rows=readings(now,10800)
    valid=[r for r in rows if r[3]!=None]
    im=Image.new("RGB",(1080,570),"#0d1d33")
    d=ImageDraw.Draw(im)
    def label(x,y,s,size=18,color="#d6e8fa"):
        d.text((x,y),s,font=ImageFont.load_default(size=size),fill=color)
    label(64,22,"FROST    /    1112      3H     "+dt(now).strftime("%Y-%m-%d     %H:%M")+"  Tehran",24)
    label(65,72,"Measured (C)",18,"#48c8ff")
    label(255,72,"Sawtooth fit",18,"#ffab44")
    label(440,72,"Estimated cooling",18,"#78a7db")
    lo=min([0]+[int(r[3])-1 for r in valid])
    hi=max([10]+[int(r[3])+1 for r in valid])
    X=lambda t:round(74+965*(t-now+10800)/10800)
    Y=lambda v:round(498-377*(v-lo)/(hi-lo))
    lows=[];last=None
    for a,b,on in segments(rows):
        if on:d.rectangle((X(a[0]),120,X(b[0]),498),fill="#214772")
        if last is True and on is False:lows.append(a[0])
        last=on
    for i in range(6):
        v=lo+i*(hi-lo)/5
        d.line((74,Y(v),1039,Y(v)),fill="#304661")
        label(12,Y(v)-9,f"{v:.1f}")
    for i in range(7):
        t=now-10800+1800*i
        label(X(t)-25,516,clock(t))
    for v in [2,8]:d.line((74,Y(v),1039,Y(v)),fill="#378780",width=2)
    periods=[b-a for a,b in zip(lows,lows[1:]) if 600<b-a<7200]
    if periods:
        T=statistics.median(periods)
        values=sorted(r[3] for r in valid)
        mn,mx=values[len(values)//20],values[-1-len(values)//20]
        curve=[]
        for t in range(valid[0][0],valid[-1][0],15):
            phase=((t-lows[-1])/T)%1
            curve.append((X(t),Y(mn+(mx-mn)*min(phase/.9,(1-phase)/.1))))
        if len(curve)>1:d.line(curve,fill="#ffab44",width=2)
    else:label(700,72,"Insufficient cycles for fit")
    for a,b,on in segments(rows):d.line((X(a[0]),Y(a[3]),X(b[0]),Y(b[3])),fill="#48c8ff",width=4)
    for r in valid:
        x,y=X(r[0]),Y(r[3]);d.ellipse((x-2,y-2,x+2,y+2),fill="#48c8ff")
    if not valid:label(410,275,"No recent samples",26)
    buf=io.BytesIO();im.save(buf,"PNG");return buf.getvalue()
BUTTONS={"وضعیت":"status","خوانش لحظه‌ای":"live","گزارش ۲۰ دقیقه":"report","گراف":"graph","سلامت سیستم":"health","محدوده":"range","راهنما":"help","قطع هشدارها":"stop","دریافت هشدارها":"start"}
HELP="فراست | علی اصغر جلالیه\n"+"\n".join("/"+v+"  "+k for k,v in BUTTONS.items())
RANGE="محدوده مجاز ۲ تا ۸ درجه\nبحرانی زیر ۱ یا بالای ۱۱ درجه\nبررسی هر پنج دقیقه و یادآوری هر نیم ساعت"
def api(method,data,photo=None):
    if photo:
        b=uuid.uuid4().hex
        raw=b""
        for k,v in data.items():
            raw+=f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
        raw+=f'--{b}\r\nContent-Disposition: form-data; name="photo"; filename="graph.png"\r\nContent-Type: image/png\r\n\r\n'.encode()+photo+f"\r\n--{b}--\r\n".encode()
        mime="multipart/form-data; boundary="+b
    else:
        raw=json.dumps(data).encode();mime="application/json"
    req=Request("https://tapi.bale.ai/bot"+TOKEN+"/"+method,raw,{"Content-Type":mime})
    with urlopen(req,timeout=22) as r:res=json.load(r)
    if not res.get("ok"):raise RuntimeError()
    return res.get("result")
def send(chat,text,pic=None):
    keys=list(BUTTONS)
    keyboard=[[{"text":k} for k in keys[i:i+2]] for i in range(0,len(keys),2)]
    if pic:api("sendPhoto",dict(chat_id=chat,caption=text),pic)
    else:api("sendMessage",dict(chat_id=chat,text=text,reply_markup=dict(keyboard=keyboard,resize_keyboard=True)))
def photo(now):
    return ("دمای سه ساعت اخیر\nآبی دمای ثبت‌شده، نارنجی مدل دندان‌اره‌ای، سایه زمان تقریبی سرمایش\n"+URL,graph(now))
def health(now):
    rows=conn().execute("select * from runs where t>? order by t",(now-86400,)).fetchall()
    if not rows:return "در انتظار اولین بررسی"
    n=len(rows)
    return (f"سلامت ۲۴ ساعت | {n} از ۲۸۸ بررسی ({n/2.88:.1f}٪)\nآخرین اجرا {clock(rows[-1][0])} · {rows[-1][1]} ms\n"+
        " · ".join(f"{k} {sum(r[2]==k for r in rows)}" for k in ("موفق","هشدار","خطا"))+
        f"\nگزارش‌ها {sum(r[3] for r in rows)} · کندترین اجرا {max(r[1] for r in rows)} ms\n"+URL)
def status(now,fresh):
    start=int(dt(now).replace(hour=0,minute=0,second=0,microsecond=0).timestamp())
    last=conn().execute("select * from log order by t desc limit 1").fetchone()
    if fresh and (not last or now-last[0]>=120):
        try:last=live();store([last])
        except Exception:return "خوانش زنده ممکن نشد. /status برای آخرین ثبت"
    if not last:return "هنوز نمونه‌ای ذخیره نشده است."
    t,a,b,c=last
    rows=readings(now,now-start+1)
    values=[v[3] for v in rows if v[3]!=None]
    alerts=conn().execute("select sum(alerts) from runs where t>=?",(start,)).fetchone()[0] or 0
    since=t
    for v in reversed(rows):
        if since-v[0]>300 or level(v[3])!=level(c):break
        since=v[0]
    intro="قطع ارسال داده · "+dur(now-t)+" پیش\nآخرین ثبت" if now-t>300 else "کابین"
    return (f"{intro} {val(c)} · {level(c)}\n{gauge(c)}\nمدت ثبت این وضعیت {dur(t-since)}\n"+
        f"A {val(a)}   B {val(b)}   C {val(c)}\nامروز {len(values)} نمونه معتبر · {alerts} هشدار\n"+
        (f"کمینه {val(min(values))} · بیشینه {val(max(values))}\n" if values else "")+
        energy(rows)+"\nآخرین خوانش "+dt(t).strftime("%Y-%m-%d %H:%M:%S"))
def command(chat,text):
    now=int(time.time())
    cmd=BUTTONS.get(text,(text.split() or [""])[0].split("@")[0].lstrip("/").lower())
    if cmd in ("start","stop"):
        users=set(state("users",[]))
        (users.add if cmd=="start" else users.discard)(chat)
        save("users",list(users))
        return send(chat,("هشدارهای دما، حسگر و ارتباط و گزارش ۲۰ دقیقه‌ای فعال شد.\n"+RANGE+"\n"+HELP) if cmd=="start" else "هشدارها و گزارش‌ها متوقف شدند.")
    if cmd=="graph":return send(chat,*photo(now))
    if cmd in ("live","status"):return send(chat,status(now,cmd=="live"))
    send(chat,{"range":lambda:RANGE,"report":lambda:report(now),"health":lambda:health(now)}.get(cmd,lambda:HELP)())
def incidents(s,now,row,broken,db_error):
    output=[]
    def check(key,bad,label,msg="",value=None,critical=False):
        old=s.get(key)
        if not bad:
            if old:
                output.append(f"رفع مشکل | {label}\nمدت {dur(now-old['start'])}"+(f" · بدترین دما {val(old['worst'])}\nدمای فعلی {val(value)}\n{gauge(value)}" if value!=None else ""))
                del s[key]
            return
        obj=s.setdefault(key,dict(start=now,last=0,worst=value,critical=False))
        if value!=None and abs(value-5)>abs(obj["worst"]-5):obj["worst"]=value
        if not old or (critical and not obj["critical"]) or now-obj["last"]>=1800:
            prefix="" if not old else "تشدید وضعیت | " if critical and not obj["critical"] else "ادامه دارد | "
            output.append(prefix+label+"\n"+msg+"\n"+clock(now)+" · مدت "+dur(now-obj["start"])+(f" · بدترین {val(obj['worst'])}" if value!=None else ""))
            obj["last"]=now
        obj["critical"]=critical
    check("db",db_error,"اختلال ذخیره‌سازی","ثبت سوابق کامل نیست. فضای دیسک و دسترسی فایل را بررسی کنید.")
    s["fails"]=s.get("fails",0)+1 if broken else 0
    check("api",s["fails"]>=2,"قطع ارتباط با API دما","دو درخواست متوالی ناموفق بود.")
    if row is None:return output
    t,a,b,c=row
    stale=t==s.get("ts") or now-t>300 or t>now+60
    s["ts"]=t
    check("device",stale,"توقف ارسال دستگاه","آخرین ثبت "+dt(t).isoformat()+"\nبرق و شبکه ماژول بررسی شود.")
    if stale:return output
    for k,v in zip("ABC",row[1:]):
        check("fault"+k,v==None,"خطای حسگر "+k,"خوانش نامعتبر است. سیم و اتصال بررسی شود.")
        seq=s.setdefault("seq"+k,[])
        seq.append(v);del seq[:-4]
        if v!=None:check("same"+k,len(seq)==4 and len(set(seq))==1,"ثبات غیرعادی حسگر "+k,"چهار خوانش یکسان "+val(v)+" · اتصال بررسی شود.")
    if c!=None:
        for key,bad,title,diff,tip in [("high",c>8,"دمای بالا",c-8,"درب و کمپرسور بررسی شود."),("low",c<2,"دمای پایین",2-c,"ترموستات و احتمال یخ‌زدگی بررسی شود.")]:
            check(key,bad,title,f"{val(c)} · {level(c)}\nانحراف {diff:.2f} درجه از محدوده ۲ تا ۸\n{gauge(c)}\n{tip}",c,diff>3)
    return output
def worker():
    s=state("issues",{})
    users=state("users",[])
    while True:
        now=int(time.time())
        slot=now//300*300
        if s.get("slot")==slot:
            time.sleep(1);continue
        row=None;failed=False;db_error=False;messages=[]
        try:row=live()
        except Exception:failed=True
        try:
            if row:store([row])
            users=state("users",users)
        except sqlite3.Error:db_error=True
        try:
            batch=archive()
        except Exception:batch=[]
        try:
            if batch:store(batch)
        except sqlite3.Error:db_error=True
        alerts=incidents(s,now,row,failed,db_error)
        messages.extend((m,None) for m in alerts)
        sent=0
        if dt(slot).minute in (10,30,50):
            try:
                messages.extend([(report(slot),None),photo(slot)])
                sent=1
            except Exception:failed=True
        s["slot"]=slot
        try:
            save("issues",s)
            conn().execute("insert or replace into runs values(?,?,?,?,?)",(slot,int(time.time()*1000)-now*1000,"خطا" if failed or db_error or not batch else "هشدار" if alerts else "موفق",sent,len(alerts)))
        except sqlite3.Error:pass
        for chat in users:
            for body,pic in messages:
                try:send(chat,body,pic)
                except Exception:print("Delivery failed",flush=True)
def main():
    if not TOKEN:raise SystemExit("Set BALE_TOKEN in the private worker environment")
    init()
    offset=state("offset",0)
    thread=None
    while True:
        if thread is None or not thread.is_alive():
            thread=threading.Thread(target=worker,daemon=True);thread.start()
        try:
            updates=api("getUpdates",dict(offset=offset,timeout=12,limit=25)) or []
            for u in updates:
                msg=u.get("message",{})
                chat=msg.get("chat",{})
                if chat.get("id") and chat.get("type","private")=="private":
                    try:command(chat["id"],msg.get("text","").strip())
                    except Exception:print("Command failed",flush=True)
                offset=int(u["update_id"])+1
                save("offset",offset)
            if not updates:time.sleep(.4)
        except Exception:
            print("Polling failed. Check network, token and existing webhook.",flush=True)
            time.sleep(6)
if __name__=="__main__":main()

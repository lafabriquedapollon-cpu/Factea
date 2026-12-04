"""Real HassIL slot recognition on token windows + compositional intent example.
Only mentions; not claim complete understanding or darija-tools integration."""
import json,sys,re,time,pathlib,unicodedata
from hassil import Intents,recognize
d=json.loads(pathlib.Path('engine-inputs.json').read_text())
def norm(s):
 return ''.join(c for c in unicodedata.normalize('NFKD',s.lower()) if not unicodedata.combining(c))
values=[{'in':norm(a),'out':p['id']} for p in d['catalog'] for a in p['aliases']]
spec={'language':'fr','intents':{'Product':{'data':[{'sentences':['{product}']}]}},'lists':{'product':{'values':values}}}
engine=Intents.from_dict(spec)
# Dedicated known-command smoke: demonstrates slots and flexible alternatives.
command=Intents.from_dict({'language':'fr','intents':{'Quote':{'data':[{'sentences':['[salam] (bghit|je veux|devis pour) {qty} {product}','{product} {qty} [prix]','{qty} {product} [prix]']}]}},'lists':{'product':{'values':values},'qty':{'values':[str(i) for i in range(1,501)]}}})
demo=recognize('salam bghit 42 korsi',command)
assert demo and demo.intent.name=='Quote' and demo.entities['product'].value=='chair'
rows=[]
for c in d['cases']:
 t=time.perf_counter();words=re.findall(r'[^\W\d_]+',norm(c['message']),re.UNICODE);found=set()
 for i in range(len(words)):
  for n in range(1,min(3,len(words)-i)+1):
   r=recognize(' '.join(words[i:i+n]),engine)
   if r and 'product' in r.entities:found.add(r.entities['product'].value)
 rows.append({'id':c['id'],'mentions':sorted(found),'latency_ms':1000*(time.perf_counter()-t)})
pathlib.Path(sys.argv[1]+'/rows.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n');print('HASSIL_MENTION_SMOKE',len(rows))

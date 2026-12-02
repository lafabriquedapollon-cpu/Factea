"""Native CPU feasibility only; not browser or iPhone qualification."""
import sys,json,subprocess,hashlib,time,re,unicodedata
from pathlib import Path
exe,models,audio,out=map(Path,sys.argv[1:]);out.mkdir(parents=True,exist_ok=True)
manifest=json.loads((audio/'audio-manifest.json').read_text())
def words(s):
 return re.findall(r"[a-z0-9]+",''.join(c for c in unicodedata.normalize('NFD',s.lower()) if unicodedata.category(c)!='Mn'))
def distance(a,b):
 row=list(range(len(b)+1))
 for i,x in enumerate(a,1):
  new=[i]
  for j,y in enumerate(b,1):new.append(min(new[-1]+1,row[j]+1,row[j-1]+(x!=y)))
  row=new
 return row[-1]
results=[]
for name in ('tiny','base'):
 model=models/('ggml-'+name+'.bin');sha=hashlib.sha256(model.read_bytes()).hexdigest()
 for case in manifest:
  source=audio/case['file'];assert hashlib.sha256(source.read_bytes()).hexdigest()==case['sha256']
  prefix=out/(name+'-'+case['id']);start=time.monotonic()
  subprocess.run(['/usr/bin/time','-f','%M','-o',str(prefix)+'.rss',str(exe),'-m',str(model),'-f',str(source),'-l','fr','-t','2','-otxt','-of',str(prefix),'-nt'],check=True,timeout=120,stdout=subprocess.DEVNULL)
  elapsed=time.monotonic()-start;text=Path(str(prefix)+'.txt').read_text().strip();a,b=words(case['text']),words(text)
  results.append(dict(model=name,sha256=sha,modelBytes=model.stat().st_size,id=case['id'],audioSHA256=case['sha256'],reference=case['text'],transcript=text,wordErrors=distance(a,b),wordCount=len(a),seconds=elapsed,realTimeFactor=elapsed/case['seconds'],maxRSSKiB=int(Path(str(prefix)+'.rss').read_text().strip())))
assert len(results)==8
summary=[dict(model=n,cases=4,wer=sum(x['wordErrors'] for x in results if x['model']==n)/sum(x['wordCount'] for x in results if x['model']==n),meanRTF=sum(x['realTimeFactor'] for x in results if x['model']==n)/4,maxRSSKiB=max(x['maxRSSKiB'] for x in results if x['model']==n)) for n in ('tiny','base')]
(out/'asr-native.json').write_text(json.dumps(dict(scope='native Linux CPU synthetic French only, not iPhone or financial field accuracy',summary=summary,results=results),ensure_ascii=False,indent=2))
print('P360_ASR_NATIVE',json.dumps(summary))

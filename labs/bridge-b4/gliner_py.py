"""Diagnostic on official Python runtime, not browser admission. No pickle weights."""
import hashlib,json,pathlib,sys,time,re,unicodedata
p=pathlib.Path(sys.argv[1]);d=json.loads(pathlib.Path('inputs.json').read_text())
pack=pathlib.Path('models/knowledgator/gliner-x-small').resolve()
manifest=json.loads((pack/'manifest.json').read_text())
assert manifest['revision']=='a7fea2859812d3ac15f60546b34b2b954bb90447'
assert 'onnx/model_quantized.onnx' in manifest['files'] and 'gliner_config.json' in manifest['files']
for f,v in manifest['files'].items():
 assert '..' not in f and not f.endswith(('.bin','.pt','.pkl','.py'))
 x=pack/f
 with x.open('rb') as h: sha=hashlib.file_digest(h,'sha256').hexdigest()
 assert sha==v['sha256'] and x.stat().st_size==v['bytes']
import torch,onnxruntime as ort
from gliner import GLiNER
assert torch.version.cuda is None,'CPU wheel required'
torch.set_num_threads(2);torch.set_num_interop_threads(1);torch.manual_seed(0)
print('RUNTIME',torch.__version__,ort.__version__,ort.get_available_providers(),flush=True)
model=GLiNER.from_pretrained(str(pack),load_onnx_model=True,onnx_model_file='onnx/model_quantized.onnx',local_files_only=True,map_location='cpu')
def norm(s):
 s=''.join(c for c in unicodedata.normalize('NFKD',s.lower()) if not unicodedata.combining(c))
 return ' '.join(re.findall(r'[^\W_]+',s,re.UNICODE))
alias={norm(a):c['id'] for c in d['catalog'] for a in c['aliases']}
rows=[]
labels=['furniture product','quantity','material','price','reference number','dimension']
for c in d['cases']:
 t=time.perf_counter()
 pred=model.predict_entities(c['message'],labels,flat_ner=True,threshold=0.5,multi_label=False)
 ms=(time.perf_counter()-t)*1000
 spans=[dict(text=x['text'],label=x['label'],start=int(x['start']),end=int(x['end']),score=float(x['score'])) for x in pred]
 for x in spans: assert c['message'][x['start']:x['end']]==x['text'],('span',c['id'],x)
 mentions=sorted({alias[norm(x['text'])] for x in spans if x['label']=='furniture product' and norm(x['text']) in alias})
 rows.append(dict(id=c['id'],mentions=mentions,spans=spans,latency_ms=ms))
 (p/'rows.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
print('GLINER_PY_MENTION_SMOKE',len(rows))

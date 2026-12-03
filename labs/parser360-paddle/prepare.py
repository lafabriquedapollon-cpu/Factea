import hashlib,json,pathlib,tarfile,urllib.request,shutil
root=pathlib.Path(__file__).resolve().parent
out=root/'public'; (out/'models').mkdir(parents=True,exist_ok=True); (out/'ort').mkdir(exist_ok=True)
proof=root/'proof';proof.mkdir(exist_ok=True)
base='https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/'
manifest={}
for key,name in [('det','PP-OCRv6_small_det'),('rec','PP-OCRv6_small_rec')]:
 url=base+name+'_onnx_infer.tar'
 path=out/'models'/f'{key}.tar'
 with urllib.request.urlopen(url,timeout=45) as res:
  if res.geturl()!=url: raise RuntimeError('unexpected redirect')
  raw=res.read(100*1024*1024+1)
 if len(raw)>100*1024*1024: raise RuntimeError('asset too large')
 expected={'det':'d218f6fbf0f1c23d2161bd6ac7f5eaa6104fa89955c09290497e31008e2618e4','rec':'d267ab077a44a0eedb1ea8f8c542d263f211de8e9d7a029bf9fcfff7e5a88fb1'}
 if hashlib.sha256(raw).hexdigest()!=expected[key]: raise RuntimeError('model hash mismatch')
 path.write_bytes(raw)
 with tarfile.open(path,'r:') as t:
  members=t.getmembers()
  for m in members:
   p=pathlib.PurePosixPath(m.name)
   if p.is_absolute() or '..' in p.parts or not (m.isfile() or m.isdir()): raise RuntimeError('unsafe tar entry')
  for target in ['inference.onnx','inference.yml']:
   matches=[m for m in members if m.isfile() and pathlib.PurePosixPath(m.name).name==target]
   if len(matches)!=1 or matches[0].size==0: raise RuntimeError('missing/ambiguous model entry')
  for target,suffix in [('inference.onnx','onnx'),('inference.yml','yml')]:
   member=next(m for m in members if m.isfile() and pathlib.PurePosixPath(m.name).name==target)
   data=t.extractfile(member).read()
   (out/'models'/f'{key}.{suffix}').write_bytes(data)
   if suffix=='yml': (proof/f'{key}.yml').write_bytes(data)
  cfg=t.extractfile(next(m for m in members if pathlib.PurePosixPath(m.name).name=='inference.yml')).read()
  if name.encode() not in cfg: raise RuntimeError('model config mismatch')
 path.unlink()
 manifest[key]={'url':url,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
for p in (root/'node_modules'/'onnxruntime-web'/'dist').glob('ort-wasm*'):
 if p.is_file(): shutil.copyfile(p,out/'ort'/p.name)
if not list((out/'ort').glob('*.wasm')): raise RuntimeError('missing local ORT wasm assets')
manifest['ort']={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((out/'ort').iterdir())}
(proof/'assets.json').write_text(json.dumps(manifest,indent=2))
print('P360_PADDLE_ASSETS',json.dumps(manifest))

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

# Decode only the exact verified model configuration, never arbitrary YAML.
import yaml
cfgpath=out/'models'/'rec.yml'
if hashlib.sha256(cfgpath.read_bytes()).hexdigest()!='ab078671bb49f06228eadccd34f1bb501e157f7a047095ffb943ba81512c77d1': raise RuntimeError('recognition configuration hash mismatch')
cfg=yaml.safe_load(cfgpath.read_bytes())
post=cfg['PostProcess']; chars=post['character_dict']
if post['name']!='CTCLabelDecode' or len(chars)!=18708 or len(set(chars))!=18708 or any(not isinstance(c,str) or not c for c in chars) or ' ' in chars: raise RuntimeError('unexpected alphabet')
ops=cfg['PreProcess']['transform_ops']
if next(x['DecodeImage'] for x in ops if 'DecodeImage' in x)['img_mode']!='BGR' or next(x['RecResizeImg'] for x in ops if 'RecResizeImg' in x)['image_shape']!=[3,48,320]: raise RuntimeError('unexpected preprocessing')
# Upstream BaseRecLabelDecode appends a space then CTCLabelDecode prepends blank.
(out/'models'/'alphabet.json').write_text(json.dumps(['']+chars+[' '],ensure_ascii=False),encoding='utf-8')
(proof/'alphabet-meta.json').write_text(json.dumps({'classes':len(chars)+2,'blank':0,'space':len(chars)+1,'config_sha256':hashlib.sha256(cfgpath.read_bytes()).hexdigest(),'yaml_version':yaml.__version__,'alphabet_sha256':hashlib.sha256((out/'models'/'alphabet.json').read_bytes()).hexdigest()}))

# Verify exact previously observed detector config before using bounded approximation.
detpath=out/'models'/'det.yml'
if hashlib.sha256(detpath.read_bytes()).hexdigest()!='193f435274bf9f0b5f71a929bbfbcf148282df7e633b34e7c373e8f44741b516': raise RuntimeError('det config hash mismatch')

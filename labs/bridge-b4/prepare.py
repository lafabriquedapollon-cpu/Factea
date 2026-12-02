"""Download only pinned public ONNX artifacts; no input corpus passed."""
import hashlib,json,pathlib,sys,urllib.request,shutil,os,re
here=pathlib.Path(__file__).parent
m=json.loads((here/'models.json').read_text())[sys.argv[1]]
proof=pathlib.Path(sys.argv[2]);proof.mkdir(parents=True,exist_ok=True)
dest=here/'models'/m['id'];dest.mkdir(parents=True,exist_ok=True)
def get(url): return urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'FACTEA-synthetic-lab/1'}),timeout=90)
url='https://huggingface.co/api/models/'+m['id']+'/revision/'+m['revision']+'?blobs=true'
with get(url) as r: meta=json.load(r)
assert meta['sha']==m['revision'] and not meta.get('gated') and not meta.get('private')
(proof/'upstream.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2))
siblings=meta['siblings']; target='onnx/'+m['onnx']
selected=[s for s in siblings if (s['rfilename']==target or s['rfilename'].startswith(target+'_data') or s['rfilename'].startswith(target+'.data') or ('/' not in s['rfilename'] and s['rfilename'] in {'config.json','gliner_config.json','spiece.model','tokenizer.json','tokenizer_config.json','special_tokens_map.json','generation_config.json','added_tokens.json','vocab.json','merges.txt','tokenizer.model','sentencepiece.bpe.model','chat_template.jinja','README.md','LICENSE','LICENSE.txt'}))]
assert any(s['rfilename']==target for s in selected),('missing exact variant',target)
total=sum(s.get('size',0) for s in selected)
assert total>0 and total<4*1024**3 and shutil.disk_usage(here).free>total+2*1024**3,('disk budget',total)
manifest=dict(id=m['id'],dtype=m['dtype'],revision=m['revision'],files={})
for s in selected:
 f=s['rfilename']; assert re.fullmatch(r'[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)?',f) and '..' not in f
 n=s.get('size');assert isinstance(n,int) and 0<=n<4*1024**3
 dst=dest/f;dst.parent.mkdir(parents=True,exist_ok=True)
 h=hashlib.sha256();g=hashlib.sha1();g.update(('blob '+str(n)+'\0').encode());count=0
 with get('https://huggingface.co/'+m['id']+'/resolve/'+m['revision']+'/'+f) as r,dst.open('xb') as w:
  while True:
   b=r.read(1024*1024)
   if not b:break
   count+=len(b);assert count<=n;h.update(b);g.update(b);w.write(b)
 assert count==n,('size',f,count,n)
 if s.get('lfs'):assert h.hexdigest()==s['lfs']['sha256'],('LFS hash',f)
 else:assert g.hexdigest()==s['blobId'],('git blob hash',f)
 manifest['files'][f]=dict(bytes=count,sha256=h.hexdigest())
 print('VERIFIED',f,count,h.hexdigest(),flush=True)
(dest/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n');(proof/'model-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')

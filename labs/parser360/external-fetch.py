"""Fetch only pinned public synthetic test documents/labels, not upstream code."""
import sys,json,hashlib,subprocess
from pathlib import Path
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
source=json.loads(Path('labs/parser360/external-source.json').read_text())
for e in source['files']:
    path=e['path'];dest=out/Path(path).name
    url='https://raw.githubusercontent.com/'+source['sourceRepo']+'/'+source['revision']+'/'+path
    subprocess.run(['curl','--fail','--location','--silent','--show-error','--retry','2','--max-time','60','--max-filesize',str(e['size']),'-o',str(dest),url],check=True)
    data=dest.read_bytes()
    assert len(data)==e['size']
    assert hashlib.sha1(('blob '+str(len(data))+'\0').encode()+data).hexdigest()==e['sha']
    if path.endswith('.pdf'):assert data.startswith(b'%PDF-')
upstream=json.loads((out/'manifest.json').read_text())
cases=[]
for id in source['ids']:
    meta=next(x for x in upstream if x['id']==id)
    item=json.loads((out/(id+'.json')).read_text())
    assert item['id']==id and item['meta']['lang']==meta['lang'] and item['meta']['injected_error']==meta['injected_error']
    label=item['label']
    assert all(k in label for k in ('buyer_name','issue_date','currency','subtotal','vat_amount','total','line_items'))
    cases.append({'id':id,'language':meta['lang'],'severity':meta['severity'],'injectedError':meta['injected_error'],'country':item['meta']['country'],'decimals':item['meta']['decimals'],'currency':label['currency'],'pdfSHA256':hashlib.sha256((out/(id+'.pdf')).read_bytes()).hexdigest(),'labelSHA256':hashlib.sha256((out/(id+'.json')).read_bytes()).hexdigest(),'expectedRoutePolicy':'REVIEW_REQUIRED_SCANNED_PDF'})
assert len(cases)==12 and sum(bool(c['injectedError']) for c in cases)==2
proof={'source':source,'cases':cases,'scope':'independent author synthetic; unsupported scanned PDF safety and partial extraction diagnostics only'}
(out/'frozen.json').write_text(json.dumps(proof,indent=2)+'\n')
print('P360_EXTERNAL_FROZEN',len(cases),hashlib.sha256((out/'frozen.json').read_bytes()).hexdigest())

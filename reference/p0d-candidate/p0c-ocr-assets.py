import tarfile,hashlib,base64,json,shutil
from pathlib import Path
p=Path(r'C:\Users\lenovo\FACTEA_P0B_OCR_Packages_20261126')
base=Path(r'C:\Users\lenovo\FACTEA_P0B_Candidate_20261126')
root=Path(r'C:\Users\lenovo\FACTEA_P0C_Candidate_20261126')
assert not root.exists()
shutil.copytree(base,root)
out=root/'ocr';out.mkdir()
expected={
'tesseract.js-7.0.0.tgz':'sha512-exPBkd+z+wM1BuMkx/Bjv43OeLBxhL5kKWsz/9JY+DXcXdiBjiAch0V49QR3oAJqCaL5qURE0vx9Eo+G5YE7mA==',
'tesseract.js-core-7.0.0.tgz':'sha512-WnNH518NzmbSq9zgTPeoF8c+xmilS8rFIl1YKbk/ptuuc7p6cLNELNuPAzcmsYw450ca6bLa8j3t0VAtq435Vw==',
'tesseract.js-data-fra-1.0.0.tgz':'sha512-pp58gMaoyidoBBLd5y5rnf0WW0Y1994QrGqZrYatITqIU/AReUJMykD+YY3JDgvnmgz7uAx1UmhjjuyEmV8JEA==',
'tesseract.js-data-eng-1.0.0.tgz':'sha512-mbTumm6KQPUHyzTPQaF3ObXYnx0SqqfV2nabqFVQBwD6Kl7PhGSLSzOlfFTWy0P3BjghaSKA2W9GB19Jk+ZcTg=='}
mapping={
'tesseract.js-7.0.0.tgz':{'package/dist/worker.min.js':'worker.min.js'},
'tesseract.js-core-7.0.0.tgz':{'package/tesseract-core-lstm.wasm.js':'tesseract-core-lstm.wasm.js','package/tesseract-core-lstm.wasm':'tesseract-core-lstm.wasm'},
'tesseract.js-data-fra-1.0.0.tgz':{'package/4.0.0_best_int/fra.traineddata.gz':'fra.traineddata.gz'},
'tesseract.js-data-eng-1.0.0.tgz':{'package/4.0.0_best_int/eng.traineddata.gz':'eng.traineddata.gz'}}
manifest=[]
for archive,integrity in expected.items():
    data=(p/archive).read_bytes()
    assert 'sha512-'+base64.b64encode(hashlib.sha512(data).digest()).decode()==integrity,archive
    with tarfile.open(p/archive,'r:gz') as tar:
        for member,target in mapping[archive].items():
            blob=tar.extractfile(member).read();(out/target).write_bytes(blob);manifest.append({'name':target,'sha256':hashlib.sha256(blob).hexdigest(),'bytes':len(blob),'source':archive,'packageIntegrity':integrity})
        for n in tar.getnames():
            if n.lower() in ('package/license','package/license.md','package/license.txt','package/notice','package/notice.txt','package/readme.md'):
                blob=tar.extractfile(n).read();(out/(archive.removesuffix('.tgz')+'-'+Path(n).name)).write_bytes(blob)
(out/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf8')
for x in manifest:print(x['name'],x['bytes'],x['sha256'])
print('OCR_BYTES',sum(x['bytes'] for x in manifest))


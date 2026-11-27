#!/usr/bin/env python3
"""Reproduce the narrowly scoped FACTEA reader compatibility patch from verified publisher bytes."""
import base64, hashlib, io, json, pathlib, sys, tarfile, zipfile
root=pathlib.Path(__file__).resolve().parents[1]
archive=pathlib.Path(sys.argv[1]).read_bytes()
if archive.startswith(b'PK'):
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        archive=z.read('pdfjs-dist-6.2.108.tgz')
sri='sha512-'+base64.b64encode(hashlib.sha512(archive).digest()).decode()
assert sri=='sha512-YxFb+SQcodN2rnX9Tn3dHYlqfb7NjlzzfONPpJd+AKoKtUjEdevTfbC07d5TcczzOK6261auRkP/M8OBHs9vFQ=='
helper=(root/'scripts/pdfjs-stream-reader.mjs').read_text().replace('export async function*','async function*',1)
lock=json.loads((root/'vendor-lock.json').read_text())
changes=[('public/vendor/pdf-DMRcuM1e.js','package/legacy/build/pdf.min.mjs',[('for await(const t of e){i.lang??=t.lang;', 'for await(const t of facteaReadStream(e)){i.lang??=t.lang;'),('for await(const t of i){r||=new Uint8Array','for await(const t of facteaReadStream(i)){r||=new Uint8Array')]),('public/vendor/pdf.worker.min-CHFwMXne.mjs','package/legacy/build/pdf.worker.min.mjs',[('for await(const e of n){s.push(e);i+=e.byteLength}', 'for await(const e of facteaReadStream(n)){s.push(e);i+=e.byteLength}')])]
with tarfile.open(fileobj=io.BytesIO(archive)) as t:
    for path,member,replacements in changes:
        original=t.extractfile(member).read(); text=original.decode(); entry=next(x for x in lock if x['path']==path)
        original_hash=hashlib.sha256(original).hexdigest()
        assert original_hash==(entry.get('publisherSHA256') or entry['sha256'])
        assert 'facteaReadStream' not in text
        for before,after in replacements:
            assert text.count(before)==1, (path,before)
            text=text.replace(before,after,1)
        # Append the hoisted module-local generator; original license header remains intact.
        patched=(text+'\n'+helper).encode()
        if '--check' in sys.argv:
            assert (root/path).read_bytes()==patched
            assert entry['sha256']==hashlib.sha256(patched).hexdigest() and entry['bytes']==len(patched)
        else:
            (root/path).write_bytes(patched)
            entry.update(publisherSHA256=original_hash,localPatch='scripts/patch-pdfjs-streams.py + scripts/pdfjs-stream-reader.mjs',bytes=len(patched),sha256=hashlib.sha256(patched).hexdigest())
        print(path,original_hash,hashlib.sha256(patched).hexdigest(),len(replacements))
if '--check' not in sys.argv:(root/'vendor-lock.json').write_text(json.dumps(lock,indent=2)+'\n')

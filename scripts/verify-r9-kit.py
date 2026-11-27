#!/usr/bin/env python3
"""Verify the offline kit against the original requested manifest and committed lockfile."""
import base64,hashlib,json,pathlib,sys,zipfile
kit=pathlib.Path(sys.argv[1]); request=pathlib.Path(sys.argv[2]); out=pathlib.Path(sys.argv[3]);repo=pathlib.Path(__file__).resolve().parents[1]
expected=json.loads(request.read_text());lock=(repo/'package-lock.json').read_bytes();sha=lambda b:hashlib.sha256(b).hexdigest()
assert sha(lock)==expected['lock_sha256'];lock_by_url={(x['resolved'],x['version']):x['integrity'] for x in json.loads(lock)['packages'].values() if 'resolved' in x and 'integrity' in x}
with zipfile.ZipFile(kit) as z:
    assert z.testzip() is None
    assert len(z.namelist())==len(set(z.namelist()))
    manifest_name='manifest/1-FACTEA_R9_offline_manifest.json'; assert json.loads(z.read(manifest_name))==expected;assert z.read('manifest/package-lock.json')==lock
    proof=json.loads(z.read('manifest/verification-report.json'));actual={(p['url'],p['version']):p for p in proof['packages']};assert len(actual)==len(expected['packages'])==68
    checked=[]
    for p in expected['packages']:
        key=p['url'],p['version'];a=actual[key];assert lock_by_url[key]==p['integrity'];b=z.read(a['file']);algo,digest=p['integrity'].split('-',1);assert base64.b64encode(hashlib.new(algo,b).digest()).decode()==digest
        assert sha(b)==a['sha256'];checked.append({'name':p['name'],'version':p['version'],'integrity':p['integrity'],'sha256':sha(b),'bytes':len(b)})
    assert len([n for n in z.namelist() if n.startswith('packages/') and n.endswith('.tgz')])==68
    fixtures=[]
    for f in expected['external_fixtures']:
        b=z.read('fixtures/'+f['name']);h=sha(b);a=next(x for x in proof['fixtures'] if x['name']==f['name']);assert h==a['sha256_actual'];assert f['sha256'] is None or h==f['sha256'];fixtures.append({'name':f['name'],'bytes':len(b),'sha256':h,'historical_hash_verified':f['sha256'] is not None})
report={'pass':True,'kit_bytes':kit.stat().st_size,'kit_sha256':sha(kit.read_bytes()),'lock_sha256':sha(lock),'package_count':len(checked),'packages':checked,'fixtures':fixtures};out.write_text(json.dumps(report,indent=2));print('KIT_PASS',len(checked),'SRI; two fixture hashes; historical OCR hash unavailable')

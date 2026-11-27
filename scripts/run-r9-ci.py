#!/usr/bin/env python3
"""Run the existing R8/R9 assertions on a permitted Linux CI runner. No deploy."""
import argparse, hashlib, json, os, pathlib, shutil, subprocess, sys
p=argparse.ArgumentParser();p.add_argument('--workspace',required=True);p.add_argument('--playwright',required=True);p.add_argument('--chromium',required=True);p.add_argument('--engine',choices=['chrome','webkit','core'],required=True);p.add_argument('--prepare-only',action='store_true');a=p.parse_args()
repo=pathlib.Path(__file__).resolve().parents[1];work=pathlib.Path(a.workspace).resolve();proof=work/'proof';proof.mkdir(parents=True,exist_ok=True)
fixtures=work/'kit/fixtures';fixtures.mkdir(parents=True,exist_ok=True)
for name,digest in [('index-BQBO3n5-.js','d40affab6d33864c7d3d91693b5b804f9af7578a53ad677fd81c3a4ca52dee56'),('mixed-scan.pdf','6dc5d945c1f459e08d00ce8d49203d590e45a8b10e82afda38cacefcee47b825')]:
    data=(repo/'fixtures/r9-external'/name).read_bytes()
    if hashlib.sha256(data).hexdigest()!=digest:raise RuntimeError('Fixture integrity: '+name)
    (fixtures/name).write_bytes(data)
subprocess.run([sys.executable,str(repo/'scripts/prepare-r9-linux.py'),'--workspace',str(work),'--playwright',a.playwright,'--chromium',a.chromium],check=True,cwd=repo)
local=repo/'.r9-local'; tests=[]
if a.engine=='core':
    tests=[('unit',['node','--experimental-strip-types','--test',*map(str,sorted(local.glob('*.test.mjs')))]),('parser',['node','src/import/parser-safety-v3.test.mjs']),('build',['npm','run','build']),('sw-logic',['node','scripts/qualify-r9-sw.mjs','dist',str(proof/'sw-logic.json')])]
else:
    shared=['browser-r8-dashboard','browser-r8-editor','browser-r8-import','browser-r8-directory','browser-r8-settings-pdf','browser-r7-mobile','browser-r7-multipage','browser-r9-issuer-memory']
    tests=[(n,['node',str(local/(n+'.mjs')),a.engine]) for n in shared]
    if a.engine=='chrome':tests += [(n,['node',str(local/(n+'.mjs'))]) for n in ['browser-reconstruction','browser-r2','browser-r2-pwa','browser-r3','browser-r4-multipage','browser-r8-directory-concurrency']]
if a.prepare_only:
    for name,cmd in tests:
        for f in cmd:
            if f.endswith('.mjs'):subprocess.run(['node','--check',f],check=True,cwd=repo)
    print('HARNESS_STATIC_PASS',a.engine,len(tests));sys.exit(0)
results=[]
for name,cmd in tests:
    logfile=proof/(name+'.log');print('RUN',name,flush=True)
    with logfile.open('w') as log:
        try:r=subprocess.run(cmd,cwd=repo,stdout=log,stderr=subprocess.STDOUT,timeout=300);code=r.returncode
        except subprocess.TimeoutExpired:code=124
    results.append({'test':name,'exit':code,'log':logfile.name});print('EXIT',name,code,flush=True)
    if code:print(logfile.read_text(errors='replace')[-3000:],flush=True)
(proof/'suite-report.json').write_text(json.dumps({'engine':a.engine,'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=repo,text=True).strip(),'results':results,'pass':all(r['exit']==0 for r in results)},indent=2))
raise SystemExit(0 if all(r['exit']==0 for r in results) else 1)

import hashlib,json,pathlib,shutil
root=pathlib.Path(__file__).resolve().parent
out=root/'offline';out.mkdir(exist_ok=False)
for name in ('offline.mjs','geometry.mjs','ctc.mjs','designation.mjs','rec-crops.mjs','package-lock.json'): shutil.copyfile(root/name,out/name)
shutil.copytree(root/'public'/'models',out/'models')
# Keep exact production dependencies and the standard WASM backend only.
pkg=json.loads((root/'package-lock.json').read_text())['packages']
for name,meta in pkg.items():
 if not name.startswith('node_modules/') or meta.get('dev',False): continue
 src=root/name
 if not src.is_dir(): raise RuntimeError('missing production dependency '+name)
 dest=out/name
 shutil.copytree(src,dest,dirs_exist_ok=True,ignore=shutil.ignore_patterns('.npmignore','*.wasm','*.map','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.asyncify.mjs','ort-wasm-simd-threaded.jspi.mjs'))
for p in (root/'node_modules'/'onnxruntime-web'/'dist').glob('ort-wasm-simd-threaded.wasm'):
 shutil.copyfile(p,out/'node_modules'/'onnxruntime-web'/'dist'/p.name)
manifest={str(p.relative_to(out)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(out.rglob('*')) if p.is_file()}
(out/'sha256.json').write_text(json.dumps(manifest,indent=2))
print('P360_OFFLINE_BYTES',sum(p.stat().st_size for p in out.rglob('*') if p.is_file()))

#!/usr/bin/env python3
"""Prepare copies of the Windows qualification harnesses for Linux without weakening assertions."""
import argparse, pathlib, re, shutil, os
p=argparse.ArgumentParser();p.add_argument('--workspace',required=True);p.add_argument('--playwright',required=True);p.add_argument('--chromium',default='/usr/bin/chromium');a=p.parse_args()
repo=pathlib.Path(__file__).resolve().parents[1];work=pathlib.Path(a.workspace).resolve();out=repo/'.r9-local';out.mkdir(exist_ok=True);proof=work/'proof';proof.mkdir(exist_ok=True)
# Keep the relative imports in copied tests intact; paths and browser executable only.
for src in sorted((repo/'tests').glob('*.mjs')):
    t=src.read_text(encoding='utf-8-sig'); t=t.replace('C:/Users/lenovo/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright',a.playwright).replace('C:/Program Files/Google/Chrome/Application/chrome.exe',a.chromium).replace('C:/Users/lenovo/FACTEA_P0D_Candidate_20261126/assets/index-BQBO3n5-.js',str(work/'kit/fixtures/index-BQBO3n5-.js')).replace('C:/Users/lenovo/FACTEA_P0D_Regression_Scan_20261126/mixed-scan.pdf',str(work/'kit/fixtures/mixed-scan.pdf')).replace('C:/Users/lenovo/FACTEA_Source_Reconstruction_20261126',str(repo)).replace('C:/Users/lenovo',str(proof)).replace("home+'/FACTEA_Source_Reconstruction_20261126'",repr(str(repo))).replace("home+'/FACTEA_P0D_Regression_Scan_20261126/mixed-scan.pdf'",repr(str(work/'kit/fixtures/mixed-scan.pdf')))
    for n in re.findall(r'FACTEA_[A-Za-z0-9_]+_20261126',t):
        if 'Proof' in n: (proof/n).mkdir(exist_ok=True)
    (out/src.name).write_text(t,encoding='utf-8')
# Previous baseline is explicitly identified as the measured Windows baseline, not a fresh Linux before capture.
shutil.copyfile(repo/'reference/r8b-editor/before-chrome-report.json',proof/'FACTEA_R8B_Proof_20261126/before-chrome-report.json')
print('Prepared',len(list(out.glob('*.mjs'))),'harnesses in',out)

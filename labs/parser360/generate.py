"""Deterministic synthetic corpus; no owner data; freeze manifest before browser execution."""
import ast, csv, json, sys, hashlib
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
from xml.sax.saxutils import escape
from decimal import Decimal
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
# Reuse exact repository fixture writers without running their Windows-only entrypoint.
src=ast.parse(Path('fixtures/p0b-generate.py').read_text(encoding='utf-8-sig'))
mod=ast.Module(body=[n for n in src.body if isinstance(n,ast.FunctionDef) and n.name in ('pdf','xlsx','docx')],type_ignores=[])
exec(compile(mod,'fixture-writers','exec'))
cases=[]
def register(id,fmt,rows,goal,truth,variant):
    file=out/(id+'.'+fmt)
    if fmt=='pdf':pdf(file,rows if variant=='multipage' else [rows])
    elif fmt=='xlsx':xlsx(file,rows)
    elif fmt=='docx':docx(file,rows)
    elif fmt=='csv':
        with file.open('w',encoding='utf-8',newline='') as s:csv.writer(s).writerows(rows)
    elif fmt=='txt':file.write_text('\n'.join('\t'.join(r) for r in rows),encoding='utf-8')
    else:raise ValueError(fmt)
    # Canonicalize only ZIP metadata, keeping original generated entry bytes.
    if fmt in ('xlsx','docx'):
        with ZipFile(file) as z: entries=[(n,z.read(n)) for n in z.namelist()]
        with ZipFile(file,'w',ZIP_DEFLATED) as z:
            for name,content in entries:
                info=ZipInfo(name,(2026,12,1,0,0,0));info.compress_type=ZIP_DEFLATED;z.writestr(info,content)
    cases.append(dict(id=id,format=fmt,file=file.name,sourceRoot='corpus',sha256=hashlib.sha256(file.read_bytes()).hexdigest(),goal=goal,truth=truth,variant=variant))
def material(i):
    client=f'CLIENT TEST {i:02d}';obj=f'COMMANDE TEST {i:02d}'
    rate=0 if i%4==0 else 20
    a=[f'CHAISE {i:02d}','Piece',str(i+1),'100',str((i+1)*100),str(rate),'0']
    b=[f'HOUSSE {i:02d}','Piece','3','50','150','10','0']
    ht=(i+1)*100+150;vat=(i+1)*rate+15;ttc=ht+vat
    meta=[['Client',client],['Objet',obj],['Date','01/12/2026'],['Devise','MAD']]
    h=['Designation','Unite','Quantite','Prix unitaire HT','Prix total HT','TVA %','Remise %']
    totals=[['Total HT',str(ht)],['Total TVA',str(vat)],['Total TTC',str(ttc)]]
    truth=dict(client=client,object=obj,date='2026-12-01',lines=[dict(designation=r[0],unit=r[1],quantity=int(r[2]),unitPriceHT=int(r[3]),vatRate=int(r[5]),discountPercent=0) for r in [a,b]],ht=ht,vat=vat,ttc=ttc)
    return meta,h,a,b,totals,truth
# 8 cases per format: 4 clean; 2 valid variant; 2 invalid.
for fmt in ['pdf','xlsx','docx','csv','txt']:
    for i in range(8):
        meta,h,a,b,t,truth=material(i+1)
        variant=['standard','standard','standard','standard','amount-labels','alternate-order','wrong-total','missing-row'][i]
        goal='review' if i>=6 else 'valid'
        if i==4:t=[[r[0].replace('Total','Montant'),r[1]] for r in t]
        if i==5:
            order=[2,0,1,4,3,5,6];h=[h[j] for j in order];a=[a[j] for j in order];b=[b[j] for j in order]
        if i==6:t[-1][1]=str(truth['ttc']+1)
        if i==7:b=None
        register(f'{fmt}-{i:02d}',fmt,meta+[h,a]+([b] if b else [])+t,goal,truth,variant)
# Four distinct synthetic purchase-order layouts: three valid, one inconsistent.
for i in range(4):
    q=10+i;price=120;ht=q*price;vat=ht//5;ttc=ht+vat
    meta=[['Client','CLIENT BC TEST'],['Objet','COMMANDE BC TEST'],['Date','01/12/2026'],['Devise','MAD']]
    h=['Article','Designation','Unite com.','Qte com.','Date livr.','Remise','Prix net','Montant Net']
    # Existing fixture PDF writer has seven columns, so use structured office/CSV inputs here.
    row=['X001','TISSU TEST','PIE',str(q)+',000','01/12/2026','',str(price),str(ht)]
    truth=dict(client='CLIENT BC TEST',object='COMMANDE BC TEST',date='2026-12-01',lines=[dict(designation='TISSU TEST',unit='PIE',quantity=q,unitPriceHT=price,vatRate=20,discountPercent=0)],ht=ht,vat=vat,ttc=ttc)
    register(f'bc-{i}', ['xlsx','docx','csv','xlsx'][i],meta+[h,row,['Sous-total',str(ht)],['Montant HT',str(ht)],['Montant TVA',str(vat)],['Montant TTC',str(ttc+(1 if i==3 else 0))]],'review' if i==3 else 'valid',truth,'purchase-order')
# Historical fixtures, independently specified expected lines and amounts.
truth=dict(client='CLIENT P0B',object='TEST MIXTE P0B',date='2026-11-26',lines=[dict(designation='ARTICLE A',unit='Piece',quantity=2,unitPriceHT=100,vatRate=10,discountPercent=10),dict(designation='ARTICLE B',unit='Piece',quantity=3,unitPriceHT=50,vatRate=20,discountPercent=0)],ht=297,vat=43.2,ttc=340.2)
for name,goal in [('mixed-onepage.pdf','valid'),('mixed-twopages.pdf','valid'),('mixed.docx','valid'),('mixed.xlsx','valid'),('wrong-total.pdf','review'),('wrong-breakdown.pdf','review'),('missing-total.pdf','review'),('wrong-total.docx','review'),('wrong-total.xlsx','review')]:
    f=Path('fixtures/p0b')/name
    cases.append(dict(id='legacy-'+name,format=f.suffix[1:],file=f.as_posix(),sourceRoot='repo',sha256=hashlib.sha256(f.read_bytes()).hexdigest(),goal=goal,truth=truth,variant='historical'))
# Raster input recipe, actual file bytes generated in browser, fixed truth before OCR.
for i in range(8):
    meta,h,a,b,t,truth=material(20+i)
    cases.append(dict(id=f'photo-{i}',format='png' if i%2==0 else 'jpg',goal='review' if i==7 else 'valid',truth=truth,variant=['clean','jpeg','low-contrast','small-print','rotation','rotation-jpeg','grid','wrong-total'][i],rows=meta+[h,a,b]+(t if i!=7 else t[:-1]+[['Total TTC',str(truth['ttc']+1)]])))
# Unsupported/malformed input fixtures: no audio recognition claimed.
for id,fmt,data in [('audio-wav','wav',b'RIFF'+b'\0'*4+b'WAVE'),('fake-pdf','pdf',b'not pdf'),('fake-office','xlsx',b'not zip'),('empty-text','txt',b'')]:
    f=out/(id+'.'+fmt);f.write_bytes(data);cases.append(dict(id=id,format=fmt,file=f.name,sourceRoot='corpus',sha256=hashlib.sha256(data).hexdigest(),goal='review',truth=None,variant='unsupported-or-malformed'))
assert len(cases)==65
(out/'manifest.json').write_text(json.dumps(cases,ensure_ascii=False,indent=2),encoding='utf-8')
print('P360_CORPUS_FROZEN',len(cases),hashlib.sha256((out/'manifest.json').read_bytes()).hexdigest())

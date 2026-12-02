"""New synthetic evaluation set frozen before execution; not independent authorship or a market sample."""
import ast,csv,json,sys,hashlib
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED,ZipInfo
from xml.sax.saxutils import escape
from decimal import Decimal as D,ROUND_HALF_UP
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
src=ast.parse(Path('fixtures/p0b-generate.py').read_text(encoding='utf-8-sig'))
exec(compile(ast.Module(body=[n for n in src.body if isinstance(n,ast.FunctionDef) and n.name in ('pdf','xlsx','docx')],type_ignores=[]),'writers','exec'))
cases=[]
def money(n):return n.quantize(D('.01'),rounding=ROUND_HALF_UP)
def fmt(n):return format(n,'f').replace('.',',')
def register(id,form,rows,goal,truth,**opts):
    c=dict(id=id,format=form,goal=goal,truth=truth,**opts)
    if form in ('png','jpg'):
        c['rows']=rows
    else:
        path=out/(id+'.'+form)
        if form=='pdf':pdf(path,rows if opts.get('multipage') else [rows])
        elif form=='xlsx':xlsx(path,rows)
        elif form=='docx':docx(path,rows)
        elif form=='csv':
            with path.open('w',encoding='utf-8',newline='') as s:csv.writer(s).writerows(rows)
        elif form=='txt':path.write_text('\n'.join('\t'.join(r) for r in rows),encoding='utf-8')
        else:raise ValueError(form)
        if form in ('xlsx','docx'):
            with ZipFile(path) as z:entries=[(n,z.read(n)) for n in z.namelist()]
            with ZipFile(path,'w',ZIP_DEFLATED) as z:
                for n,b in entries:
                    i=ZipInfo(n,(2026,12,2,0,0,0));i.compress_type=ZIP_DEFLATED;z.writestr(i,b)
        c.update(file=path.name,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    cases.append(c)
def material(i,discount=D(0),accent=False,group=False):
    client='ATELIER EVAL '+str(i);obj='EQUIPEMENT LOT '+str(i)
    a=('RIDEAU LIN','Metre',D('2.5'),D('84.40'),D('20'),D('5'))
    b=('PANNEAU BOIS','Piece',D('4'),D('37.50'),D('10'),D('0'))
    if i==5:a=('RIDEAU LIN','Metre',D('2.5'),D('1240.00'),D('20'),D('5'))
    if i==9:b=('POSE','Heure',D('1.75'),D('160'),D('0'),D('0'))
    if accent:a=('RIDEAU ÉCRU','Mètre',a[2],a[3],a[4],a[5])
    m=[['Client',client],['Objet',obj],['Date','02/12/2026'],['Devise','MAD']]
    h=['Designation','Unite','Quantite','Prix unitaire HT','Prix total HT','TVA %','Remise %']
    if accent:h=['Désignation','Unité','Quantité','PU HT','Montant HT','Taux TVA','Remise %']
    lines=[];display=[];net=[];tax=[]
    for name,unit,q,p,v,r in (a,b):
        gross=money(q*p);n=money(gross*(1-r/100));net.append(n);tax.append(q*p*(1-r/100)*(1-discount/100)*v/100)
        price='1 240,00' if group and p==D('1240') else fmt(p)
        display.append([name,unit,fmt(q),price,fmt(n),fmt(v),fmt(r)])
        lines.append(dict(designation=name,unit=unit,quantity=float(q),unitPriceHT=float(p),vatRate=float(v),discountPercent=float(r)))
    ht=money(sum(net)*(1-discount/100));vat=money(sum(tax));ttc=ht+vat
    t=([['Remise globale %',fmt(discount)]] if discount else [])+[['Total HT',fmt(ht)],['Total TVA',fmt(vat)],['Total TTC',fmt(ttc)]]
    truth=dict(client=client,object=obj,date='2026-12-02',lines=lines,ht=float(ht),vat=float(vat),ttc=float(ttc),globalDiscount=float(money(sum(net)-ht)))
    return m,h,display,t,truth
for i,form in enumerate(['csv','xlsx','docx','txt','pdf','csv','xlsx','docx','pdf','txt']):
    m,h,r,t,truth=material(i,D(10) if i==6 else D(0),accent=i==1,group=i==5)
    if i==3:
        order=[1,0,5,2,6,4,3];h=[h[j] for j in order];r=[[x[j] for j in order] for x in r]
    if i==7:t=[t[0],['TVA 20%','40,09'],['TVA 10%','15,00'],*t[1:]]
    # 2.5 * 84.40 * .95 = 200.45; VAT 20% = 40.09.
    if i==8:register('new-'+str(i),form,[m+[h,r[0],['Page 1 / 2']],[h,r[1]]+t],'valid',truth,multipage=True)
    else:register('new-'+str(i),form,m+[h]+r+t,'valid',truth)
def bc(i,form,invalid=False):
    client='COOPERATIVE EVAL';obj='ACHAT LOT '+str(i)
    meta=[['Client',client],['Objet',obj],['Date','02/12/2026'],['Devise','MAD']]
    h=['Article','Designation','Unite com.','Qte com.','Date livr.','Remise','Prix net','Montant Net']
    data=[['REF-A','HOUSSE 80','PIE','2','03/12/2026','10' if invalid else '','125','250'],['REF-A','HOUSSE 120','PIE','3','03/12/2026','','200','600']]
    t=[['Sous-total','850'],['Montant HT','850'],['Montant TVA','110'],['Montant TTC','960']]
    truth=dict(client=client,object=obj,date='2026-12-02',lines=[dict(designation='HOUSSE 80',unit='PIE',quantity=2,unitPriceHT=125,vatRate=20,discountPercent=0),dict(designation='HOUSSE 120',unit='PIE',quantity=3,unitPriceHT=200,vatRate=10,discountPercent=0)],ht=850,vat=110,ttc=960,globalDiscount=0)
    register('new-'+str(i),form,meta+[h]+data+t,'review' if invalid else 'valid',truth,confirmationRates=[20,10])
bc(10,'xlsx');bc(11,'csv')
for i,form,variant in [(12,'txt','duplicate-client'),(13,'csv','currency-conflict'),(14,'xlsx','bad-vat-breakdown'),(15,'pdf','missing-total'),(16,'docx','price-mismatch'),(18,'txt','conflicting-total'),(19,'csv','duplicate-row')]:
    m,h,r,t,truth=material(i)
    if variant=='duplicate-client':m.insert(1,['Client','OTHER CLIENT'])
    if variant=='currency-conflict':m[-1]=['Devise','EUR'];t=[[k,v+' MAD'] for k,v in t]
    if variant=='bad-vat-breakdown':t=[t[0],['TVA 20%','40,10'],['TVA 10%','14,99'],*t[1:]]
    if variant=='missing-total':t=t[:-1]
    if variant=='price-mismatch':r[0][3]='84,41'
    if variant=='conflicting-total':t.append(['Total TTC','0'])
    if variant=='duplicate-row':r.append(r[0][:])
    register('new-'+str(i),form,m+[h]+r+t,'review',truth,variant=variant)
bc(17,'docx',True)
for i,angle,font,form in [(20,-.042,29,'png'),(21,.021,24,'jpg'),(22,0,27,'png'),(23,-.025,29,'jpg')]:
    m,h,r,t,truth=material(i)
    if i==23:t[-1][1]=fmt(D(str(truth['ttc']))+D('.01'))
    register('new-'+str(i),form,m+[h]+r+t,'review' if i==23 else 'valid',truth,angle=angle,font=font)
assert len(cases)==24 and sum(x['goal']=='valid' for x in cases)==15
(out/'manifest.json').write_text(json.dumps(cases,ensure_ascii=False,indent=2),encoding='utf-8')
print('P360_UNSEEN_FROZEN',len(cases),hashlib.sha256((out/'manifest.json').read_bytes()).hexdigest())

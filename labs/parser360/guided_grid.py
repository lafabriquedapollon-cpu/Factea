"""Lab-only, user-guided rectangle/corner extraction. No automatic invoice admission."""
import csv, io, re, subprocess
from decimal import Decimal, ROUND_HALF_UP
import cv2
import numpy as np

def extract_cells(image, regions, cells):
    """regions: {name:{quad:[[x,y]...],size:[w,h]}}; cells: [(key,region,[x1,y1,x2,y2])].
    Coordinates are explicitly guided; do not treat them as detected labels.
    """
    if image is None or image.shape[0]*image.shape[1]>16000000 or not 1<=len(cells)<=100 or len({c[0] for c in cells})!=len(cells):
        raise ValueError('invalid guided input')
    warped={}
    for name,r in regions.items():
        q=np.asarray(r['quad'],dtype=np.float32);w,h=r['size']
        if q.shape!=(4,2) or not np.isfinite(q).all() or not cv2.isContourConvex(q) or cv2.contourArea(q)<100 or not (0<w<=2000 and 0<h<=2000) or (q<0).any() or (q[:,0]>=image.shape[1]).any() or (q[:,1]>=image.shape[0]).any():
            raise ValueError('invalid region')
        dest=np.float32([[0,0],[w-1,0],[w-1,h-1],[0,h-1]])
        warped[name]=cv2.warpPerspective(image,cv2.getPerspectiveTransform(q,dest),(w,h),flags=cv2.INTER_CUBIC)
    strips=[]
    for key,name,box in cells:
        img=warped[name];x1,y1,x2,y2=box
        if not(0<=x1<x2<=img.shape[1] and 0<=y1<y2<=img.shape[0]):raise ValueError('cell outside region')
        c=img[y1:y2,x1:x2];c=cv2.cvtColor(c,cv2.COLOR_BGR2GRAY) if c.ndim==3 else c
        c=cv2.resize(c,None,fx=2.5,fy=2.5,interpolation=cv2.INTER_CUBIC);c=cv2.normalize(c,None,0,255,cv2.NORM_MINMAX);c=cv2.threshold(c,0,255,cv2.THRESH_BINARY+cv2.THRESH_OTSU)[1]
        if c.shape[0]>150 or c.shape[1]>1520:raise ValueError('cell too large; split explicitly')
        strips.append(c)
    mosaic=np.full((len(cells)*180,1600),255,np.uint8)
    for i,c in enumerate(strips):
        h,w=c.shape;mosaic[i*180+15:i*180+15+h,40:40+w]=c
    ok,encoded=cv2.imencode('.png',mosaic)
    if not ok:raise ValueError('encoding failed')
    p=subprocess.run(['tesseract','stdin','stdout','-l','fra+eng','--psm','6','tsv'],input=encoded.tobytes(),capture_output=True,check=True,timeout=60)
    results={key:[] for key,_,_ in cells}
    for row in csv.DictReader(io.StringIO(p.stdout.decode('utf8')),delimiter='\t'):
        if row['level']!='5' or not row['text'].strip():continue
        i=(int(row['top'])+int(row['height'])//2)//180
        if not 0<=i<len(cells):raise ValueError('OCR box outside mosaic')
        results[cells[i][0]].append({'text':row['text'],'confidence':float(row['conf'])})
    return {k:{'text':' '.join(x['text'] for x in v),'words':v,'origin':'GUIDED_OCR_UNCONFIRMED'} for k,v in results.items()}

def parse_number(s,max_decimals):
    s=s.strip()
    if not re.fullmatch(r'(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,'+str(max_decimals)+r'})?',s):raise ValueError('ambiguous number')
    return Decimal(re.sub(r'[ \u00a0\u202f]','',s).replace(',','.'))

def reconcile_numeric(cells,row_count):
    """Independent numeric diagnostic only; never source-confirm VAT, roles, labels or admission."""
    try:
        if not isinstance(row_count,int) or not 1<=row_count<=30:raise ValueError('row count')
        amounts=[]
        for i in range(row_count):
            q=parse_number(cells[f'{i}.qty']['text'],6);p=parse_number(cells[f'{i}.price']['text'],2);a=parse_number(cells[f'{i}.amount']['text'],2)
            if q<=0 or (q*p).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)!=a:raise ValueError('row mismatch')
            amounts.append(a)
        ht,vat,ttc=[parse_number(cells[k]['text'],2) for k in ['HT','VAT','TTC']]
        if sum(amounts)!=ht or ht+vat!=ttc:raise ValueError('total mismatch')
        return {'numericReconciled':True,'admission':'REVIEW_REQUIRED','reason':'guided fields and VAT/client identity require explicit review'}
    except (ValueError,KeyError,ArithmeticError) as e:
        return {'numericReconciled':False,'admission':'REVIEW_REQUIRED','reason':str(e)}

import cv2,numpy as np
from guided_grid import extract_cells,reconcile_numeric
from pathlib import Path
import json,os
# Synthetic template: no real customer data or source geometry.
# Guide supplies only boxes; OCR receives no expected strings.
W,H=950,300
keys=['0.qty','0.price','0.amount','1.qty','1.price','1.amount','HT','VAT','TTC']
boxes=[(20,20,190,70),(220,20,390,70),(420,20,620,70),(20,90,190,140),(220,90,390,140),(420,90,620,140),(680,20,920,70),(680,90,920,140),(680,160,920,210)]
expected=['2','125,00','250,00','3','40,00','120,00','370,00','74,00','444,00']
results=[]
for name,values,quad in [('clean',expected,[[10,10],[960,10],[960,310],[10,310]]),('perspective',expected,[[35,16],[990,45],[960,358],[18,320]]),('wrong-total',expected[:-1]+['445,00'],[[10,10],[960,10],[960,310],[10,310]])]:
    image=np.full((H,W,3),245,np.uint8)
    for box,txt in zip(boxes,values):
        x1,y1,x2,y2=box;cv2.rectangle(image,(x1-4,y1-4),(x2+4,y2+4),(30,30,30),2);cv2.putText(image,txt,(x1+6,y1+35),cv2.FONT_HERSHEY_SIMPLEX,.95,(10,10,10),2,cv2.LINE_AA)
    src=np.float32([[0,0],[W-1,0],[W-1,H-1],[0,H-1]]);dst=np.float32(quad)
    canvas=cv2.warpPerspective(image,cv2.getPerspectiveTransform(src,dst),(1030,390),borderValue=(160,160,160))
    regions={'grid':{'quad':quad,'size':[W,H]}};cells=[(k,'grid',b) for k,b in zip(keys,boxes)]
    observed=extract_cells(canvas,regions,cells);raw=[observed[k]['text'] for k in keys];check=reconcile_numeric(observed,2)
    results.append({'id':name,'expected':values,'raw':raw,'exact':sum(a==b for a,b in zip(raw,values)),**check})
    assert check['admission']=='REVIEW_REQUIRED'
    if name=='wrong-total':assert not check['numericReconciled']
def supplied(vals):return {k:{'text':v} for k,v in zip(keys,vals)}
assert reconcile_numeric(supplied(expected),2)['numericReconciled']
assert not reconcile_numeric(supplied(expected[:-1]+['445,00']),2)['numericReconciled']
assert not reconcile_numeric(supplied(expected[:2]+['25O,00']+expected[3:]),2)['numericReconciled']
assert not reconcile_numeric(supplied(expected[:3]+['4']+expected[4:]),2)['numericReconciled']
assert not reconcile_numeric(supplied(expected),0)['numericReconciled']
summary={'cases':results,'scope':'native synthetic guided coordinates; no automatic geometry or draft'}
print('P360_GUIDED_GRID',json.dumps(summary))
if os.getenv('GRID_PROOF'):Path(os.environ['GRID_PROOF']).write_text(json.dumps(summary,indent=2))
assert all(r['exact']==9 for r in results)
assert all(r['numericReconciled']==(r['id']!='wrong-total') for r in results)

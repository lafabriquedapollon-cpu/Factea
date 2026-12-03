import cv2,numpy as np,json,re,argparse
from pathlib import Path
from PIL import Image,ImageOps
parser=argparse.ArgumentParser(description='Offline bounded column crop experiment, not product code')
parser.add_argument('image');parser.add_argument('ocr_json');parser.add_argument('output');args=parser.parse_args()
root=Path(args.output).resolve();root.mkdir(parents=True,exist_ok=False);cases=[]
for n in ['sample']:
 r=json.loads(Path(args.ocr_json).read_text());w,h=r['width'],r['height'];assert 32<=w and 32<=h and w*h<=1200000
 source=ImageOps.exif_transpose(Image.open(args.image)).convert('RGB');assert source.width*source.height<=25000000
 a=np.asarray(source.resize((w,h),Image.Resampling.LANCZOS));g=cv2.cvtColor(a,cv2.COLOR_RGB2GRAY);cells=r['cells'];center=lambda c:((c['x0']+c['x1'])/2,(c['y0']+c['y1'])/2)
 heads=[next(c for c in cells if c['text']==k) for k in ['Article','Désignation','Unité com.']];u=[c for c in cells if c['text']=='PIE'];sub=[c for c in cells if re.fullmatch('Sou.-total',c['text'],re.I)];assert len(sub)==1
 refy=np.mean([center(c)[1] for c in u]);sx=[center(c)[0] for c in heads];ls=cv2.HoughLinesP(cv2.Canny(g,60,180),1,np.pi/1800,90,minLineLength=220,maxLineGap=18);lines=[]
 for x,y,X,Y in ls[:,0,:]:
  if abs(Y-y)>220 and abs(X-x)<.12*abs(Y-y) and min(y,Y)<refy+100 and max(y,Y)>refy+250:
   m=(X-x)/(Y-y);lines.append((x+m*(refy-y),m))
 def between(lo,hi):
  z=[t for t in lines if lo<t[0]<hi];assert z,('no boundary',lo,hi);return tuple(np.median(z,axis=0))
 mid=between(sx[0],sx[1]);right=between(sx[1],sx[2]);lefts=[t for t in lines if 0<t[0]<sx[0]];left=tuple(np.median(lefts,axis=0)) if lefts else (0.,0.)
 # local horizontal slope from lines near header; use OCR row geometry if Hough line evidence absent.
 linesH=[]
 for x,y,X,Y in ls[:,0,:]:
  if abs(X-x)>300 and abs(Y-y)<.12*abs(X-x) and abs((y+Y)/2-refy)<100:linesH.append((Y-y)/(X-x))
 if linesH:slope=float(np.median(linesH))
 else:
  slope=float(np.polyfit([center(c)[0] for c in heads],[center(c)[1] for c in heads],1)[0])
 def ycorr(c):x,y=center(c);return y-slope*(x-sx[2])
 top=ycorr(u[0])-0.68*(u[0]['y1']-u[0]['y0']);bottom=ycorr(sub[0])-.50*(sub[0]['y1']-sub[0]['y0']);
 print(n,'bounds',left,mid,right,'slope',slope,'band',top,bottom)
 orig=np.asarray(source);ox=orig.shape[1]/w;oy=orig.shape[0]/h
 def point(l,y):
  x0,m=l; yy=(y+slope*(x0-sx[2]-m*refy))/(1-slope*m);xx=x0+m*(yy-refy);return [xx*ox,yy*oy]
 for mode in ['axis','rectified']:
  for kind,l,rr in [('ref',left,mid),('desc',mid,right)]:
   l=(l[0]+3,l[1]);rr=(rr[0]-3,rr[1]);pts=np.float32([point(l,top),point(rr,top),point(rr,bottom),point(l,bottom)]);
   if mode=='axis':
    x0,y0=np.maximum(0,np.floor(pts.min(0))).astype(int);x1,y1=np.minimum([orig.shape[1],orig.shape[0]],np.ceil(pts.max(0))).astype(int);im=orig[y0:y1,x0:x1].copy()
   else:
    ww=int(np.linalg.norm(pts[1]-pts[0]));hh=int(np.linalg.norm(pts[3]-pts[0]));dst=np.float32([[0,0],[ww-1,0],[ww-1,hh-1],[0,hh-1]]);im=cv2.warpPerspective(orig,cv2.getPerspectiveTransform(pts,dst),(ww,hh),borderMode=cv2.BORDER_REPLICATE)
   gg=cv2.cvtColor(im,cv2.COLOR_RGB2GRAY);bw=cv2.adaptiveThreshold(gg,255,cv2.ADAPTIVE_THRESH_GAUSSIAN_C,cv2.THRESH_BINARY_INV,21,12);counts=(bw>0).sum(1);active=counts>=max(3,int(im.shape[1]*.008));spans=[];start=None
   for j,val in enumerate(np.r_[active,False]):
    if val and start is None:start=j
    if not val and start is not None:
     if j-start>=3:spans.append((start,j))
     start=None
   merged=[]
   for aa,bb in spans:
    if merged and aa-merged[-1][1]<=3:merged[-1]=(merged[-1][0],bb)
    else:merged.append((aa,bb))
   spans=[(aa,bb) for aa,bb in merged if bb-aa>=6]
   print(n,mode,kind,im.shape,spans)
   Image.fromarray(im).save(root/f'{n}-{mode}-{kind}.png')
   for idx,(aa,bb) in enumerate(spans):
    crop=im[max(0,aa-3):min(im.shape[0],bb+3),:];mask=bw[max(0,aa-3):min(im.shape[0],bb+3),:];xs=np.where((mask>0).sum(0)>=2)[0];
    if len(xs):crop=crop[:,max(0,xs[0]-4):min(crop.shape[1],xs[-1]+5)]
    ww=int(np.ceil(48*crop.shape[1]/crop.shape[0]));
    if not 1<=ww<=1024:continue
    out=cv2.resize(crop,(ww,48),interpolation=cv2.INTER_LINEAR);f=root/f'{n}-{mode}-{kind}-{idx}.rgb';out.tofile(f);cases.append(dict(n=n,mode=mode,kind=kind,index=idx,file=str(f),w=ww,h=48))
(root/'crops.json').write_text(json.dumps(cases))

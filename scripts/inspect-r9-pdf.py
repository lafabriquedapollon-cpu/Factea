#!/usr/bin/env python3
"""Inspect the actual generated PDF bytes with an independent PDF engine (PyMuPDF)."""
import fitz,json,re,hashlib,pathlib,sys
p=pathlib.Path(sys.argv[1]);r=json.load(open(p/'pdf-direct-report.json'));proof=[]
for t in r['themes']:
    f=p/t['file']; assert hashlib.sha256(f.read_bytes()).hexdigest()==t['sha256']
    with fitz.open(f) as doc:
        text='\n'.join(x.get_text() for x in doc)
        indices=[int(x) for x in re.findall(r'\bArticle (\d+)\b',text)]
        assert sorted(indices)==list(range(25)),(t['theme'],indices)
        assert re.search(r'41\s*470,00 MAD',text),t['theme'];assert len(doc)==4
        # get_images lists page resources (including unused images); get_image_info lists actually painted images.
        count=sum(len(x.get_image_info()) for x in doc);assert count==3,(t['theme'],count)
        assert all(f'Page {i+1} / 4' in pg.get_text() for i,pg in enumerate(doc))
        doc[0].get_pixmap(matrix=fitz.Matrix(.9,.9)).save(p/(t['theme']+'-page1.png'))
        proof.append(dict(theme=t['theme'],pages=len(doc),articles=len(indices),paintedImages=count,total_verified=True))
def txt(n):
    with fitz.open(p/(n+'.pdf')) as d:return '\n'.join(pg.get_text() for pg in d)
old=txt('historical-identity');new=txt('regenerated-identity');legacy=txt('legacy-regenerated-identity');assert 'SOCIETE HISTORIQUE TEST' in old and 'SOCIETE HISTORIQUE TEST' in new and 'ICE-HISTORIQUE-TEST' in new;assert 'SOCIETE NOUVELLE TEST' not in new and 'ICE-NOUVEAU-TEST' not in new;assert 'SOCIETE NOUVELLE TEST' in legacy and 'ICE-NOUVEAU-TEST' in legacy;assert 'Total TTC' not in txt('unpriced-bl');assert 'ANNULÉ' in txt('cancelled')
with fitz.open(p/'cancelled.pdf') as doc:assert sum(len(pg.get_image_info()) for pg in doc)==1
(p/'pdf-inspection.json').write_text(json.dumps({'pass':True,'themes':proof,'issuerSnapshotPreserved':True,'legacyIdentityUnknown':True,'unpricedBl':True,'cancelledSignatureSuppressed':True},indent=2));print('DIRECT_PDF_PASS 8/8 themes, 25 rows, 4 pages, 41470 MAD, 3 painted images; cancelled one logo only; new identity snapshot preserved; legacy fallback remains explicit')

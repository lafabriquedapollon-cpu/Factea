"""Equivalent browser regression specimens, not byte-identical user downloads."""
import ast,json,hashlib,sys
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from xml.sax.saxutils import escape
import xml.etree.ElementTree as ET
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
tree=ast.parse(Path('fixtures/p0b-generate.py').read_text(encoding='utf-8-sig'))
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name in ('pdf','xlsx')],type_ignores=[]),'fixture-writers','exec'))
p=[['ATELIER TEST 01','DEVIS'],['Client','Residence Exemple'],['Objet','Amenagement salon'],['Date','02/12/2026'],['Devise','MAD'],['Designation','Unite','Quantite','PU HT','Remise %','TVA %','Total HT'],['Fauteuil lounge','Piece','4','350,00','5','20','1 330,00'],['Rideau sur mesure','Metre','2,5','240,00','0','20','600,00'],['Housse de coussin','Piece','6','45,50','0','10','273,00'],['Total HT','2 203,00'],['Total TVA','413,30'],['Total TTC','2 616,30']]
pdf(out/'pdf-test.pdf',[p])
x=[['DEVIS FICTIF ATELIER TEST 02'],['Client','Maison Exemple'],['Objet','Mobilier de terrasse'],['Date','2026-12-02'],['Devise','MAD'],[''],['Reference','Designation','Unite','Qte','PU HT','TVA %','Total HT'],['TEST-A','Table de jardin','Piece','3','875.50','20','2626.5'],['TEST-B','Tissu outdoor','Metre','12.5','96','20','1200'],['TEST-C','Coussin decoratif','Piece','8','140','10','1120'],[''],['','','','','','Total HT','4946.5'],['','','','','','Total TVA','877.3'],['','','','','','Total TTC','5823.8']]
# Real Excel numeric cells, built-in number format 4 (#,##0.00), cached formulas.
ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';ET.register_namespace('',ns);q=lambda a:'{'+ns+'}'+a
styles='<styleSheet xmlns="'+ns+'"><fonts count="1"><font/></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>'
def build(name,wrong=False,malformed=False):
 file=out/(name+'.xlsx');xlsx(file,x)
 with ZipFile(file) as z: entries={n:z.read(n) for n in z.namelist()}
 sheet=ET.fromstring(entries['xl/worksheets/sheet1.xml'])
 values={'D8':'3','D9':'12.5','D10':'8','E8':'875.5','E9':'96','E10':'140','F8':'20','F9':'20','F10':'10','G8':'2626.5','G9':'1200','G10':'1120','G12':'4946.5','G13':'877.3','G14':'5823.81' if wrong else '5823.8'}
 formulas={'G8':'ROUND(D8*E8,2)','G9':'ROUND(D9*E9,2)','G10':'ROUND(D10*E10,2)','G12':'SUM(G8:G10)','G13':'ROUND(SUMPRODUCT(G8:G10,F8:F10)/100,2)','G14':'SUM(G12:G13)'}
 for c in sheet.iter(q('c')):
    a=c.attrib['r']
    if a not in values:continue
    for child in list(c):c.remove(child)
    if malformed and a=='G8':
        c.set('t','inlineStr');ET.SubElement(ET.SubElement(c,q('is')),q('t')).text='2,62.50';continue
    c.set('t','n')
    if a[0] in 'EG':c.set('s','1')
    if a in formulas:ET.SubElement(c,q('f')).text=formulas[a]
    ET.SubElement(c,q('v')).text=values[a]
 entries['xl/worksheets/sheet1.xml']=ET.tostring(sheet,encoding='utf-8',xml_declaration=True)
 entries['xl/styles.xml']=styles.encode()
 entries['[Content_Types].xml']=entries['[Content_Types].xml'].replace(b'</Types>',b'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>')
 entries['xl/_rels/workbook.xml.rels']=entries['xl/_rels/workbook.xml.rels'].replace(b'</Relationships>',b'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
 with ZipFile(file,'w',ZIP_DEFLATED) as z:
    for n,b in entries.items():z.writestr(n,b)
build('excel-test');build('excel-wrong',wrong=True);build('excel-malformed',malformed=True)
manifest={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(out.iterdir())}
(out/'manifest.json').write_text(json.dumps(manifest,indent=2))
print('P360_TWO_DOCS_FROZEN',json.dumps(manifest))

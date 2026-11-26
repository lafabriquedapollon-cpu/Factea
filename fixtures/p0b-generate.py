from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from xml.sax.saxutils import escape
root=Path(r'C:\Users\lenovo\FACTEA_Source_Reconstruction_20261126\fixtures\p0b')
root.mkdir(parents=True,exist_ok=True)
head=['Designation','Unite','Quantite','Prix unitaire HT','Prix total HT','TVA %','Remise %']
a=['ARTICLE A','Piece','2','100,00','180,00','10','10']
b=['ARTICLE B','Piece','3','50,00','150,00','20','0']
meta=[['Client','CLIENT P0B'],['Objet','TEST MIXTE P0B'],['Date','26/11/2026']]
totals=[['Remise globale %','10'],['Total HT','297,00 MAD'],['TVA 10%','16,20 MAD'],['TVA 20%','27,00 MAD'],['Total TVA','43,20 MAD'],['Total TTC','340,20 MAD']]
rows=meta+[head,a,b]+totals
def pdf(path,pages):
    objs=[]
    def add(s):
        objs.append(s.encode('ascii') if isinstance(s,str) else s);return len(objs)
    add('<< /Type /Catalog /Pages 2 0 R >>');add('');add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
    kids=[]
    for page in pages:
        lines=['BT /F1 10 Tf']
        for j,row in enumerate(page):
            y=555-j*25
            xs=[35,150,225,310,440,560,650] if len(row)>2 else [35,300]
            for i,c in enumerate(row):
                c=c.replace('\\','\\\\').replace('(','\\(').replace(')','\\)')
                lines.append(f'1 0 0 1 {xs[i]} {y} Tm ({c}) Tj')
        lines.append('ET')
        stream='\n'.join(lines).encode('ascii')
        sid=add(b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'\nendstream')
        pid=add(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 800 600] /Resources << /Font << /F1 3 0 R >> >> /Contents {sid} 0 R >>');kids.append(pid)
    objs[1]=f'<< /Type /Pages /Count {len(kids)} /Kids [{" ".join(str(i)+" 0 R" for i in kids)}] >>'.encode()
    buf=bytearray(b'%PDF-1.4\n');offsets=[0]
    for i,o in enumerate(objs,1):
        offsets.append(len(buf));buf.extend(f'{i} 0 obj\n'.encode()+o+b'\nendobj\n')
    pos=len(buf);buf.extend(f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode())
    for off in offsets[1:]:buf.extend(f'{off:010d} 00000 n \n'.encode())
    buf.extend(f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{pos}\n%%EOF\n'.encode());path.write_bytes(buf)
pdf(root/'mixed-onepage.pdf',[rows])
pdf(root/'mixed-twopages.pdf',[meta+[head,a,['Page 1 / 2']],[head,b]+totals])
pdf(root/'wrong-total.pdf',[rows[:-1]+[['Total TTC','340,21 MAD']]])
pdf(root/'wrong-breakdown.pdf',[meta+[head,a,b]+[r if r[0] not in ('TVA 10%','TVA 20%') else [r[0],'16,21 MAD' if r[0]=='TVA 10%' else '26,99 MAD'] for r in totals]])
pdf(root/'missing-total.pdf',[rows[:-1]])
def xlsx(path,rows):
    content='''<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'''
    rels='''<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'''
    book='''<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Devis" sheetId="1" r:id="rId1"/></sheets></workbook>'''
    br='''<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'''
    sr=[]
    for i,row in enumerate(rows,1):
        cells=''.join(f'<c r="{chr(65+j)}{i}" t="inlineStr"><is><t>{escape(c)}</t></is></c>' for j,c in enumerate(row));sr.append(f'<row r="{i}">{cells}</row>')
    sheet='<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+''.join(sr)+'</sheetData></worksheet>'
    with ZipFile(path,'w',ZIP_DEFLATED) as z:
        for n,t in {'[Content_Types].xml':content,'_rels/.rels':rels,'xl/workbook.xml':book,'xl/_rels/workbook.xml.rels':br,'xl/worksheets/sheet1.xml':sheet}.items():z.writestr(n,t)
xlsx(root/'mixed.xlsx',rows)
xlsx(root/'wrong-total.xlsx',rows[:-1]+[['Total TTC','340,21 MAD']])
def docx(path,rows):
    ct='''<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'''
    rel='''<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'''
    tr=[]
    for row in rows:tr.append('<w:tr>'+''.join(f'<w:tc><w:p><w:r><w:t>{escape(c)}</w:t></w:r></w:p></w:tc>' for c in row)+'</w:tr>')
    document='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>'+''.join(tr)+'</w:tbl><w:sectPr/></w:body></w:document>'
    with ZipFile(path,'w',ZIP_DEFLATED) as z:
        for n,t in {'[Content_Types].xml':ct,'_rels/.rels':rel,'word/document.xml':document}.items():z.writestr(n,t)
docx(root/'mixed.docx',rows)
docx(root/'wrong-total.docx',rows[:-1]+[['Total TTC','340,21 MAD']])
for f in sorted(root.iterdir()):print(f.name,f.stat().st_size)


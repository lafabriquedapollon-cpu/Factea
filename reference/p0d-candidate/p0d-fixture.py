from pathlib import Path
p=Path(r'C:\Users\lenovo\FACTEA_Source_Reconstruction_20261126\fixtures\p0b-generate.py')
s=p.read_text(encoding='utf-8-sig')
exec(compile(s,str(p),'exec'))
duplicate_rows=meta+[head,['ARTICLE A','Piece','2','100,00','200,00','10','0'],['ARTICLE A','Piece','3','100,00','300,00','10','0'],['ARTICLE B','Piece','1','50,00','50,00','20','0'],['Total HT','550,00 MAD'],['TVA 10%','50,00 MAD'],['TVA 20%','10,00 MAD'],['Total TVA','60,00 MAD'],['Total TTC','610,00 MAD']]
pdf(root/'merge-identical.pdf',[duplicate_rows])
print('MERGE_FIXTURE', (root/'merge-identical.pdf').stat().st_size)


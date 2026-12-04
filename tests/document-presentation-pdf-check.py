import pathlib,subprocess,sys,re
root=pathlib.Path(sys.argv[1])
def text(file):
 return subprocess.check_output(['pdftotext','-layout',str(file),'-'],text=True)
for kind in ['FACTURE','BL']:
 original=text(root/(kind+'-original.pdf')); reset=text(root/(kind+'-reset.pdf'))
 assert original==reset,(kind,'original different')
 for pos in ['above','below']:
  p=text(root/(kind+'-'+pos+'.pdf'))
  assert 'NOTE UNIQUE DE TEST' in p and 'Observations' in p and 'Banque : Banque fictive' in p and 'RIB : 000000000000000000000001' in p and 'ICE : 000000000000001' in p
  assert (p.index('Observations')<p.index('DÉSIGNATION'))==(pos=='above'),(kind,pos)
  assert ('COPIE NON DATÉE' in p)==(kind=='BL')
  assert bool(re.search(r'Date :\s*_{10,}',p))==(kind=='BL')
  assert ('COPIE PERSONNALISÉE' in p)==(kind=='FACTURE')
  date=re.search(r'\d{4}-\d{2}-\d{2}',original)
  assert date and ((date.group() in p)==(kind=='FACTURE'))
  if kind=='FACTURE':
   assert '240,00 MAD' in p and '200,00 MAD' in p
undated=text(root/'FACTURE-non-fiscale.pdf')
official=text(root/'FACTURE-original.pdf')
date=re.search(r'\d{4}-\d{2}-\d{2}',official)
assert date and date.group() not in undated
assert 'COPIE NON FISCALE' in undated and 'NON JUSTIFICATIVE' in undated
assert re.search(r'Date :\s*_{10,}',undated)
assert not re.search(r'Date :\s*_{10,}',official)
assert 'COPIE NON FISCALE' not in official
assert '240,00 MAD' in undated and '200,00 MAD' in undated
for kind,name in [('BANK-missing','Banque AJOUT MANUEL'),('BANK-legacy','Banque fictive')]:
 original=text(root/(kind+'-original.pdf')); reset=text(root/(kind+'-reset.pdf')); copy=text(root/(kind+'-copy.pdf'))
 assert original==reset,(kind,'original mutated')
 assert 'Banque : '+name in copy,(kind,'missing new bank line')
 assert 'COPIE PERSONNALISÉE' in copy
 assert 'Banque AJOUT MANUEL' not in original
print('DOCUMENT_PRESENTATION_PDF PASS')

client_bank=text(root/'FACTURE-client-bank.pdf')
client_reset=text(root/'FACTURE-client-bank-reset.pdf')
assert client_reset==official
assert client_bank.count('Banque du client : CIH Bank CLIENT TEST')==1
assert client_bank.index('Client :')<client_bank.index('Banque du client : CIH Bank CLIENT TEST')<client_bank.index('Objet :')
assert 'CIH Bank CLIENT TEST' not in official and 'Observations' not in client_bank
assert 'BANQUE : Banque fictive' in client_bank and 'RIB : 000000000000000000000001' in client_bank
assert re.search(r'Date :\s*_{10,}',client_bank) and 'COPIE NON FISCALE' in client_bank and 'NON JUSTIFICATIVE' in client_bank
assert date.group() not in client_bank and '240,00 MAD' in client_bank
print('CLIENT_BANK_PDF PASS')

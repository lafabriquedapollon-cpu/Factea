import csv, hashlib, io, json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None and len(z.namelist()) == 7
    m=json.loads(z.read('manifest.json'))
    for f in m['files']:
        b=z.read(f['name'])
        assert len(b)==f['bytes'] and hashlib.sha256(b).hexdigest()==f['sha256']
    assert m['counts']==dict(sales=1,purchases=1,receipts=1,disbursements=1,issues=0,unknownHistoricalIssuer=1)
    assert m['totalsCents']==dict(salesHTCents=20000,salesVATCents=4000,salesTTCCents=24000,purchasesHTCents=10000,purchasesTTCCents=12005,receiptsCents=10000,disbursementsCents=3005,unknownPurchaseHTCount=0)
    def rows(n):return list(csv.reader(io.StringIO(z.read(n).decode('utf-8-sig')),delimiter=';'))
    assert rows('01_ventes.csv')[1][8:12]==['200,00','40,00','240,00','UNKNOWN_LEGACY']
    assert rows('02_depenses.csv')[1][7:10]==['100,00','120,05','Oui']
    assert rows('03_encaissements.csv')[1][6]=='100,00'
    assert rows('04_decaissements.csv')[1][6]=='30,05'
    assert len(rows('05_points_a_verifier.csv'))==1
print('R23_D_ACTUAL_ZIP_PASS')

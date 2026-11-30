import csv, hashlib, io, json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    names = ['01_ventes.csv','02_depenses.csv','03_encaissements.csv','04_decaissements.csv','05_points_a_verifier.csv','LIRE_MOI.txt','manifest.json']
    assert z.namelist() == names
    m = json.loads(z.read('manifest.json'))
    assert [f['name'] for f in m['files']] == names[:-1]
    for f in m['files']:
        b = z.read(f['name'])
        assert len(b) == f['bytes'] and hashlib.sha256(b).hexdigest() == f['sha256']
    def rows(name):
        b = z.read(name)
        assert b.startswith(b'\xef\xbb\xbf') and b.endswith(b'\r\n')
        return list(csv.reader(io.StringIO(b.decode('utf-8-sig')), delimiter=';'))
    v,d,e,o,a = [rows(n) for n in names[:5]]
    assert [len(x) for x in [v,d,e,o,a]] == [2]*5
    assert v[1][3] == "'=HYPERLINK(\"x\")" and v[1][5] == "'000000000000001"
    assert v[1][8:11] == ['100,00','20,00','120,00']
    assert d[1][2] == 'Achat; "test" ligne' and d[1][5] == "' +DANGER"
    assert d[1][7:10] == ['','120,05','Non']
    assert e[1][6] == '50,00' and o[1][6] == '30,05' and a[1][5] == ''
    assert m['totalsCents']['purchasesHTCents'] is None
    assert m['counts'] == dict(sales=1,purchases=1,receipts=1,disbursements=1,issues=1,unknownHistoricalIssuer=0)
    print('R23_C_ZIP_CSV_INDEPENDENT_PASS')

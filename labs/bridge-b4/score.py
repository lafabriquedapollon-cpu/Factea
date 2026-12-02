import json,pathlib,sys,math,collections,unicodedata
p=pathlib.Path(sys.argv[1]);d=json.loads(pathlib.Path('inputs.json').read_text());ref={x['id']:x for x in json.loads(pathlib.Path('references_REVIEW_REQUIRED.json').read_text())};cases={x['id']:x for x in d['cases']}
assert len(cases)==48 and set(ref)==set(cases)
res={'scope':'48 assistant-authored diagnostic cases; NOT independent; component-level only','attempted':0,'total':48,'admission':'NOT_CERTIFIED'}
if (p/'rows.json').exists():
 rows=json.loads((p/'rows.json').read_text());assert len({r['id'] for r in rows})==len(rows) and all(r['id'] in cases for r in rows)
 counts=collections.defaultdict(collections.Counter)
 for r in rows:
  e=ref[r['id']];a=set(r['mentions']);b=set(e['mentions'])
  for lang in ['all',cases[r['id']]['lang']]:
   c=counts[lang];c['n']+=1;c['exact_mentions']+=a==b;c['tp']+=len(a&b);c['fp']+=len(a-b);c['fn']+=len(b-a)
   if e['abstain']:c['ambiguous_n']+=1;c['ambiguous_with_mentions']+=bool(a)
 ms=sorted(r['latency_ms'] for r in rows);res.update(attempted=len(rows),counts={k:dict(v) for k,v in counts.items()},p95_ms=ms[math.ceil(.95*len(ms))-1] if ms else None)
if (p/'numbers.json').exists():
 rows=json.loads((p/'numbers.json').read_text());counts=collections.defaultdict(collections.Counter)
 for r in rows:
  e=ref[r['id']]
  if e['singleQuantity'] is None:continue
  values=[]
  for n in r['numbers']:
   try:values.append(float(n['value']))
   except (ValueError,TypeError,KeyError):pass
  for lang in ['all',cases[r['id']]['lang']]:
   c=counts[lang];c['n']+=1;c['quantity_value_present']+=e['singleQuantity'] in values
 res['numeric_candidate_recall_only']={k:dict(v) for k,v in counts.items()}
(p/'score.json').write_text(json.dumps(res,ensure_ascii=False,indent=2)+'\n');print('B4_SCORE',json.dumps(res,ensure_ascii=False))

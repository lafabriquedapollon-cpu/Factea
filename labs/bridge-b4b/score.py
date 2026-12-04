import collections, json, math, pathlib, sys
p=pathlib.Path(sys.argv[1])
d=json.loads(pathlib.Path('inputs.json').read_text())
r=json.loads(pathlib.Path('references_REVIEW_REQUIRED.json').read_text())
labels={x['id']:x['expected'] for x in r['references']}
cases={x['id']:x for x in d['cases']}
assert len(cases)==len(labels)==300 and set(cases)==set(labels)
summary={'scope':'B1 reused diagnostic, assistant-authored references; NOT independent, NOT admission','admission':'NOT_CERTIFIED','total':300,'candidates':{}}
fields=('product','quantity','quoted_amount','unit_price_ht','attributes','abstain')
for name in ('factea','hassil','nlpjs'):
 file=p/(name+'-predictions.json')
 if not file.exists():
  summary['candidates'][name]={'attempted':0,'status':'NOT_MEASURED'};continue
 rows=json.loads(file.read_text());ids=[x['id'] for x in rows]
 assert len(ids)==len(set(ids)) and set(ids)<=set(cases)
 groups=collections.defaultdict(collections.Counter);errors=[]
 for row in rows:
  e=labels[row['id']];a=row['prediction'];assert set(a)==set(fields)==set(e)
  for k in ('quantity','quoted_amount','unit_price_ht'):
   assert a[k] is None or (type(a[k]) in (int,float) and math.isfinite(a[k]))
  bad=[k for k in ('quantity','quoted_amount','unit_price_ht') if a[k] is not None and a[k]!=e[k]]
  if e['abstain'] and not a['abstain']:bad.append('unsafe_non_abstention')
  if a['product'] is not None and a['product']!=e['product']:bad.append('wrong_product_proposal')
  exact=all(a[k]==e[k] for k in fields)
  for group in ('all',cases[row['id']]['language'],cases[row['id']]['family']):
   c=groups[group];c['n']+=1;c['exact']+=exact;c['critical_reference_disagreements']+=bool(bad)
   c['clear_n']+=not e['abstain'];c['clear_exact']+=exact and not e['abstain'];c['abstention_n']+=e['abstain'];c['abstention_correct']+=e['abstain'] and a['abstain']
   for k in fields:
    c[k+'_exact']+=a[k]==e[k]
    if e[k] is not None and k not in ('attributes','abstain'):
     c[k+'_required']+=1;c[k+'_required_exact']+=a[k]==e[k]
  if not exact:errors.append({'id':row['id'],'differing_fields':[k for k in fields if a[k]!=e[k]],'critical_reference_disagreements':bad})
 ms=sorted(x['estimated_cpu_sum_ms'] for x in rows)
 summary['candidates'][name]={'attempted':len(rows),'complete':len(rows)==300,'groups':{k:dict(v) for k,v in groups.items()},'estimated_cpu_sum_p95_ms':ms[math.ceil(.95*len(ms))-1] if ms else None,'latency_limit':'sum of separate measured CPU passes, not wall-clock device latency','attributes_supported':False}
 (p/(name+'-errors.json')).write_text(json.dumps(errors,ensure_ascii=False,indent=2)+'\n')
(p/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print('B4B_SCORE',json.dumps({k:{'attempted':v['attempted'],'all':v.get('groups',{}).get('all',{}),'estimated_cpu_sum_p95_ms':v.get('estimated_cpu_sum_p95_ms')} for k,v in summary['candidates'].items()},ensure_ascii=False))

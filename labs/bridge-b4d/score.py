import collections,json,math,pathlib,sys
p=pathlib.Path(sys.argv[1])
d=json.loads(pathlib.Path('inputs.json').read_text())
r=json.loads(pathlib.Path('references_REVIEW_REQUIRED.json').read_text())
labels={x['id']:x['expected'] for x in r['references']}
cases={x['id']:x for x in d['cases']}
assert len(cases)==len(labels)==300 and set(cases)==set(labels)
assert collections.Counter(x['language'] for x in cases.values())==dict.fromkeys(('FR','Darija latine','Darija/arabe','Mixte'),75)
assert all(x['review_status']=='UNREVIEWED' for x in r['references'])
f=p/'predictions.json'
rows=json.loads(f.read_text()) if f.exists() else []
assert len({x['id'] for x in rows})==len(rows) and all(x['id'] in labels for x in rows)
groups=collections.defaultdict(collections.Counter);errors=[];lat=[]
for row in rows:
 e=labels[row['id']];a=row['prediction'];assert set(a)==set(e)
 diff=[k for k in e if (sorted(a[k])!=sorted(e[k]) if k=='attributes' else a[k]!=e[k])]
 critical=[k for k in ('product','quantity','quoted_amount','unit_price_ht') if a[k] is not None and a[k]!=e[k]]
 if e['abstain'] and not a['abstain']:critical.append('unsafe_non_abstention')
 if a['basis']=='UNIT_HT' and e['basis']!='UNIT_HT':critical.append('unsafe_unit_ht_basis')
 if not a['abstain'] and (row['evidence'] is None or row['evidence'].get('requiresConfirmation') is not True):critical.append('confirmation_missing')
 for group in ('all',cases[row['id']]['language'],cases[row['id']]['family']):
  c=groups[group];c['n']+=1;c['exact']+=not diff;c['critical_reference_disagreements']+=bool(critical)
  c['clear_n']+=not e['abstain'];c['clear_exact']+=not diff and not e['abstain'];c['abstention_n']+=e['abstain'];c['abstention_correct']+=e['abstain'] and a['abstain']
  for k in e:
   c[k+'_exact']+=k not in diff
   if k not in ('abstain','attributes') and e[k] is not None:
    c[k+'_required']+=1;c[k+'_required_exact']+=k not in diff
 if diff:errors.append({'id':row['id'],'message':cases[row['id']]['message'],'family':cases[row['id']]['family'],'language':cases[row['id']]['language'],'expected':e,'prediction':a,'differences':diff,'critical_reference_disagreements':critical,'reason':row['reason']})
 lat.append(row['latency_ms'])
lat.sort()
out={'scope':'new synthetic stress challenge, balanced languages, assistant-authored template variants and unreviewed references; NOT independent holdout','admission':'NOT_CERTIFIED','attempted':len(rows),'total':300,'complete':len(rows)==300,'groups':{k:dict(v) for k,v in groups.items()},'p95_ms_runner':lat[math.ceil(.95*len(lat))-1] if lat else None}
(p/'summary.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
(p/'errors.json').write_text(json.dumps(errors,ensure_ascii=False,indent=2)+'\n')
print('B4D_SCORE',json.dumps({'attempted':len(rows),'all':out['groups'].get('all',{}),'by_language':{k:out['groups'].get(k,{}) for k in ('FR','Darija latine','Darija/arabe','Mixte')},'p95_ms_runner':out['p95_ms_runner'],'admission':'NOT_CERTIFIED'},ensure_ascii=False))

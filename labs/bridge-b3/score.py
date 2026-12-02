import json,pathlib,sys,math,collections
p=pathlib.Path(sys.argv[2]);key=sys.argv[1];inp=json.loads(pathlib.Path('inputs.json').read_text());ref=json.loads(pathlib.Path('references_REVIEW_REQUIRED.json').read_text());labels={r['id']:r['expected'] for r in ref['references']};cases={r['id']:r for r in inp['cases']}
file=p/'predictions.jsonl';rows=[json.loads(l) for l in file.read_text().splitlines()] if file.exists() else []
assert len(rows)<=300 and len({r['id'] for r in rows})==len(rows) and all(r['id'] in labels for r in rows)
c=collections.Counter();groups=collections.defaultdict(collections.Counter);reciprocal=[]
for row in rows:
 e=labels[row['id']];g=groups[cases[row['id']]['language']];typ='abstention' if e['abstain'] else 'clear'
 c[typ+'_attempted']+=1;g[typ+'_attempted']+=1
 if 'error' in row:c['invalid']+=1;g['invalid']+=1;continue
 if key=='e5':
  rank=row['ranking'];ids=[x['id'] for x in rank];assert set(ids)=={x['id'] for x in inp['catalog']} and len(ids)==len(inp['catalog'])
  if e['product'] is not None:
   k=ids.index(e['product'])+1;reciprocal.append(1/k);c['retrieval_n']+=1;c['top1']+=k==1;c['top3']+=k<=3;g['retrieval_n']+=1;g['top1']+=k==1;g['top3']+=k<=3
 else:
  a=row['prediction'];assert set(a)==set(e)
  exact=all(sorted(set(a[k]))==sorted(set(e[k])) if k=='attributes' else a[k]==e[k] for k in e)
  critical=any(a[k] is not None and a[k]!=e[k] for k in ['quantity','quoted_amount','unit_price_ht'])
  c[typ+'_exact']+=exact;g[typ+'_exact']+=exact;c['critical_cases']+=critical;g['critical_cases']+=critical
run=json.loads((p/'run.json').read_text()) if (p/'run.json').exists() else {}
ms=sorted(run.get('latency_ms',[]));result=dict(model=key,attempted=len(rows),total=300,complete=len(rows)==300,counts=dict(c),by_language={k:dict(v) for k,v in groups.items()},mrr=sum(reciprocal)/len(reciprocal) if reciprocal else None,p95_ms=ms[math.ceil(.95*len(ms))-1] if ms else None,status=run.get('status','NO_INFERENCE'),admission='NOT_CERTIFIED',limitations='B1 diagnostic; no independent labels, mobile testing or comparable complete pipelines; partial output is not a full-corpus score')
(p/'score.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False))

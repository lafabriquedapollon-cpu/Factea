"""Exploratory offline retrieval comparison, NOT an admission holdout.
Usage: python3 compare_retrieval.py inputs.json references_REVIEW_REQUIRED.json predictions.jsonl
No labels used to rank. The heuristic was proposed after B3; do not treat as independent evaluation."""
import json,sys,re,unicodedata,collections
from pathlib import Path
d=json.loads(Path(sys.argv[1]).read_text());refs={x['id']:x['expected'] for x in json.loads(Path(sys.argv[2]).read_text())['references']}
rows={r['id']:r for r in map(json.loads,Path(sys.argv[3]).read_text().splitlines())}
assert len(rows)==len(d['cases'])==300 and set(rows)==set(refs)
def tokens(s):
 return re.findall(r'[^\W\d_]+',''.join(c for c in unicodedata.normalize('NFKD',s.lower()) if not unicodedata.combining(c)),re.UNICODE)
heads={c['id']:tokens(c['designation'])[0] for c in d['catalog']}
res=collections.defaultdict(collections.Counter)
for case in d['cases']:
 e=refs[case['id']];ts=set(tokens(case['message']));hits=[k for k,h in heads.items() if ts.intersection({h,h+'s',h+'x'})];lexical=hits if len(hits)==1 else []
 neural=[x['id'] for x in rows[case['id']]['ranking']]
 assert len(neural)==len(heads) and set(neural)==set(heads)
 hybrid=lexical+[k for k in neural if k not in lexical]
 for name,rank in [('lexical',lexical),('e5',neural),('hybrid',hybrid)]:
  for lang in ['ALL',case['language']]:
   r=res[(name,lang)]
   if e['abstain']:
    r['ambiguous_n']+=1;r['ambiguous_ranked']+=bool(rank);continue
   r['n']+=1;r['top1']+=bool(rank and rank[0]==e['product']);r['top3']+=e['product'] in rank[:3]
print(json.dumps({name:{lang:dict(v) for (n,lang),v in res.items() if n==name} for name in ['lexical','e5','hybrid']},ensure_ascii=False,indent=2))

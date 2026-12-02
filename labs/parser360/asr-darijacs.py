"""Public DarijaCS-Probe diagnostic subset, native CPU only.
Source: Ministry of Artificial Intelligence, Digital Transformation and
Administration Reform, Kingdom of Morocco; DarijaCS, CC BY 4.0.
https://huggingface.co/datasets/Morocco-MITNRA-Labs/DarijaCS-asr-eval
No private recordings, external inference, speaker identification, training or product admission.
"""
import sys,json,subprocess,hashlib,time,re,unicodedata,wave
from pathlib import Path
import pyarrow.parquet as pq
parquet,exe,models,out=map(Path,sys.argv[1:]);out.mkdir(parents=True,exist_ok=True)
data_sha='91ed7a426174b09ae765c574f6ccefe2e9c39f55700795fdcd9fc9acb69da784'
revision='e2f4d96bbf1009101534d48e7c05bd28f19c0506'
assert hashlib.sha256(parquet.read_bytes()).hexdigest()==data_sha
attribution={'author':'Ministry of Artificial Intelligence, Digital Transformation and Administration Reform, Kingdom of Morocco','dataset':'DarijaCS-Probe','license':'CC BY 4.0','licenseURL':'https://creativecommons.org/licenses/by/4.0/','source':'https://huggingface.co/datasets/Morocco-MITNRA-Labs/DarijaCS-asr-eval','revision':revision,'parquetSHA256':data_sha,'changes':'12-row diagnostic subset; WAV mono 16 kHz conversion; normalized metrics'}
p=pq.ParquetFile(parquet)
names=p.schema_arrow.names
print('P360_DARIJACS_SCHEMA',json.dumps({'columns':names,'rows':p.metadata.num_rows}))
# Bind to exact observed pinned Probe schema; never score against prior model outputs.
expected=['id','audio_length','type','Text','darija-stt-solutions-2607_tr','observations','Does it fail and where','audio']
assert names==expected and p.metadata.num_rows==109, 'unexpected pinned Probe schema: '+str(names)
ref='Text'
assert str(p.schema_arrow.field(ref).type) in ('string','large_string'), 'invalid reference type'
(out/'manifest.json').write_text(json.dumps({'attribution':attribution,'stage':'schema_verified','referenceColumn':ref,'schema':names,'rows':109},indent=2))
table=p.read(columns=['audio',ref]).to_pylist()
def normalize(s):
    s=unicodedata.normalize('NFKC',s).lower()
    s=''.join(c for c in unicodedata.normalize('NFD',s) if unicodedata.category(c)!='Mn')
    s=''.join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in s)
    return ' '.join(re.findall(r'[^\W_]+',s,flags=re.UNICODE))
def sha(b):return hashlib.sha256(b).hexdigest()
eligible=[i for i,x in enumerate(table) if isinstance(x[ref],str) and len(normalize(x[ref]).split())>=3 and isinstance(x['audio'],dict) and isinstance(x['audio'].get('bytes'),bytes) and 0<len(x['audio']['bytes'])<=8*1024*1024]
assert len(eligible)>=12
indices=[eligible[(j*(len(eligible)-1))//11] for j in range(12)]
assert len(set(indices))==12
manifest=[]
for index in indices:
    row=table[index];raw=row['audio']['bytes'];source=out/('sample-'+str(index)+'.media');wav=out/('sample-'+str(index)+'.wav')
    source.write_bytes(raw)
    subprocess.run(['ffmpeg','-nostdin','-v','error','-i',str(source),'-ar','16000','-ac','1','-c:a','pcm_s16le',str(wav)],check=True,timeout=30)
    with wave.open(str(wav),'rb') as w:
        seconds=w.getnframes()/w.getframerate();assert 0.5<=seconds<=30 and w.getframerate()==16000 and w.getnchannels()==1
    manifest.append({'row':index,'originalSHA256':sha(raw),'wavSHA256':sha(wav.read_bytes()),'referenceSHA256':sha(row[ref].encode()),'seconds':seconds,'reference':row[ref],'file':wav.name})
    source.unlink()
# Selection/ground truth frozen before inference, not based on model outputs.
manifest_bytes=json.dumps(manifest,ensure_ascii=False,sort_keys=True).encode()
(out/'manifest.json').write_text(json.dumps({'attribution':attribution,'manifestSHA256':sha(manifest_bytes),'cases':[ {k:v for k,v in x.items() if k!='reference'} for x in manifest]},ensure_ascii=False,indent=2))
def edit(a,b):
    r=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        n=[i]
        for j,y in enumerate(b,1):n.append(min(n[-1]+1,r[j]+1,r[j-1]+(x!=y)))
        r=n
    return r[-1]
results=[]
for name in ('tiny','base','small'):
    model=models/('ggml-'+name+'.bin')
    digest=hashlib.sha256(model.read_bytes()).hexdigest()
    for c in manifest:
        wav=out/c['file'];assert sha(wav.read_bytes())==c['wavSHA256']
        prefix=out/(name+'-'+str(c['row']));rss=Path(str(prefix)+'.rss')
        start=time.monotonic()
        # Arabic language selection for Darija. No translation or reference prompt.
        subprocess.run(['/usr/bin/time','-f','%M','-o',str(rss),str(exe),'-m',str(model),'-f',str(wav),'-l','ar','-t','2','-otxt','-of',str(prefix),'-nt'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True,timeout=180)
        elapsed=time.monotonic()-start
        transcript=Path(str(prefix)+'.txt').read_text().strip();a,b=normalize(c['reference']),normalize(transcript);aw,bw=a.split(),b.split()
        assert aw
        digitsA=re.findall(r'\d+',a);digitsB=re.findall(r'\d+',b)
        results.append({'model':name,'modelSHA256':digest,'modelBytes':model.stat().st_size,'row':c['row'],'wordErrors':edit(aw,bw),'wordCount':len(aw),'charErrors':edit(list(a.replace(' ','')),list(b.replace(' ',''))),'charCount':len(a.replace(' ','')),'digitTokensReference':len(digitsA),'digitTokensExact':digitsA==digitsB,'exact':a==b,'realTimeFactor':elapsed/c['seconds'],'maxRSSKiB':int(rss.read_text().strip()),'transcriptSHA256':sha(transcript.encode())})
        Path(str(prefix)+'.txt').unlink();rss.unlink()
        (out/'partial.json').write_text(json.dumps({'attribution':attribution,'results':results},indent=2))
summary=[]
for name in ('tiny','base','small'):
    r=[x for x in results if x['model']==name];assert len(r)==12
    summary.append({'model':name,'cases':len(r),'wer':sum(x['wordErrors'] for x in r)/sum(x['wordCount'] for x in r),'cer':sum(x['charErrors'] for x in r)/sum(x['charCount'] for x in r),'exactTranscripts':sum(x['exact'] for x in r),'digitBearingCases':sum(x['digitTokensReference']>0 for x in r),'digitBearingExact':sum(x['digitTokensReference']>0 and x['digitTokensExact'] for x in r),'meanRTF':sum(x['realTimeFactor'] for x in r)/len(r),'maxRSSKiB':max(x['maxRSSKiB'] for x in r)})
report={'attribution':attribution,'manifestSHA256':sha(manifest_bytes),'referenceColumn':ref,'summary':summary,'results':results,'scope':'small public diagnostic subset, Unicode literal WER/CER, not commercial field accuracy, representative Darija, browser or iPhone qualification','productQualified':False}
(out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print('P360_DARIJACS_NATIVE',json.dumps(summary))
for c in manifest:(out/c['file']).unlink()

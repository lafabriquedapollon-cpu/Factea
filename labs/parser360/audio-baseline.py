"""Generate genuine spoken French synthetic WAVs locally (eSpeak NG).
Darija text corpus is separate; Arabic generic synthetic voice is not a valid Darija benchmark."""
import subprocess,sys,json,wave,hashlib
from pathlib import Path
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
texts=['Deux chaises à cent dirhams hors taxe par pièce.','Trois housses à cinquante dirhams hors taxe chacune.','Dix mètres de tissu à cent vingt dirhams hors taxe le mètre.','Deux chaises à cent dirhams et trois housses à cinquante dirhams.']
manifest=[]
for i,t in enumerate(texts):
 f=out/f'fr-{i}.wav'
 subprocess.run(['espeak-ng','-v','fr','-s','145','-w',str(f),t],check=True)
 with wave.open(str(f),'rb') as w:
  assert w.getnframes()>w.getframerate() and w.getnchannels()==1
  duration=w.getnframes()/w.getframerate()
 manifest.append(dict(id=f'fr-{i}',file=f.name,text=t,seconds=duration,sha256=hashlib.sha256(f.read_bytes()).hexdigest()))
(out/'audio-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
print('P360_SYNTHETIC_AUDIO',len(manifest))
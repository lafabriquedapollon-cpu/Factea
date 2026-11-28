import{useRef,useState}from'react';
import{LocalFile}from'./LocalFile.tsx';
import{decryptBackup,inspectEncryptedEnvelope,MAX_ENCRYPTED_BYTES}from'../data/encryptedBackup.ts';
import type{Backup}from'../data/backup.ts';
export function EncryptedBackupInput({disabled,onStart,onDecoded,onError,onBusy}:{disabled:boolean;onStart:()=>void;onDecoded:(b:Backup,name:string)=>Promise<void>|void;onError:(s:string)=>void;onBusy:(b:boolean)=>void}){
 const [file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false);const password=useRef<HTMLInputElement>(null),lock=useRef(false);
 const clear=()=>{if(password.current)password.current.value=''};
 const choose=async(f:File)=>{if(lock.current)return;lock.current=true;setBusy(true);onBusy(true);onStart();setFile(null);clear();try{if(f.size>MAX_ENCRYPTED_BYTES)throw Error('Sauvegarde trop volumineuse');inspectEncryptedEnvelope(new Uint8Array(await f.arrayBuffer()));setFile(f)}catch(e){onError(String(e))}finally{lock.current=false;setBusy(false);onBusy(false)}};
 const decode=async()=>{if(!file||lock.current||!password.current?.value)return;lock.current=true;setBusy(true);onBusy(true);onStart();const secret=password.current.value;clear();try{const b=await decryptBackup(new Uint8Array(await file.arrayBuffer()),secret);await onDecoded(b,file.name);setFile(null)}catch(e){onError(String(e))}finally{lock.current=false;setBusy(false);onBusy(false)}};
 return <div className="encrypted-input"><LocalFile label="Choisir une sauvegarde chiffrée" accept=".factea,application/octet-stream" disabled={disabled||busy} action="Choisir un fichier .factea" onFile={f=>void choose(f)}/>{file&&<div className="backup-secret"><small className="backup-source">{file.name}</small><label>Phrase secrète de la copie<input ref={password} type="password" autoComplete="off" maxLength={1024} disabled={disabled||busy}/></label><button type="button" className="wide" disabled={disabled||busy} onClick={()=>void decode()}>Déchiffrer et vérifier</button><button type="button" disabled={disabled||busy} onClick={()=>{clear();setFile(null);onStart()}}>Annuler le fichier chiffré</button></div>}</div>
}

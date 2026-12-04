import {revisionBackupWire} from './backup.ts';
import type {Backup} from './backup.ts';
import {MAX_BACKUP_BYTES} from './encryptedBackup.ts';
/** Identical bound for import/export. Preserve original records and raw legacy version/counter provenance. */
export function backupJsonBlob(value:unknown):Blob{
 const flat=value&&typeof value==='object'&&(value as {version?:unknown}).version===12&&!Object.hasOwn(value,'base');
 const text=JSON.stringify(flat?revisionBackupWire(value as Backup):value);
 if(typeof text!=='string'||text.length>MAX_BACKUP_BYTES)throw Error('Sauvegarde trop volumineuse ou invalide.');
 const blob=new Blob([text],{type:'application/json'});
 if(blob.size>MAX_BACKUP_BYTES)throw Error('Sauvegarde trop volumineuse.');
 return blob;
}
export async function readBackupJson(file:Blob):Promise<unknown>{
 if(file.size<=0||file.size>MAX_BACKUP_BYTES)throw Error('Sauvegarde vide ou trop volumineuse.');
 const bytes=await file.arrayBuffer();
 if(bytes.byteLength!==file.size||bytes.byteLength>MAX_BACKUP_BYTES)throw Error('Sauvegarde incomplète ou trop volumineuse.');
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
 catch{throw Error('Sauvegarde JSON invalide ou encodage UTF-8 altéré.')}
}

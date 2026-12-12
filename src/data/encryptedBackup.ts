import {archiveBackupWire,parseArchiveBackup} from './archiveBackup.ts';
import {parseDocumentVersionBackup,parseDocumentVersionInitializationBackup,documentVersionBackupWire} from './documentVersionBackup.ts';
import type {UnifiedDocumentBackup} from './documentVersionBackup.ts';
import {parseBackup,revisionBackupWire} from './backup.ts';
import type {Backup} from './backup.ts';
export const BACKUP_EXTENSION='.factea';
export const MAX_BACKUP_BYTES=50*1024*1024;
const MAGIC=new Uint8Array([70,65,67,84,69,65,0,1]);
const ITERATIONS=600_000,HEADER=40,TAG=16,SALT=16,IV=12;
export const MAX_ENCRYPTED_BYTES=MAX_BACKUP_BYTES+HEADER+TAG;
const encoder=new TextEncoder();
/** Envelope v1: magic/version (8), iterations BE (4), salt (16), IV (12), AES-GCM ciphertext + 128-bit tag. Entire header authenticated. */
function requireCrypto(){if(!globalThis.crypto?.subtle||!globalThis.crypto.getRandomValues)throw Error('Chiffrement local indisponible : navigateur sécurisé requis.');return globalThis.crypto}
function passwordBytes(password:string,creating:boolean):Uint8Array<ArrayBuffer>{
 if(typeof password!=='string'||password.length>1024||Array.from(password).some(ch=>ch.length===1&&ch.charCodeAt(0)>=0xd800&&ch.charCodeAt(0)<=0xdfff)||!password.length|| (creating&&Array.from(password).length<12))throw Error(creating?'Phrase secrète : au moins 12 caractères, maximum 1024 unités UTF-16.':'Phrase secrète invalide.');
 return encoder.encode(password);
}
async function derive(password:string,salt:Uint8Array<ArrayBuffer>,creating:boolean){
 const c=requireCrypto(),bytes=passwordBytes(password,creating);
 try{const material=await c.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveKey']);return await c.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},material,{name:'AES-GCM',length:256},false,[creating?'encrypt':'decrypt'])}finally{bytes.fill(0)}
}
export function inspectEncryptedEnvelope(bytes:Uint8Array):{version:1;encryptedBytes:number}{
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<=HEADER+TAG||bytes.byteLength>MAX_ENCRYPTED_BYTES)throw Error('Fichier chiffré hors limites.');
 if(!MAGIC.every((v,i)=>bytes[i]===v))throw Error('Format de sauvegarde chiffrée non reconnu.');
 if(new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(8)!==ITERATIONS)throw Error('Paramètres de chiffrement non pris en charge.');
 return{version:1,encryptedBytes:bytes.byteLength};
}
/** No storage, network, logging, passphrase normalization or recovery key. */
export async function encryptBackup(input:unknown,password:string):Promise<Uint8Array<ArrayBuffer>>{
 return encryptWire(revisionBackupWire(parseBackup(input)),password);
}
export async function encryptDocumentVersionBackup(input:unknown,password:string):Promise<Uint8Array<ArrayBuffer>>{
 const validated=parseDocumentVersionBackup(input);return encryptWire(documentVersionBackupWire(validated.base,validated.versions),password);
}
export async function encryptArchiveBackup(input:unknown,password:string){const validated=await parseArchiveBackup(input);return encryptWire(await archiveBackupWire(validated.base,validated.archives),password)}
export async function decryptArchiveBackup(bytes:Uint8Array,password:string){return decryptWire(bytes,password,parseArchiveBackup)}
/** Preserve the authenticated original input, including legacy counter provenance. */
export async function decryptArchiveImport(bytes:Uint8Array,password:string){
 return decryptWire(bytes,password,async raw=>{
  if((raw as {version?:unknown}|null)?.version===14)await parseArchiveBackup(raw);
  else{if(raw&&typeof raw==='object'&&(Object.hasOwn(raw,'archives')||Object.hasOwn(raw,'index')))throw Error('Archives hors enveloppe V14');parseDocumentVersionBackup(raw)}
  return raw
 })
}
async function encryptWire(wire:unknown,password:string):Promise<Uint8Array<ArrayBuffer>>{
 const c=requireCrypto(),json=JSON.stringify(wire);
 if(json.length>MAX_BACKUP_BYTES)throw Error('Sauvegarde trop volumineuse.');
 const plain=encoder.encode(json);
 try{if(plain.length>MAX_BACKUP_BYTES)throw Error('Sauvegarde trop volumineuse.');
 const header=new Uint8Array(HEADER);header.set(MAGIC);new DataView(header.buffer).setUint32(8,ITERATIONS);
 const salt=c.getRandomValues(new Uint8Array(SALT)),iv=c.getRandomValues(new Uint8Array(IV));header.set(salt,12);header.set(iv,28);
 const key=await derive(password,salt,true),encrypted=await c.subtle.encrypt({name:'AES-GCM',iv,additionalData:header,tagLength:128},key,plain);
 const result=new Uint8Array(HEADER+encrypted.byteLength);result.set(header);result.set(new Uint8Array(encrypted),HEADER);return result
 }finally{plain.fill(0)}
}
/** Refuse malformed / excessive envelopes before key derivation. Authentication precedes JSON parsing and validation. */
export async function decryptBackup(bytes:Uint8Array,password:string):Promise<Backup>{
 return decryptWire(bytes,password,parseBackup);
}
export async function decryptDocumentVersionBackup(bytes:Uint8Array,password:string):Promise<UnifiedDocumentBackup>{return decryptWire(bytes,password,parseDocumentVersionBackup)}
export async function decryptDocumentVersionInitializationBackup(bytes:Uint8Array,password:string):Promise<UnifiedDocumentBackup>{return decryptWire(bytes,password,parseDocumentVersionInitializationBackup)}
async function decryptWire<T>(bytes:Uint8Array,password:string,parse:(x:unknown)=>T|Promise<T>):Promise<T>{
 inspectEncryptedEnvelope(bytes);
 // Copy bounded input before await, so callers cannot mutate the authenticated header.
 const owned=new Uint8Array(bytes),header=owned.slice(0,HEADER),salt=header.slice(12,28),iv=header.slice(28,40);
 const key=await derive(password,salt,false);let plain:Uint8Array<ArrayBuffer>;
 try{plain=new Uint8Array(await requireCrypto().subtle.decrypt({name:'AES-GCM',iv,additionalData:header,tagLength:128},key,owned.subarray(HEADER)))}catch{throw Error('Phrase secrète incorrecte ou sauvegarde altérée.')}
 try{if(plain.length>MAX_BACKUP_BYTES)throw Error('Sauvegarde trop volumineuse.');const text=new TextDecoder('utf-8',{fatal:true}).decode(plain);return await parse(JSON.parse(text))}catch{throw Error('Contenu de sauvegarde invalide.')}finally{plain.fill(0)}
}

// Isolated successor envelope. Existing V14 readers remain strict and unchanged.
export async function encryptSimulationBackup(input:unknown,password:string){const {parseSimulationBackup}=await import('./simulationBackup.ts');return encryptWire(await parseSimulationBackup(input),password);}
export async function decryptSimulationBackup(bytes:Uint8Array,password:string){const {parseSimulationBackup}=await import('./simulationBackup.ts');return decryptWire(bytes,password,parseSimulationBackup);}

// OS-04B2 isolated candidate; older readers stay strict.
export async function encryptOsBackup(input:unknown,password:string){const {parseOsBackup}=await import('./osBackup.ts');return encryptWire(await parseOsBackup(input),password);}
export async function decryptOsBackup(bytes:Uint8Array,password:string){const {parseOsBackup}=await import('./osBackup.ts');return decryptWire(bytes,password,parseOsBackup);}

// OS-06B2a candidate only; never used by the DB17 writer or rescue.
export async function encryptExtensionBackup(input:unknown,password:string){const {parseExtensionBackup}=await import('./extensionBackup.ts');return encryptWire(await parseExtensionBackup(input),password);}
export async function decryptExtensionBackup(bytes:Uint8Array,password:string){const {parseExtensionBackup}=await import('./extensionBackup.ts');return decryptWire(bytes,password,parseExtensionBackup);}

// OS-06C1 candidate: company identity inside authenticated V18 payload; older readers unchanged.
export async function encryptCompanyBackup(input:unknown,password:string){const {parseCompanyBackup}=await import('./companyBackup.ts');return encryptWire(await parseCompanyBackup(input),password);}
export async function decryptCompanyBackup(bytes:Uint8Array,password:string){const {parseCompanyBackup}=await import('./companyBackup.ts');return decryptWire(bytes,password,parseCompanyBackup);}

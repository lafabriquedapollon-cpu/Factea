// Laboratory format only. Distinct magic/version; never writes production data.
import {webcrypto} from 'node:crypto';
import {readCandidate} from './codec.mjs';
const {subtle}=webcrypto, MAX=50*1024*1024, HEADER=40,TAG=16,ITERATIONS=600000;
const MAGIC=Buffer.from([70,65,67,84,69,65,0,2]);
const fail=m=>{throw Error(m)};
const budget=n=>{if(!Number.isSafeInteger(n)||n<=0||n>MAX)fail('Invalid budget');return n};
const passwordBytes=(p,creating)=>{if(typeof p!=='string'||!p.length||p.length>1024||Array.from(p).some(ch=>ch.length===1&&ch.charCodeAt(0)>=0xd800&&ch.charCodeAt(0)<=0xdfff)||(creating&&Array.from(p).length<12))fail('Invalid passphrase');return Buffer.from(p,'utf8')};
async function derive(p,salt,usage){const b=passwordBytes(p,usage==='encrypt');try{const material=await subtle.importKey('raw',b,'PBKDF2',false,['deriveKey']);return await subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},material,{name:'AES-GCM',length:256},false,[usage])}finally{b.fill(0)}}
export async function sealCandidate(raw,password,{limit=MAX}={}){
 budget(limit);const plain=Buffer.from(JSON.stringify(readCandidate(raw,{limit})),'utf8');
 try{
 if(plain.length>limit)fail('Archive exceeds backup budget');
 const header=Buffer.alloc(HEADER);MAGIC.copy(header);header.writeUInt32BE(ITERATIONS,8);
 webcrypto.getRandomValues(header.subarray(12,28));webcrypto.getRandomValues(header.subarray(28,40));
 const key=await derive(password,header.subarray(12,28),'encrypt');
 const cipher=await subtle.encrypt({name:'AES-GCM',iv:header.subarray(28),additionalData:header,tagLength:128},key,plain);
 return Buffer.concat([header,Buffer.from(cipher)]);
 }finally{plain.fill(0)}
}
export async function openCandidate(input,password,{limit=MAX}={}){
 budget(limit);
 if(!(input instanceof Uint8Array)||input.byteLength<=HEADER+TAG||input.byteLength>limit+HEADER+TAG)fail('Archive envelope size invalid');
 const bytes=Buffer.from(input),header=bytes.subarray(0,HEADER);
 if(!header.subarray(0,8).equals(MAGIC)||header.readUInt32BE(8)!==ITERATIONS)fail('Archive envelope version invalid');
 const key=await derive(password,header.subarray(12,28),'decrypt');
 let plain;try{plain=Buffer.from(await subtle.decrypt({name:'AES-GCM',iv:header.subarray(28),additionalData:header,tagLength:128},key,bytes.subarray(HEADER)))}catch{fail('Archive authentication failed')}
 try{return readCandidate(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain)),{limit})}finally{plain.fill(0)}
}

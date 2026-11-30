/** Small deterministic STORE-only ZIP writer, no external dependency or network.
 * Fixed names, no paths, no compression, no ZIP64; explicit bounds before allocation. */
export type ZipEntry={name:string;bytes:Uint8Array};
export const MAX_BUNDLE_BYTES=32*1024*1024;
const table=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let j=0;j<8;j++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0});
export function crc32(bytes:Uint8Array){let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0}
export function storedZip(entries:readonly ZipEntry[]):Uint8Array<ArrayBuffer>{
 if(!entries.length||entries.length>32)throw Error('Nombre de fichiers invalide');
 const seen=new Set<string>(),encoder=new TextEncoder();
 let local=0,central=0;
 const meta=entries.map(e=>{
  if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$/.test(e.name)||e.name.includes('..')||seen.has(e.name))throw Error('Nom de fichier invalide');
  seen.add(e.name);const name=encoder.encode(e.name),offset=local;local+=30+name.length+e.bytes.length;central+=46+name.length;
  if(local+central+22>MAX_BUNDLE_BYTES)throw Error('Dossier trop volumineux : réduisez la période.');
  return{...e,name,offset,crc:crc32(e.bytes)};
 });
 const out=new Uint8Array(local+central+22),v=new DataView(out.buffer);let at=0;
 const u16=(n:number)=>{v.setUint16(at,n,true);at+=2},u32=(n:number)=>{v.setUint32(at,n,true);at+=4},put=(b:Uint8Array)=>{out.set(b,at);at+=b.length};
 for(const e of meta){u32(0x04034b50);u16(20);u16(0x800);u16(0);u16(0);u16(33);u32(e.crc);u32(e.bytes.length);u32(e.bytes.length);u16(e.name.length);u16(0);put(e.name);put(e.bytes)}
 for(const e of meta){u32(0x02014b50);u16(20);u16(20);u16(0x800);u16(0);u16(0);u16(33);u32(e.crc);u32(e.bytes.length);u32(e.bytes.length);u16(e.name.length);u16(0);u16(0);u16(0);u16(0);u32(0);u32(e.offset);put(e.name)}
 u32(0x06054b50);u16(0);u16(0);u16(meta.length);u16(meta.length);u32(central);u32(local);u16(0);
 if(at!==out.length)throw Error('Archive incohérente');return out;
}

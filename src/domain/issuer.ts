import type{CommercialDocument,Company,IssuerSnapshot,IssuerIdentity}from './types.ts';
import{validRaster}from '../pdf/identity.ts';
const fields=['name','brand','address','cityLabel','phone','fax','email','ice','ifNumber','rc','patente','cnss','bankName','rib','legalLine','logoDataUrl','managerSignatureDataUrl','stampDataUrl'] as const;
export function validateIssuerSnapshot(value:unknown):IssuerSnapshot{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Identité historique invalide');
 const s=value as Record<string,unknown>,i=s.identity as Record<string,unknown>;
 if(s.version!==1||Object.keys(s).length!==2||!i||typeof i!=='object'||Array.isArray(i)||Object.keys(i).length!==fields.length+1||!fields.every(k=>typeof i[k]==='string')||typeof i.stampEnabled!=='boolean')throw Error('Identité historique incomplète');
 const identity=i as unknown as IssuerIdentity;
 if(![identity.logoDataUrl,identity.managerSignatureDataUrl,identity.stampDataUrl].every(validRaster))throw Error('Image historique invalide');
 return {version:1,identity:{...Object.fromEntries(fields.map(k=>[k,identity[k]])),stampEnabled:identity.stampEnabled} as IssuerIdentity};
}
export function captureIssuer(c:Company):IssuerSnapshot{return validateIssuerSnapshot({version:1,identity:{...Object.fromEntries(fields.map(k=>[k,c[k]])),stampEnabled:c.stampEnabled}})}
export function issuerForPdf(d:CommercialDocument,c:Company):Company{return d.issuerSnapshot?{...c,...validateIssuerSnapshot(d.issuerSnapshot).identity}:c}

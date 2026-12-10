import type {CommercialDocument,Company} from './types.ts';
import type {DocumentVersion} from './documentVersion.ts';
import type {LegacyDocumentVersion} from './documentVersionCompatibility.ts';
import {defaultPresentation,presentationPlan} from './presentation.ts';
import {validateIssuerSnapshot} from './issuer.ts';
export type ViewableVersion=DocumentVersion|LegacyDocumentVersion;
export function versionPdfPlan(entry:ViewableVersion,current:CommercialDocument,company:Company){
 if(entry.document.id!==current.id||entry.document.type!==current.type||entry.document.number!==current.number||current.status==='DRAFT')throw Error('Version incompatible');
 const legacy='provenance' in entry,identity=entry.presentation.issuer;
 const doc=structuredClone(entry.document);
 if(identity)doc.issuerSnapshot=validateIssuerSnapshot(identity);else delete doc.issuerSnapshot;
 const options=legacy?{...defaultPresentation(),hideDate:entry.presentation.hideDate,clientBankName:entry.presentation.clientBankName??''}:structuredClone(entry.presentation.options);
 const issuer=identity?{...company,...identity.identity}:company;
 const theme=legacy?company.pdfTemplate:entry.presentation.theme;
 presentationPlan(doc,options,issuer,true);
 const cancelled=current.status==='CANCELLED'||doc.status==='CANCELLED';
 const correction=entry.kind==='RECTIFICATION_PROPOSAL',commercial=entry.kind==='COMMERCIAL_REVISION',undated=options.hideDate;
 const notice=correction?'Proposition de rectification : non émise, ne remplace pas la facture originale.':commercial?'Révision commerciale : document à valider, non activé.':undated?'Copie non datée : ne constitue pas un justificatif officiel.':'Consultation du snapshot enregistré.';
 const provenance=legacy?'Reconstruction historique : PDF exact et modèle original inconnus.':'Snapshot enregistré : PDF régénéré, pas encore archivé.';
 const label=current.number+' · V'+entry.version;
 const shareAllowed=!cancelled&&(!legacy||!!identity);
 const subject=(correction?'Proposition de rectification':commercial?'Révision commerciale':undated?'Copie non datée':'Copie du document')+' '+label;
 return {doc,issuer,theme,options,unified:{kind:entry.kind,hideDate:undated,reconstruction:legacy,cancelled},notice,provenance,identityKnown:!!identity,shareAllowed,label,subject,message:subject+'\n'+notice+(legacy?'\n'+provenance:'')};
}

// Naming only: a generated copy is never advertised as an archive.
export function versionPdfFilename(number:string,version:number,archived:boolean){
 return number.replace(/[^a-zA-Z0-9_-]/g,'_')+'-V'+version+(archived?'-archive.pdf':'-copie-generee.pdf');
}

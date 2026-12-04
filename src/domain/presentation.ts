import type {CommercialDocument,Company} from './types.ts';
import {validateIssuerSnapshot} from './issuer.ts';
export type PresentationOptions={observations:boolean;text:string;bank:boolean;bankName:string;bankConfirmed:boolean;clientBankName:string;rib:boolean;ice:boolean;position:'above'|'below';hideDate:boolean};
export const defaultPresentation=():PresentationOptions=>({observations:false,text:'',bank:false,bankName:'',bankConfirmed:false,clientBankName:'',rib:false,ice:false,position:'below',hideDate:false});
export const canPersonalize=(d:CommercialDocument)=>!!d.number.trim()&&((d.type==='FACTURE'&&['FINALIZED','PAID'].includes(d.status))||(d.type==='BL'&&d.status==='FINALIZED'));
export function bankPresentationSource(doc:CommercialDocument,company?:Company):{kind:'historical'|'current'|'manual';name:string}{
 if(doc.issuerSnapshot){const name=validateIssuerSnapshot(doc.issuerSnapshot).identity.bankName.trim();return name?{kind:'historical',name}:{kind:'manual',name:''}}
 if(!company)throw Error('Réglages entreprise requis pour vérifier la banque');
 const name=company.bankName.trim();return name?{kind:'current',name}:{kind:'manual',name:''};
}
export function presentationPlan(doc:CommercialDocument,options?:PresentationOptions|null,company?:Company,unifiedSnapshot=false){
 if(options===null||options===undefined)return null;
 const keys=['observations','text','bank','bankName','bankConfirmed','clientBankName','rib','ice','position','hideDate'];
 if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(options,k)))throw Error('Options de présentation invalides');
 const {observations,text,bank,bankName,bankConfirmed,clientBankName,rib,ice,position,hideDate}=options;
 if([observations,bank,bankConfirmed,rib,ice,hideDate].some(v=>typeof v!=='boolean')||typeof text!=='string'||typeof bankName!=='string'||bankName.length>120||typeof clientBankName!=='string'||clientBankName.length>120||!['above','below'].includes(position))throw Error('Options de présentation invalides');
 if(!doc||typeof doc.number!=='string'||!doc.number.trim()||!(unifiedSnapshot?['FINALIZED','PAID','CANCELLED'].includes(doc.status):canPersonalize(doc)))throw Error('Document non personnalisable');
 const checkText=(s:unknown)=>{if(typeof s!=='string'||!s.trim()||s.length>1000||s.split('\n').length>12||/[^\x20-\x7e\xa0-\xff\u0152\u0153\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u20ac\n]/u.test(s))throw Error('Texte vide, trop long ou caractères non pris en charge');return s;};
 const clientBank=clientBankName.trim();
 if(clientBankName&&doc.type!=='FACTURE'&&!unifiedSnapshot)throw Error('Banque du client réservée à la facture');
 if(clientBankName&&(!clientBank||/[\r\n]/.test(clientBankName)))throw Error('Renseignez un nom de banque du client valide.');
 if(clientBank)checkText(clientBank);
 const rows=[];
 if(observations)rows.push(checkText(text.replace(/\r\n/g,'\n')));
 const identity=doc.issuerSnapshot?validateIssuerSnapshot(doc.issuerSnapshot).identity:null;
 if(bank){
  const source=bankPresentationSource(doc,company);
  if(source.kind!=='manual'&&bankName.trim())throw Error('Le nom de banque existant ne peut pas être remplacé');
  if(source.kind!=='historical'&&!bankConfirmed)throw Error('Confirmez la banque et sa cohérence avec le RIB avant de générer la copie.');
  const value=source.kind==='manual'?bankName.trim():source.name;
  if(!value||/[\r\n]/.test(value))throw Error('Renseignez un nom de banque valide.');
  rows.push('Banque : '+checkText(value));
 }else if(bankName!==''||bankConfirmed)throw Error('Options de banque non sélectionnées');
 for(const [enabled,key,label] of [[rib,'rib','RIB : '],[ice,'ice','ICE : ']] as const){
  if(!enabled)continue;
  const value=identity?.[key];
  if(typeof value!=='string'||!value.trim()||/[\r\n]/.test(value))throw Error(label+'absent de l’identité historique');
  rows.push(label+checkText(value));
 }
 if(!rows.length&&!hideDate&&!clientBank)return null;
 return {position,rows,clientBank,hideDate,nonFiscal:hideDate&&doc.type==='FACTURE',label:hideDate?'COPIE NON DATÉE - NON JUSTIFICATIVE':'COPIE PERSONNALISÉE'};
}

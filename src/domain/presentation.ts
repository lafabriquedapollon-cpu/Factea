import type {CommercialDocument} from './types.ts';
import {validateIssuerSnapshot} from './issuer.ts';
export type PresentationOptions={observations:boolean;text:string;bank:boolean;rib:boolean;ice:boolean;position:'above'|'below';hideDate:boolean};
export const defaultPresentation=():PresentationOptions=>({observations:false,text:'',bank:false,rib:false,ice:false,position:'below',hideDate:false});
export const canPersonalize=(d:CommercialDocument)=>!!d.number.trim()&&((d.type==='FACTURE'&&['FINALIZED','PAID'].includes(d.status))||(d.type==='BL'&&d.status==='FINALIZED'));
export function presentationPlan(doc:CommercialDocument,options?:PresentationOptions|null){
 if(options===null||options===undefined)return null;
 const keys=['observations','text','bank','rib','ice','position','hideDate'];
 if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(options,k)))throw Error('Options de présentation invalides');
 const {observations,text,bank,rib,ice,position,hideDate}=options;
 if([observations,bank,rib,ice,hideDate].some(v=>typeof v!=='boolean')||typeof text!=='string'||!['above','below'].includes(position))throw Error('Options de présentation invalides');
 if(!doc||typeof doc.number!=='string'||!doc.number.trim()||!((doc.type==='FACTURE'&&['FINALIZED','PAID'].includes(doc.status))||(doc.type==='BL'&&doc.status==='FINALIZED')))throw Error('Document non personnalisable');
 if(hideDate&&doc.type!=='BL')throw Error('Date obligatoire sur la facture');
 const checkText=(s:unknown)=>{if(typeof s!=='string'||!s.trim()||s.length>1000||s.split('\n').length>12||/[^\x20-\x7e\xa0-\xff\u0152\u0153\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u20ac\n]/u.test(s))throw Error('Texte vide, trop long ou caractères non pris en charge');return s;};
 const rows=[];
 if(observations)rows.push(checkText(text.replace(/\r\n/g,'\n')));
 const identity=doc.issuerSnapshot?validateIssuerSnapshot(doc.issuerSnapshot).identity:null;
 for(const [enabled,key,label] of [[bank,'bankName','Banque : '],[rib,'rib','RIB : '],[ice,'ice','ICE : ']] as const){
  if(!enabled)continue;
  const value=identity?.[key];
  if(typeof value!=='string'||!value.trim()||/[\r\n]/.test(value))throw Error(label+'absent de l’identité historique');
  rows.push(label+checkText(value));
 }
 if(!rows.length&&!hideDate)return null;
 return {position,rows,hideDate,label:hideDate?'COPIE NON DATÉE - NON JUSTIFICATIVE':'COPIE PERSONNALISÉE'};
}

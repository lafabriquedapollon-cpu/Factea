import type {Client,CatalogItem,CommercialDocument,Company} from './types.ts';
import {newDocument,newLine,validateDocument} from './documents.ts';
import {calculate} from './finance.ts';
import {resolveAssistantSelection} from './smartAssistant.ts';
export type DraftLineChoice={articleId:string;quantity:number;confirmedUnitPriceHT:number;confirmedVatRate:number;priceConfirmed:true};
export type DraftRequest={documentType:'DEVIS'|'FACTURE';clientId:string;object:string;clientConfirmed:true;lines:readonly DraftLineChoice[]};
export type DraftResult={ok:false;reason:string}|{ok:true;draft:CommercialDocument;totals:ReturnType<typeof calculate>;sources:{clientId:string;articleIds:string[]};requiresEditorValidation:true};
const validNumber=(n:number)=>Number.isFinite(n)&&n>=0;
export function proposeDraftPrice(catalog:readonly CatalogItem[],articleId:string){
 const a=resolveAssistantSelection(catalog,articleId);
 if(!a||!a.designation.trim()||!validNumber(a.lastUnitPriceHT)||!validNumber(a.vatRate)||a.vatRate>100)return null;
 return{articleId:a.id,designation:a.designation,unit:a.unit,historicalUnitPriceHT:a.lastUnitPriceHT,vatRate:a.vatRate,source:'CATALOG_LAST_RECORDED' as const,requiresConfirmation:true as const};
}
/** Pure construction only: no number, write, payment, conversion or implicit client binding. */
export function prepareAssistantDraft(request:DraftRequest,clients:readonly Client[],catalog:readonly CatalogItem[],company:Company,now=new Date(),uuid:()=>string=()=>crypto.randomUUID()):DraftResult{
 const bad=(reason:string):DraftResult=>({ok:false,reason});
 if(!request||!['DEVIS','FACTURE'].includes(request.documentType)||request.clientConfirmed!==true)return bad('Confirmez le type et le client.');
 if(typeof request.object!=='string'||!request.object.trim()||request.object.length>500||!Array.isArray(request.lines)||!request.lines.length||request.lines.length>100)return bad('Objet et articles requis.');
 const client=resolveAssistantSelection(clients,request.clientId);if(!client||!(client.company||client.name).trim())return bad('Client absent ou ambigu.');
 if(!validNumber(company.defaultVatRate)||company.defaultVatRate>100||!Number.isFinite(now.getTime()))return bad('Configuration ou date invalide.');
 const ids=new Set<string>();
 try{
 const d=newDocument(request.documentType,company.defaultVatRate,'',now,uuid);
 d.clientId=client.id;d.client=client.company||client.name;d.clientAddress=client.address;d.clientIce=client.ice;d.clientIfNumber=client.ifNumber;d.object=request.object.trim();
 d.lines=[];
 for(const line of request.lines){if(!line||line.priceConfirmed!==true||!Number.isFinite(line.quantity)||line.quantity<=0||!validNumber(line.confirmedUnitPriceHT)||!validNumber(line.confirmedVatRate)||line.confirmedVatRate>100)return bad('Quantité, prix HT et TVA doivent être confirmés.');
 const item=proposeDraftPrice(catalog,line.articleId);if(!item)return bad('Article absent, ambigu ou invalide.');
 const l=newLine(line.confirmedVatRate,uuid());l.designation=item.designation;l.unit=item.unit||'Pièce';l.quantity=line.quantity;l.unitPriceHT=line.confirmedUnitPriceHT;d.lines.push(l)}
 for(const id of [d.id,...d.lines.map(l=>l.id)]){if(!id||ids.has(id))return bad('Identifiants de brouillon invalides.');ids.add(id)}
 const errors=validateDocument(d),totals=calculate(d);if(errors.length||!Object.values(totals).every(n=>Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*100))))return bad(errors[0]||'Montant hors limite.');
 return{ok:true,draft:d,totals,sources:{clientId:client.id,articleIds:request.lines.map(l=>l.articleId)},requiresEditorValidation:true};
 }catch{return bad('Brouillon non préparé : données invalides.')}
}

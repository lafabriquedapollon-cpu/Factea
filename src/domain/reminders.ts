import type {Client,CommercialDocument} from './types.ts';
import {treasurySummary} from './treasury.ts';
export type ReminderChannel='whatsapp'|'email';
export type ReminderData={documents:CommercialDocument[];clients:Client[]};
export type ReminderReview={ok:true;number:string;invoiceClient:string;contactName:string;phone:string|null;email:string|null;remainingCents:number;dueDate:string;today:string;key:string;message:string;subject:string}|{ok:false;reason:string};
const amount=(c:number)=>new Intl.NumberFormat('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(c/100).replace(/[\u00a0\u202f]/g,' ')+' MAD';
const date=(s:string)=>s.split('-').reverse().join('/');
export function normalizeReminderPhone(raw:string):string|null{
 const s=raw.trim().replace(/[ .()\u00a0\u202f-]/g,'');
 // Moroccan domestic numbers only; all other countries require an explicit international prefix.
 const international=/^0[567]\d{8}$/.test(s)?'212'+s.slice(1):s.startsWith('+')?s.slice(1):s.startsWith('00')?s.slice(2):'';
 if(!/^[1-9]\d{7,14}$/.test(international))return null;
 if(international.startsWith('212')&&!/^212[567]\d{8}$/.test(international))return null;
 return international;
}
export function normalizeReminderEmail(raw:string):string|null{
 const s=raw.trim();if(s.length>254)return null;
 const [local,host,...extra]=s.split('@');if(extra.length||!host||!local||local.length>64||! /^[A-Za-z0-9_+.-]+$/.test(local)||local.startsWith('.')||local.endsWith('.')||local.includes('..'))return null;
 if(!/^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(host))return null;
 return local+'@'+host.toLowerCase();
}
export function reviewReminder(data:ReminderData,id:string,today:string):ReminderReview{
 const no=(reason:string):ReminderReview=>({ok:false,reason});
 const t=treasurySummary(data.documents,today);if(!t.finance)return no('Données financières incohérentes : aucune relance préparée.');
 const r=t.rows.find(x=>x.document.id===id);if(!r||!['OVERDUE','TODAY'].includes(r.bucket))return no('Cette facture n’est plus échue avec un solde à régler.');
 const d=r.document;if(d.status!=='FINALIZED'||t.futurePayments.some(p=>p.documentId===id))return no('Un règlement futur ou un statut payé est enregistré : vérifiez la facture avant toute relance.');
 const cs=data.clients.filter(c=>c.id===d.clientId&&!!d.clientId);if(cs.length!==1)return no('Fiche client exacte introuvable. Rattachement par nom interdit ; vérifiez le répertoire.');
 const c=cs[0],phone=normalizeReminderPhone(c.phone),email=normalizeReminderEmail(c.email);
 if(!phone&&!email)return no('Aucun numéro WhatsApp ni e-mail utilisable sur cette fiche client. Vérifiez le répertoire.');
 const contactName=c.company||c.name,subject='Rappel de règlement · '+d.number;
 const message='Bonjour '+(c.name.trim()||contactName.trim())+',\n\nNous revenons vers vous au sujet de la facture '+d.number+', dont le solde selon nos enregistrements est de '+amount(r.remainingCents)+', avec échéance le '+date(d.dueDate)+'.\n\nSi le règlement a déjà été effectué, nous vous remercions de ne pas tenir compte de ce rappel.\n\nBien cordialement.';
 const key=JSON.stringify([d.id,d.number,d.client,d.clientId,d.updatedAt,d.status,d.dueDate,r.remainingCents,today,c.id,c.updatedAt,c.name,c.company,c.phone,c.email]);
 return{ok:true,number:d.number,invoiceClient:d.client,contactName,phone,email,remainingCents:r.remainingCents,dueDate:d.dueDate,today,key,message,subject};
}
export function reminderLink(review:Extract<ReminderReview,{ok:true}>,channel:ReminderChannel,message:string):string{
 const body=message.trim();if(!body||body.length>1500||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body))throw Error('Message vide, trop long ou invalide.');
 const encoded=encodeURIComponent(body.replace(/\r?\n/g,channel==='email'?'\r\n':'\n'));
 if(channel==='whatsapp'&&review.phone&&normalizeReminderPhone('+'+review.phone)===review.phone)return 'https://wa.me/'+review.phone+'?text='+encoded;
 if(channel==='email'&&review.email&&normalizeReminderEmail(review.email)===review.email)return 'mailto:'+encodeURIComponent(review.email).replace('%40','@')+'?subject='+encodeURIComponent(review.subject)+'&body='+encoded;
 throw Error('Canal indisponible.');
}

import type{CommercialDocument,Client,CatalogItem}from'../domain/types.ts';
export const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
const iceKey=(s:string)=>s.trim().replace(/\s+/g,'').toUpperCase();
export function clientConflict(a:Client,b:Client){const x=iceKey(a.ice),y=iceKey(b.ice);return x&&y?x===y:norm(a.company||a.name)===norm(b.company||b.name)}
export function matchClient(d:CommercialDocument,clients:Client[]):Client|undefined{
 const ice=iceKey(d.clientIce),selected=clients.find(c=>c.id===d.clientId);
 if(selected){if(ice&&iceKey(selected.ice)&&ice!==iceKey(selected.ice))throw Error('ICE différent de la fiche sélectionnée : choisissez Saisie libre ou le bon client.');return selected}
 const names=clients.filter(c=>norm(c.company||c.name)===norm(d.client));
 if(ice){const exact=clients.filter(c=>iceKey(c.ice)===ice);if(exact.length>1)throw Error('Plusieurs fiches avec cet ICE : sélectionnez le client.');return exact[0]}
 if(names.length>1)throw Error('Clients homonymes : sélectionnez le client ou renseignez son ICE.');return names[0];
}
export function rememberDocument(d:CommercialDocument,clients:Client[],catalog:CatalogItem[],now:string,uuid:()=>string=()=>crypto.randomUUID(),protectedNames:ReadonlySet<string>=new Set()){
 const clientName=d.client.trim(),matching=matchClient(d,clients);const client:Client={id:matching?.id??uuid(),name:matching?.name||clientName,company:matching?.company??'',address:matching?.address||d.clientAddress||'',ice:matching?.ice||d.clientIce||'',ifNumber:matching?.ifNumber||d.clientIfNumber||'',phone:matching?.phone??'',email:matching?.email??'',usageCount:(matching?.usageCount??0)+1,createdAt:matching?.createdAt??now,updatedAt:now};
 const updated=new Map<string,CatalogItem>();for(const line of d.lines){const designation=line.designation.trim(),key=norm(designation);if(!key||protectedNames.has(key))continue;const old=updated.get(key)??catalog.find(c=>norm(c.designation)===key);updated.set(key,{id:old?.id??uuid(),designation,unit:line.unit.trim()||old?.unit||'Pièce',lastUnitPriceHT:line.unitPriceHT,vatRate:line.vatRate,usageCount:(old?.usageCount??0)+1,createdAt:old?.createdAt??now,updatedAt:now})}return{client,items:[...updated.values()]}
}


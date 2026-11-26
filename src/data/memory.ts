import type{CommercialDocument,Client,CatalogItem}from'../domain/types.ts';
export const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
export function rememberDocument(d:CommercialDocument,clients:Client[],catalog:CatalogItem[],now:string,uuid:()=>string=()=>crypto.randomUUID()){
 const clientName=d.client.trim(),matching=clients.find(c=>c.id===d.clientId)||clients.find(c=>norm(c.company||c.name)===norm(clientName));const client:Client={id:matching?.id??uuid(),name:matching?.name||clientName,company:matching?.company??'',address:matching?.address||d.clientAddress||'',ice:matching?.ice||d.clientIce||'',ifNumber:matching?.ifNumber||d.clientIfNumber||'',phone:matching?.phone??'',email:matching?.email??'',usageCount:(matching?.usageCount??0)+1,createdAt:matching?.createdAt??now,updatedAt:now};
 const updated=new Map<string,CatalogItem>();for(const line of d.lines){const designation=line.designation.trim(),key=norm(designation);if(!key)continue;const old=updated.get(key)??catalog.find(c=>norm(c.designation)===key);updated.set(key,{id:old?.id??uuid(),designation,unit:line.unit.trim()||old?.unit||'Pièce',lastUnitPriceHT:line.unitPriceHT,vatRate:line.vatRate,usageCount:(old?.usageCount??0)+1,createdAt:old?.createdAt??now,updatedAt:now})}return{client,items:[...updated.values()]}
}


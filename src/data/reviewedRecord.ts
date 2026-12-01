/** Canonical JSON-like persisted record snapshot; compare content, not time or object order.
 * null denotes a reviewed absence. Never silently rebase a stale edit. */
export function recordSnapshot(value:unknown):string{
 return JSON.stringify(value===undefined?null:value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}
export function assertReviewedRecord(current:unknown,expected:string,label:string){
 if(recordSnapshot(current)!==expected)throw Error(label+' modifié(e) ou supprimé(e) dans une autre session. Fermez et rouvrez pour vérifier les données actuelles. Vos modifications ne sont pas enregistrées.');
}

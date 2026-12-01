import type {AccountingSnapshot} from '../data/accountingSnapshot.ts';
import {decimalMad,expenseCategoryLabels} from './managementReport.ts';
import {receiptMethodLabels} from './receiptReport.ts';
import {storedZip,MAX_BUNDLE_BYTES} from './accountingZip.ts';
type Cell={text:string;kind:'text'|'id'}|{kind:'money';cents:number|null};
const text=(value:string):Cell=>({kind:'text',text:value});
const id=(value:string):Cell=>({kind:'id',text:value});
const money=(cents:number|null):Cell=>({kind:'money',cents});
const quote=(s:string)=>'"'+s.replace(/"/g,'""')+'"';
/** Never emit externally supplied executable formula prefixes. Numeric identifiers are
 * explicitly marked as text; the added apostrophe is described in the readme. */
export function accountingCsvText(value:string,identifier=false){
 const clean=value.replace(/[\x00-\x1f\x7f]/g,' ');
 const formula=/^[\s\uFEFF\u200B-\u200F\u202A-\u202E\u2060-\u206F]*[=+@\-＝＋＠－]/u.test(clean);
 return quote(formula||(identifier&&/^\s*\d+\s*$/.test(clean))?"'"+clean:clean);
}
const encoder=new TextEncoder();
function csv(headers:string[],rows:Cell[][]){
 const parts=['\uFEFF'+headers.map(h=>quote(h)).join(';')+'\r\n'];let length=parts[0].length;
 for(const r of rows){if(r.length!==headers.length)throw Error('Colonnes incohérentes');const line=r.map(c=>c.kind==='money'?quote(c.cents===null?'':decimalMad(c.cents)):accountingCsvText(c.text,c.kind==='id')).join(';')+'\r\n';length+=line.length;if(length>MAX_BUNDLE_BYTES)throw Error('Dossier trop volumineux : réduisez la période.');parts.push(line)}
 return encoder.encode(parts.join(''));
}
const issueLabels={CANCELLED_INVOICE:'Facture annulée',CANCELLED_WITH_PAYMENT:'Règlement d’une facture annulée',VOID_EXPENSE:'Dépense annulée',UNKNOWN_HT:'HT dépense non renseigné',FUTURE_INVOICE:'Facture future',FUTURE_CLIENT_PAYMENT:'Règlement client futur',FUTURE_EXPENSE:'Dépense future',FUTURE_SUPPLIER_PAYMENT:'Règlement fournisseur futur',UNSPECIFIED_PAYMENT:'Mode de règlement non renseigné'} as const;
const hash=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',Uint8Array.from(bytes))),b=>b.toString(16).padStart(2,'0')).join('');
const readme=`FACTEA — DOSSIER DE TRANSMISSION COMPTABLE (V1)
Les fichiers sont des données de gestion enregistrées, pas un journal comptable réglementaire, une déclaration fiscale, une reconstruction à date passée ou un relevé bancaire.
Les factures et dépenses suivent leur date de pièce; les règlements suivent leur propre date (une pièce antérieure peut avoir un règlement dans la période). Les quatre fichiers ne sont PAS additifs entre eux. Les annulations et règlements annulés figurent séparément dans les points à vérifier, pas dans les totaux actifs; les enregistrements futurs sont signalés. L’état est celui de la base au moment de la lecture.
Les montants sont en MAD, décimales avec virgule, calculés en centimes entiers. La TVA facturée est le total déjà calculé par FACTEA; aucune TVA récupérable ni ventilation fiscale par taux n’est déduite. Un HT vide est inconnu, jamais zéro. Une identité émetteur historique absente est indiquée comme telle, sans substitution.
Import CSV : UTF-8 avec BOM, séparateur point-virgule, guillemets doubles. Importer les identifiants, ICE, IF, numéros et dates comme TEXTES. Un apostrophe de protection est ajouté devant les identifiants purement numériques et les préfixes de formule; les caractères de contrôle sont remplacés par des espaces. Ne pas réinterpréter les textes en formules. Les cellules monétaires sont des valeurs décimales, pas des formules.
manifest.json : compteurs, totaux en centimes, état du registre et empreintes SHA-256 des six fichiers (cinq CSV + notice). L’archive ZIP n’est pas chiffrée. Contient des données financières et identifiants : conserver et transmettre de façon sécurisée, uniquement aux destinataires autorisés. Aucune transmission automatique.
`;
export async function accountingBundle(snapshot:AccountingSnapshot){
 const p=snapshot.pack,issuer=new Map(snapshot.historicalIssuers.map(x=>[x.documentId,x]));
 if(p.schema!==1||p.currency!=='MAD'||p.basis!=='CURRENT_RECORDED_STATE')throw Error('Version de dossier inconnue');
 if(p.sales.length+p.purchases.length+p.receipts.length+p.disbursements.length+p.issues.length>100000)throw Error('Dossier trop volumineux : réduisez la période.');
 const issuerCells=(key:string):Cell[]=>{const i=issuer.get(key);if(!i)throw Error('Identité historique absente du dossier');return[text(i.source),text(i.identity?.name??''),id(i.identity?.ice??''),id(i.identity?.ifNumber??'')]};
 const identityHeaders=['Source identité émetteur','Émetteur historique','ICE émetteur','IF émetteur'];
 const files=[
 {name:'01_ventes.csv',bytes:csv(['ID facture','Numéro','Date facture','Client','ID client','ICE client','IF client','Statut','HT MAD','TVA facturée MAD','TTC MAD',...identityHeaders],p.sales.map(r=>[id(r.id),id(r.number),text(r.date),text(r.client),id(r.clientId),id(r.clientIce),id(r.clientIfNumber),text(r.status==='PAID'?'Payée':'Finalisée'),money(r.htCents),money(r.vatCents),money(r.ttcCents),...issuerCells(r.id)]))},
 {name:'02_depenses.csv',bytes:csv(['ID dépense','Date dépense','Libellé','Catégorie','ID fournisseur','Fournisseur','Référence','HT MAD','TTC MAD','HT renseigné'],p.purchases.map(r=>[id(r.id),text(r.date),text(r.label),text(expenseCategoryLabels[r.category]),id(r.supplierId),text(r.supplierName),id(r.reference),money(r.htCents),money(r.ttcCents),text(r.htCents===null?'Non':'Oui')]))},
 {name:'03_encaissements.csv',bytes:csv(['ID règlement','ID facture','Numéro facture','Client','Date règlement','Mode','Montant MAD',...identityHeaders],p.receipts.map(r=>[id(r.id),id(r.documentId),id(r.reference),text(r.party),text(r.date),text(receiptMethodLabels[r.method]),money(r.amountCents),...issuerCells(r.documentId)]))},
 {name:'04_decaissements.csv',bytes:csv(['ID règlement','ID dépense','Référence','Fournisseur','Date règlement','Mode','Montant MAD'],p.disbursements.map(r=>[id(r.id),id(r.documentId),id(r.reference),text(r.party),text(r.date),text(receiptMethodLabels[r.method]),money(r.amountCents)]))},
 {name:'05_points_a_verifier.csv',bytes:csv(['Code','Point à vérifier','ID','Date','Référence','Montant indicatif MAD'],p.issues.map(r=>[text(r.kind),text(issueLabels[r.kind]),id(r.id),text(r.date),id(r.reference),money(r.amountCents)]))},
 {name:'LIRE_MOI.txt',bytes:encoder.encode(readme)}
 ];
 if(files.reduce((n,f)=>n+f.bytes.length,0)>MAX_BUNDLE_BYTES)throw Error('Dossier trop volumineux : réduisez la période.');
 const manifest={schema:1,kind:'FACTEA_ACCOUNTING_TRANSFER',currency:p.currency,basis:p.basis,from:p.from,to:p.to,referenceDate:p.today,currentCompany:snapshot.currentCompany,ledgerPresent:snapshot.ledgerPresent,counts:{sales:p.sales.length,purchases:p.purchases.length,receipts:p.receipts.length,disbursements:p.disbursements.length,issues:p.issues.length,unknownHistoricalIssuer:snapshot.historicalIssuers.filter(x=>x.source==='UNKNOWN_LEGACY').length},totalsCents:p.totals,files:await Promise.all(files.map(async f=>({name:f.name,bytes:f.bytes.length,sha256:await hash(f.bytes)})))};
 const manifestBytes=encoder.encode(JSON.stringify(manifest,null,2)+'\n');
 const bytes=storedZip([...files,{name:'manifest.json',bytes:manifestBytes}]);
 return{filename:'FACTEA-comptable-'+p.from+'_'+p.to+'.zip',bytes,manifest};
}

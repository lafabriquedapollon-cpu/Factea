// Informational report only. No numbering, business writes, fiscal or award certification.
import {jsPDF} from 'jspdf';
import {exportNativeSnapshot,readNativeSnapshot,exportAssumptionsCsv,readCsvRows} from '../domain/smartCalculator/portable.ts';
import {parseSimulationRegistry} from '../domain/smartCalculator/registry.ts';
import {compareScenarios} from '../domain/smartCalculator/scenarios.ts';
import {readCanonical} from '../domain/smartCalculator/models.ts';
import {record,fail} from '../domain/smartCalculator/inputs.ts';
import {templateFields} from '../domain/smartCalculator/demoExamples.ts';
const enc=new TextEncoder();
const money=(v:string)=>{
 if(!/^-?(0|[1-9][0-9]*)$/.test(v))return fail('SC_PDF_MINOR');
 const n=BigInt(v),a=n<0n?-n:n;
 return (n<0n?'-':'')+(a/100n).toString()+','+(a%100n).toString().padStart(2,'0')+' MAD';
};
// The built-in font is Latin-1 only. Encode other codepoints visibly, not as missing glyphs.
// Escape backslashes too so the original can be recovered from the native snapshot or notation.
export function reportText(value:string){
 return Array.from(value,c=>{const n=c.codePointAt(0)!;return c==='\\'?'\\\\':(n>=32&&n<=126)||(n>=160&&n<=255)?c:'\\u{'+n.toString(16).toUpperCase()+'}';}).join('');
}
const labels={CENTRAL:'Central',FAVORABLE:'Favorable',ADVERSE:'Defavorable'} as const;
type Row={kind:string;text:string;bold?:boolean;pageStart?:boolean};
export async function simulationReportData(registry:unknown,id:unknown,revision:unknown){
 const r=parseSimulationRegistry(registry),native=exportNativeSnapshot(r,id,revision),p=readNativeSnapshot(native);
 const version=r.simulations.find(s=>s.id===p.source.id)!.versions.find(v=>v.revision===p.source.revision)!;
 const wire=record(readCanonical(version.wire),['schema','kind','input','output']);
 const comparison=compareScenarios(wire.input);
 const bytes=await crypto.subtle.digest('SHA-256',enc.encode(native)),sha256=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 const fields=readCsvRows(exportAssumptionsCsv(r,id,revision)).slice(5);
 const rows:Row[]=[
  {kind:'warning',text:'Simulation informative - ni facture, ni devis, ni preuve de stock ou de cout reel.',bold:true},
  {kind:'source',text:'Simulation : '+p.source.id+' | Revision : '+p.source.revision},
  {kind:'source',text:'Revue enregistree (UTC) : '+p.source.reviewedAt},
  {kind:'source',text:'Titre : '+reportText(p.draft.title)},
  {kind:'source',text:'Modele : '+p.draft.kind+' | Moteur : '+comparison.version},
  {kind:'source',text:'SHA-256 du fichier natif : '+sha256},
  {kind:'section',text:'1. RESULTATS DES SCENARIOS',bold:true},
  {kind:'warning',text:'Hypotheses manuelles, sans probabilite ni garantie de resultat. TVA de vente non incluse dans le modele de reference.'},
 ];
 for(const s of comparison.rows){
  if(s.currency!=='MAD'||s.scale!==2)return fail('SC_PDF_CURRENCY');
  rows.push({kind:'scenario',text:labels[s.label],bold:true},
   {kind:'result',text:'Chiffre d\'affaires net HT : '+money(s.revenueMinor)},
   {kind:'result',text:'Cout economique : '+money(s.costMinor)},
   {kind:'result',text:'Resultat economique : '+money(s.profitMinor),bold:true},
   {kind:'result',text:'Tresorerie finale : '+money(s.closingMinor)},
   {kind:'result',text:'Besoin de tresorerie additionnel maximal : '+money(s.peakAdditionalCashMinor)},
   {kind:'result',text:'Ecart resultat vs central : '+money(s.profitDeltaMinor)},
   {kind:'result',text:'Ecart besoin de tresorerie vs central : '+money(s.peakDeltaMinor)});
  if(s.directionWarning)rows.push({kind:'warning',text:'Attention : le sens du scenario ne correspond pas a son libelle.',bold:true});
 }
 rows.push({kind:'section',text:'2. HYPOTHESES SAISIES - valeurs non certifiees',bold:true,pageStart:true});
 const captions=new Map<string,string>(templateFields(p.draft.kind).map(([key,label])=>[key,label.split('·')[0].split('—')[0].trim()]));
 captions.set('price','Prix central');captions.set('favorable','Prix favorable');captions.set('adverse','Prix défavorable');
 for(const [field,unit,value] of fields)rows.push({kind:'assumption',text:reportText(captions.get(field)??field)+' ['+field+'] : '+reportText(value)+' '+reportText(unit)});
 rows.push({kind:'section',text:'3. PROVENANCE ET LIMITES',bold:true},
  {kind:'source',text:'Note source (declarative) : '+(p.draft.sourceText?reportText(p.draft.sourceText):'Non renseignee')},
  {kind:'warning',text:'Le fichier natif FACTEA_SC_SNAPSHOT v1 conserve le calcul complet et les hypotheses originales. Notation visible \\u{HEX} pour caracteres hors police; \\\\ pour une barre oblique inverse.'},
  {kind:'warning',text:'Revue enregistree != certification fiscale, financiere ou juridique. Rapport non importable. Pas de modification de la base.'});
 return {source:p.source,sha256,rows,comparison};
}
export async function renderSimulationReport(registry:unknown,id:unknown,revision:unknown){
 const data=await simulationReportData(registry,id,revision);
 const pdf=new jsPDF({unit:'mm',format:'a4',compress:true,putOnlyUsedFonts:true});
 pdf.setProperties({title:'FACTEA - Simulation economique',subject:'SC_REPORT_V1 - informatif, non commercial'});
 // The report identity is tied to the source, not a new commercial document.
 pdf.setCreationDate(new Date(data.source.reviewedAt));pdf.setFileId(data.sha256.slice(0,32));
 const layout:{page:number;kind:string;text:string;top:number;bottom:number;width:number}[]=[];
 let y=0;
 const font=(size:number,bold=false)=>{pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(30,40,49);};
 const header=()=>{pdf.setFillColor(240,244,248);pdf.rect(0,0,210,25,'F');font(15,true);pdf.text('FACTEA | SMART CALCULATOR',15,12);font(9);pdf.text('Rapport de simulation - non commercial',15,19);y=31;};
 const newPage=()=>{if(pdf.getNumberOfPages()>=64)return fail('SC_PDF_PAGE_LIMIT');pdf.addPage();header();};
 header();
 for(const row of data.rows){
  if(row.pageStart&&y>31)newPage();
  const size=row.kind==='section'?12:row.kind==='scenario'?11:9;
  const height=row.kind==='section'?7:5;
  font(size,!!row.bold);
  const lines=pdf.splitTextToSize(row.text,178) as string[];
  // Keep headings and the next line together.
  if((row.kind==='section'||row.kind==='scenario')&&y+height+5>269)newPage();
  for(const line of lines){
   if(y+height>269)newPage();
   font(size,!!row.bold);const width=pdf.getTextWidth(line);
   if(width>180.001)return fail('SC_PDF_OVERFLOW');
   pdf.text(line,15,y+3.5);layout.push({page:pdf.getCurrentPageInfo().pageNumber,kind:row.kind,text:line,top:y,bottom:y+height,width});y+=height;
  }
  if(row.kind==='section'||row.kind==='scenario')y+=1;
 }
 const pageCount=pdf.getNumberOfPages();
 for(let page=1;page<=pageCount;page++){pdf.setPage(page);pdf.setDrawColor(175,184,192);pdf.line(15,279,195,279);font(8);pdf.text('FACTEA SC | '+data.source.id+' / r'+data.source.revision,15,285);pdf.text('Page '+page+' / '+pageCount,195,285,{align:'right'});}
 const bytes=new Uint8Array(pdf.output('arraybuffer'));if(bytes.length>2*1024*1024)return fail('SC_PDF_SIZE');
 return {bytes,layout,pageCount,source:data.source,sha256:data.sha256};
}

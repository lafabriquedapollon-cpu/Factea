import {assertCompanySelection,companyDatabase,type CompanySelection,type CompanyCatalog} from '../domain/osCompanyCatalog.ts';
/** In-memory fence in one tab. Not authentication, and not shared between tabs.
 * Counts entered read/write transactions, prevents new commands after retirement.
 * The catalog check is a preflight, not an atomic cross-database lock. */
export class CompanyWorkspaceFence {
 private selection:CompanySelection|null=null;
 private retired=false;
 private pending=0;
 activate(s:CompanySelection){
  if(this.selection||this.retired||companyDatabase(s.companyId)!==s.database)throw Error('Espace société déjà initialisé ou invalide');
  this.selection=structuredClone(s);
 }
 get busy(){return this.pending>0}
 retire(){
  if(!this.selection||this.retired||this.busy)throw Error('Opération société en cours ou espace fermé');
  this.retired=true;
 }
 async enter(name:string,readCatalog:()=>Promise<CompanyCatalog>):Promise<()=>void>{
  if(!this.selection)return ()=>{};
  if(this.retired||name!==this.selection.database)throw Error('Espace société fermé ou différent');
  const s=this.selection;this.pending++;
  let released=false;const release=()=>{if(!released){released=true;this.pending--}};
  try{assertCompanySelection(await readCatalog(),s,s);return release}catch(e){release();throw e}
 }
}
export const companyWorkspaceFence=new CompanyWorkspaceFence();

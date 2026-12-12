import {assertCompanySelection,isCompanyId,type CompanyCatalog,type CompanySelection} from './osCompanyCatalog.ts';
/** Per-tab coordinator. All UI work must enter run; no switch, close, or second action while busy.
 * Different tabs keep distinct sessions. This is not an access-control boundary. */
export class CompanySession {
 private active:CompanySelection|null=null;
 private busy=false;
 private epoch=0;
 private readonly sessionId:string;
 constructor(sessionId:string){if(!isCompanyId(sessionId))throw Error('Session invalide');this.sessionId=sessionId}
 get selection(){return this.active?structuredClone(this.active):null}
 get locked(){return this.busy}
 private begin(){if(this.busy)throw Error('Opération société en cours');this.busy=true}
 async switchTo(id:string,ack:unknown,admit:(id:string,session:string,epoch:number,ack:unknown)=>Promise<CompanySelection>){
  if(ack!==true||!isCompanyId(id))throw Error('Choix de société requis');
  this.begin();try{if(this.epoch===Number.MAX_SAFE_INTEGER)throw Error('Session épuisée');const epoch=++this.epoch;this.active=null;const candidate=await admit(id,this.sessionId,epoch,ack);
  if(candidate.companyId!==id||candidate.sessionId!==this.sessionId||candidate.epoch!==epoch)throw Error('Sélection différente');
  this.active=structuredClone(candidate);return this.selection!}finally{this.busy=false}
 }
 close(){if(this.busy)throw Error('Opération société en cours');this.active=null}
 async run<T>(readCatalog:()=>Promise<CompanyCatalog>,action:(selection:CompanySelection)=>Promise<T>):Promise<T>{
  this.begin();try{if(!this.active)throw Error('Sélection requise');const s=assertCompanySelection(await readCatalog(),this.active,this.active),result=await action(structuredClone(s));assertCompanySelection(await readCatalog(),s,this.active);return result}finally{this.busy=false}
 }
}

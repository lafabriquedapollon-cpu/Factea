import {OS_REHEARSAL_ORIGIN,osCommercialReleaseTarget} from './osQualificationScope.ts';
import {createOsSimulationQuoteLab,reviewOsSimulationQuoteLab} from './archiveRepository.ts';
import type {Client} from '../domain/types.ts';
import type {Repository} from './repository.ts';
export const qaStaleQuoteTarget=(name:string)=>import.meta.env?.VITE_FACTEA_PES_STALE_QUOTE==='1'&&globalThis.location?.origin===OS_REHEARSAL_ORIGIN&&osCommercialReleaseTarget(name);
const clientId='pes-qa-stale-client',clientName='Client fictif transfert PES';
type Review=Awaited<ReturnType<typeof reviewOsSimulationQuoteLab>>;
export type QaQuoteReview={id:string;revision:number;request:{operationId:string;clientId:string;clientName:string;object:string;lines:{sourceLine:string;designation:string;vatPercent:string}[]};review:Review};
export type QaStaleQuote={prepare:(id:string,revision:number)=>Promise<QaQuoteReview>;confirm:(sealed:QaQuoteReview)=>Promise<void>};
/** Explicit QA adapter to the existing review and atomic commit. No commercial flag or real client. */
export function qaStaleQuote(repo:Repository):QaStaleQuote|undefined{
 if(!qaStaleQuoteTarget(repo.name))return;
 const guard=async()=>{
  if(!qaStaleQuoteTarget(repo.name))throw Error('Recette isolée uniquement.');
  const c=await repo.get<Client>('clients',clientId);
  if(!c||c.id!==clientId||c.name!==clientName||c.company!=='')throw Error('Fiche fictive de recette absente.');
 };
 return {
  async prepare(id,revision){
   await guard();
   const request={operationId:'pesQuote'+crypto.randomUUID().replaceAll('-',''),clientId,clientName,object:'Devis fictif transfert PES',lines:[{sourceLine:'LOT',designation:'Lot fictif PES',vatPercent:'20'}]};
   return {id,revision,request,review:await reviewOsSimulationQuoteLab(repo.name,id,revision,request)};
  },
  async confirm(sealed){
   await guard();
   await createOsSimulationQuoteLab(repo.name,sealed.id,sealed.revision,sealed.request,sealed.review,true);
  },
 };
}

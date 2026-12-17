import {admitCompanySelectionLab} from './archiveRepository.ts';
import {readLocalCompanyCatalogLab} from './companyCatalogLab.ts';
import {extensionLabTarget} from './extensionQualificationScope.ts';
import {OsBusinessLabRepository} from './osBusinessLabRepository.ts';
import {CompanySession} from '../domain/osCompanySession.ts';
import {companyDatabase} from '../domain/osCompanyCatalog.ts';
import {changeCompanyPolicy,initializeCompanyPolicy} from '../domain/osCompanyPermissions.ts';
import {rehearseCommandAuthorization,type CandidateCommand} from '../domain/osCompanyCommandPolicy.ts';
import type {Client} from '../domain/types.ts';

export const QA_COMPANIES=[{id:'7a111111-1111-4111-8111-111111111111',label:'Atelier A fictif'},{id:'7b222222-2222-4222-8222-222222222222',label:'Atelier B fictif'}] as const;
export const QA_PROFILES=['Responsable A','Lecteur B'] as const;
export type QaProfile=typeof QA_PROFILES[number];
const ownerA='7c333333-3333-4333-8333-333333333333',ownerB='7d444444-4444-4444-8444-444444444444',readerB='7e555555-5555-4555-8555-555555555555',stamp='2026-12-17T00:00:00.000Z';
const [a,b]=QA_COMPANIES;
const pA=initializeCompanyPolicy(a.id,ownerA,stamp);
const pB=changeCompanyPolicy(initializeCompanyPolicy(b.id,ownerB,stamp),b.id,ownerB,0,{kind:'SET_GRANTS',subject:readerB,grants:[{module:'contacts',actions:['READ']}]},stamp,true);
export const qaRolesTarget=(name:string)=>import.meta.env?.VITE_FACTEA_PES_ROLES==='1'&&QA_COMPANIES.some(c=>companyDatabase(c.id)===name)&&extensionLabTarget(name);

/** Dedicated OS18 lab contact surface. It never mounts the unconstrained App for a restricted actor.
 * The profile is chosen from fixed fictitious fixtures, not authenticated. This is not production IAM. */
export function openQaRole(profile:QaProfile){
 if(!QA_PROFILES.includes(profile)||!qaRolesTarget(companyDatabase(a.id)))throw Error('Profil réservé à la recette isolée.');
 const actorId=profile==='Responsable A'?ownerA:readerB,session=new CompanySession(crypto.randomUUID());
 function require(companyId:string,command:CandidateCommand){
  const policy=companyId===a.id?pA:companyId===b.id?pB:null;
  if(!policy||!qaRolesTarget(companyDatabase(policy.companyId))||!rehearseCommandAuthorization(policy,{companyId,actorId,revision:policy.revision},command))throw Error('Accès QA refusé.');
 }
 return {
  async select(companyId:string){
   // No denied company's repository or catalog snapshot is opened by this route.
   require(companyId,'contacts.read');
   await session.switchTo(companyId,true,admitCompanySelectionLab);
   return QA_COMPANIES.find(c=>c.id===companyId)!.label;
  },
  async contacts(){
   const current=session.selection;if(!current)throw Error('Société à sélectionner.');
   require(current.companyId,'contacts.read');
   return session.run(readLocalCompanyCatalogLab,async s=>{
    require(s.companyId,'contacts.read');
    const rows=await new OsBusinessLabRepository(s.database).all<Client>('clients');
    return rows.map(({id,name})=>({id,name}));
   });
  },
  async rename(id:string,name:string){
   const current=session.selection;if(!current)throw Error('Société à sélectionner.');
   require(current.companyId,'contacts.write');
   const label=name.trim();if(!label||label.length>100)throw Error('Libellé QA invalide.');
   return session.run(readLocalCompanyCatalogLab,async s=>{
    require(s.companyId,'contacts.write');
    const repo=new OsBusinessLabRepository(s.database),selected=await repo.get<Client>('clients',id);
    if(!selected)throw Error('Contact QA non trouvé.');
    await repo.saveClient({...selected,name:label,updatedAt:new Date().toISOString()},selected);
   });
  },
 };
}

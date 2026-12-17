import {createBlankCompanyLab} from '../../src/data/archiveRepository.ts';
import {mutateCompanyCatalogLab,readLocalCompanyCatalogLab} from '../../src/data/companyCatalogLab.ts';
import {OsBusinessLabRepository} from '../../src/data/osBusinessLabRepository.ts';
import {qaRolesTarget,QA_COMPANIES} from '../../src/data/qaCompanyRoles.ts';
import {companyDatabase} from '../../src/domain/osCompanyCatalog.ts';
const stamp='2026-12-17T00:00:00.000Z';
async function seedRoles(){
 if(!QA_COMPANIES.every(x=>qaRolesTarget(companyDatabase(x.id)))||(await readLocalCompanyCatalogLab()).revision!==0)throw Error('Fixture limitée à un profil navigateur vierge.');
 for(const [i,c] of QA_COMPANIES.entries()){
  const current=await readLocalCompanyCatalogLab(),reserved=await mutateCompanyCatalogLab(current.revision,{kind:'RESERVE',id:c.id,label:c.label,origin:'NEW'},true,stamp);
  await createBlankCompanyLab(c.id,reserved.revision,true,stamp);
  const repo=new OsBusinessLabRepository(companyDatabase(c.id));
  await repo.saveClient({id:'pes-roles-client-'+i,name:'Client '+(i===0?'A':'B')+' fictif',company:'',address:'',ice:'',ifNumber:'',phone:'',email:'',usageCount:0,createdAt:stamp,updatedAt:stamp},null);
 }
}
Object.assign(window,{seedRoles});

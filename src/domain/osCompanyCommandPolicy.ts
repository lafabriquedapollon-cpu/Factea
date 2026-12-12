import {evaluateCompanyPolicy,type PermissionAction,type PolicyRequest} from './osCompanyPermissions.ts';
import type {OsModuleId} from './osModuleRegistry.ts';

type AdminOperation=Extract<PolicyRequest,{kind:'ADMIN'}>['operation'];
type Requirement=Readonly<{kind:'MODULE';action:PermissionAction;modules:readonly OsModuleId[]}>|Readonly<{kind:'ADMIN';operation:AdminOperation}>;
const read=(...modules:OsModuleId[]):Requirement=>({kind:'MODULE',action:'READ',modules});
const write=(...modules:OsModuleId[]):Requirement=>({kind:'MODULE',action:'WRITE',modules});
const exp=(...modules:OsModuleId[]):Requirement=>({kind:'MODULE',action:'EXPORT',modules});
const admin=(operation:AdminOperation):Requirement=>({kind:'ADMIN',operation});
/** D2a candidate command families, intentionally conservative and not an executable API.
 * The existing App reads cross-module snapshots, so a module tile is NOT an authorization boundary.
 * A future trusted handler must derive a concrete operation, validate payload/resource identity,
 * prove its full data footprint and project only allowed output before this contract can be wired.
 * Unknown, raw repository, migration and future module operations stay unadmitted.
 */
const commands={
 'contacts.read':[read('contacts')],
 'contacts.write':[write('contacts')],
 'commercial.read':[read('commercial')],
 'commercial.draft.write':[read('contacts'),write('commercial')],
 'commercial.finalize':[read('stock','projects'),write('commercial','contacts')],
 'commercial.lifecycle.write':[read('commercial','projects','profitability','stock','contracts'),write('commercial')],
 'commercial.payment.write':[write('commercial','finance')],
 'commercial.version.write':[write('commercial')],
 'commercial.pdf.archive':[write('commercial')],
 'commercial.pdf.export':[exp('commercial')],
 'projects.read':[read('projects','contacts','commercial')],
 'projects.write':[read('contacts','commercial'),write('projects')],
 'contracts.read':[read('contracts','contacts','commercial')],
 'contracts.write':[read('contacts','commercial'),write('contracts')],
 'contracts.occurrence.write':[read('contacts'),write('contracts','commercial')],
 'stock.read':[read('stock','contacts','commercial')],
 'stock.write':[read('contacts','commercial'),write('stock')],
 'expenses.read':[read('expenses')],
 'expenses.write':[write('expenses')],
 'finance.read':[read('finance','commercial','expenses')],
 'finance.report.export':[read('finance'),exp('commercial','expenses')],
 'profitability.read':[read('profitability','projects','commercial','contacts','expenses')],
 'profitability.write':[read('projects','commercial','contacts','expenses'),write('profitability')],
 'calculator.read':[read('smart-calculator')],
 'calculator.write':[write('smart-calculator')],
 'calculator.quote.transfer':[read('contacts'),write('smart-calculator','commercial')],
 'calculator.catalog.transfer':[write('smart-calculator','contacts')],
 'calculator.cost.transfer':[read('projects','commercial','contacts','expenses'),write('smart-calculator','profitability')],
 'calculator.project.transfer':[read('contacts','commercial'),write('smart-calculator','projects')],
 'calculator.stock.context':[read('stock','contacts','commercial'),write('smart-calculator')],
 'calculator.reconciliation':[read('finance','commercial','expenses','projects','profitability','contacts','stock'),write('smart-calculator')],
 'assistant.read':[read('assistant','contacts','commercial','expenses')],
 'assistant.summary':[read('assistant','agenda','contacts','commercial','projects','finance','expenses')],
 'agenda.read':[read('agenda','contacts','commercial','projects','finance')],
 'agenda.contact.write':[read('contacts'),write('agenda')],
 'agenda.project.write':[read('projects'),write('agenda')],
 'search.read':[read('contacts','commercial','projects','smart-calculator','agenda')],
 'library.read':[read('commercial')],
 'timeline.contact.read':[read('contacts','commercial','projects','agenda')],
 'timeline.project.read':[read('contacts','commercial','projects','agenda')],
 'custom.contact.read':[read('contacts')],
 'custom.contact.write':[write('contacts')],
 'custom.project.read':[read('projects')],
 'custom.project.write':[write('projects')],
 'accounting.preview':[read('commercial','finance','expenses')],
 'accounting.export':[read('finance'),exp('commercial','expenses')],
 'company.settings':[admin('COMPANY_SETTINGS')],
 'company.policy':[admin('MANAGE_MEMBERS')],
 'company.journal':[admin('VIEW_ACCESS_JOURNAL')],
 'company.backup':[admin('FULL_BACKUP')],
 'company.restore':[admin('FULL_RESTORE')]
} as const satisfies Record<string,readonly Requirement[]>;
export type CandidateCommand=keyof typeof commands;
export const CANDIDATE_COMMAND_IDS=Object.freeze(Object.keys(commands)) as readonly CandidateCommand[];
export function candidateRequirements(id:unknown):readonly Requirement[]|null{
 if(typeof id!=='string'||!Object.hasOwn(commands,id))return null;
 return structuredClone(commands[id as CandidateCommand]);
}
type TrustedContext=Readonly<{companyId:string;actorId:string;revision:number}>;
/** A pure rehearsal, not authentication. Never pass client-supplied actor/tenant/revision as trusted context. */
export function rehearseCommandAuthorization(raw:unknown,ctx:TrustedContext,id:unknown):boolean{
 const required=candidateRequirements(id);
 return !!required&&required.every(r=>evaluateCompanyPolicy(raw,{companyId:ctx.companyId,actorId:ctx.actorId,revision:ctx.revision,...r}));
}

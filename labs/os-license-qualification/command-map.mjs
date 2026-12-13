import {CANDIDATE_COMMAND_IDS,rehearseCommandAuthorization} from '../../src/domain/osCompanyCommandPolicy.ts';
import {OS_MODULE_IDS} from '../../src/domain/osModuleRegistry.ts';
import {evaluateLabUsage} from './usage.mjs';

// Candidate commercial projection of the OS-06D command families, NOT an executable command API.
// Primary features (not all read dependencies) determine commercial entitlement. Authorization
// still checks the full OS-06D footprint. A trusted handler must prove safety and existing-only
// scope; booleans and verified claims here are harness inputs, never client credentials.
const map={
  "contacts.read": {
    "kind": "CONSULT_EXISTING"
  },
  "contacts.write": {
    "kind": "USE_MODULE",
    "modules": [
      "contacts"
    ]
  },
  "commercial.read": {
    "kind": "CONSULT_EXISTING"
  },
  "commercial.draft.write": {
    "kind": "USE_MODULE",
    "modules": [
      "commercial"
    ]
  },
  "commercial.finalize": {
    "kind": "USE_MODULE",
    "modules": [
      "commercial"
    ]
  },
  "commercial.lifecycle.write": {
    "kind": "REVIEW_REQUIRED"
  },
  "commercial.payment.write": {
    "kind": "REVIEW_REQUIRED"
  },
  "commercial.version.write": {
    "kind": "REVIEW_REQUIRED"
  },
  "commercial.pdf.archive": {
    "kind": "REVIEW_REQUIRED"
  },
  "commercial.pdf.export": {
    "kind": "EXPORT_EXISTING"
  },
  "projects.read": {
    "kind": "CONSULT_EXISTING"
  },
  "projects.write": {
    "kind": "USE_MODULE",
    "modules": [
      "projects"
    ]
  },
  "contracts.read": {
    "kind": "CONSULT_EXISTING"
  },
  "contracts.write": {
    "kind": "USE_MODULE",
    "modules": [
      "contracts"
    ]
  },
  "contracts.occurrence.write": {
    "kind": "USE_MODULE",
    "modules": [
      "contracts",
      "commercial"
    ]
  },
  "stock.read": {
    "kind": "CONSULT_EXISTING"
  },
  "stock.write": {
    "kind": "USE_MODULE",
    "modules": [
      "stock"
    ]
  },
  "expenses.read": {
    "kind": "CONSULT_EXISTING"
  },
  "expenses.write": {
    "kind": "USE_MODULE",
    "modules": [
      "expenses"
    ]
  },
  "finance.read": {
    "kind": "CONSULT_EXISTING"
  },
  "finance.report.export": {
    "kind": "EXPORT_EXISTING"
  },
  "profitability.read": {
    "kind": "CONSULT_EXISTING"
  },
  "profitability.write": {
    "kind": "USE_MODULE",
    "modules": [
      "profitability"
    ]
  },
  "calculator.read": {
    "kind": "CONSULT_EXISTING"
  },
  "calculator.write": {
    "kind": "USE_MODULE",
    "modules": [
      "smart-calculator"
    ]
  },
  "calculator.quote.transfer": {
    "kind": "USE_MODULE",
    "modules": [
      "smart-calculator",
      "commercial"
    ]
  },
  "calculator.catalog.transfer": {
    "kind": "USE_MODULE",
    "modules": [
      "smart-calculator",
      "contacts"
    ]
  },
  "calculator.cost.transfer": {
    "kind": "USE_MODULE",
    "modules": [
      "smart-calculator",
      "profitability"
    ]
  },
  "calculator.project.transfer": {
    "kind": "USE_MODULE",
    "modules": [
      "smart-calculator",
      "projects"
    ]
  },
  "calculator.stock.context": {
    "kind": "USE_MODULE",
    "modules": [
      "smart-calculator"
    ]
  },
  "calculator.reconciliation": {
    "kind": "USE_MODULE",
    "modules": [
      "smart-calculator"
    ]
  },
  "assistant.read": {
    "kind": "REVIEW_REQUIRED"
  },
  "assistant.summary": {
    "kind": "USE_MODULE",
    "modules": [
      "assistant"
    ]
  },
  "agenda.read": {
    "kind": "CONSULT_EXISTING"
  },
  "agenda.contact.write": {
    "kind": "USE_MODULE",
    "modules": [
      "agenda"
    ]
  },
  "agenda.project.write": {
    "kind": "USE_MODULE",
    "modules": [
      "agenda"
    ]
  },
  "search.read": {
    "kind": "CONSULT_EXISTING"
  },
  "library.read": {
    "kind": "CONSULT_EXISTING"
  },
  "timeline.contact.read": {
    "kind": "CONSULT_EXISTING"
  },
  "timeline.project.read": {
    "kind": "CONSULT_EXISTING"
  },
  "custom.contact.read": {
    "kind": "CONSULT_EXISTING"
  },
  "custom.contact.write": {
    "kind": "USE_MODULE",
    "modules": [
      "contacts"
    ]
  },
  "custom.project.read": {
    "kind": "CONSULT_EXISTING"
  },
  "custom.project.write": {
    "kind": "USE_MODULE",
    "modules": [
      "projects"
    ]
  },
  "accounting.preview": {
    "kind": "CONSULT_EXISTING"
  },
  "accounting.export": {
    "kind": "EXPORT_EXISTING"
  },
  "company.settings": {
    "kind": "REVIEW_REQUIRED"
  },
  "company.policy": {
    "kind": "SAFETY_ADMIN"
  },
  "company.journal": {
    "kind": "SAFETY_ADMIN"
  },
  "company.backup": {
    "kind": "EXPORT_EXISTING"
  },
  "company.restore": {
    "kind": "RECOVER_EXISTING"
  }
};
const exactIds=Object.keys(map);
if(exactIds.length!==CANDIDATE_COMMAND_IDS.length||CANDIDATE_COMMAND_IDS.some(id=>!Object.hasOwn(map,id)))throw Error('Catalogue de commandes incomplet');
for(const m of Object.values(map)){
 if(m.kind==='USE_MODULE'&&(!m.modules.length||new Set(m.modules).size!==m.modules.length||!m.modules.every(id=>OS_MODULE_IDS.includes(id))))throw Error('Dépendance commerciale invalide');
}
export function labCommandClassification(id){
 if(typeof id!=='string'||!Object.hasOwn(map,id))return null;
 const m=map[id];return Object.freeze(m.kind==='USE_MODULE'?{kind:m.kind,modules:Object.freeze([...m.modules])}:{kind:m.kind});
}
const result=(allowed,reason)=>Object.freeze({allowed,reason});
export function evaluateLabCommand({command,policy,context,safetyAllowed,existingDataOnly,approvedCatalogue,installationId,verifiedClaims,trustedNow}={}){
 const c=labCommandClassification(command);
 if(!c)return result(false,'UNKNOWN_COMMAND');
 try{if(!context||!rehearseCommandAuthorization(policy,context,command))return result(false,'AUTHORIZATION_DENIED')}catch{return result(false,'AUTHORIZATION_DENIED')}
 if(safetyAllowed!==true)return result(false,'SAFETY_NOT_PROVEN');
 if(c.kind==='REVIEW_REQUIRED')return result(false,'REVIEW_REQUIRED');
 if(c.kind==='SAFETY_ADMIN')return result(true,'SAFETY_ADMIN_PROTECTED');
 if(c.kind!=='USE_MODULE')return existingDataOnly===true?result(true,'EXISTING_DATA_PROTECTED'):result(false,'EXISTING_SCOPE_NOT_PROVEN');
 for(const module of c.modules){
  const d=evaluateLabUsage({module,action:'USE_MODULE',approvedCatalogue,installationId,verifiedClaims,trustedNow});
  if(!d.allowed)return result(false,d.reason);
 }
 return result(true,'USAGE_ALLOWED');
}

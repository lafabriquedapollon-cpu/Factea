import {uuid,fail} from './wire.mjs';
import {evaluateLeasedLabUsage} from './lease.mjs';

// Closed, synchronous synthetic bridge. A trusted harness supplies the current receipt,
// key ring, installation/subject binding and clock witness; no caller-supplied scope.
// Existing OS-06 dispatcher still derives actor, company, operation, permissions and CAS.
// This gate is NOT a real account-to-company binding, distributed atomicity or activation.
export function createLabContactUsageGate({companyId,subjectId,installationId,approvedCatalogue,readApprovedLeaseFromHarness}={}){
 if(!uuid(companyId)||!uuid(subjectId)||!uuid(installationId)||typeof readApprovedLeaseFromHarness!=='function')fail();
 const catalogue=structuredClone(approvedCatalogue);
 return ({companyId:company,command,now}={})=>{
  try{
   if(company!==companyId||command!=='contacts.write'||!Number.isSafeInteger(now)||now<0)return false;
   const s=readApprovedLeaseFromHarness();
   if(!s)return false;
   const {licenseWire,approvedKeyRing,leaseWire,leasePublicKey,approvedReceipt,highWater,elapsedSinceReceipt}=s;
   // Now derived from the authenticated dispatcher clock; witness still simulated.
   return evaluateLeasedLabUsage({request:{module:'contacts',action:'USE_MODULE',approvedCatalogue:catalogue},licenseWire,approvedKeyRing,leaseWire,leasePublicKey,subjectId,installationId,approvedReceipt,clock:{wallNow:now,highWater,elapsedSinceReceipt}}).allowed===true;
  }catch{return false}
 };
}

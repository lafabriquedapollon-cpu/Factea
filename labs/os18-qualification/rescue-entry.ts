import {listCompanyRescueCandidates,readCompanyRescue,exportVerifiedCompanyRescue} from '../../src/data/extensionRescue.ts';
import {decryptCompanyBackup} from '../../src/data/encryptedBackup.ts';
import {sameV16} from '../../src/data/osCopyUi.ts';
import {readExtensionRescue,exportVerifiedExtensionRescue} from '../../src/data/extensionRescue.ts';
import {decryptExtensionBackup} from '../../src/data/encryptedBackup.ts';
declare global {interface Window {os18Rescue?:{read:typeof readExtensionRescue;export:typeof exportVerifiedExtensionRescue;verify:typeof decryptExtensionBackup;sameCore:typeof sameV16;listCompanies:typeof listCompanyRescueCandidates;readCompany:typeof readCompanyRescue;exportCompany:typeof exportVerifiedCompanyRescue;verifyCompany:typeof decryptCompanyBackup}}}
if(import.meta.env.MODE==='os18-rescue-qualification'&&location.origin==='http://127.0.0.1:4196')window.os18Rescue={read:readExtensionRescue,export:exportVerifiedExtensionRescue,verify:decryptExtensionBackup,sameCore:sameV16,listCompanies:listCompanyRescueCandidates,readCompany:readCompanyRescue,exportCompany:exportVerifiedCompanyRescue,verifyCompany:decryptCompanyBackup};

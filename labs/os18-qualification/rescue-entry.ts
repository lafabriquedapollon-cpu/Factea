import {sameV16} from '../../src/data/osCopyUi.ts';
import {readExtensionRescue,exportVerifiedExtensionRescue} from '../../src/data/extensionRescue.ts';
import {decryptExtensionBackup} from '../../src/data/encryptedBackup.ts';
declare global {interface Window {os18Rescue?:{read:typeof readExtensionRescue;export:typeof exportVerifiedExtensionRescue;verify:typeof decryptExtensionBackup;sameCore:typeof sameV16}}}
if(import.meta.env.MODE==='os18-rescue-qualification'&&location.origin==='http://127.0.0.1:4196')window.os18Rescue={read:readExtensionRescue,export:exportVerifiedExtensionRescue,verify:decryptExtensionBackup,sameCore:sameV16};

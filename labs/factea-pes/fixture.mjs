import {defaultCompany} from '../../src/domain/documents.ts';
import {parseDocumentVersionBackup} from '../../src/data/documentVersionBackup.ts';
import {archiveBackupWire} from '../../src/data/archiveBackup.ts';
import {encryptOsBackup} from '../../src/data/encryptedBackup.ts';
import {emptySimulationRegistry} from '../../src/domain/smartCalculator/registry.ts';
import {emptyReminderRegistry} from '../../src/domain/osReminderRegistry.ts';
import {writeFile} from 'node:fs/promises';
export const fixtureId='pes-vente-v1';
export const phrase='PES donnees fictives seulement';
export async function buildFixture(){
 const now = new Date(), year=now.getFullYear();
 const company={...defaultCompany(year), name:'FACTEA PES FICTIF',address:'Adresse de test, Maroc',onboardingCompleted:true};
 const archive=await archiveBackupWire(parseDocumentVersionBackup({version:3,company,documents:[],clients:[],catalog:[],counters:[],exportedAt:now.toISOString()}),[]);
 return encryptOsBackup({version:16,core:{version:15,archive,simulations:emptySimulationRegistry()},reminders:emptyReminderRegistry()},phrase);
}
if(process.argv[2]) await writeFile(process.argv[2],await buildFixture());

// Compiled test harness; not a production entrypoint.
export {inspectOsQualification,reviewOsQualificationMigration,confirmOsQualificationMigration,confirmOsQualificationRecovery,admittedOsRepository} from '../../src/data/osQualificationGate.ts';
export {initializeSimulationLab,exportSimulationLab,exportOsLab,mutateOsReminderLab} from '../../src/data/archiveRepository.ts';
export {encryptSimulationBackup,encryptOsBackup} from '../../src/data/encryptedBackup.ts';
export const environment={mode:import.meta.env.MODE,dev:import.meta.env.DEV};

import type {Backup} from '../data/backup.ts';
import {activityLabels} from './BusinessSetup.tsx';
export function BackupBusinessSummary({backup}:{backup:Backup}){
 const b=backup.business,m=backup.modules;
 return <div className="backup-business-summary"><strong>Copie V{backup.version}</strong>{b?<><p>Activité : {b.profile.activity?activityLabels[b.profile.activity]:'Non configurée'}{b.profile.activityDetail?' · '+b.profile.activityDetail:''}</p><p>Gestion des stocks : {b.profile.stockEnabled?'activée':'désactivée'} · {b.profile.classifications.length} fiche(s) classée(s) · {b.stock.movements.length} mouvement(s) de stock.</p></>:<p className="muted">Profil métier et journal de stock absents de cette copie.</p>}{m?<p className="r18-backup-flags">Modules : Finance {m.enabled.finance?'activée':'désactivée'} · Dépenses {m.enabled.expenses?'activées':'désactivées'} · Assistant {m.enabled.assistant?'activé':'désactivé'}.</p>:<p className="muted">Préférences des modules complémentaires absentes de cette copie.</p>}</div>
}

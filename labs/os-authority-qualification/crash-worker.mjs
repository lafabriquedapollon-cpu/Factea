import {LabContactAuthority} from './authority.mjs';
import {readFileSync} from 'node:fs';
// Synthetic subprocess only. Request arrives on stdin, never command line or logs.
const data=JSON.parse(readFileSync(0,'utf8'));
const h=new LabContactAuthority({fixtureDirectory:data.directory,clock:()=>data.now,fault:point=>{if(data.crash===point)process.exit(71)}});
try{
 const token=h.issueAfterVerifiedIdentityFromHarness(data.company,data.actor);
 const response=h.dispatch(token,data.request);
 if(data.crash==='AFTER_COMMIT')process.exit(72);
 process.stdout.write(JSON.stringify({ok:true,response}));
}catch{process.stdout.write(JSON.stringify({ok:false}))}
finally{h.close()}

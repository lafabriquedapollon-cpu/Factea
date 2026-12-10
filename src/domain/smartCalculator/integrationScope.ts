// Explicit compiled rehearsal only. No production activation, SC storage, or entitlement.
export function scIntegratedDemoAllowed(x:{mode:unknown;flag:unknown;origin:unknown;pin:unknown;secure:unknown;archiveTarget:unknown}):boolean{
 if(x.mode!=='archive-release'||x.flag!=='1'||x.secure!==true||x.archiveTarget!==true||typeof x.origin!=='string'||x.origin!==x.pin)return false;
 try{const u=new URL(x.origin);return u.origin===x.origin&&u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.port==='4191'}catch{return false}
}

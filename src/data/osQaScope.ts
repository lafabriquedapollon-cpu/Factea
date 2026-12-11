// Separate, opt-in physical-recipe namespace; never authorizes commercial origin.
export const OS_QA_DB='factea-osqa-db16-v1';
export const OS_QA_PROJECT='factea-osqa';
export const OS_QA_LOOPBACK='http://127.0.0.1:4193';
export function osQaDeploymentOrigin(origin:unknown):origin is string{
 return typeof origin==='string'&&/^https:\/\/factea-osqa-[a-z0-9]+-achraf-benmoussa-s-projects\.vercel\.app$/.test(origin)&&!origin.includes('-git-');
}
export function osQaScope(x:{mode:unknown;origin:unknown;pin:unknown;secure:unknown;dev:unknown;project:unknown},mode:'sc-release'|'sc-rescue-release'){
 return x.mode===mode&&x.dev===false&&x.secure===true&&x.project===OS_QA_PROJECT&&x.origin===x.pin&&(x.origin===OS_QA_LOOPBACK||osQaDeploymentOrigin(x.origin));
}

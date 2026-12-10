// Preview-only origin pin, no production or arbitrary alias access.
export function scPreviewOriginAllowed(x:{mode:unknown;origin:unknown;pinned:unknown;project:unknown;secure:unknown}):boolean{
 return x.mode==='sc-preview-qualification'&&x.project==='factea-scqa'&&x.secure===true&&typeof x.origin==='string'&&x.origin===x.pinned&&/^https:\/\/factea-scqa-[a-z0-9]+-achraf-benmoussa-s-projects\.vercel\.app$/.test(x.origin)&&!x.origin.startsWith('https://facture-')&&!x.origin.includes('-git-');
}

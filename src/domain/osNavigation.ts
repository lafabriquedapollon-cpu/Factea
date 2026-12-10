// Explicit read-only shell entry points. Other workspaces may own local drafts,
// command locks or modal state that App cannot observe; no global escape there.
export function osSwitcherAllowed(view:unknown):boolean{
 return view==='launcher'||view==='home'||view==='history';
}

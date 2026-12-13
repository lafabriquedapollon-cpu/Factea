// Synthetic UI only. Display hints are never a security boundary.
const profiles=Object.freeze({
 writer:{companyId:'11111111-1111-4111-8111-111111111111',revision:2,label:'Société fictive A',role:'Lecture et écriture',write:true},
 reader:{companyId:'11111111-1111-4111-8111-111111111111',revision:2,label:'Société fictive A',role:'Lecture seule',write:false},
 other:{companyId:'22222222-2222-4222-8222-222222222222',revision:1,label:'Société fictive B',role:'Lecture et écriture',write:true},
 owner:{companyId:'11111111-1111-4111-8111-111111111111',revision:2,label:'Société fictive A',role:'Propriétaire · pilote contacts',write:true}
});
const p=profiles[document.body.dataset.profile],$=id=>document.getElementById(id);
if(!p)throw Error('Fixture inconnue');
$('tenant').textContent=p.label;$('role').textContent=p.role;
let csrf=null,busy=false,editing=null,mode='signed-out';
const status=(message,error=false)=>{$('status').textContent=message;$('status').dataset.error=String(error)};
const clear=()=>{$('rows').replaceChildren();$('count').textContent='';editing=null;$('contact').reset();$('edit-title').textContent='Nouveau contact';$('cancel').hidden=true};
function show(next){
 mode=next;$('signin').hidden=next!=='signed-out';$('workspace').hidden=next!=='ready';
 $('logout').hidden=csrf===null;$('editor').hidden=!p.write;$('readonly').hidden=p.write;
}
function lock(message){clear();show('locked');status(message,true)}
async function post(path,value,authenticated=true){
 const headers={'Content-Type':'application/json'};
 if(authenticated&&csrf)headers['X-Factea-CSRF']=csrf;
 const r=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',headers,body:JSON.stringify(value)});
 if(!r.ok){const e=Error('Refused');e.status=r.status;throw e}
 return r.json();
}
const command=(command,payload)=>post('/command',{companyId:p.companyId,revision:p.revision,command,payload,requestId:crypto.randomUUID()});
function resetEditor(){editing=null;$('contact').reset();$('edit-title').textContent='Nouveau contact';$('cancel').hidden=true}
async function refresh(){
 const result=await command('contacts.list',{offset:0,limit:50});$('rows').replaceChildren();
 for(const row of result.items){
  const li=document.createElement('li'),name=document.createElement('strong'),phone=document.createElement('span');name.textContent=row.name||row.company;phone.textContent=row.phone||'Téléphone non renseigné';li.append(name,phone);
  if(p.write){const edit=document.createElement('button');edit.type='button';edit.className='secondary';edit.textContent='Modifier '+(row.name||row.company);edit.addEventListener('click',()=>run(async()=>{const detail=await command('contacts.get',{id:row.id});editing=detail;$('name').value=detail.fields.name;$('phone').value=detail.fields.phone;$('edit-title').textContent='Modifier le contact';$('cancel').hidden=false;status('Fiche à jour.')}));li.append(document.createElement('br'),edit)}
  $('rows').append(li);
 }
 $('count').textContent=result.items.length+' contact(s) affiché(s)'+(result.nextOffset!==null?' · affichage limité à 50':'');
 show('ready');
}
async function run(fn){
 if(busy)return;busy=true;
 for(const b of document.querySelectorAll('button'))b.disabled=true;
 try{await fn()}catch(e){lock(e.status===403?'Accès refusé. Reconnexion nécessaire.':'Autorité indisponible. Aucune action ne sera rejouée automatiquement.');if(!csrf)show('signed-out')}
 finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false}
}
$('login').addEventListener('submit',e=>{e.preventDefault();if(mode!=='signed-out')return;const proof=$('proof').value;$('proof').value='';run(async()=>{const r=await post('/session',{proof},false);csrf=r.csrf;await refresh();status('Session connectée.')})});
$('refresh').addEventListener('click',()=>run(async()=>{await refresh();status('Répertoire actualisé.')}));
$('cancel').addEventListener('click',resetEditor);
$('contact').addEventListener('submit',e=>{e.preventDefault();if(mode!=='ready'||!p.write)return;const fields={...(editing?.fields??{name:'',company:'',address:'',ice:'',ifNumber:'',phone:'',email:''}),name:$('name').value.trim(),phone:$('phone').value.trim()};run(async()=>{if(editing)await command('contacts.update',{id:editing.id,expected:editing.expected,fields});else await command('contacts.create',{fields});resetEditor();await refresh();status('Contact enregistré.')})});
$('logout').addEventListener('click',()=>run(async()=>{clear();show('locked');await post('/logout',{});csrf=null;show('signed-out');status('Session fermée.')}));
show('signed-out');

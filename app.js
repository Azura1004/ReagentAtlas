const D=window.CHEM_DATA,R=D.reagents,P=makePlanner(D),$=id=>document.getElementById(id);
const profile=D.meta.profile||'wizden',isRmc=profile==='rmc14';
const storageKey=key=>isRmc?'rmc14.'+key:key;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title=x=>String(x).replace(/([a-z])([A-Z])/g,'$1 $2');
const fmt=x=>Number(x).toLocaleString('en-US',{maximumFractionDigits:3});
const name=id=>R[id]?.name||title(id);
const compareChemIds=(a,b)=>name(a).localeCompare(name(b),'en',{sensitivity:'base'})||a.localeCompare(b);
const alphabeticalChems=items=>[...items].sort((a,b)=>compareChemIds(a.id,b.id));
const alphabeticalEntries=items=>Object.entries(items).sort(([a],[b])=>compareChemIds(a,b));
const displayName=id=>name(id).replace(/^./u,c=>c.toUpperCase());
const color=id=>/^#[a-f0-9]{3,8}$/i.test(R[id]?.color)?R[id].color:'#94a3b8';
const dot=id=>'<span class="dot" style="background:'+color(id)+'"></span>';
const catalogHref=(id,t='overview')=>'#reagent/'+encodeURIComponent(id)+'/'+encodeURIComponent(t);
const plannerHref=(id,a=amount,v='',disp=useDispenser)=>'#planner/'+[id,a,v,disp?'1':'0'].map(encodeURIComponent).join('/');
const savedHref=(f='',p='')=>'#'+savedHash(f,p);
const navLink=(href,attrs,html)=>'<a data-atlas-nav href="'+esc(href)+'" '+attrs+'>'+html+'</a>';
const nativeNav=e=>Boolean(e&&(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button>0));
const link=id=>navLink(catalogHref(id,preferredTab(id,mode==='catalog'?tab:'overview')),'class="link" data-chem="'+esc(id)+'"',esc(name(id)));
const row=(id,n,extra='')=>'<div class="row"><span class="name">'+dot(id)+link(id)+'</span><span class="amount">'+fmt(n)+' u'+extra+'</span></div>';
const raw=(details)=>'<details><summary>Prototype fields</summary><pre>'+esc(details.join('\n'))+'</pre></details>';
let selected=isRmc?'CMBicaridine':R.Bicaridine?'Bicaridine':Object.keys(R)[0],mode='catalog',tab='overview',amount=90,recipe='',query='',group='All categories',useDispenser=true;
const SAVED_KEY=storageKey('reagent-atlas.saved-plans.v1');
let savedFolders=[],activeFolder='',savedNotice='',storageWarning='',savePanel=false,deleteFolderPending='',openedPlan=null,routeWarning='';
function uniqueId(){return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12)}
function validSaved(data){
 if((data?.profile||'wizden')!==profile)throw Error('Switch to the matching profile before importing these plans.');
 if(!data||data.version!==1||!Array.isArray(data.folders))throw Error('Not a valid Reagent Atlas saved-plans file.');
 const ids=new Set(),result=[];
 for(const f of data.folders){
  if(!f||typeof f.id!=='string'||ids.has(f.id)||typeof f.name!=='string'||!f.name.trim()||!Array.isArray(f.plans))throw Error('Invalid saved folder.');
  ids.add(f.id);
  const plans=f.plans.map(p=>{
   if(!p||typeof p.id!=='string'||ids.has(p.id)||typeof p.reagent!=='string'||typeof p.label!=='string'||!Number.isFinite(p.amount)||p.amount<0||p.amount>1000000||!p.route||!['auto','dispenser','reaction','source'].includes(p.route.kind))throw Error('Invalid saved plan.');
   if(p.route.kind==='reaction'&&typeof p.route.id!=='string'||p.route.kind==='source'&&typeof p.route.key!=='string')throw Error('Invalid saved route.');
   ids.add(p.id);
   return {id:p.id,reagent:p.reagent,label:p.label.slice(0,120),amount:p.amount,dispenser:p.dispenser!==false,route:{kind:p.route.kind,id:p.route.id,key:p.route.key,label:typeof p.route.label==='string'?p.route.label:'Saved route'},revision:typeof p.revision==='string'?p.revision:''};
  });
  result.push({id:f.id,name:f.name.trim().slice(0,100),plans});
 }
 return result;
}
try{
 const stored=window.localStorage.getItem(SAVED_KEY);
 if(stored)savedFolders=validSaved(JSON.parse(stored));
}catch(e){storageWarning='Browser storage is unavailable or could not be read. Export a backup to keep your plans.'}
activeFolder=savedFolders[0]?.id||'';
function persistSaved(){
 try{window.localStorage.setItem(SAVED_KEY,JSON.stringify({version:1,...(isRmc?{profile}:{}),folders:savedFolders}));storageWarning=''}
 catch(e){storageWarning='Plans are in memory only. Export a backup before closing this page.'}
}
function folderById(id){return savedFolders.find(f=>f.id===id)}
function addFolder(value){
 const n=String(value||'').trim().slice(0,100);
 if(!n)throw Error('Enter a folder name.');
 const existing=savedFolders.find(f=>f.name.toLowerCase()===n.toLowerCase());
 if(existing)throw Error('A folder with that name already exists.');
 const f={id:uniqueId(),name:n,plans:[]};savedFolders.push(f);activeFolder=f.id;return f;
}
function sourceKey(s){return JSON.stringify([s.method,s.entity||'',s.plant||'',s.solution||'',s.gas||'',s.name||''])}
function routeSnapshot(id,value){
 if(value.startsWith('source:')){
  const s=P.sourceOptions(id)[Number(value.slice(7))];
  if(!s)throw Error('This acquisition route is no longer available.');
  return {kind:'source',key:sourceKey(s),label:s.method+' — '+s.name};
 }
 if(value==='dispenser')return {kind:'dispenser',label:id==='Water'?'Water supply':'Chemical dispenser'};
 if(value){
  if(!P.routes(id).some(r=>r.id===value))throw Error('This reaction is no longer available.');
  return {kind:'reaction',id:value,label:title(value)};
 }
 return {kind:'auto',label:'Automatic'};
}
function restoreRoute(p){
 const r=p.route;
 if(r.kind==='auto')return '';
 if(r.kind==='dispenser')return P.base.has(p.reagent)?'dispenser':null;
 if(r.kind==='reaction')return P.routes(p.reagent).some(x=>x.id===r.id)?r.id:null;
 if(r.kind==='source'){
  const i=P.sourceOptions(p.reagent).findIndex(s=>sourceKey(s)===r.key);
  return i<0?null:'source:'+i;
 }
 return null;
}
function existingPlanFor(f,id){
 // Prefer the plan currently being edited if an older folder has duplicates.
 return (openedPlan?.folder===f.id&&f.plans.find(p=>p.id===openedPlan.id&&p.reagent===id))||f.plans.find(p=>p.reagent===id);
}
function savePlanToFolder(f,label){
 const a=Number($('desiredAmount').value),v=$('route').value,disp=$('dispenserToggle').checked;
 if(!Number.isFinite(a)||a<0||a>1000000)throw Error('Enter a target quantity between 0 and 1,000,000 u.');
 const r=routeSnapshot(selected,v);
 // Verify the current settings can be planned before storing them.
 if(a>0)P.practicalPlan(selected,a,v,disp);
 const existing=existingPlanFor(f,selected),newLabel=String(label||'').trim().slice(0,120);
 const p=existing||{id:uniqueId(),reagent:selected,label:''};
 Object.assign(p,{label:newLabel||p.label,amount:a,dispenser:disp,route:r,revision:D.meta.commit});
 if(!existing)f.plans.push(p);
 amount=a;recipe=v;useDispenser=disp;activeFolder=f.id;persistSaved();
 savedNotice=existing?'Updated '+(p.label||displayName(p.reagent))+' in '+f.name+'.':'Saved to '+f.name+'.';savePanel=false;const linked=window.history?.state?.atlasSavedFrom===f.id;
 openedPlan={folder:f.id,id:p.id};lastOpened=null;routeWarning='';
 writeSavedHash(f.id,openedPlan.id,true,linked);
}
function updateOpenedPlan(){
 const f=folderById(openedPlan?.folder),p=f?.plans.find(x=>x.id===openedPlan.id);
 if(!p||p.reagent!==selected)throw Error('This saved plan is no longer available.');
 const a=Number($('desiredAmount').value),v=$('route').value,disp=$('dispenserToggle').checked;
 if(!Number.isFinite(a)||a<0||a>1000000)throw Error('Enter a target quantity between 0 and 1,000,000 u.');
 const r=routeSnapshot(selected,v);if(a>0)P.practicalPlan(selected,a,v,disp);
 Object.assign(p,{amount:a,route:r,dispenser:disp,revision:D.meta.commit});
 amount=a;recipe=v;useDispenser=disp;persistSaved();savedNotice='Updated '+(p.label||displayName(p.reagent))+' in '+f.name+'.';routeWarning='';savePanel=false;
}
function openSaved(folderId,planId,{write=true,adjacent=false}={}){
 const f=folderById(folderId),p=f?.plans.find(x=>x.id===planId);
 if(!p||!R[p.reagent]){savedNotice='This reagent is not present in the current game data.';render();return}
 selected=p.reagent;amount=p.amount;useDispenser=p.dispenser;
 const v=restoreRoute(p);recipe=v??'';
 routeWarning=v===null?'Saved route '+p.route.label+' is unavailable in this revision. The planner is showing Automatic instead.':'';
 const fromFolder=mode==='saved';
 if(write&&fromFolder&&currentHash()!==savedHash(f.id))writeSavedHash(f.id);
 const linked=fromFolder||(adjacent&&window.history?.state?.atlasSavedFrom===f.id);
 openedPlan={folder:f.id,id:p.id};lastOpened=openedPlan;activeFolder=f.id;savePanel=false;savedNotice='';mode='synthesis';tab='overview';render();
 if(write)writeSavedHash(f.id,p.id,adjacent,linked);
 window.scrollTo?.(0,0);
}
let lastOpened=null,draggedPlan=null,draggedFolder=null,dropMarker=null;
function savedHash(folderId='',planId=''){
 return 'saved'+(folderId?'/'+encodeURIComponent(folderId):'')+(planId?'/'+encodeURIComponent(planId):'');
}
function currentHash(){return location.hash.replace(/^#/,'')}
function viewHash(href,replace=false){
 const hash=href.slice(1);if(currentHash()===hash)return;
 if(replace&&window.history?.replaceState){window.history.replaceState(window.history.state,'',href);return}
 location.hash=href;
}
function updateViewLocation(replace=false){
 if(replace&&mode==='synthesis')renderList();
 if(mode==='catalog')viewHash(catalogHref(selected,tab),replace);
 if(mode==='synthesis'&&!openedPlan)viewHash(plannerHref(selected,amount,recipe,useDispenser),replace);
}

function writeSavedHash(folderId='',planId='',replace=false,fromFolder=false){
 const hash=savedHash(folderId,planId);
 if(currentHash()===hash)return;
 const h=window.history;
 if(h?.pushState&&h?.replaceState){
  try{h[replace?'replaceState':'pushState']({atlasSavedFrom:fromFolder?folderId:null},'','#'+hash);return}catch(e){}
 }
 location.hash=hash;
}
function showSavedFolder(folderId=activeFolder,{write=true,replace=false,notice='',restore=true}={}){
 const f=folderById(folderId)||savedFolders[0];
 activeFolder=f?.id||'';mode='saved';savePanel=false;savedNotice=notice;deleteFolderPending='';openedPlan=null;routeWarning='';
 render();
 if(write)writeSavedHash(activeFolder,'',replace);
 if(restore&&lastOpened?.folder===activeFolder)$('saved-row-'+lastOpened.id)?.scrollIntoView?.({block:'nearest'});
}
function backToFolder(){
 const folderId=openedPlan?.folder||activeFolder;
 // Only use history.back when this entry was pushed immediately after the folder.
 if(openedPlan&&window.history?.state?.atlasSavedFrom===folderId&&window.history?.back){
  window.history.back();return;
 }
 showSavedFolder(folderId,{replace:true});
}
function savedPlannerNav(){
 const f=folderById(openedPlan?.folder),i=f?.plans.findIndex(p=>p.id===openedPlan?.id)??-1;
 if(i<0)return '';
 const adjacent=(p,label)=>p?navLink(savedHref(f.id,p.id),'class="small-btn" data-adjacent-plan="'+esc(p.id)+'" data-plan-folder="'+esc(f.id)+'"',label):'<button class="small-btn" disabled>'+label+'</button>';
 return '<div class="saved-planner-nav"><a data-atlas-nav href="'+esc(savedHref(f.id))+'" class="primary back-folder" id="backSavedFolder">← Back to '+esc(f.name)+'</a><div class="saved-sequence"><span class="muted">Plan '+(i+1)+' of '+f.plans.length+'</span>'+adjacent(f.plans[i-1],'← Previous')+adjacent(f.plans[i+1],'Next →')+'</div></div>';
}
function moveSavedPlan(folderId,planId,targetId,after=false){
 const f=folderById(folderId);
 if(!f||planId===targetId)return false;
 const index=f.plans.findIndex(p=>p.id===planId),target=f.plans.findIndex(p=>p.id===targetId);
 if(index<0||target<0)return false;
 const next=f.plans.slice(),[plan]=next.splice(index,1);
 const newIndex=next.findIndex(p=>p.id===targetId)+(after?1:0);
 if(newIndex===index)return false;
 next.splice(newIndex,0,plan);f.plans=next;persistSaved();return true;
}
function moveSavedFolder(folderId,targetId,after=false){
 if(folderId===targetId)return false;
 const index=savedFolders.findIndex(f=>f.id===folderId),target=savedFolders.findIndex(f=>f.id===targetId);
 if(index<0||target<0)return false;
 const next=savedFolders.slice(),[folder]=next.splice(index,1);
 const newIndex=next.findIndex(f=>f.id===targetId)+(after?1:0);
 if(newIndex===index)return false;
 next.splice(newIndex,0,folder);savedFolders=next;persistSaved();return true;
}
// The last-opened highlight is a return-navigation cue, not a selection.
function clearLastOpenedHighlight(){
 if(lastOpened)$('saved-row-'+lastOpened.id)?.classList.remove?.('last-opened');
 lastOpened=null;
}
function clearDropMarker(){
 if(dropMarker){dropMarker.classList.remove('drop-before','drop-after');dropMarker=null}
}
function finishDrag(){
 clearDropMarker();
 if(draggedPlan)$('saved-row-'+draggedPlan.id)?.classList.remove('dragging');
 if(draggedFolder)$('saved-folder-row-'+draggedFolder)?.classList.remove('dragging');
 draggedPlan=null;draggedFolder=null;
}
function dragTarget(e){
 if(draggedFolder){
  const row=e.target.closest?.('[data-saved-folder-row]');
  if(!row?.dataset.savedFolderRow||row.dataset.savedFolderRow===draggedFolder)return null;
  const r=row.getBoundingClientRect();return {row,after:e.clientY>=r.top+r.height/2};
 }
 const row=e.target.closest?.('[data-saved-row]');
 if(!draggedPlan||!row||row.dataset.rowFolder!==draggedPlan.folder||row.dataset.savedRow===draggedPlan.id)return null;
 const r=row.getBoundingClientRect();
 return {row,after:e.clientY>=r.top+r.height/2};
}
document.addEventListener('dragstart',e=>{
 if(mode!=='saved')return;
 const folderHandle=e.target.closest?.('[data-drag-folder]');
 if(folderHandle?.dataset.dragFolder){
  finishDrag();clearLastOpenedHighlight();draggedFolder=folderHandle.dataset.dragFolder;
  if(e.dataTransfer){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',draggedFolder)}
  $('saved-folder-row-'+draggedFolder)?.classList.add('dragging');return;
 }
 const h=e.target.closest?.('[data-drag-plan]');
 if(!h?.dataset.dragPlan)return;
 finishDrag();
 clearLastOpenedHighlight();
 draggedPlan={folder:h.dataset.planFolder,id:h.dataset.dragPlan};
 if(e.dataTransfer){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',draggedPlan.id)}
 $('saved-row-'+draggedPlan.id)?.classList.add('dragging');
});
document.addEventListener('dragover',e=>{
 const target=dragTarget(e);
 clearDropMarker();
 if(!target)return;
 e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';
 dropMarker=target.row;dropMarker.classList.add(target.after?'drop-after':'drop-before');
});
document.addEventListener('drop',e=>{
 const target=dragTarget(e);
 if(!target){finishDrag();return}
 e.preventDefault();
 const changed=draggedFolder?moveSavedFolder(draggedFolder,target.row.dataset.savedFolderRow,target.after):moveSavedPlan(draggedPlan.folder,draggedPlan.id,target.row.dataset.savedRow,target.after);
 finishDrag();
 if(changed){savedNotice='';render()}
});
document.addEventListener('dragend',finishDrag);
document.addEventListener('keydown',e=>{
 if(mode==='pills'&&pillEditor&&e.key==='Enter'&&['pillReagentSearch','pillIngredientSelect'].includes(e.target.id)){e.preventDefault();handlePillClick({id:'pillAddIngredient',dataset:{}});return}
 if(mode!=='saved'||!['ArrowUp','ArrowDown'].includes(e.key))return;
 const folderHandle=e.target.closest?.('[data-drag-folder]');
 if(folderHandle?.dataset.dragFolder){
  e.preventDefault();const id=folderHandle.dataset.dragFolder,after=e.key==='ArrowDown';
  const index=savedFolders.findIndex(f=>f.id===id),neighbor=savedFolders[index+(after?1:-1)];
  if(index>=0&&neighbor&&moveSavedFolder(id,neighbor.id,after)){clearLastOpenedHighlight();render();$('drag-folder-'+id)?.focus?.()}
  return;
 }
 const h=e.target.closest?.('[data-drag-plan]');
 if(!h?.dataset.dragPlan)return;
 e.preventDefault();
 const f=folderById(h.dataset.planFolder),i=f?.plans.findIndex(p=>p.id===h.dataset.dragPlan)??-1;
 const after=e.key==='ArrowDown',neighbor=f?.plans[i+(after?1:-1)];
 if(i<0||!neighbor)return;
 if(moveSavedPlan(f.id,h.dataset.dragPlan,neighbor.id,after)){clearLastOpenedHighlight();render();$('drag-'+h.dataset.dragPlan)?.focus?.()}
});
function handleLocation(){
 const hash=currentHash();
 if(hash.startsWith('reagent/')||hash.startsWith('planner/')){
  let parts;try{parts=hash.split('/').map(decodeURIComponent)}catch(e){return}
  const [kind,id,arg,route,disp]=parts;if(!Object.hasOwn(R,id))return;
  if(kind==='reagent'){
   const t=['overview','sources','recipes','uses'].includes(arg)?arg:'overview';
   const next=t==='recipes'||t==='uses'?preferredTab(id,t):t;
   if(mode==='catalog'&&selected===id&&tab===next&&!openedPlan)return;
   mode='catalog';selected=id;tab=next;recipe='';
  }else{
   const qty=Number(arg),a=Number.isFinite(qty)&&qty>=0&&qty<=1000000?qty:90;
   let v=route||'';try{routeSnapshot(id,v);if(v==='dispenser'&&!P.base.has(id))v=''}catch(e){v=''}
   const d=disp!=='0';
   if(mode==='synthesis'&&selected===id&&amount===a&&recipe===v&&useDispenser===d&&!openedPlan)return;
   mode='synthesis';selected=id;amount=a;recipe=v;useDispenser=d;tab='overview';
  }
  openedPlan=null;savePanel=false;savedNotice='';routeWarning='';render();return;
 }
 if(hash==='pills'){if(mode!=='pills')showPills();return}
 if(hash==='labels'){if(mode!=='labels'){openedPlan=null;mode='labels';render()}return}
 if(hash==='saved'||hash.startsWith('saved/')){
  let parts;
  try{parts=hash.split('/').slice(1).map(decodeURIComponent)}catch(e){parts=[]}
  const f=folderById(parts[0]);
  if(f&&parts[1]&&f.plans.some(p=>p.id===parts[1]&&R[p.reagent])){
   if(mode!=='synthesis'||openedPlan?.folder!==f.id||openedPlan?.id!==parts[1])openSaved(f.id,parts[1],{write:false});
  }else if(mode!=='saved'||activeFolder!==(f?.id||savedFolders[0]?.id||'')){
   showSavedFolder(f?.id||savedFolders[0]?.id||'',{write:false,notice:parts[1]?'Saved plan is no longer available.':''});
  }
  return;
 }
 let id;
 try{id=decodeURIComponent(hash)}catch(e){return}
 if(R[id]&&(id!==selected||mode==='saved'||mode==='labels'||openedPlan)){
  if(mode==='saved'||mode==='labels'||openedPlan)mode='catalog';
  switchChem(id);
 }
}

function renderSavePanel(){
 const options=savedFolders.map(f=>'<option value="'+esc(f.id)+'"'+(f.id===activeFolder?' selected':'')+'>'+esc(f.name)+(existingPlanFor(f,selected)?' (updates existing plan)':'')+'</option>').join('');
 const open=folderById(openedPlan?.folder)?.plans.find(x=>x.id===openedPlan?.id&&x.reagent===selected);
 return '<div class="save-plan-bar"><button id="toggleSavePlan" class="small-btn">'+(savePanel?'Cancel':'Save to folder')+'</button>'+(open?'<button id="updateSavedPlan" class="small-btn">Update saved plan</button><span class="muted">Editing '+esc(folderById(openedPlan.folder).name)+'</span>':'')+'<a data-atlas-nav href="'+esc(savedHref(openedPlan?.folder||activeFolder))+'" id="viewSavedPlans" class="small-btn">View saved plans</a></div>'+
 (savedNotice?'<div class="save-notice" role="status">'+esc(savedNotice)+'</div>':'')+(storageWarning?'<div class="conditions">'+esc(storageWarning)+'</div>':'')+(routeWarning?'<div class="conditions save-warning">'+esc(routeWarning)+'</div>':'')+
 (savePanel?'<div class="card save-form"><div class="control"><label for="saveFolder">Folder</label><select id="saveFolder">'+options+'<option value="new"'+(!savedFolders.length?' selected':'')+'>+ New folder</option></select></div><div class="control" id="newFolderControl"'+(savedFolders.length?' hidden':'')+'><label for="saveNewFolder">New folder name</label><input id="saveNewFolder" maxlength="100" placeholder="e.g. Round-start medical"></div><div class="control"><label for="savePlanLabel">Plan name (optional; blank keeps existing name)</label><input id="savePlanLabel" maxlength="120" placeholder="'+esc(displayName(selected))+'"></div><button id="commitSavedPlan" class="primary">Save plan</button><div id="saveError" class="red" role="alert"></div></div>':'');
}
function folderTotals(f){
 const needed={},made={},intermediate={},direct={},external=new Set(),notices=[],targets=new Set();
 let catalysts={};
 const add=(obj,id,qty)=>{obj[id]=(obj[id]||0)+qty};
 for(const p of f.plans){
  if(p.amount===0)continue; // Reference-only plans do not affect production totals.
  const label=p.label||displayName(p.reagent);
  if(!Object.hasOwn(R,p.reagent)){notices.push(label+': reagent missing from current data; omitted.');continue}
  const route=restoreRoute(p);
  try{
   const plan=P.practicalPlan(p.reagent,p.amount,route??'',p.dispenser,catalysts);
   catalysts=plan.catalysts;
   targets.add(p.reagent);
   if(route===null)notices.push(label+': saved route unavailable; totals use Automatic.');
   for(const [id,n] of Object.entries(plan.stock))add(needed,id,n);
   const final=plan.steps.at(-1);
   if(final?.target!==p.reagent)add(direct,p.reagent,plan.produced);
   for(const step of plan.steps){
    // Gross production includes every output, even if consumed in a later step.
    for(const product of step.products)add(made,product.id,product.amount);
    if(step===final&&step.target===p.reagent)continue;
    const product=step.products.find(x=>x.id===step.target);
    if(product)add(intermediate,product.id,product.amount);
   }
   for(const a of plan.acquisitions)if(a.source.method==='External')external.add(a.id);
  }catch(e){notices.push(label+': '+e.message+' (omitted).')}
 }
 // Show gross production only for reagents explicitly saved in this folder.
 for(const id of Object.keys(made))if(!targets.has(id))delete made[id];
 return {needed,made,intermediate,direct,catalysts,external:[...external],notices};
}
function folderSummary(f){
 if(!f)return '';
 const {needed,made,intermediate,direct,catalysts,external,notices}=folderTotals(f);
 const sum=obj=>Object.values(obj).reduce((a,b)=>a+b,0);
 const rows=obj=>alphabeticalEntries(obj).map(([id,n])=>row(id,n)).join('');
 const panel=(heading,obj,empty)=>'<div class="card folder-total-card"><h3>'+heading+' <span class="muted">('+fmt(sum(obj))+' u)</span></h3>'+(rows(obj)||'<div class="muted">'+empty+'</div>')+'</div>';
 return '<section class="folder-summary" id="folderSummary"><h2>'+esc(f.name)+' — Summary</h2><div class="folder-total-grid">'+panel('Total starting reagents needed',needed,'No starting reagents.')+panel('Intermediate reagents made',intermediate,'No intermediate synthesis.')+(Object.keys(direct).length?panel('Obtain directly / references',direct,''):'')+panel('Total made',made,'No synthesis output.')+'</div>'+(Object.keys(catalysts).length?'<p class="muted">Reusable catalysts: '+alphabeticalEntries(catalysts).map(([id,n])=>link(id)+' '+fmt(n)+' u').join(', ')+'.</p>':'')+(external.length?'<p class="conditions">Obtain separately (no automatic acquisition route): '+alphabeticalChems(external.map(id=>({id}))).map(x=>link(x.id)).join(', ')+'.</p>':'')+notices.map(n=>'<p class="conditions">'+esc(n)+'</p>').join('')+'<p class="muted">Totals sum the individual plans, including whole-unit rounding. Catalysts are counted once at the maximum required amount, assuming you recover and reuse them. Total made lists only saved target reagents, including any additional amounts produced for other plans. Intermediate-only reagents are listed separately. Other surplus and by-products are not reused.</p></section>';
}
function savedView(){
 const f=folderById(activeFolder)||savedFolders[0];
 if(f)activeFolder=f.id;
 const folders=savedFolders.map(x=>'<div class="saved-folder-row" id="saved-folder-row-'+esc(x.id)+'" data-saved-folder-row="'+esc(x.id)+'"><button class="drag-handle folder-drag-handle" id="drag-folder-'+esc(x.id)+'" draggable="true" data-drag-folder="'+esc(x.id)+'" aria-label="Reorder folder '+esc(x.name)+'; drag or use up and down arrows" title="Drag to reorder or use Up/Down keys">&#x283F;</button><a data-atlas-nav href="'+esc(savedHref(x.id))+'" draggable="false" class="saved-folder '+(x.id===activeFolder?'selected':'')+'" data-folder="'+esc(x.id)+'"><span class="folder-icon" aria-hidden="true">&#x1F4C1;</span><span>'+esc(x.name)+'</span><span class="folder-count">'+x.plans.length+'</span></a></div>').join('');
 const plans=f?.plans.map((p,i)=>{
  const exists=Boolean(R[p.reagent]),stale=exists&&restoreRoute(p)===null;
  const reagentLink=html=>exists?navLink(catalogHref(p.reagent),'class="link saved-reagent-link" data-chem="'+esc(p.reagent)+'"',html):html;
  return '<article class="saved-plan '+(lastOpened?.folder===f.id&&lastOpened?.id===p.id?'last-opened':'')+'" id="saved-row-'+esc(p.id)+'" data-saved-row="'+esc(p.id)+'" data-row-folder="'+esc(f.id)+'"><div class="plan-order"><button class="drag-handle" id="drag-'+esc(p.id)+'" draggable="true" data-drag-plan="'+esc(p.id)+'" data-plan-folder="'+esc(f.id)+'" aria-label="Reorder '+esc(p.label||displayName(p.reagent))+'; drag or use up and down arrows" title="Drag to reorder · Up/Down keys">⋮⋮</button><span class="order-index">'+(i+1)+'</span></div><div class="saved-plan-info"><div class="saved-plan-title">'+dot(p.reagent)+reagentLink('<strong>'+esc(p.label||displayName(p.reagent))+'</strong>')+'</div><div class="muted">'+(p.label?reagentLink(esc(displayName(p.reagent)))+' · ':'')+(p.amount===0?'Reference only':fmt(p.amount)+' u')+' · '+esc(p.route.label)+' · '+(p.dispenser?'Dispenser allowed':'No dispenser')+'</div>'+(!exists||stale?'<div class="conditions">'+(!exists?'Reagent missing from current data':'Saved route unavailable; review before using')+'</div>':'')+'</div><div class="saved-plan-actions">'+(exists?navLink(savedHref(f.id,p.id),'data-open-plan="'+esc(p.id)+'" data-plan-folder="'+esc(f.id)+'" class="small-btn primary"','Open planner'):'<button class="small-btn primary" disabled>Open planner</button>')+'<button class="small-btn" data-remove-plan="'+esc(p.id)+'" data-plan-folder="'+esc(f.id)+'">Remove</button></div></article>';
 }).join('')||'<div class="empty">No plans in this folder yet. Open a reagent in the synthesis planner and choose Save to folder.</div>';
 return '<div class="saved-heading"><div><h1>Saved plans</h1><p class="muted">Organize your chemistry loadouts and reopen them with the same planner settings.</p></div><div class="saved-plan-actions"><button class="small-btn" id="exportSaved">Export backup</button><label class="small-btn import-button" for="importSaved">Import backup</label><input type="file" accept=".json,application/json" id="importSaved" class="visually-hidden"></div></div>'+
 (savedNotice?'<div class="save-notice" role="status">'+esc(savedNotice)+'</div>':'')+(storageWarning?'<div class="conditions">'+esc(storageWarning)+'</div>':'')+
 '<div class="saved-grid"><aside class="card folder-pane"><h2>Folders</h2><div class="folder-list">'+(folders||'<p class="muted">Create your first folder below.</p>')+'</div><label class="control" for="newSavedFolder">New folder<input id="newSavedFolder" maxlength="100" placeholder="Round-start medical"></label><button id="createSavedFolder" class="primary">Create folder</button></aside>'+
 '<div class="saved-folder-content">'+(f?'<div class="saved-folder-header"><div><h2>'+esc(f.name)+'</h2><span class="muted">'+f.plans.length+' '+(f.plans.length===1?'plan':'plans')+(f.plans.length>1?' · Drag handles to reorder':'')+'</span></div><div class="folder-tools"><input id="renameSavedFolder" maxlength="100" aria-label="Rename folder" value="'+esc(f.name)+'"><button id="commitRenameFolder" class="small-btn">Rename</button><button id="requestDeleteFolder" class="small-btn">Delete folder</button></div></div>'+
 (deleteFolderPending===f.id?'<div class="card save-warning">Delete '+esc(f.name)+' and its '+f.plans.length+' saved plans? <button id="confirmDeleteFolder" class="small-btn">Delete</button> <button id="cancelDeleteFolder" class="small-btn">Cancel</button></div>':'')+'<div class="card saved-plans-list">'+plans+'</div>':'<div class="empty">Create a folder or save a synthesis plan to get started.</div>')+'</div></div>'+folderSummary(f)+'<p class="muted">Saved in this browser. Export a backup to move plans to another browser or keep them when clearing site data. Plans are recalculated from current game data when opened.</p>';
}
function handleSavedClick(b){
 try{
  if(b.id==='backSavedFolder'){backToFolder();return true}
  if(b.id==='planFolderTotal'){openFolderTotal();return true}
  if(b.id==='viewSavedPlans'){if(openedPlan)backToFolder();else showSavedFolder();return true}
  if(b.dataset.adjacentPlan){openSaved(b.dataset.planFolder,b.dataset.adjacentPlan,{adjacent:true});return true}
  if(b.id==='toggleSavePlan'){savePanel=!savePanel;savedNotice='';render();return true}
  if(b.id==='commitSavedPlan'){
   const id=$('saveFolder').value;let f;
   // Validate settings before creating a new folder, so an invalid plan leaves no empty folder.
   const a=Number($('desiredAmount').value);if(!Number.isFinite(a)||a<0||a>1000000)throw Error('Enter a target quantity between 0 and 1,000,000 u.');
   routeSnapshot(selected,$('route').value);if(a>0)P.practicalPlan(selected,a,$('route').value,$('dispenserToggle').checked);
   f=id==='new'?addFolder($('saveNewFolder').value):folderById(id);
   if(!f)throw Error('Choose a folder.');
   savePlanToFolder(f,$('savePlanLabel').value);render();return true;
  }
  if(b.id==='updateSavedPlan'){updateOpenedPlan();render();return true}
  if(b.dataset.folder){showSavedFolder(b.dataset.folder,{restore:false});return true}
  if(b.id==='createSavedFolder'){const f=addFolder($('newSavedFolder').value);persistSaved();showSavedFolder(f.id,{notice:'Folder created.',restore:false});return true}
  if(b.id==='commitRenameFolder'){
   const f=folderById(activeFolder),n=$('renameSavedFolder').value.trim().slice(0,100);
   if(!f||!n)throw Error('Enter a folder name.');
   if(savedFolders.some(x=>x!==f&&x.name.toLowerCase()===n.toLowerCase()))throw Error('A folder with that name already exists.');
   f.name=n;persistSaved();savedNotice='Folder renamed.';render();return true;
  }
  if(b.id==='requestDeleteFolder'){deleteFolderPending=activeFolder;render();return true}
  if(b.id==='cancelDeleteFolder'){deleteFolderPending='';render();return true}
  if(b.id==='confirmDeleteFolder'&&deleteFolderPending===activeFolder){savedFolders=savedFolders.filter(f=>f.id!==activeFolder);activeFolder=savedFolders[0]?.id||'';deleteFolderPending='';persistSaved();showSavedFolder(activeFolder,{replace:true,notice:'Folder deleted.',restore:false});return true}
  if(b.dataset.openPlan){openSaved(b.dataset.planFolder,b.dataset.openPlan);return true}
  if(b.dataset.removePlan){const f=folderById(b.dataset.planFolder);if(f){f.plans=f.plans.filter(p=>p.id!==b.dataset.removePlan);persistSaved();savedNotice='Plan removed.';render()}return true}
  if(b.id==='exportSaved'){
   const blob=new Blob([JSON.stringify({version:1,...(isRmc?{profile}:{}),folders:savedFolders},null,2)],{type:'application/json'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='ReagentAtlas-saved-plans.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true
  }
 }catch(e){
  if(mode==='synthesis'&&savePanel){$('saveError').textContent=e.message}
  else{savedNotice=e.message;render()}
  return true
 }
 return false
}
async function importSaved(file){
 try{
  if(!file)return;
  if(file.size>5*1024*1024)throw Error('Backup exceeds 5 MB.');
  const incoming=validSaved(JSON.parse(await file.text()));
  for(const f of incoming){
   let dest=savedFolders.find(x=>x.name.toLowerCase()===f.name.toLowerCase());
   if(!dest)dest=addFolder(f.name);
   for(const plan of f.plans){
    const duplicate=dest.plans.some(p=>p.reagent===plan.reagent&&p.label===plan.label&&p.amount===plan.amount&&p.dispenser===plan.dispenser&&p.route.kind===plan.route.kind&&p.route.id===plan.route.id&&p.route.key===plan.route.key);
    if(!duplicate)dest.plans.push({...plan,id:uniqueId()});
   }
  }
  persistSaved();showSavedFolder(activeFolder,{replace:true,notice:'Backup imported. Matching plans were not duplicated.',restore:false});
 }catch(e){savedNotice='Import failed: '+e.message;render()}
}

const all=Object.values(R).sort((a,b)=>a.name.localeCompare(b.name));
const groups=[...new Set(all.map(r=>r.group))].sort((a,b)=>Number(a==='Other')-Number(b==='Other')||a.localeCompare(b,'en'));
$('category').innerHTML=['All categories',...groups].map(g=>'<option>'+esc(g)+'</option>').join('');
$('revision').textContent='Source '+(isRmc?D.meta.branch+' ':'')+D.meta.commit.slice(0,8)+(D.meta.dirty?' *':'');
function gameSource(path,label){
 return '<a target="_blank" rel="noopener noreferrer" href="https://github.com/RMC-14/RMC-14/blob/'+esc(D.meta.commit)+'/'+esc(path)+'">'+esc(label)+'</a>';
}
function rmcDose(r,dose){
 const m=Object.values(r.metabolism)[0];
 const parts=[];
 if(m?.effects.some(e=>e.type==='Intravenous')){
  if(dose)return 'IV only. No absorption from pills.';
  parts.push('IV only. No absorption from pills.');
 }
 if(m?.effects.some(e=>e.type==='Cryometabolizing'))parts.push('Only metabolizes below 210 K');
 if(m?.declaredRate)parts.push('Prototype '+m.declaredRate+'u, truncated to hundredths by FixedPoint2');
 if(dose && m?.rate>0)parts.push(fmt(dose/m.rate)+' s at base rate');
 if(r.overdose!=null)parts.push('OD at '+fmt(r.overdose)+'u'+(dose?' ('+Math.ceil(r.overdose/dose)+' pills)':''));
 if(r.criticalOverdose!=null)parts.push('Critical OD at '+fmt(r.criticalOverdose)+'u'+(dose?' ('+Math.ceil(r.criticalOverdose/dose)+' pills)':''));
 return parts.join(' / ');
}
function recipeNotes(r){
 if(!isRmc)return '';
 const notes=[gameSource(r.source,'Recipe source')];
 if(!r.quantized&&Object.values(r.reactants).some(v=>v.catalyst))notes.push('Any positive catalyst amount works. The plan reserves the listed quantity once.');
 if(Object.keys(r.products).some(k=>r.reactants[k]))notes.push('Gross inputs shown. Returned reagent can be reused manually. Repeated reactions and recovery are not simulated.');
 if(r.equipment.length)notes.push('Mixer availability depends on equipment in the round.');
 return '<p class="muted">'+notes.join(' &middot; ')+'</p>';
}
$('search').addEventListener('input',e=>{query=e.target.value;renderList()});
$('category').addEventListener('change',e=>{group=e.target.value;renderList()});
function handleNavAction(e,fn){if(nativeNav(e))return;e?.preventDefault?.();fn()}
$('catalogTab').onclick=e=>handleNavAction(e,()=>{mode='catalog';openedPlan=null;savePanel=false;routeWarning='';render();updateViewLocation()});
$('synthesisTab').onclick=e=>handleNavAction(e,()=>{if(mode==='saved'||mode==='labels')openedPlan=null;mode='synthesis';render();updateViewLocation()});
$('labelsTab').onclick=e=>handleNavAction(e,showLabels);
$('pillsTab').onclick=e=>handleNavAction(e,showPills);
$('savedTab').onclick=e=>handleNavAction(e,()=>{if(openedPlan)backToFolder();else showSavedFolder()});
function preferredTab(id,from){
 const hasRecipes=Boolean(P.byProduct[id]?.length);
 const hasUsages=D.reactions.some(x=>Object.hasOwn(x.reactants,id))||(D.itemRecipes||[]).some(x=>Object.hasOwn(x.reagents,id));
 if(from==='recipes')return hasRecipes?'recipes':hasUsages?'uses':'overview';
 if(from==='uses')return hasUsages?'uses':hasRecipes?'recipes':'overview';
 return 'overview';
}
function switchChem(id,from=mode==='catalog'?tab:'overview'){
 if(!R[id])return;
 if(selected!==id||openedPlan){openedPlan=null;savePanel=false;savedNotice='';routeWarning=''}
 if(mode==='saved'||mode==='labels')mode='catalog';
 selected=id;tab=preferredTab(id,from);recipe='';render();updateViewLocation();
}
function renderList(){
 const q=query.trim().toLowerCase(); const list=all.filter(r=>(group==='All categories'||r.group===group)&&(!q||(r.name+' '+r.id).toLowerCase().includes(q)));
 $('resultsLabel').textContent=list.length+' / '+all.length+' reagents';
 $('reagentList').innerHTML=list.map(r=>navLink(mode==='synthesis'?plannerHref(r.id):catalogHref(r.id,preferredTab(r.id,tab)),'class="reagent-row '+(r.id===selected?'selected':'')+'" data-select="'+esc(r.id)+'"',dot(r.id)+esc(displayName(r.id)))).join('')||'<div class="muted">No matching reagents.</div>';
}
function damageEntries(e){
 const d=e.fields?.damage||{};
 return Object.entries(e.type==='HealthChange'?(isRmc?{...d.groups,...d.types}:(d.types||{})):d).filter(([,n])=>typeof n==='number'&&n!==0);
}
function isDamageEffect(e){return e.type==='HealthChange'||e.type==='EvenHealthChange'||e.type==='DistributedHealthChange'}
function conditionRange(min,max,format){
 if(min!=null&&max!=null)return format(min)+' to '+format(max)+' (inclusive)';
 if(min!=null)return 'at least '+format(min);
 if(max!=null)return 'at most '+format(max);
 return '';
}
const temperature=n=>fmt(n)+' K ('+fmt(n-273.15)+' °C)';
function conditionText(c,context={}){
 const f=c.fields||{},number=n=>fmt(n),asList=v=>(Array.isArray(v)?v:[v]).filter(Boolean).map(title).join(', ');
 let output='';
 switch(c.type){
  case 'ReagentThreshold':
   output=(f.reagent?link(f.reagent):'This reagent')+': '+esc(conditionRange(f.min,f.max,n=>fmt(n)+' u')||'any amount');break;
  case 'OrganType':
   output=(f.shouldHave===false?'Excludes ':'Requires ')+esc(title(f.type))+' metabolism';break;
  case 'Temperature':
   output='Patient temperature: '+esc(conditionRange(f.min,f.max,temperature));break;
  case 'ReagentCondition':
   output=link(f.reagent)+': '+esc(conditionRange(f.min,f.max,n=>fmt(n)+' u')||'any amount');break;
  case 'TemperatureCondition':
   output=(context.rate!=null?'Patient temperature: ':'Temperature: ')+esc(conditionRange(f.min,f.max,temperature)||'any');break;
  case 'MetabolizerTypeCondition':
   output='Metabolizer type: '+esc(asList(f.type));break;
  case 'MobStateCondition':
   output='Patient state: '+esc(asList(f.mobstate));break;
  case 'TagCondition':
   output='Entity tag: '+esc(f.tag);break;
  case 'SatiationCondition':
   output=esc(f.satiationType||'Satiation')+': '+esc(conditionRange(f.min,f.max,number));break;
  case 'BloodLevelCondition':
   output='Blood level: '+esc((f.minInclusive?'≥ ':'> ')+fmt((f.min??.5)*100)+'%'+(f.max!=null?' and '+(f.maxInclusive?'≤ ':'< ')+fmt(f.max*100)+'%':'')+' of normal');break;
  case 'WhitelistCondition':
   output='Entity matches '+esc(f.whitelist?.components?asList(f.whitelist.components):'whitelist');break;
  default:
   output=esc(title(c.type))+': '+esc(c.detail.join('; '));break;
 }
 return f.inverted?'Not ('+output+')':output;
}
function effect(e,context={}){
 const f=e.fields||{},rate=context.rate,cycle=isRmc&&typeof rate==='number'?' per second':typeof rate==='number'?' per '+fmt(rate)+' u metabolized':' at full effect scale';
 let output='';
 if(isDamageEffect(e)){
  output=damageEntries(e).map(([k,n])=>{
   const healing=n<0,group=e.type!=='HealthChange'||(isRmc&&Object.hasOwn(f.damage?.groups||{},k)),types=group?D.damageGroups?.[k]:null;
   let line='<div class="'+(healing?'green':'red')+'">'+(healing?'Heals ':'Deals ')+fmt(isRmc?Math.trunc(Math.abs(n)*100+0.00001)/100:Math.abs(n))+(group?' total ':' ')+esc(title(k))+' damage'+esc(cycle)+'</div>';
   if(types?.length){
    if(e.type==='EvenHealthChange'&&healing){
     line+='<div class="damage-members">'+types.map(t=>'<span>'+esc(title(t))+' <strong>≈ '+fmt(Math.abs(n)/types.length)+'</strong></span>').join('')+'</div><div class="muted">Equal share if all listed types need healing; unused healing is redistributed up to the total.</div>';
    }else{
     line+='<div class="muted">Damage group: '+types.map(t=>esc(title(t))).join(', ')+(e.type==='DistributedHealthChange'?' · distributed in proportion to existing damage.':'')+'</div>';
    }
   }
   return line;
  }).join('');
 }else if(e.type==='AdjustTemperature'&&typeof f.amount==='number'){
  output='<div>'+(f.amount>=0?'Warms patient / entity by adding ':'Cools patient / entity by removing ')+fmt(Math.abs(f.amount)/1000)+' kJ of thermal energy'+esc(cycle)+'.</div>';
 }else if(e.type==='AdjustReagent'&&typeof f.amount==='number'&&f.reagent){
  output='<div>'+(f.amount<0?'Removes ':'Adds ')+fmt(Math.abs(f.amount))+' u '+link(f.reagent)+esc(cycle)+'</div>';
 }else if(e.type==='ModifyBleed'&&typeof f.amount==='number'){
  output='<div>'+(f.amount<0?'Reduces':'Increases')+' bleeding severity by '+fmt(Math.abs(f.amount))+esc(cycle)+'</div>';
 }else if(e.type==='ModifyStatusEffect'||e.type==='GenericStatusEffect'||e.type==='ModifyKnockdown'){
  const id=f.effectProto||f.key||(e.type==='ModifyKnockdown'?'Knockdown':'Status effect');
  output='<div>'+esc(({Add:'Adds',Remove:'Removes',Update:'Updates',Set:'Sets'})[f.type]||'Modifies')+' '+esc(title(id.replace(/^StatusEffect/,'')))+(typeof f.time==='number'?' · '+fmt(f.time)+' s':'')+'</div>';
 }else if(e.type==='MovementSpeedModifier'||(isRmc&&e.type==='MovespeedModifier')){
  output='<div>'+[f.walkSpeedModifier!=null?'Walking speed ×'+fmt(f.walkSpeedModifier):'',f.sprintSpeedModifier!=null?'Sprinting speed ×'+fmt(f.sprintSpeedModifier):''].filter(Boolean).join(' · ')+(typeof f.duration==='number'?' · '+fmt(f.duration)+' s':'')+'</div>';
 }else if(e.type==='ModifyBloodLevel'&&typeof f.amount==='number'){
  output='<div>'+(f.amount<0?'Reduces':'Restores')+' blood level by '+fmt(Math.abs(f.amount))+esc(cycle)+'</div>';
 }else if(e.type==='StaminaDamage'&&typeof f.damage==='number'){
  output='<div>'+(f.damage<0?'Restores ':'Deals ')+fmt(Math.abs(f.damage))+' stamina'+esc(cycle)+'</div>';
 }else if(e.type==='CleanBloodstream'){
  output='<div>Removes other bloodstream reagents'+(typeof f.cleanseRate==='number'?' · '+fmt(f.cleanseRate)+' u'+esc(cycle):'')+(f.excluded?' · excludes '+link(f.excluded):'')+'</div>';
 }else if(e.type==='ReduceRotting'&&typeof f.seconds==='number'){
  output='<div>Reduces decomposition progress by '+fmt(f.seconds)+' s'+esc(cycle)+'</div>';
 }else if(e.type==='Vomit')output='<div>Causes vomiting.</div>';
 else if(e.type==='Jitter')output='<div>Causes jittering.</div>';
 else if(e.type==='Drunk')output='<div>Causes drunkenness'+(typeof f.boozePower==='number'?' (power '+fmt(f.boozePower)+')':'')+'.</div>';
 if(isRmc){
  if(e.type==='ChemVomit')output=f.probability===0?'<div>No vomiting at this probability.</div>':'<div>Causes vomiting.</div>';
  if(e.type==='ChemHealEyeDamage')output='<div class="green">Heals '+fmt(Math.abs(f.amount??-1))+' eye damage per full cycle.</div>';
  if(e.type==='SatiateThirst')output='<div>Hydration change per cycle: '+fmt(f.factor??3)+'</div>';
  if(e.type==='SatiateHunger')output='<div>Hunger change per unit processed: '+fmt(f.factor??3)+'</div>';
  if(e.type==='Oxygenate')output='<div>Oxygenation factor: '+fmt(f.factor??1)+'</div>';
  if(e.type==='PopupMessage')output='<div>Displays an in-game message.</div>';
  if(e.type==='FlammableReaction')output='<div>Applies a flammability multiplier of '+fmt(f.multiplier??0.05)+'.</div>';
  if(e.type==='Emote')output='<div>Triggers '+esc(title(f.emote))+'</div>';
  if(e.type==='CureZombieInfection')output='<div>Cures zombie infection.'+(f.innoculate?' Also provides inoculation.':'')+'</div>';
  if(e.type==='CauseZombieInfection')output='<div>Causes zombie infection.</div>';
 }
 const cond=(e.conditions||[]).map(c=>conditionText(c,context));
 if(typeof f.minScale==='number'&&f.minScale>0)cond.push('Requires effect scale ≥ '+fmt(f.minScale));
 const prob=typeof f.probability==='number'&&f.probability<1?' · '+fmt(f.probability*100)+'% chance':'';
 return '<div class="effect"><b>'+esc(title(e.type))+'</b>'+esc(prob)+(cond.length?'<div class="effect-conditions"><strong>Applies when</strong>'+cond.map(x=>'<div>'+x+'</div>').join('')+'</div>':'')+output+(e.detail.length?raw(e.detail):'')+'</div>';
}
function doseSummary(r,m){
 const thresholds=[],harm=[];
 for(const e of m.effects){
  for(const c of e.conditions||[]){
   const f=c.fields||{};
   if(c.type!=='ReagentCondition'||f.reagent!==r.id||f.inverted||typeof f.min!=='number'||f.min<=0)continue;
   thresholds.push(f.min);
   if(isDamageEffect(e)&&damageEntries(e).some(([,n])=>n>0))harm.push(f.min);
  }
 }
 const lines=[];
 if(harm.length)lines.push('<strong class="red">'+(r.group==='Medicine'?'Overdose damage':'Dose-triggered damage')+' threshold: '+fmt(Math.min(...harm))+' u</strong>');
 if(thresholds.length)lines.push('<span>Dose-triggered effects from '+fmt(Math.min(...thresholds))+' u</span>');
 return lines.length?'<div class="dose-summary">'+lines.join('')+'<div class="muted">Additional conditions can apply; see individual effects below.</div></div>':'';
}

function conditions(r){let a=[];if(r.minTemp!=null)a.push('≥ '+r.minTemp+' K');if(r.maxTemp!=null)a.push('≤ '+r.maxTemp+' K');if(r.equipment?.length)a.push(r.equipment.join(', '));if(r.quantized)a.push('Whole batches');if(r.effects?.length)a.push('Additional effects');if(r.sourceReaction)a.push('Source reaction');return a.length?'<div class="conditions">'+esc(a.join(' · '))+'</div>':''}
function mixingWarnings(r,step=null){
 const groups=step?P.batchGroups(step,P.machine.containers[batchVessel])||[step]:null;
 const risks=P.mixingRisks(r,groups);
 if(!risks.length)return '';
 const onPath=risks.filter(x=>x.onPath),last=P.suggestedLast(r,risks)[0];
 const names=ids=>ids.map(id=>esc(name(id))).join(' + ');
 const quantity=id=>{
  if(!groups)return '';
  const amounts=[...new Set(groups.flatMap(g=>g.inputs.filter(x=>x.id===id).map(x=>x.amount)))].sort((a,b)=>a-b);
  return amounts.length?' ('+amounts.map(n=>fmt(n)+' u').join(' or ')+' per batch)':'';
 };
 let instruction='';
 if(last&&onPath.length){
  const other=Object.keys(r.reactants).filter(id=>id!==last);
  instruction='<div class="mixing-instruction"><strong>Add '+esc(name(last))+esc(quantity(last))+' LAST, all at once.</strong> '+(other.length?'Prepare '+names(other)+' first in a clean container, then transfer the entire '+esc(name(last))+' portion at once. ':'')+'Do not add it in separate dispenser clicks or top up finished product. '+(r.minTemp>293.15?'For normal heating, finish combining the ingredients before heating. ':'')+'Use exact recipe ratios and start each batch in a clean container.</div>';
 }else if(onPath.length){
  const before=onPath.some(x=>x.kind==='input'&&x.atTarget&&x.earlier||x.kind==='input'&&x.beforeTarget||x.unavoidable);
  instruction='<div class="mixing-instruction"><strong>'+(before?'Mixing all at once may not prevent these reactions.':'Combine the full recipe ratios before the intended reaction starts.')+'</strong> '+(before?'Check the temperature, required equipment and reaction priority; a different preparation method may be needed.':'Avoid adding more reactant to the finished product. Keep each batch separate until the intended reaction is complete.')+'</div>';
 }
 const range=x=>{const a=[];if(x.minTemp!=null)a.push('at or above '+fmt(x.minTemp)+' K');if(x.maxTemp!=null)a.push('at or below '+fmt(x.maxTemp)+' K');return a.length?' ('+a.join(', ')+')':''};
 const cards=risks.map(x=>{
  const other=x.reaction,output=Object.keys(other.products),input=Object.keys(other.reactants);
  const result=output.length?output.map(id=>link(id)).join(' + '):esc(title(other.id))+' (reaction effect)';
  let why;
  if(!x.onPath)why='Temperature-dependent alternative: can occur '+(other.minTemp!=null?'at or above '+fmt(other.minTemp)+' K':other.maxTemp!=null?'at or below '+fmt(other.maxTemp)+' K':'under different conditions')+'. Stay within the intended reaction conditions.';
  else if(x.kind==='product')why=x.unavoidable?'The needed reagents may remain together even after an exact batch.':'Newly formed '+names(x.postProducts)+' can react with leftover or newly added '+names(x.sharedInputs)+'.';
  else if(x.atTarget&&x.earlier)why='This reaction has priority over the intended reaction when both are eligible.';
  else if(x.beforeTarget)why='This reaction can start before the mixture reaches the intended reaction temperature.';
  else why='These ingredients can react before the full recipe is assembled.';
  const formula=input.map(id=>esc(name(id))).join(' + ')+' &rarr; '+result;
  return '<div class="mixing-risk"><div class="mixing-formula">'+formula+esc(x.onPath?range(other):'')+'</div><div class="muted">'+why+'</div></div>';
 }).join('');
 return '<aside class="mixing-warning"><div class="mixing-warning-title">Mixing caution'+(onPath.length?'':' — temperature')+'</div>'+instruction+cards+'<div class="muted mixing-footnote">Potential reactions from the game prototypes; assumes pure inputs and the listed mixing equipment.</div></aside>';
}
function reactionCard(r){
 return '<article class="card"><div class="head"><h3>'+esc(title(r.id))+'</h3></div><div class="recipe"><div><div class="eyebrow">Reactants</div>'+Object.entries(r.reactants).map(([k,v])=>row(k,v.amount,v.catalyst?' · catalyst':'')).join('')+'</div><div class="arrow">→</div><div><div class="eyebrow">Products</div>'+(Object.entries(r.products).map(([k,v])=>row(k,v)).join('')||'<p class="muted">No reagent output</p>')+'</div></div>'+conditions(r)+recipeNotes(r)+mixingWarnings(r)+(r.effects.length?'<details><summary>Reaction effects</summary>'+r.effects.map(effect).join('')+'</details>':'')+'</article>';
}
function itemQuantity(x){
 const units=n=>fmt(n)+(n===1?' unit':' units');
 if(x.unit!=='stack units')return fmt(x.amount)+(x.amount===1?' item':' items');
 if(!Number.isInteger(x.stackSize)||x.stackSize<=0||x.amount<x.stackSize)return units(x.amount);
 const full=Math.floor(x.amount/x.stackSize),rest=x.amount%x.stackSize;
 return fmt(full)+(full===1?' full stack':' full stacks')+(rest?' + '+units(rest)+' ('+fmt(x.amount)+' total)':' ('+units(x.amount)+')');
}
function itemRecipeCard(r){
 const itemRow=x=>'<div class="row"><span class="name">'+esc(x.name)+'</span><span class="amount">'+esc(itemQuantity(x))+'</span></div>';
 const reqRow=(id,n)=>'<div class="row"><span class="name">'+dot(id)+link(id)+'</span><span class="amount">'+(n.max==null?'≥ '+esc(n.min):esc(n.min)+'–'+esc(n.max))+' u</span></div>';
 return '<article class="card"><div class="head"><h3>'+esc(r.output.name)+'</h3><span class="chip">'+esc(r.kind)+(r.time?' · '+fmt(r.time)+' s':'')+'</span></div><div class="recipe"><div><div class="eyebrow">'+(r.construction?'Required reagent':r.requirement?'Required reagent in food':'Reagents')+'</div>'+Object.entries(r.reagents).map(([id,n])=>r.requirement?reqRow(id,n):row(id,n)).join('')+(r.inputs.length?'<div class="eyebrow">Other ingredients</div>'+r.inputs.map(itemRow).join(''):'')+'</div><div class="arrow">→</div><div><div class="eyebrow">'+(r.construction?'Construction graph':'Result')+'</div>'+(r.construction?'<div class="row"><span class="name">'+esc(r.output.name)+'</span></div>':itemRow(r.output))+'</div></div>'+((r.conditions||[]).length?'<div class="muted">'+r.conditions.map(esc).join('<br>')+'</div>':'')+(r.secret?'<p class="muted">Secret recipe</p>':'')+'<details><summary>Game source</summary><div class="source-line">'+esc(r.source)+' · '+esc(r.id)+'</div></details></article>';
}
function hero(r){
 return '<div class="eyebrow">'+esc(r.group)+' / '+esc(r.id)+(isRmc?' / '+gameSource(r.source,'Prototype'):'')+'</div><div class="hero"><div class="swatch" style="background:'+color(r.id)+'"></div><div><h1>'+esc(r.name)+'</h1><p>'+esc(r.description||'No localized description available.')+'</p></div></div><div class="meta">'+(r.physical?'<span class="chip">'+esc(r.physical)+'</span>':'')+'<span class="chip">'+esc(color(r.id))+'</span>'+(D.dispenser.includes(r.id)?'<span class="chip">Chem dispenser</span>':'')+(mode==='catalog'?('<a data-atlas-nav href="'+esc(plannerHref(r.id,amount,recipe,useDispenser))+'" class="primary spacer" id="openPlanner">'+(P.routes(r.id).length?'Plan synthesis →':'Open planner →')+'</a>'):'<a data-atlas-nav href="'+esc(catalogHref(r.id,tab))+'" class="spacer" id="openCatalog">View reagent</a>')+'</div>';
}
function locationsFor(s){
 const routes=D.locations?.[s.entity]||[];
 if(!routes.length)return '<div class="where"><span class="location-label">Where to find</span><div class="muted">No acquisition location verified. Only the item prototype is known.</div></div>';
 const display=l=>'<div class="location"><div class="location-title"><span class="location-kind">'+esc(l.kind)+'</span> <strong>'+esc(l.name)+'</strong></div><div class="muted">'+esc(l.detail)+(l.provides?' · provides '+esc(l.provides):'')+(l.via?' · via '+esc(l.via):'')+'</div>'+(l.maps?.length?'<details class="location-map"><summary>Map references ('+l.maps.length+')</summary><div class="muted">'+l.maps.map(esc).join(', ')+'</div></details>':'')+'<details class="location-map"><summary>Evidence</summary><div class="source-line">'+esc(l.source)+'</div></details></div>';
 return '<div class="where"><span class="location-label">Where to find</span>'+routes.slice(0,3).map(display).join('')+(routes.length>3?'<details class="location-more"><summary>More acquisition routes ('+(routes.length-3)+')</summary>'+routes.slice(3).map(display).join('')+'</details>':'')+'</div>';
}
function sourceGroup(x){if(x.method.includes('Draw')||x.method.includes('Pour')&&!x.method.startsWith('Grow'))return 'Containers';if(x.method.startsWith('Bloodstream'))return 'Creature bloodstreams';if(x.method==='Grind')return 'Grinding';if(x.method==='Juice')return 'Juicing';if(x.method.startsWith('Grow'))return 'Hydroponics';return x.method;}
function catalog(r){
 const recipes=P.byProduct[r.id]||[],usage=D.reactions.filter(x=>Object.hasOwn(x.reactants,r.id)),sources=D.sources[r.id]||[],itemUsage=(D.itemRecipes||[]).filter(x=>Object.hasOwn(x.reagents,r.id)),usageCount=usage.length+itemUsage.length;
 const sourceReactions=recipes.filter(x=>x.sourceReaction||x.equipment.length);
 const tabs=[['overview','Metabolism & effects'],['recipes','Recipes ('+recipes.length+')'],['uses','Usages ('+usageCount+')'],['sources','Sources ('+(sources.length+sourceReactions.length+(D.dispenser.includes(r.id)?1:0)+(r.id==='Water'?1:0))+')']].filter(([key])=>key==='recipes'?recipes.length>0:key==='uses'?usageCount>0:true);
 let body='';
 if(tab==='overview'){
  const entries=Object.entries(r.metabolism);
  body='<section class="section"><h2>Metabolism</h2>'+(r.worksOnTheDead?'<div class="metabolism-note">Works on dead patients</div>':'')+(entries.length?'<div class="cards">'+entries.map(([g,m])=>'<article class="card"><div class="head"><h3>'+esc(title(g))+'</h3><span class="chip">'+fmt(m.rate)+' u/cycle</span></div>'+(isRmc?rmcMetabolism(r,m):doseSummary(r,m)+'<div class="muted cycle-note">Normal cycle: 1 second. Actual rate can vary by patient.</div>'+m.effects.map(e=>effect(e,{rate:m.rate})).join(''))+(Object.keys(m.metabolites).length?'<h3>Metabolites</h3>'+Object.entries(m.metabolites).map(([k,v])=>row(k,v)).join(''):'')+'</article>').join('')+'</div>':'<div class="empty">No metabolism defined in reagent prototype.</div>')+'</section>';
  if(r.plants.length)body+='<section class="section"><h2>Plant metabolism</h2><div class="card">'+r.plants.map(effect).join('')+'</div></section>';
  if(r.reactive||r.tiles.length)body+='<section class="section"><h2>Contact & tile effects</h2><div class="card">'+(r.reactive?'<pre>'+esc(r.reactive)+'</pre>':'')+r.tiles.map(effect).join('')+'</div></section>';
 }else if(tab==='recipes')body='<section><h2>Production reactions</h2>'+(recipes.length?'<div class="cards">'+recipes.map(reactionCard).join('')+'</div>':'<div class="empty">No chemical reaction produces this reagent.</div>')+'</section>';
 else if(tab==='uses')body=(itemUsage.length?'<section class="section"><h2>Item recipes &amp; requirements ('+itemUsage.length+')</h2><div class="cards">'+itemUsage.map(itemRecipeCard).join('')+'</div></section>':'')+(usage.length?'<section class="section"><h2>Chemical reactions ('+usage.length+')</h2><div class="cards">'+usage.map(reactionCard).join('')+'</div></section>':'')+(!usageCount?'<div class="empty">No recipe or reaction uses this reagent.</div>':'');
 else {
  const options=P.sourceOptions(r.id);
  const categories=[...new Set(sources.map(sourceGroup))];
  const cards=categories.map(method=>'<section class="section"><h2>'+esc(method)+'</h2><div class="card source-card">'+sources.filter(x=>sourceGroup(x)===method).map(x=>{
   const i=options.indexOf(x);
   const detail=x.method==='Gas condenser'?x.ratio+' u per mole':x.plant?fmt(x.min)+'–'+fmt(x.max)+' u depending on potency · '+fmt(x.amount)+' u at default potency '+x.potency:x.method.startsWith('Bloodstream')?(x.variableVolume?'Variable volume':fmt(x.amount)+' u reference volume'):fmt(x.amount)+' u'+(x.perUnit?' per stack unit':' per item');
   return '<div class="source-row"><div><strong>'+esc(x.name)+'</strong><div class="muted">'+esc(detail)+' · '+esc(x.method)+'</div>'+locationsFor(x)+(x.mixture&&Object.keys(x.mixture).length>1?'<details><summary>Full mixture</summary>'+Object.entries(x.mixture).map(([k,v])=>row(k,v)).join('')+'</details>':'')+'<details><summary>Prototype</summary><div class="source-line">'+esc(x.entity)+' · '+esc(x.source||'')+'</div></details></div>'+(i>=0?navLink(plannerHref(r.id,amount,'source:'+i,useDispenser),'class="small-btn" data-source-route="source:'+i+'"','Plan'):'')+'</div>';
  }).join('')+'</div></section>').join('');
  let supply=(D.dispenser.includes(r.id)||r.id==='Water')?'<section class="section"><h2>Direct supply</h2><div class="card source-row"><strong>'+ (r.id==='Water'?'Water supply':'Chemical dispenser')+'</strong><a data-atlas-nav href="'+esc(plannerHref(r.id,amount,'dispenser',useDispenser))+'" class="small-btn" data-source-route="dispenser">Plan</a></div></section>':'';
  let reacts=sourceReactions.length?'<section class="section"><h2>Breakdown & machine routes</h2><div class="cards">'+sourceReactions.map(x=>reactionCard(x)+navLink(plannerHref(r.id,amount,x.id,useDispenser),'class="small-btn source-plan-btn" data-source-route="'+esc(x.id)+'"','Plan this reaction')).map(x=>'<div class="reaction-source">'+x+'</div>').join('')+'</div></section>':'';
  body=supply+cards+reacts+(!supply&&!cards&&!reacts?'<div class="empty">No modeled direct acquisition route. Check production reactions for more possibilities.</div>':'')+'<p class="muted">Acquisition routes are derived from game definitions and mapped prototype references. Stock, random drops, access and map availability vary by round. Map references do not identify an exact room. Grown produce may differ from the spawned item. Mixed outputs may need separation.</p>';
 }
 return hero(r)+'<div class="tabs">'+tabs.map(([k,v])=>navLink(catalogHref(r.id,k),'class="'+(k===tab?'active':'')+'" data-tab="'+k+'"',esc(v))).join('')+'</div>'+body+'<div class="source-line">Prototype: '+esc(r.source)+' · '+esc(r.id)+'</div>';
}
const LABEL_LIMIT=isRmc?D.lab.labelLimit:50,LABEL_KEY=storageKey('reagent-atlas.labels.v1'),LABEL_CUSTOM_KEY=storageKey('reagent-atlas.custom-labels.v1');
const LABEL_DEFAULT={dose:5,nameStyle:'short',damage:true,healing:true,od:true,notes:true,prefix:false,casing:'proper',separator:' | '};
let labelPrefs={...LABEL_DEFAULT},labelQuery='',customLabels=Object.create(null),customLabelStorageOK=true;
try{const stored=JSON.parse(window.localStorage.getItem(LABEL_KEY)||'null');if(stored)for(const k of Object.keys(LABEL_DEFAULT))if(typeof stored[k]===typeof LABEL_DEFAULT[k])labelPrefs[k]=stored[k]}catch(e){}
try{
 const stored=JSON.parse(window.localStorage.getItem(LABEL_CUSTOM_KEY)||'null');
 if(stored&&typeof stored==='object'&&!Array.isArray(stored))for(const [id,value] of Object.entries(stored))if(Object.hasOwn(R,id)&&typeof value==='string')customLabels[id]=value;
}catch(e){}
function isCustomLabel(id){return Object.hasOwn(customLabels,id)}
function persistCustomLabels(){
 try{window.localStorage.setItem(LABEL_CUSTOM_KEY,JSON.stringify(customLabels));customLabelStorageOK=true}catch(e){customLabelStorageOK=false}
}
function effectiveLabel(r){
 return isCustomLabel(r.id)?{value:customLabels[r.id],compact:false,custom:true}:labelBuild(r);
}
function customLabelDescription(id){
 return isCustomLabel(id)?(customLabelStorageOK?'Custom label - saved locally':'Custom label - not saved to browser'):'Auto-generated';
}
const labelAbbr={Brute:'Brt',Burn:'Brn',Toxin:'Txn',Airloss:'Air',Poison:'Psn',Radiation:'Rad',Asphyxiation:'Asph',Bloodloss:'Bld',Blunt:'Blunt',Piercing:'Pierce',Slash:'Slash',Heat:'Heat',Cold:'Cold',Shock:'Shock',Caustic:'Caustic',Cellular:'Cell'};
const labelNames={Bicaridine:'Bica',Dylovene:'Dylo',Puncturase:'Punc',Bruizine:'Bruiz',Lacerinol:'Lace',Aloxadone:'Alox',Cryoxadone:'Cryo',Doxarubixadone:'Doxa',Dermaline:'Derma',DexalinPlus:'Dex+',Epinephrine:'Epi',TranexamicAcid:'TXA',Tricordrazine:'Tric',Omnizine:'Omni',Pyrazine:'Pyra',Kelotane:'Kelo',Arithrazine:'Arith',Hyronalin:'Hyro',Inaprovaline:'Inap',Leporazine:'Lepo',Cryptobiolin:'Crypto',ApotheosoticEnzymes:'ApothE',ApotheosoticExtract:'ApothX',PolypyryliumOligomers:'Poly',AmbuzolPlus:'Ambu+',PotassiumIodide:'KI',Hypersomnolene:'Hypersom',Diphenylmethylamine:'DPM'};
const labelNum=n=>String(Math.round(n*100)/100);
function labelCondition(c,r){
 const f=c.fields||{};
 if(c.type==='TemperatureCondition'&&!f.inverted){if(typeof f.max==='number'&&f.min==null)return '<='+labelNum(f.max-273.15)+'C';if(typeof f.min==='number'&&f.max==null)return '>='+labelNum(f.min-273.15)+'C'}
 if(c.type==='MobStateCondition'&&!f.inverted)return ({Critical:'CRIT',Alive:'ALIVE',Dead:'DEAD'})[f.mobstate]||'COND';
 if(c.type==='ReagentCondition'&&f.reagent===r.id&&!f.inverted){if(f.min!=null&&f.max==null)return '>= '+f.min+'u';if(f.max!=null&&f.min==null)return '<='+f.max+'u'}
 return 'COND';
}
function labelStats(r,dose){
 if(isRmc&&Object.keys(r.metabolism).length){
  const {effects,rate}=Object.values(r.metabolism)[0];
  return {heals:[],harm:[],notes:r.criticalOverdose?['Crit OD '+r.criticalOverdose]:[],
   purposes:effects.map(e=>{
    const model=rmcProperty(e,effects,r.id);
    return model?.base.find(x=>x.n<0)?.type.toLowerCase()||model?.heading||title(e.type);
   }),od:r.overdose??null,rate};
 }
 const m=r.metabolism?.Bloodstream||r.metabolism?.Digestion,heals=[],harm=[],notes=[],purposes=[];
 if(!m)return {heals,harm,notes,purposes,od:null,rate:0};
 const rate=m.rate,add=(arr,v)=>{if(!arr.includes(v))arr.push(v)};
 let variable=false;
 if(!r.metabolism?.Bloodstream)add(notes,'ORAL');
 for(const e of m.effects){
  const f=e.fields||{},cs=e.conditions||[],thresholds=cs.filter(c=>c.type==='ReagentCondition'&&c.fields?.reagent===r.id&&!c.fields.inverted&&typeof c.fields.min==='number'&&c.fields.min>0).map(c=>c.fields.min);
  if(isDamageEffect(e)){
   const entries=damageEntries(e);
   if(entries.some(([,n])=>n>0)){
    if(thresholds.length)harm.push(...thresholds);
    else if(cs.length===0)for(const [k,n] of entries)if(n>0)add(notes,'+'+(labelAbbr[k]||k));
   }
   for(const [k,n] of entries)if(n<0){
    add(purposes,labelAbbr[k]||k);
    const conditions=cs.map(c=>labelCondition(c,r));
    for(const c of conditions)add(notes,c);
    if(f.probability!=null&&f.probability<1){add(notes,'CHANCE');variable=true}
    if(f.minScale!=null||!(rate>0))variable=true;
    const group=e.type!=='HealthChange',key=k+(group?' group':'');
    if(heals.some(h=>h.key===key))variable=true;
    if(cs.some(c=>c.type==='ReagentCondition'&&c.fields?.reagent===r.id&&(c.fields.min>0||c.fields.max<dose)))variable=true;
    heals.push({key,type:k,abbr:labelAbbr[k]||k,group,value:rate>0?-n*dose/rate:null});
   }
  }
  if(e.type==='ModifyBleed'&&f.amount<0)add(purposes,'Bleed');
  if(e.type==='ModifyBloodLevel'&&f.amount>0)add(purposes,'Blood');
  if(e.type==='CleanBloodstream')add(purposes,'Cleanse');
  if(e.type==='Vomit'&&!m.effects.some(x=>isDamageEffect(x)&&damageEntries(x).some(([,n])=>n<0))&&!harm.length){add(purposes,'Vomit');if(thresholds.length)add(notes,'>= '+Math.min(...thresholds)+'u')}
  if(e.type==='CureZombieInfection'){add(purposes,f.innoculate?'Zed vaccine':'Zed cure');if(thresholds.length)add(notes,'>= '+Math.min(...thresholds)+'u')}
  if(e.type==='ReduceRotting'){add(purposes,'Anti-rot');for(const c of cs)add(notes,labelCondition(c,r))}
  if(e.type==='EyeDamage')add(purposes,'Eyes');
  if(e.type==='MakeSentient')add(purposes,'Sentience');
  if(e.type==='DnaImprint')add(purposes,'Imprint');
  if(e.type==='ResetNarcolepsy')add(purposes,'Wake');
  if(e.type==='ModifyStatusEffect'){
   const purpose=({StatusEffectPressureImmunity:'Pressure',StatusEffectRadiationProtection:'Rad protect',StatusEffectFastMetabolism:'Fast metab',StatusEffectAnticoagulant:'Anticoag',StatusEffectScrambled:'Confusion'})[f.effectProto];
   if(purpose){add(purposes,purpose);for(const c of cs)add(notes,c.fields?.whitelist?.components?.includes('Sleeping')?'ASLEEP':labelCondition(c,r))}
   if(f.effectProto==='StatusEffectDrunk'&&f.type==='Remove')add(purposes,'Sober');
  }
  if(e.type==='Satiate'&&f.factor<0&&!thresholds.length&&r.id==='Lipozine')add(purposes,'Hunger');
  if(e.type==='ModifyKnockdown'&&f.type==='Remove'&&!heals.length)add(purposes,'Anti-stun');
  if(thresholds.length){
   const n=Math.min(...thresholds);
   if(e.type==='Satiate'&&f.factor<0)add(notes,(f.satiationType==='Thirst'?'Thirst':'Hunger')+n);
   if(e.type==='Ignite')add(notes,'Ignite'+n);
   if(e.type==='ModifyBleed'&&f.amount>0)add(notes,'Bleed'+n);
  }
  if(e.type==='AdjustTemperature'&&!heals.length&&r.id==='Leporazine')add(purposes,'Temp');
  if(e.type==='AdjustReagent'&&f.reagent===r.id&&f.amount!==0)variable=true;
 }
 if(D.reactions.some(x=>x.products?.Razorium&&Object.hasOwn(x.reactants,r.id)))add(notes,'NO MIX');
 if(r.worksOnTheDead)add(notes,'DEAD OK');
 if(!purposes.length&&m.effects.some(e=>e.type==='ModifyStatusEffect'&&e.fields?.effectProto==='StatusEffectDrowsiness'))add(purposes,'Drowsy');
 const od=harm.length?Math.min(...harm):null;
 // Distinguish dose-triggered non-damage side effects from damage OD.
 for(const e of m.effects)if(['Drunk','Vomit','Jitter'].includes(e.type)){
  const min=(e.conditions||[]).find(c=>c.type==='ReagentCondition'&&c.fields?.reagent===r.id&&!c.fields.inverted&&c.fields.min>0)?.fields.min;
  if(min!=null&&od!=null&&min<od)add(notes,({Drunk:'Drunk',Vomit:'Vomit',Jitter:'Jitter'})[e.type]+min);
 }
 return {heals,harm,notes,purposes,od,rate,variable};
}
function labelBuild(r,p=labelPrefs){
 const dose=Number(p.dose)>0?Number(p.dose):5,s=labelStats(r,dose);
 const full=r.name.replace(/\b\w/g,c=>c.toUpperCase()),short=labelNames[r.id]||full.split(' ').map((w,i)=>i===0?w.slice(0,8):w[0]).join('');
 const nm=p.nameStyle==='none'?'':p.nameStyle==='full'?full:short;
 const purpose=s.purposes.join('/');
 let healing='';
 if(s.heals.length&&!s.variable){
  const groups=new Map();
  for(const h of s.heals){const k=h.value+'|'+h.group;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(h)}
  healing=labelNum(dose)+'u='+[...groups.values()].map(h=>labelNum(h[0].value)+h.map(x=>x.abbr).join('/')+(h[0].group?(h.length>1?' tot ea':' tot'):(h.length>1?' ea':''))).join('+');
 }else if(s.heals.length)healing='Var heal';
 const prefix=p.prefix?(s.purposes.length>1?';':({Brt:':',Blunt:':',Pierce:':',Slash:':',Brn:'.',Heat:'.',Cold:'.',Shock:'.',Caustic:'.',Psn:'`',Txn:'`',Rad:'`',Asph:',',Air:',',Bld:',',Blood:',',Bleed:','})[s.purposes[0]]||'~'):'';
 const od=p.od?(s.od==null?'OD?':'OD'+labelNum(s.od)):'';
 const notes=p.notes?s.notes.join('; '):'';
 const type=p.damage?purpose:'';
 const heal=p.healing?healing:'';
 const separator=[' | ','|',' / ',' - ',' '].includes(p.separator)?p.separator:' | ';
 const make=(t,sep)=>[prefix+nm,t,heal,od,notes].filter(Boolean).join(sep);
 let value=make(type,separator),compact=false;
 // Do not silently cut meaningful fields. Only remove the redundant type if the
 // same damage types already appear in the healing field; then compact spaces.
 if(value.length>LABEL_LIMIT&&type&&heal&&s.purposes.every(t=>heal.includes(t))){value=make('',separator);compact=true}
 if(value.length>LABEL_LIMIT&&separator===' | '){value=make(compact?'':type,'|');compact=true}
 if(p.casing==='upper')value=value.toUpperCase();if(p.casing==='lower')value=value.toLowerCase();
 return {value,compact,stats:s};
}
function labelOptions(){
 const checks=[['damage','Damage / purpose'],['healing','Healing per dose'],['od','Overdose threshold'],['notes','Conditions & warnings'],['prefix','Sorting prefix']];
 const select=(k,label,opts)=>'<label class="control"><span>'+label+'</span><select data-label-option="'+k+'">'+opts.map(([v,t])=>'<option value="'+esc(v)+'" '+(labelPrefs[k]===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
 return '<div class="label-options"><label class="control"><span>Reference dose (u)</span><input type="number" min="0.1" max="1000" step="0.1" data-label-option="dose" value="'+esc(labelPrefs.dose)+'"></label>'+select('nameStyle','Reagent name',[['short','Short'],['full','Full'],['none','Hidden']])+select('casing','Capitalization',[['proper','Proper'],['upper','UPPER'],['lower','lower']])+select('separator','Separator',[[' | ',' | '],['|','| (compact)'],[' / ',' / '],[' - ',' - '],[' ','Space']])+'<div class="label-checks">'+checks.map(([k,t])=>'<label><input type="checkbox" data-label-option="'+k+'" '+(labelPrefs[k]?'checked':'')+'> '+t+'</label>').join('')+'<button class="small-btn" id="resetLabels">Reset defaults</button></div></div>';
}
function labelControl(r){
 const l=effectiveLabel(r),id='label-'+r.id,len=l.value.length;
 return '<div class="label-copy"><input aria-label="'+esc(r.name)+' label (editable)" id="'+esc(id)+'" data-label-text="'+esc(r.id)+'" type="text" value="'+esc(l.value)+'" spellcheck="false" autocomplete="off"><button class="primary" data-copy-label="'+esc(r.id)+'" '+(len>LABEL_LIMIT||!len?'disabled':'')+'>Copy label</button></div><div class="label-feedback"><span id="'+esc(id)+'-count" class="'+(len>LABEL_LIMIT?'red':'muted')+'">'+len+'/'+LABEL_LIMIT+(len>LABEL_LIMIT?' - shorten before copying':l.compact?' - compacted to fit':'')+'</span><span id="'+esc(id)+'-status" role="status" class="green"></span></div><div class="label-custom-footer"><span id="'+esc(id)+'-kind" class="'+(l.custom?'green':'muted')+'">'+esc(customLabelDescription(r.id))+'</span><button class="link" id="'+esc(id)+'-reset" data-reset-custom-label="'+esc(r.id)+'" '+(l.custom?'':'hidden')+'>Restore generated label</button></div>';
}
const labelHelp=isRmc?'<p class="muted label-help">RMC14 ChemMaster labels allow '+LABEL_LIMIT+' characters. OD and critical OD are in-body quantities. Effect names describe base properties. Check the reagent for conditions and modifiers.</p>':'<p class="muted label-help">Manual edits are saved per reagent and shared with every planner. Format settings affect only automatically generated labels. Restore a custom label to resume automatic updates.</p><p class="muted label-help">50-character SS14 limit. Values are theoretical metabolism healing for the selected dose; group totals are shared across damage types (tot), ea = each. OD? means no direct damage threshold found, not proof of safety. Other effects may have earlier thresholds. NO MIX flags Razorium-producing combinations. Check metabolism for other effects and conditions.</p>';
function plannerLabel(r){
 const mix=[...new Set(D.reactions.filter(x=>x.products?.Razorium&&Object.hasOwn(x.reactants,r.id)).flatMap(x=>Object.keys(x.reactants).filter(id=>id!==r.id)))];
 const mixNote=mix.length?'<div class="conditions">Razorium risk: do not mix with '+mix.map(id=>esc(name(id))).join(', ')+'.</div>':'';
 return '<div class="card planner-label"><div class="label-title"><h2>Medication label</h2><a data-atlas-nav href="#labels" class="small-btn" id="openLabels">All labels</a></div>'+labelControl(r)+mixNote+'<details><summary>Customize label</summary>'+labelOptions()+labelHelp+'</details></div>';
}
function labelRows(){
 const q=labelQuery.toLowerCase().trim(),list=all.filter(r=>r.group==='Medicine'&&(!q||[r.name,r.id,effectiveLabel(r).value].some(v=>v.toLowerCase().includes(q))));
 return list.length?list.map(r=>'<article class="label-row"><div class="label-med">'+dot(r.id)+'<a data-atlas-nav href="'+esc(catalogHref(r.id))+'" class="link" data-chem="'+esc(r.id)+'">'+esc(r.name)+'</a></div><div>'+labelControl(r)+'</div></article>').join(''):'<div class="empty">No medicines match your search.</div>';
}
// Per-pill quantities from the SS14 Chemist Cheatsheet, Pill Med worksheet.
const pillPresets = [
 ['PSN- / Poison', {Dylovene:10,Water:10}],
 ['PSN / Poison', {Dylovene:5,Diphenhydramine:5,Water:10}],
 ['PSN+ / Poison', {Diphenhydramine:10,Water:10}],
 ['RADS- / Radiation', {Hyronalin:10,Water:10}],
 ['RADS+ / Radiation', {Arithrazine:10,Bicaridine:10}, true],
 ['RAD IMMUNITY', {PotassiumIodide:19,Water:1}],
 ['BRT / Brute', {Bicaridine:14,Saline:6}, true],
 ['BLNT / Blunt', {Bruizine:7,Saline:5,Water:8}, true],
 ['SLSH / Slash', {Lacerinol:7,Saline:5,Water:8}, true],
 ['PRC / Piercing', {Puncturase:7,Saline:5,Water:8}, true],
 ['BLD+ / Bloodloss', {Saline:15,DexalinPlus:5}],
 ['BRN- / Burn', {Dermaline:7,Water:13}],
 ['HEAT+ / Heat', {Pyrazine:6,Water:14}],
 ['SHOCK+ / Shock', {Insuzine:7.5,Water:12.5}],
 ['COLD+ / Cold', {Leporazine:7.5,Water:12.5}],
 ['CAUST / Caustic', {Sigynate:7,Water:13}],
 ['EYE / Eye damage', {Oculine:4,Water:16}],
 ['METH / Stimulant blend', {Desoxyephedrine:10,Dylovene:10}],
 ['DEATH / Heartbreaker Toxin', {HeartbreakerToxin:20}],
 ['DEATH / Phlogiston and Napalm', {Phlogiston:10,Napalm:10}],
 ['DEATH / Bleach', {Bleach:20}],
 ['DEATH / Unstable Mutagen', {UnstableMutagen:20}],
];
const PILL_MAX=isRmc?D.lab.pillMax:20,PILL_CANISTER=isRmc?D.lab.bottleSize:10,PILL_RECIPES_KEY=storageKey('reagent-atlas.pill-recipes.v1');
let pillRecipes=(isRmc?D.pills:pillPresets).map(([name,ingredients,separate],preset)=>[name,{...ingredients},!!separate,{key:name,preset}]);
let pillEditor=null,pillDeletePending=false,pillNotice='';
const pillWhole=n=>Math.round(n*100)/100===n;
const pillTotal=ingredients=>Math.round(Object.values(ingredients).reduce((a,b)=>a+b,0)*100)/100;
function pillIssue(ingredients){
 if(!Object.keys(ingredients).length)return 'Add at least one reagent.';
 if(Object.entries(ingredients).some(([id,n])=>!Object.hasOwn(R,id)||!Number.isFinite(n)||n<=0||!pillWhole(n)))return 'Use valid reagents and positive quantities with at most two decimal places.';
 if(isRmc&&Object.keys(ingredients).some(id=>Object.values(R[id].metabolism).some(m=>m.effects.some(e=>e.type==='Intravenous'))))return 'IV-only reagents cannot be absorbed from pills in RMC14. See the reagent effects.';
 const total=pillTotal(ingredients);
 if(total>PILL_MAX)return 'A pill can hold at most '+PILL_MAX+'u. Remove '+fmt(total-PILL_MAX)+'u to fit.';
 if(!isRmc&&!Number.isInteger(total))return 'The ChemMaster dosage must be a whole number of units.';
 return '';
}
try{
 const stored=JSON.parse(window.localStorage.getItem(PILL_RECIPES_KEY)||'null');
 if(Array.isArray(stored)&&stored.every(p=>Array.isArray(p)&&typeof p[0]==='string'&&p[0].trim()&&p[1]&&typeof p[1]==='object'&&!Array.isArray(p[1])&&typeof p[3]?.key==='string'&&Object.values(p[1]).every(n=>Number.isFinite(n)&&n>0&&pillWhole(n)))&&new Set(stored.map(p=>p[3].key)).size===stored.length)pillRecipes=stored;
}catch(e){}
function persistPillRecipes(){try{window.localStorage.setItem(PILL_RECIPES_KEY,JSON.stringify(pillRecipes));return true}catch(e){return false}}
let pillRecipeIndex = 0;
const PILL_COUNT_KEY=storageKey('reagent-atlas.pill-count.v1');
const validPillCount=n=>Number.isInteger(n)&&n>=1&&n<=10000;
let pillCount=6;
try{
 const stored=Number(window.localStorage.getItem(PILL_COUNT_KEY));
 if(validPillCount(stored))pillCount=stored;
}catch{}
let pillBatchLimit = 6;
const PILL_LABEL_KEY=storageKey('reagent-atlas.pill-labels.v1');
let pillLabels=Object.create(null);
try{
 const stored=JSON.parse(window.localStorage.getItem(PILL_LABEL_KEY)||'null');
 if(stored && typeof stored==='object' && !Array.isArray(stored))for(const [key,value] of Object.entries(stored))if(typeof value==='string')pillLabels[key]=value;
}catch(e){}
function pillLabelKey(){return pillRecipes[pillRecipeIndex][3].key}
// Effect labels from the Pill Med worksheet; these are reference estimates, not a runtime simulation.
const pillEffectLabels=[
 'PSN- | Heals 20 Poison | OD 3',
 'PSN | Heals 40 Poison | OD 5',
 'PSN+ | Heals 60 Poison',
 'RADS- | Heals 20 Radiation | OD 4',
 'RADS+ | Heals 60 Radiation | OD 2 | DONT MIX',
 'RAD IMMUNITY | 38 seconds | OD 2',
 'BRT | Heals 18.6 Brute | OD 2 | DONT MIX',
 'BLNT | Heals 42 Blunt | OD 3 | DONT MIX',
 'SLSH | Heals 42 Slash | OD 4 | DONT MIX',
 'PRC | Heals 42 Pierce | OD 4 | DONT MIX',
 'BLD+ | Heals 30 Bloodloss, 50% Blood | OD 6',
 'BRN- | Heals 21 Burn | OD 2',
 'HEAT+ | Heals 60 Heat | OD 3',
 'SHOCK+ | Heals 60 Shock | OD 2',
 'COLD+ | Heals 60 Cold',
 'CAUST | Heals 42 Caustic | OD 4',
 'EYE | Heals Eye Damage',
 'METH | Makes you go fast! | OD 3',
 'DEATH | Kills you | OD 1',
 'DEATH | Immolates you | OD 1',
 'DEATH | Cleans your insides | OD 1',
 'DEATH | Gives you Cancer | OD 1',
];
function pillMixRisks(ingredients){
 return D.reactions.filter(r=>Object.keys(r.reactants).length>1&&Object.keys(r.reactants).every(id=>Object.hasOwn(ingredients,id)));
}
function suggestPillLabel(ingredients){
 const heals=new Map(),purposes=new Set();let conditional=false,od=Infinity;
 for(const [id,dose] of Object.entries(ingredients)){
  if(!R[id]||id==='Water'||!(dose>0))continue;
  const stats=labelStats(R[id],dose);
  if(stats.od!=null)od=Math.min(od,Math.ceil(stats.od/dose));
  if(stats.variable||stats.heals.length&&stats.notes.some(n=>['COND','CHANCE','CRIT','ALIVE','DEAD','ASLEEP'].includes(n)||n.startsWith('>=')||n.startsWith('<=')))conditional=true;
  else for(const h of stats.heals){if(h.value!=null){const key=h.abbr+(h.group?' tot':'');heals.set(key,(heals.get(key)||0)+h.value)}}
  for(const p of stats.purposes)if(!heals.has(p)&&!heals.has(p+' tot'))purposes.add(p);
 }
 const items=[...heals].map(([k,n])=>labelNum(n)+k);
 const details=[...purposes].filter(p=>!heals.has(p)&&!heals.has(p+' tot'));
 const risk=pillMixRisks(ingredients).some(r=>Object.hasOwn(r.products,'Razorium'));
 const suffix=[...(conditional?['Var heal']:[]),...(Number.isFinite(od)?['OD '+od+'+']:[]),...(risk?['DONT MIX']:[])];
 const main=items.length?['Heals '+items.join('+')]:[];
 const full=[...main,...details,...suffix].join(' | ');
 if(full.length<=LABEL_LIMIT&&full)return full;
 if(!full)return 'No modeled effects';
 const compact=[...(items.length?['Heals '+items.join('+')]:[]),...details,...suffix].join('|');
 if(compact.length<=LABEL_LIMIT&&compact)return compact;
 // Keep effects and critical warnings visible; do not truncate numeric values.
 const types=[...heals.keys(),...details];
 const fallback=[types.join('/'),...suffix].filter(Boolean).join('|');
 if(fallback.length<=LABEL_LIMIT&&fallback)return fallback;
 return ['Mixed effects',...suffix].join('|');
}
function defaultPillLabel(index=pillRecipeIndex){
 const [,ingredients,,meta]=pillRecipes[index];
 return !isRmc&&Number.isInteger(meta.preset)&&pillEffectLabels[meta.preset]?pillEffectLabels[meta.preset]:suggestPillLabel(ingredients);
}
function effectivePillLabel(){return Object.hasOwn(pillLabels,pillLabelKey())?pillLabels[pillLabelKey()]:defaultPillLabel()}
function pillLabelControl(){
 const value=effectivePillLabel(),len=value.length;
 return '<div class="card planner-label"><div class="label-title"><h2>Pill label</h2></div><div class="label-copy"><input id="pillLabel" aria-label="Pill label (editable)" type="text" value="'+esc(value)+'" spellcheck="false" autocomplete="off"><button class="primary" id="copyPillLabel" '+(!len||len>LABEL_LIMIT?'disabled':'')+'>Copy label</button></div><div class="label-feedback"><span id="pillLabel-count" class="'+(len>LABEL_LIMIT?'red':'muted')+'">'+len+'/'+LABEL_LIMIT+(len>LABEL_LIMIT?' - shorten before copying':'')+'</span><span id="pillLabel-status" role="status" class="green"></span></div><div class="label-custom-footer"><span class="muted">'+(Number.isInteger(pillRecipes[pillRecipeIndex][3].preset)?'Spreadsheet estimates per pill; OD is the sheet&#39;s pill count.':'Suggested from current game effects per pill; OD counts assume simultaneous doses. Healing is theoretical.')+' Check reagent data for interactions.</span><button class="link" id="resetPillLabel" '+(Object.hasOwn(pillLabels,pillLabelKey())?'':'hidden')+'>Restore generated label</button></div><p id="pillSuggestedLabel" class="muted" '+(Object.hasOwn(pillLabels,pillLabelKey())?'':'hidden')+'>Suggested: '+esc(defaultPillLabel())+'</p></div>';
}
function savePillLabels(){try{window.localStorage.setItem(PILL_LABEL_KEY,JSON.stringify(pillLabels));return true}catch(e){return false}}
function updatePillLabel(){
 const input=$('pillLabel'),len=input.value.length,count=$('pillLabel-count');
 count.textContent=len+'/'+LABEL_LIMIT+(len>LABEL_LIMIT?' - shorten before copying':'');
 count.classList.toggle('red',len>LABEL_LIMIT);count.classList.toggle('muted',len<=LABEL_LIMIT);
 $('copyPillLabel').disabled=!len||len>LABEL_LIMIT;
 $('resetPillLabel').hidden=!Object.hasOwn(pillLabels,pillLabelKey());
 $('pillSuggestedLabel').hidden=!Object.hasOwn(pillLabels,pillLabelKey());
 $('pillLabel-status').textContent='';
}
function restorePillLabel(){
 delete pillLabels[pillLabelKey()];const saved=savePillLabels();
 $('pillLabel').value=defaultPillLabel();updatePillLabel();
 if(!saved)$('pillLabel-status').textContent='Could not save reset to browser';
}

function pillBatchCapacity(ingredients,buffer=false){const dosage=pillTotal(ingredients);return buffer?PILL_CANISTER:dosage>0?Math.min(PILL_CANISTER,Math.floor(P.machine.containers.LargeBeaker/dosage)):0}
function pillMixMultiple(ingredients){
 const gcd=(a,b)=>b?gcd(b,a%b):a;
 return Object.values(ingredients).reduce((m,n)=>{const d=100/gcd(Math.round(n*100),100);return m*d/gcd(m,d)},1);
}
function pillResults(){
 const [,ingredients,separate]=pillRecipes[pillRecipeIndex];
 const issue=pillIssue(ingredients);if(issue)return '<h2>Batch plan</h2><p class="conditions">'+esc(issue)+'</p>';
 const dosage=pillTotal(ingredients),buffer=separate||pillBatchLimit===10,limit=pillBatchCapacity(ingredients,buffer),multiple=pillMixMultiple(ingredients);
 const risks=pillMixRisks(ingredients);
 const warning=risks.length?'<p class="conditions">Potential competing reaction: '+risks.slice(0,5).map(r=>esc(title(r.id))).join(', ')+'. Check reaction conditions; storing separately does not prevent reactions after ingestion.</p>':'';
 const header='<h2>Batch plan</h2><p><strong>'+pillCount+' pills at '+fmt(dosage)+'u each</strong> &middot; '+fmt(pillCount*dosage)+'u dispensed</p>';
 const amounts=n=>alphabeticalEntries(ingredients).map(([id,quantity])=>esc(name(id))+' <strong>'+fmt(quantity*n)+'u</strong>').join(', ');
 const totals=(prepared=null)=>{
  const n=prepared??pillCount,extra=n-pillCount;
  return '<section id="pillReagentTotals"><h3>'+(prepared===null?'Total in requested pills':'Total reagents to prepare')+' ('+fmt(n*dosage)+'u)</h3>'+alphabeticalEntries(ingredients).map(([id,quantity])=>row(id,Math.round(quantity*n*100)/100)).join('')+(extra>0?'<p class="muted">Includes '+fmt(extra*dosage)+'u extra to keep ingredient transfers in whole units.</p>':'')+'</section>';
 };
 if(isRmc){
  const capacity=Math.min(PILL_CANISTER,Math.floor(D.lab.buffer/dosage));
  const full=Math.floor(pillCount/capacity),rest=pillCount%capacity;
  const batches=[[full,capacity],[1,rest]].filter(([copies,n])=>copies&&n)
   .map(([copies,n])=>'<li>'+copies+' x '+n+' pills. Load per batch: '+amounts(n)+'.</li>').join('');
  const doses=alphabeticalEntries(ingredients).map(([id,n])=>rmcDose(R[id],n)?'<p>'+link(id)+' / '+esc(rmcDose(R[id],n))+'</p>':'').join('');
  return header+'<p>Use one empty '+PILL_CANISTER+'-slot bottle per batch. The '+gameSource('Content.Shared/_RMC14/Chemistry/ChemMaster/SharedRMCChemMasterSystem.cs','RMC ChemMaster')+' divides the entire '+D.lab.buffer+'u buffer equally. Clear leftovers first.</p><ul>'+batches+'</ul>'+warning+
    (doses?'<h3>Per pill</h3>'+doses+'<p class="muted">Pill counts assume simultaneous full doses with no prior stock or clearance. Absorption, boosts and interactions can change outcomes.</p>':'')+totals();
 }
 const note=separate?'<p><strong>Keep ingredients separate.</strong> Transfer ingredients individually into the ChemMaster buffer and print from there.</p>':'';
 const footer='<p class="muted">Use an empty pill canister for each batch. Set ChemMaster dosage to '+fmt(dosage)+'u and enter the count shown above.</p>';
 if(multiple>limit){
  if(!buffer)return header+'<p class="conditions">A whole-unit preparation requires at least '+multiple+' pills\' worth of ingredients. Select the ChemMaster buffer or change the recipe.</p>'+warning+totals();
  const prepared=Math.ceil(pillCount/multiple)*multiple,full=Math.floor(pillCount/limit),rest=pillCount%limit;
  return header+'<p>Prepare '+amounts(prepared)+'. Print '+[full?full+' × '+limit+' pills':'',rest?rest+' pills':''].filter(Boolean).join(' and ')+'.'+(prepared>pillCount?' Save the remaining '+fmt((prepared-pillCount)*dosage)+'u.':'')+'</p>'+note+warning+footer+totals(prepared);
 }
 const batch=Math.floor(limit/multiple)*multiple;
 const groups=[[Math.floor(pillCount/batch),batch],[1,pillCount%batch]];
 const list=groups.filter(([copies,count])=>copies&&count).map(([copies,count])=>{
  const prepared=Math.ceil(count/multiple)*multiple;
  return '<li><strong>'+copies+' × '+count+' pills</strong>. Prepare '+amounts(prepared)+'.'+(prepared>count?' Print only '+count+' pills and save the remaining '+fmt((prepared-count)*dosage)+'u. The extra portion keeps transfers in whole units.':'')+'</li>';
 }).join('');
 const preparedTotal=groups.reduce((sum,[copies,count])=>sum+copies*Math.ceil(count/multiple)*multiple,0);
 return header+'<ul>'+list+'</ul>'+note+warning+footer+totals(preparedTotal);
}
function pillReagentMatches(){
 const q=(pillEditor.search||'').trim().toLowerCase();
 return all.filter(r=>!Object.hasOwn(pillEditor.ingredients,r.id)&&(!q||(r.name+' '+r.id).toLowerCase().includes(q)));
}
function pillReagentOptions(matches){
 return matches.map((r,i)=>'<option value="'+esc(r.id)+'"'+(i===0?' selected':'')+'>'+esc(displayName(r.id))+'</option>').join('');
}
function renderPillReagentMatches(){
 const matches=pillReagentMatches(),select=$('pillIngredientSelect');
 select.innerHTML=pillReagentOptions(matches);select.value=matches[0]?.id||'';select.disabled=!matches.length;
 $('pillIngredientResults').textContent=matches.length?matches.length+' matching reagents':'No matching reagents.';
 $('pillAddIngredient').disabled=!matches.length;
}
function pillEditorView(){
 const e=pillEditor,total=pillTotal(e.ingredients),issue=pillIssue(e.ingredients),matches=pillReagentMatches();
 const rows=alphabeticalEntries(e.ingredients).map(([id,n])=>'<div class="pill-ingredient"><span>'+dot(id)+esc(displayName(id))+'</span><label class="pill-qty"><input type="number" min="0.01" max="'+PILL_MAX+'" step="0.01" data-pill-amount="'+esc(id)+'" aria-label="'+esc(name(id))+' units per pill" value="'+esc(n)+'"> u</label><button class="small-btn" data-remove-pill-ingredient="'+esc(id)+'">Remove</button></div>').join('');
 return '<div class="card pill-editor"><h2>'+(e.key?'Edit pill recipe':'Create pill recipe')+'</h2><label class="control"><span>Recipe name</span><input id="pillEditorName" maxlength="100" value="'+esc(e.name)+'" placeholder="e.g. Trauma support"></label><div class="pill-ingredients">'+(rows||'<p class="muted">No ingredients yet.</p>')+'</div><div class="pill-picker"><label class="control"><span>Find a reagent</span><input type="search" id="pillReagentSearch" placeholder="Search names, IDs." value="'+esc(e.search||'')+'" autocomplete="off"></label><div id="pillIngredientResults" class="muted" role="status">'+(matches.length?matches.length+' matching reagents':'No matching reagents.')+'</div><div class="pill-add"><select id="pillIngredientSelect" size="5" aria-label="Matching reagents" '+(!matches.length?'disabled':'')+'>'+pillReagentOptions(matches)+'</select><button id="pillAddIngredient" class="small-btn" '+(!matches.length?'disabled':'')+'>Add reagent</button></div></div><label class="pill-separate" '+(isRmc?'style="display:none"':'')+'><input id="pillEditorSeparate" type="checkbox" '+(e.separate?'checked':'')+'> Prepare ingredients separately in the buffer</label><p id="pillEditorTotal" class="'+(total>PILL_MAX?'red':'muted')+'">'+(Number.isFinite(total)?fmt(total):'--')+' / '+PILL_MAX+'u per pill</p><p id="pillEditorIssue" class="conditions" role="status">'+esc(issue)+'</p><p id="pillEditorSuggestion" class="muted">'+(issue?'':('Suggested label: '+esc(suggestPillLabel(e.ingredients))))+'</p><div class="pill-actions"><button id="pillSaveRecipe" class="primary" '+(issue||!e.name.trim()?'disabled':'')+'>Save recipe</button><button id="pillCancelEditor" class="small-btn">Cancel</button></div></div>';
}
function renderPillEditorStatus(){
 const total=pillTotal(pillEditor.ingredients),issue=pillIssue(pillEditor.ingredients);
 $('pillEditorTotal').textContent=(Number.isFinite(total)?fmt(total):'--')+' / '+PILL_MAX+'u per pill';$('pillEditorTotal').classList.toggle('red',total>PILL_MAX);$('pillEditorTotal').classList.toggle('muted',total<=PILL_MAX);
 $('pillEditorIssue').textContent=issue;$('pillEditorSuggestion').textContent=issue?'':'Suggested label: '+suggestPillLabel(pillEditor.ingredients);$('pillSaveRecipe').disabled=!!issue||!pillEditor.name.trim();
}
function pillsView(){
 const heading='<div class="saved-heading"><div><h1>Pill planner</h1><p class="muted">Create, edit and batch custom pill recipes.</p></div><button id="pillNewRecipe" class="primary">New pill</button></div>';
 if(pillEditor)return heading+pillEditorView();
 if(!pillRecipes.length)return heading+'<div class="card empty">No pill recipes. Create a new pill to get started.</div>';
 const [,ingredients,separate]=pillRecipes[pillRecipeIndex],cap=P.machine.containers.LargeBeaker;
 const rows=alphabeticalEntries(ingredients).map(([id,n])=>row(id,n)).join('');
 return heading+(pillNotice?'<p class="conditions" role="status">'+esc(pillNotice)+'</p>':'')+
  '<div class="card"><div class="pill-selector"><label class="control"><span>Recipe</span><select id="pillRecipe">'+pillRecipes.map(([name],index)=>'<option value="'+index+'"'+(index===pillRecipeIndex?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label><div class="pill-actions"><button id="pillEditRecipe" class="small-btn">Edit recipe</button><button id="pillDeleteRecipe" class="small-btn">Delete recipe</button></div></div>'+(pillDeletePending?'<div class="conditions">Delete this pill recipe? <button id="pillConfirmDelete" class="small-btn">Delete</button> <button id="pillCancelDelete" class="small-btn">Cancel</button></div>':'')+
  '<h3>Ingredients per pill ('+fmt(pillTotal(ingredients))+'u)</h3>'+rows+'<div class="pill-selector"><label class="control"><span>Number of pills</span><input id="pillCount" type="number" min="1" max="10000" step="1" value="'+pillCount+'"></label><label class="control" '+(isRmc?'style="display:none"':'')+'><span>Batch source</span><select id="pillSource"'+(separate?' disabled':'')+'><option value="6"'+(!separate&&pillBatchLimit===6?' selected':'')+'>'+cap+'u large beaker ('+pillBatchCapacity(ingredients)+' pills)</option><option value="10"'+(separate||pillBatchLimit===10?' selected':'')+'>ChemMaster buffer (10 pills per canister)</option></select></label></div></div>'+pillLabelControl()+'<div id="pillResults" class="card" aria-live="polite">'+pillResults()+'</div>';
}
function handlePillClick(b){
 if(mode!=='pills')return false;
 if(b.id==='pillNewRecipe'){pillEditor={key:null,name:'',ingredients:{},separate:false};pillDeletePending=false;render();return true}
 if(b.id==='pillEditRecipe'){const [name,ingredients,separate,meta]=pillRecipes[pillRecipeIndex];pillEditor={key:meta.key,name,ingredients:{...ingredients},separate};pillDeletePending=false;render();return true}
 if(b.id==='pillCancelEditor'){pillEditor=null;render();return true}
 if(b.id==='pillAddIngredient'&&pillEditor){const id=$('pillIngredientSelect').value;if(Object.hasOwn(R,id)&&!Object.hasOwn(pillEditor.ingredients,id)){pillEditor.ingredients[id]=1;pillEditor.search='';render();$('pillReagentSearch')?.focus?.()}return true}
 if(b.dataset.removePillIngredient&&pillEditor){delete pillEditor.ingredients[b.dataset.removePillIngredient];render();return true}
 if(b.id==='pillSaveRecipe'&&pillEditor){
  const e=pillEditor;const issue=pillIssue(e.ingredients);if(issue||!e.name.trim()){renderPillEditorStatus();return true}
  const index=pillRecipes.findIndex(p=>p[3].key===e.key),old=pillRecipes[index];
  const unchanged=old&&old[0]===e.name.trim()&&JSON.stringify(alphabeticalEntries(old[1]))===JSON.stringify(alphabeticalEntries(e.ingredients))&&old[2]===e.separate;
  const meta=unchanged?old[3]:{key:e.key||'custom:'+uniqueId(),preset:null};
  const recipe=[e.name.trim(),{...e.ingredients},e.separate,meta];
  if(index<0){pillRecipes.push(recipe);pillRecipeIndex=pillRecipes.length-1}else{pillRecipes[index]=recipe;pillRecipeIndex=index}
  pillNotice=persistPillRecipes()?'Recipe saved.':'Could not save recipes to browser; changes are in memory.';pillEditor=null;render();return true;
 }
 if(b.id==='pillDeleteRecipe'){pillDeletePending=true;render();return true}
 if(b.id==='pillCancelDelete'){pillDeletePending=false;render();return true}
 if(b.id==='pillConfirmDelete'&&pillDeletePending){delete pillLabels[pillLabelKey()];savePillLabels();pillRecipes.splice(pillRecipeIndex,1);pillRecipeIndex=Math.max(0,Math.min(pillRecipeIndex,pillRecipes.length-1));pillDeletePending=false;pillNotice=persistPillRecipes()?'Recipe deleted.':'Could not save deletion to browser.';render();return true}
 return false;
}

function showPills() {
 openedPlan = null;
 savePanel = false;
 mode = 'pills';
 render();
 if(currentHash() !== 'pills') location.hash = 'pills';
}

function handlePillInput(event) {
 if(pillEditor&&event.target.id==='pillReagentSearch'){pillEditor.search=event.target.value;renderPillReagentMatches();return true}
 if(pillEditor&&event.target.id==='pillEditorName'){pillEditor.name=event.target.value;renderPillEditorStatus();return true}
 if(pillEditor&&event.target.dataset?.pillAmount){const id=event.target.dataset.pillAmount;if(Object.hasOwn(pillEditor.ingredients,id))pillEditor.ingredients[id]=event.target.valueAsNumber;renderPillEditorStatus();return true}
 if(event.target.id==='pillLabel'){
  pillLabels[pillLabelKey()]=event.target.value;const saved=savePillLabels();updatePillLabel();
  if(!saved)$('pillLabel-status').textContent='Custom label not saved to browser';
  return true;
 }
 if(event.target.id !== 'pillCount') return false;
 const count = event.target.valueAsNumber;
 if(!validPillCount(count)) {
  $('pillResults').textContent = 'Enter a whole number from 1 to 10,000.';
  return true;
 }
 pillCount = count;
 try{window.localStorage.setItem(PILL_COUNT_KEY,String(count))}catch{}
 $('pillResults').innerHTML = pillResults();
 return true;
}
function handlePillChange(event) {
 if(pillEditor&&event.target.id==='pillEditorSeparate'){pillEditor.separate=event.target.checked;return true}
 if(event.target.id === 'pillRecipe') {
  const index = Number(event.target.value);
  if(Number.isInteger(index) && index >= 0 && index < pillRecipes.length) { pillRecipeIndex = index; pillDeletePending=false; pillNotice=''; render(); }
  return true;
 } else if(event.target.id === 'pillSource') {
  const limit = Number(event.target.value);
  if([6, 10].includes(limit)) { pillBatchLimit = limit; render(); }
  return true;
 }
 return false;
}

function labelsView(){
 return '<div class="saved-heading"><h1>Medication labels</h1><p class="muted">Generate, customize and copy labels from the current game prototypes.</p></div><div class="card"><h2>Label format</h2>'+labelOptions()+labelHelp+'</div><div class="label-list-toolbar"><h2>Medicines</h2><input type="search" id="labelSearch" value="'+esc(labelQuery)+'" placeholder="Search medicines or damage"></div><div id="labelRows" class="card label-list">'+labelRows()+'</div>';
}
function showLabels(){openedPlan=null;savePanel=false;mode='labels';render();if(currentHash()!=='labels')location.hash='labels'}
function refreshLabelSettings(reset=false){
 try{window.localStorage.setItem(LABEL_KEY,JSON.stringify(labelPrefs))}catch(e){}
 if(reset){render();return}
 if(mode==='labels')$('labelRows').innerHTML=labelRows();
 else if(mode==='synthesis'){const r=R[selected],input=$('label-'+r.id);if(input){input.value=effectiveLabel(r).value;updateLabelCount(r.id)}}
}
function updateLabelCount(id){
 const input=$('label-'+id),count=$('label-'+id+'-count'),status=$('label-'+id+'-status');
 if(!input||!count)return;
 const len=input.value.length;
 count.textContent=len+'/'+LABEL_LIMIT+(len>LABEL_LIMIT?' - shorten before copying':'');
 count.classList.toggle('red',len>LABEL_LIMIT);count.classList.toggle('muted',len<=LABEL_LIMIT);
 if(status)status.textContent='';
 const btn=input.parentElement?.querySelector('button');if(btn)btn.disabled=len>LABEL_LIMIT||!len;
 const kind=$('label-'+id+'-kind'),reset=$('label-'+id+'-reset');
 if(kind){kind.textContent=customLabelDescription(id);kind.classList.toggle('green',isCustomLabel(id)&&customLabelStorageOK);kind.classList.toggle('muted',!isCustomLabel(id));kind.classList.toggle('red',isCustomLabel(id)&&!customLabelStorageOK)}
 if(reset)reset.hidden=!isCustomLabel(id);
}
function editMedicationLabel(id,value){
 if(!Object.hasOwn(R,id)||typeof value!=='string')return;
 customLabels[id]=value;
 persistCustomLabels();
 updateLabelCount(id);
}
function restoreMedicationLabel(id){
 if(!Object.hasOwn(R,id)||!isCustomLabel(id))return;
 delete customLabels[id];
 persistCustomLabels();
 const input=$('label-'+id);
 if(input){input.value=labelBuild(R[id]).value;updateLabelCount(id)}
 if(!customLabelStorageOK){const status=$('label-'+id+'-status');if(status)status.textContent='Could not save reset to browser'}
}
async function copyMedicationLabel(id){
 return copyLabelField($('label-'+id),$('label-'+id+'-status'));
}
async function copyLabelField(input,status){
 if(!input||!input.value||input.value.length>LABEL_LIMIT)return;
 const value=input.value;
 try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(value);status.textContent='Copied!';return}catch(e){}
 input.focus();input.select();
 try{if(document.execCommand('copy')){status.textContent='Copied!';return}}catch(e){}
 status.textContent='Selected - press Ctrl+C';
}

const BATCH_VESSEL_KEY=storageKey('reagent-atlas.batch-vessel.v1');
let batchVessel='Jug';
try{const stored=window.localStorage.getItem(BATCH_VESSEL_KEY);if(Object.hasOwn(P.machine.containers,stored))batchVessel=stored}catch(e){}
function readTargetAmount(){
 const n=Number($('desiredAmount').value);
 if(Number.isFinite(n)&&n>=0){const valid=Math.max(0,Math.ceil(n-1e-8));$('desiredAmount').value=valid;return valid}
 return n;
}
function batchContainerName(id){return id==='LargeBeaker'?'Large beaker':'Jug'}
function folderBatchSuggestion(plan){
 const f=folderById(openedPlan?.folder);
 if(!f||plan.steps.at(-1)?.target!==selected)return '';
 const total=folderTotals(f).made[selected]||0;
 if(total<=plan.produced+1e-8||total>1000000)return '';
 return '<div class="batch-recs"><h3>Folder production total</h3><div class="batch-chips"><button class="primary" id="planFolderTotal">Plan '+fmt(total)+' u for '+esc(f.name)+'</button></div><p class="muted">Prepare the full amount needed across this folder, including '+fmt(total-plan.produced)+' u produced for other plans. This opens a separate calculation and leaves your saved target unchanged.</p></div>';
}
function openFolderTotal(){
 const f=folderById(openedPlan?.folder);
 if(!f)return;
 const total=folderTotals(f).made[selected]||0;
 if(!(total>0&&total<=1000000))return;
 const plan=P.practicalPlan(selected,total,recipe,useDispenser);
 if(plan.steps.at(-1)?.target!==selected)throw Error('Choose a synthesis route for this folder total.');
 amount=total;openedPlan=null;activeFolder=f.id;savePanel=false;routeWarning='';
 savedNotice='Combined folder calculation: '+fmt(total)+' u '+displayName(selected)+'. Saved target unchanged. Use this stock in the other recipes rather than repeating their intermediate synthesis.';
 render();updateViewLocation();
}
function recommendedTargets(plan){
 const options=P.recommendations(plan,selected,recipe,useDispenser);
 return folderBatchSuggestion(plan)+'<div class="batch-recs"><h3>Recommended target quantities</h3><div class="batch-chips">'+options.map(x=>'<button class="small-btn '+(x.amount===amount?'selected':'')+'" data-target-amount="'+x.amount+'" title="'+esc(x.label)+'"><strong>'+fmt(x.amount)+' u</strong><span>'+esc(x.label)+'</span></button>').join('')+'</div><p class="muted">Suggested from the selected recipe and container capacity. Intermediate batches may leave extra reagents.</p></div>';
}
function heatingDetails(step){
 if(isRmc)return step.reaction.minTemp?'<p class="conditions">Heat to the listed temperature. The 1u shortcut and heater compatibility are unverified for RMC14.</p>':'';
 const {reactants,products}=step.reaction;
 const cooldown=products.Oil||reactants.Oil
  ?'<div class="conditions">Cool the beaker with water first, then empty it. '+(products.Oil?'Keep the mix below 310 K to avoid Benzene and Ash.':products.Ash?'Add Oil before heating it deliberately for Ash.':'Keep Oil below 520 K to avoid Ash.')+'</div>'
  :'';
 return cooldown+shortcutDetails(step);
}
function shortcutDetails(step){
 const advice=P.heatingAdvice(step,P.machine.containers[batchVessel]);
 if(!advice)return '';
 const heading='<strong>1u heating trick</strong>';
 if(advice.reason)return '<div class="mixing-instruction">'+heading+'<div>'+esc(advice.reason)+'</div></div>';
 return '<div class="mixing-instruction heating-advice">'+heading+advice.groups.map(g=>{
  const h=g.recommended,prefix=advice.groups.length>1||g.count>1?g.count+'x batches (each): ':'';
  const avoid=g.excluded.map(x=>esc(name(x.id))+' ('+(x.reason?esc(x.reason):esc(title(x.reaction.id))+' reaction'+(x.reaction.minTemp!=null?' at '+fmt(x.reaction.minTemp)+' K':''))+')').join('; ');
  if(!h)return '<div>'+esc(prefix)+'No suitable ingredient found for this shortcut. Check the mixing warnings and use controlled heating.</div>'+(avoid?'<div class="conditions">Avoid preheating: '+avoid+'.</div>':'');
  const cap=Math.max(...(P.machine.hotplateContainers||['LargeBeaker']).map(id=>P.machine.containers[id]||0));
  return '<div>'+esc(prefix)+'<strong>Heat 1 u of '+esc(name(h.id))+' to ~'+fmt(h.hot)+' K.</strong> '+(h.amount>cap?'Prepare '+fmt(h.amount)+' u total in compatible beakers: repeat the 1u heating and ChemMaster fill in portions of at most '+cap+' u, all at the same temperature. Combine the hot portions in a clean larger container before the final transfer. ':h.amount>1?'Use the ChemMaster buffer to add '+fmt(h.amount-1)+' u of the same reagent into that hot beaker (total '+fmt(h.amount)+' u). ':'')+'Transfer the full hot portion into the other premixed ingredients'+(step.reaction.equipment.length?' using the required reaction equipment':'')+'.</div>'+(avoid?'<div class="conditions">Avoid preheating: '+avoid+'.</div>':'');
 }).join('')+'<div class="muted">Approximate stock temperature assumes other ingredients are at 293.15 K. Normal pouring averages temperature; use the ChemMaster to fill the hot beaker. Watch for overshoot and check mixing warnings.</div></div>';
}
function batchDetails(step){
 const cap=P.machine.containers[batchVessel],groups=P.batchGroups(step,cap);
 if(!groups)return '<p class="conditions">A whole-unit batch exceeds the '+esc(batchContainerName(batchVessel))+' capacity; use a larger compatible container or another route.</p>';
 const count=groups.reduce((n,g)=>n+g.count,0);
 const heatNote=step.reaction.minTemp&&P.machine.hotplateContainers&&!P.machine.hotplateContainers.includes(batchVessel)?'<p class="conditions">This container does not fit the chemistry hotplate. Use a compatible heating setup or mix in smaller compatible vessels before storing the result.</p>':'';
 if(count===1)return '<div class="batch-single muted">1 batch in '+esc(batchContainerName(batchVessel).toLowerCase())+' ('+cap+' u capacity)</div>'+heatNote;
 const compact=items=>alphabeticalChems(items).map(x=>esc(name(x.id))+' '+fmt(x.amount)+' u'+(x.catalyst?' (catalyst)':'')).join(' + ');
 return '<div class="batch-breakdown"><strong>'+count+' batches · '+esc(batchContainerName(batchVessel))+'</strong>'+groups.map(g=>'<div class="batch-group"><span class="batch-count">'+g.count+'×</span><div><div>'+compact(g.inputs)+'</div><div class="green">Produces '+compact(g.products)+' per batch</div></div></div>').join('')+'</div>'+heatNote;
}
function synth(r){
 const options=P.routes(r.id),direct=P.sourceOptions(r.id);
 const option=(id,label)=>'<option value="'+esc(id)+'" '+(recipe===id?'selected':'')+'>'+esc(label)+'</option>';
 return savedPlannerNav()+hero(r)+(isRmc?'<p class="muted">Standard '+gameSource('Content.Shared/_RMC14/Chemistry/RMCChemicalDispenserComponent.cs','dispenser')+' settings: '+D.lab.dispenserAmounts.join(', ')+'u. Split transfers as needed. Energy, special dispensers and map stock are not simulated.</p>':'')+'<div class="planner-controls"><div class="control"><label for="desiredAmount">Target quantity (u)</label><input id="desiredAmount" title="Use 0 for a reference-only plan" type="number" min="0" max="1000000" step="1" value="'+amount+'"></div><div class="control"><label for="route">Production route</label><select id="route">'+option('','Automatic')+(P.base.has(r.id)?option('dispenser',r.id==='Water'?'Water supply':'Chemical dispenser'):'')+(options.length?'<optgroup label="Reactions">'+options.map(x=>option(x.id,title(x.id)+(x.equipment.length?' · '+x.equipment.join(', '):''))).join('')+'</optgroup>':'')+(direct.length?'<optgroup label="Direct sources">'+direct.map((x,i)=>option('source:'+i,x.method+' · '+x.name)).join('')+'</optgroup>':'')+'</select></div><button class="primary" id="calculate">Calculate</button></div><label class="dispenser-toggle"><input id="dispenserToggle" type="checkbox" '+(useDispenser?'checked':'')+'> Use chemical dispenser when available</label>'+ '<div class="batch-settings"><label for="batchVessel">Mixing container</label><select id="batchVessel">'+Object.entries(P.machine.containers).map(([id,cap])=>'<option value="'+esc(id)+'" '+(id===batchVessel?'selected':'')+'>'+esc(batchContainerName(id))+' ('+cap+' u)</option>').join('')+'</select></div><div id="batchRecommendations"></div>'+renderSavePanel()+plannerLabel(r)+'<div id="plan"></div>';
}
function acquisitionCard(a){
 const s=a.source;
 let qty='';
 if(s.method==='Gas condenser')qty='Condense approximately '+fmt(a.amount/s.ratio)+' mol of '+s.name+' at '+s.ratio+' u/mol.';
 else if(s.method==='Chemical dispenser'||s.method==='Water supply')qty='Obtain '+fmt(a.amount)+' u directly.';
 else if(s.method.startsWith('Bloodstream'))qty='Collect '+fmt(a.amount)+' u'+(s.variableVolume?' from an available zombified humanoid; actual volume varies.':'; reference volume is not guaranteed collectible.');
 else if(s.method==='External')qty='Obtain '+fmt(a.amount)+' u from an available source.';
 else if(s.amount>0){
 const count=Math.ceil(a.amount/s.amount-1e-9);
 qty='Approximately '+fmt(count)+' '+(s.perUnit?'stack unit(s)':'item(s)')+' at '+fmt(s.amount)+' u each'+(s.plant?' (default plant potency '+s.potency+')':'')+'.';
 }
 return '<div class="source-row" data-acquisition="'+esc(a.id)+'"><div><strong>'+esc(s.method)+'</strong><div class="muted">'+esc(s.method==='Chemical dispenser'||s.method==='Water supply'||s.method==='External'?name(a.id):s.name)+'</div><div class="muted">'+esc(qty)+'</div>'+((s.entity&&s.method!=='External')?locationsFor(s):'')+(s.mixture&&Object.keys(s.mixture).length>1?'<div class="conditions">Mixed output · separate required reagent</div>':'')+'</div><span class="amount">'+fmt(a.amount)+' u</span></div>';
}
function drawPlan(){
 if(amount===0){$('batchRecommendations').innerHTML='';$('plan').innerHTML='<div class="card"><strong>Reference only</strong><p class="muted">Save this reagent with 0 u to keep it in a folder without affecting totals. Enter a positive target quantity to calculate synthesis.</p></div>';return}
 try{
 const plan=P.practicalPlan(selected,amount,recipe,useDispenser);
 $('batchRecommendations').innerHTML=recommendedTargets(plan);
 const stock=alphabeticalEntries(plan.stock);
 const steps=plan.steps.map((s,i)=>'<article class="card step"><div class="step-label"><span class="step-number">'+(i+1)+'</span><h3 style="margin:0">'+esc(title(s.reaction.id))+'</h3></div><div class="recipe"><div><div class="eyebrow">'+(s.reaction.equipment.length?esc(s.reaction.equipment.join(', ')):'Mix')+'</div>'+alphabeticalChems(s.inputs).map(x=>row(x.id,x.amount,x.catalyst?' · catalyst':'')).join('')+'</div><div class="arrow">→</div><div><div class="eyebrow">Produces</div>'+alphabeticalChems(s.products).map(x=>row(x.id,x.amount)).join('')+'</div></div>'+conditions(s.reaction)+recipeNotes(s.reaction)+mixingWarnings(s.reaction,s)+batchDetails(s)+heatingDetails(s)+'</article>').join('');
 $('plan').innerHTML='<div class="plan-output"><strong>Planned output: '+fmt(plan.produced)+' u '+esc(name(selected))+'</strong>'+(plan.produced>amount+1e-8?'<span class="conditions"> (rounded up from '+fmt(amount)+' u for whole-unit inputs)</span> <button class="small-btn" data-target-amount="'+plan.produced+'">Use '+fmt(plan.produced)+' u as target</button>':'')+'<div class="muted">Whole-unit reagent inputs. Extra products are shown separately.</div></div><div class="planner-grid"><div><h2>Required starting reagents</h2><div class="card">'+stock.map(([k,v])=>row(k,v)).join('')+'</div><h2 style="margin-top:22px">How to obtain</h2><div class="card">'+alphabeticalChems(plan.acquisitions).map(acquisitionCard).join('')+'</div>'+(Object.keys(plan.catalysts).length?'<h2 style="margin-top:22px">Reusable catalysts</h2><div class="card">'+alphabeticalEntries(plan.catalysts).map(([k,v])=>row(k,v)).join('')+'</div>':'')+(Object.keys(plan.surplus).length?'<h2 style="margin-top:22px">Extra products</h2><div class="card">'+alphabeticalEntries(plan.surplus).map(([k,v])=>row(k,v)).join('')+'</div>':'')+'</div><div><h2>Preparation steps</h2>'+(steps||'<div class="empty">No synthesis required or available. Obtain the reagent directly.</div>')+'</div></div>'+(plan.warnings.length?'<div class="card conditions" style="margin-top:20px">'+plan.warnings.map(esc).join('<br>')+'</div>':'')+'<p class="muted">Whole-unit input batches use the listed container capacity and recipe ratios, including catalysts. Check equipment compatibility, heating, competing reactions and mixed-source separation in-game; surplus is not automatically reused across steps.</p>';
 }catch(e){$('plan').innerHTML='<div class="empty">'+esc(e.message)+'</div>';if($('batchRecommendations'))$('batchRecommendations').innerHTML=''}
}
function render(){
 $('catalogTab').href=catalogHref(selected,tab);$('synthesisTab').href=openedPlan?savedHref(openedPlan.folder,openedPlan.id):plannerHref(selected,amount,recipe,useDispenser);$('savedTab').href=savedHref(openedPlan?.folder||activeFolder);$('labelsTab').href='#labels';
 $('catalogTab').classList.toggle('active',mode==='catalog');$('synthesisTab').classList.toggle('active',mode==='synthesis');$('savedTab').classList.toggle('active',mode==='saved');$('labelsTab').classList.toggle('active',mode==='labels');$('mainLayout').classList.toggle('saved-mode',mode==='saved'||mode==='labels'||mode==='pills');
 $('pillsTab').classList.toggle('active',mode==='pills');
 // Keep the selected tab visible on deep links without moving the page.
 const activeTab=document.querySelector?.('header nav .active');
 if(activeTab){
  const nav=activeTab.parentElement;
  if(nav.scrollWidth>nav.clientWidth){
   const tabBox=activeTab.getBoundingClientRect(),navBox=nav.getBoundingClientRect();
   if(tabBox.left<navBox.left||tabBox.right>navBox.right)nav.scrollLeft+=tabBox.left-navBox.left-(nav.clientWidth-tabBox.width)/2;
  }
 }
 renderList();const r=R[selected];$('content').innerHTML=mode==='saved'?savedView():mode==='labels'?labelsView():mode==='pills'?pillsView():mode==='catalog'?catalog(r):synth(r);
 if(mode==='synthesis')drawPlan();
}
// Dismiss the return cue before navigation handlers can change the current view.
document.addEventListener('pointerdown',()=>{if(mode==='saved')clearLastOpenedHighlight()},true);
document.addEventListener('click',e=>{if(mode==='saved')clearLastOpenedHighlight();const b=e.target.closest('button,a[data-atlas-nav]');if(!b)return;if(b.tagName==='A'){if(nativeNav(e))return;e.preventDefault()};if(b.dataset.targetAmount){amount=Number(b.dataset.targetAmount);$('desiredAmount').value=amount;drawPlan();updateViewLocation(true);$('synthesisTab').href=openedPlan?savedHref(openedPlan.folder,openedPlan.id):plannerHref(selected,amount,recipe,useDispenser);return}if(handlePillClick(b))return;if(b.id==='copyPillLabel')return copyLabelField($('pillLabel'),$('pillLabel-status'));if(b.id==='resetPillLabel'){restorePillLabel();return}if(b.dataset.copyLabel){copyMedicationLabel(b.dataset.copyLabel);return}if(b.dataset.resetCustomLabel){restoreMedicationLabel(b.dataset.resetCustomLabel);return}if(b.id==='openLabels'){showLabels();return}if(b.id==='resetLabels'){labelPrefs={...LABEL_DEFAULT};refreshLabelSettings(true);return}if(handleSavedClick(b))return;if(b.dataset.select){switchChem(b.dataset.select);return}if(b.dataset.chem){const from=mode==='catalog'?tab:'overview';mode='catalog';switchChem(b.dataset.chem,from);return}if(b.dataset.tab){tab=b.dataset.tab;render();updateViewLocation();return}if(b.dataset.sourceRoute){recipe=b.dataset.sourceRoute;openedPlan=null;mode='synthesis';render();updateViewLocation();return}if(b.id==='openPlanner'){mode='synthesis';render();updateViewLocation()}if(b.id==='openCatalog'){mode='catalog';openedPlan=null;render();updateViewLocation()}if(b.id==='calculate'){amount=readTargetAmount();recipe=$('route').value;drawPlan();updateViewLocation(true);$('synthesisTab').href=openedPlan?savedHref(openedPlan.folder,openedPlan.id):plannerHref(selected,amount,recipe,useDispenser)}});
document.addEventListener('input',e=>{if(handlePillInput(e))return;if(e.target.id==='labelSearch'){labelQuery=e.target.value;$('labelRows').innerHTML=labelRows()}else if(e.target.dataset?.labelText)editMedicationLabel(e.target.dataset.labelText,e.target.value)});
document.addEventListener('change',e=>{
 if(isRmc&&e.target.dataset?.rmcDose!==undefined){
  if(e.target.value&&e.target.checkValidity()){
   rmcReferenceDose=Number(e.target.value);
   $('content').innerHTML=catalog(R[selected]);
  }else e.target.value=rmcReferenceDose??labelPrefs.dose;
  return;
 }
 if(handlePillChange(e))return;const k=e.target.dataset?.labelOption;if(k&&Object.hasOwn(LABEL_DEFAULT,k)){const v=typeof LABEL_DEFAULT[k]==='boolean'?e.target.checked:typeof LABEL_DEFAULT[k]==='number'?Number(e.target.value):e.target.value;if(k==='dose'&&(!(v>0)||v>1000)){e.target.value=labelPrefs.dose;return}labelPrefs[k]=v;refreshLabelSettings();return}if(e.target.id==='importSaved'){importSaved(e.target.files?.[0]);return}if(e.target.id==='saveFolder'){$('newFolderControl').hidden=e.target.value!=='new';return}if(e.target.id==='batchVessel'){if(Object.hasOwn(P.machine.containers,e.target.value)){batchVessel=e.target.value;try{window.localStorage.setItem(BATCH_VESSEL_KEY,batchVessel)}catch(err){}drawPlan()}return}if(e.target.id==='dispenserToggle'){useDispenser=e.target.checked;drawPlan();updateViewLocation(true);$('synthesisTab').href=openedPlan?savedHref(openedPlan.folder,openedPlan.id):plannerHref(selected,amount,recipe,useDispenser);return}if(e.target.id==='route'||e.target.id==='desiredAmount'){amount=readTargetAmount();recipe=$('route').value;drawPlan();updateViewLocation(true);$('synthesisTab').href=openedPlan?savedHref(openedPlan.folder,openedPlan.id):plannerHref(selected,amount,recipe,useDispenser)}});
window.addEventListener('storage',e=>{
 if(e.key===SAVED_KEY){
  try{savedFolders=e.newValue?validSaved(JSON.parse(e.newValue)):[];if(mode==='saved'&&!draggedPlan&&!draggedFolder)render()}catch(err){}
 }
 if(e.key===LABEL_CUSTOM_KEY){
  try{
   const stored=JSON.parse(e.newValue||'null'),next=Object.create(null);
   if(stored&&typeof stored==='object'&&!Array.isArray(stored))for(const [id,value] of Object.entries(stored))if(Object.hasOwn(R,id)&&typeof value==='string')next[id]=value;
   customLabels=next;
   if(mode==='labels')$('labelRows').innerHTML=labelRows();
   else if(mode==='synthesis'){const input=$('label-'+selected);if(input){input.value=effectiveLabel(R[selected]).value;updateLabelCount(selected)}}
  }catch(err){}
 }
 if(e.key===LABEL_KEY){
  try{const stored=JSON.parse(e.newValue||'null');labelPrefs={...LABEL_DEFAULT};if(stored)for(const k of Object.keys(LABEL_DEFAULT))if(typeof stored[k]===typeof LABEL_DEFAULT[k])labelPrefs[k]=stored[k];
   if(mode==='labels')render();else if(mode==='synthesis'){const input=$('label-'+selected);if(input){input.value=effectiveLabel(R[selected]).value;updateLabelCount(selected)}}
  }catch(err){}
 }
});
window.addEventListener('hashchange',handleLocation);
window.addEventListener('popstate',handleLocation);
let initial='';try{initial=decodeURIComponent(currentHash())}catch(e){}
if(R[initial])selected=initial;
render();
if(initial==='pills'||initial==='labels'||initial==='saved'||initial.startsWith('saved/')||initial.startsWith('reagent/')||initial.startsWith('planner/'))handleLocation();


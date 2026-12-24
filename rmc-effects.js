// RMC14 RMCChemicalEffect.Effect runs the base tick and both eligible
// overdose callbacks independently. Amounts below describe a full tick.
function rmcProperty(e, effects, reagentId) {
 const f=e.fields, level=f.level||0;
 const cryo=effects.find(x=>x.type==='Cryometabolizing');
 const iv=effects.find(x=>x.type==='Intravenous');
 const boost=(cryo?.fields.level||0)/2+(iv?.fields.level||0);
 const potency=(level+boost)/2;
 const fixed=n=>Math.trunc(n*100+0.00001)/100;
 const p=fixed(potency/2);
 const base=[],od=[],critical=[];
 const change=(type,n,group=false)=>({type,n:Math.sign(n)*fixed(Math.abs(n)),group});
 const heal=(type,n)=>change(type,-n,true);
 const harm=(type,n)=>change(type,n);
 let heading;
 switch(e.type){
  case 'Neogenetic':
  case 'Anticorrosive': {
   const brute=e.type==='Neogenetic';
   heading=brute?'Brute healing':'Burn healing';
   base.push(heal(brute?'Brute':'Burn',p+(potency>2?fixed(p/2):0)));
   if(brute){
    od.push(harm('Heat',p));
    critical.push(harm('Heat',5*p),harm('Poison',2*p));
   }else{
    od.push(harm('Blunt',p),harm('Poison',p));
    critical.push(harm('Blunt',5*p),harm('Poison',5*p));
   }
   break;
  }
  case 'Antitoxic':
   heading='Toxin healing';
   base.push(heal('Toxin',2*p),'Removes up to 0.12 u of each toxin in the bloodstream per cycle.');
   critical.push('5% chance of unconsciousness for 10 s.');
   break;
  case 'Anticarcinogenic':
   heading='Genetic healing';
   base.push(heal('Genetic',p));
   od.push(harm('Poison',p));
   critical.push(harm('Blunt',2*p));
   break;
  case 'Oxygenating':
   heading='Air loss recovery';
   base.push(potency>=3?'Clears air loss damage (asphyxiation and blood loss).':heal('Airloss',p),
    'Removes up to '+p+' u of Lexorin per cycle.');
   od.push(harm('Poison',p/2));
   critical.push(harm('Blunt',p),harm('Poison',2*p));
   break;
  case 'Antihallucinogenic':
   heading='Hallucination relief';
   base.push('Removes up to 2.5 u each of Mindbreaker Toxin and Space Drugs per cycle. Shortens the rainbow effect by '+potency*5+' s.');
   od.push(harm('Poison',p));
   critical.push(harm('Blunt',p),harm('Heat',p),harm('Poison',3*p));
   break;
  case 'Focusing':
   heading='Sobering';
   base.push('Removes up to '+p+' u of each alcohol and reduces drowsiness. Shortens drunkenness, stuttering and jitters by '+potency+' s per cycle.');
   if(potency>=3)base.push('Heals eye damage and removes muteness.');
   od.push(harm('Poison',p));
   critical.push(harm('Poison',3*p));
   break;
  case 'Hemogenic':
   heading='Blood production';
   base.push('At 200 or more hunger, restores '+p+' blood and uses '+potency/2+' hunger per cycle.');
   if(potency>3)base.push('Above 570 u of blood, also deals '+p+' blunt and '+2*p+' asphyxiation damage.');
   od.push(harm('Poison',p));
   critical.push('Consumes an extra '+potency*2.5+' hunger per cycle.');
   break;
  case 'Cardiostabilizing':
   heading='Cardiac stabilization';
   base.push(reagentId==='CMInaprovaline'?'Prevents critical-state bleedout damage in marines while any Inaprovaline remains in the body.':'No regular healing tick is implemented for this property.');
   od.push('Jitters for 2 s, stun and knockdown for 40 s.');
   critical.push('Marines have a 5% chance to twitch, blink rapidly or shiver.');
   break;
  case 'Electrogenetic':
   heading='Defibrillation';
   base.push('On defibrillation, heals up to '+level*10+' each of brute, burn and toxin damage. Only the strongest effect applies and consumes up to 1 u.');
   break;
  case 'Cryometabolizing':
   heading='Cold activation';
   base.push('Only metabolizes below 210 K. Adds '+level/2+' to the other property levels in this reagent. The values shown include this boost.');
   break;
  case 'Intravenous':
   heading='IV only';
   base.push('Cannot be absorbed from pills. Adds '+level+' to the other property levels in this reagent.');
   break;
  case 'Thermostabilizing':
   heading='Temperature regulation';
   base.push('Moves body temperature toward normal by up to '+60*p+' K per cycle.');
   od.push('Causes unconsciousness for 40 s.');
   critical.push('5% chance of another 10 s knockout.');
   break;
  case 'Ketogenic':
   heading='Hunger and alcohol';
   base.push('Reduces hunger by '+potency*2.5+' and removes up to '+p+' u of each alcohol per cycle. Removing alcohol increases drunkenness.');
   od.push(harm('Poison',p),'Consumes another '+potency*2.5+' hunger. Marines have a '+2.5*potency+'% chance to vomit.');
   critical.push('Causes unconsciousness for 40 s.');
   break;
  case 'Nutritious':
   heading='Nutrition';
   base.push('Restores '+fmt(((f.nutFactor||0)*(f.nutMetabolism||0)+level)*potency)+' hunger per cycle while alive.');
   break;
  case 'NutrimentOverdose':
   heading='Nutriment overload';
   base.push('At '+(f.overdose??60)+' u or more, removes '+100*(f.percentRate??0.1)+'% of Nutriment or '+(f.minimumRate??5)+' u, whichever is greater. If still at or above the threshold, causes vomiting and slows movement for '+(f.slowdownDuration??2)+' s.');
   break;
  case 'ConvertToReagent':
   heading='Conversion';
   base.push('Converts the processed portion to '+name(f.targetReagent)+'. Conversion is capped at the amount processed this cycle.');
   break;
  case 'EqualHealthChange':
   heading='Distributed health change';
   for(const entry of f.damage){
    const [type,amount]=entry.split(':');
    base.push(change(type,Number(amount),true));
   }
   break;
  case 'Toxic':
  case 'Biocidic':
  case 'Corrosive': {
   const type={Toxic:'Poison',Biocidic:'Blunt',Corrosive:'Caustic'}[e.type];
   heading=type+' damage';
   base.push(harm(type,p));
   od.push(harm(type,2*p));
   critical.push(harm(type,5*p));
   break;
  }
  case 'Carcinogenic':
   heading='Cellular damage';
   base.push(harm('Cellular',p/2));
   od.push(harm('Cellular',2*p));
   critical.push(harm('Blunt',2*p));
   break;
  case 'Hypoxemic':
   heading='Oxygen deprivation';
   base.push(harm('Asphyxiation',2*p),'10% chance to gasp.');
   od.push(harm('Blunt',p),harm('Poison',p),harm('Asphyxiation',5*p));
   critical.push(harm('Blunt',5*p),harm('Poison',2*p));
   break;
  case 'Neurotoxic':
   heading='Neurological effects';
   base.push('No regular damage tick is implemented for this property.');
   od.push('Causes jitters, with a 50% chance to increase drowsiness and a 10% chance to drool.');
   break;
  case 'Hemorrhaging':
   heading='Blood loss';
   base.push('Marines have a '+5*p+'% chance each cycle to cough up blood and lose 10 blood.');
   break;
  case 'Hallucinogenic':
   heading='Altered perception';
   base.push('Extends the drugged status. Each cycle has a 5% chance of a random emote.'+(potency>2?' Causes jitters for 2 s.':''));
   od.push('Causes jitters for 2 s.');
   critical.push('Causes unconsciousness for 40 s.');
   break;
  default:return null;
 }
 return {heading,base,od,critical};
}

let rmcReferenceDose;
function rmcMetabolism(r,m){
 const dose=rmcReferenceDose??labelPrefs.dose;
 const rows=m.effects.map(e=>({e,model:rmcProperty(e,m.effects,r.id)}));
 const cryo=rows.some(({e})=>e.type==='Cryometabolizing');
 const totals=new Map();
 const conditions=[];
 const thresholds=new Set();
 const note=(text)=>'<div class="muted">'+esc(text)+'</div>';
 function line(item,canSum){
  if(typeof item==='string')return '<div>'+esc(item)+'</div>';
  const {type,n,group}=item;
  const healing=n<0,kind=healing?'Heals':'Deals';
  const members=group&&D.damageGroups[type];
  if(canSum&&healing){
   totals.set(type,(totals.get(type)||0)-n);
  }
  let html='<div class="'+(healing?'green':'red')+'">'+kind+' '+fmt(Math.abs(n))+(group?' total ':' ')+esc(title(type))+' damage per second</div>';
  if(members?.length)html+='<div class="damage-members">'+members.map(t=>'<span>'+esc(title(t))+(healing&&members.length>1?' <strong>&asymp; '+fmt(-n/members.length)+'</strong>':'')+'</span>').join('')+'</div>'+note(healing?'Equal share if all types need healing. Unused healing is redistributed up to the total.':'Distributed across the group.');
  return html;
 }
 function extra(items,label,threshold){
  if(!items.length||threshold==null)return '';
  return '<div class="effect-conditions"><strong class="red">'+label+' at '+fmt(threshold)+' u or more</strong>'+items.map(x=>line(x,false)).join('')+'</div>';
 }
 const details=rows.map(({e,model})=>{
  const cond=e.conditions||[];
  for(const c of cond)if(c.type==='ReagentThreshold'&&c.fields.min>0&&(!c.fields.reagent||c.fields.reagent===r.id))thresholds.add(c.fields.min);
  if(!model)return effect(e,{rate:m.rate,reagent:r.id});
  const probability=e.fields.probability??1;
  const predictable=probability===1&&cond.every(c=>cryo&&c.type==='Temperature'&&c.fields.max===210&&c.fields.min==null);
  const source=D.effectFiles[e.type];
  const trigger=e.type==='Electrogenetic'?'Medical/Defibrillator/SharedRMCDefibrillatorSystem.cs':
   e.type==='Cardiostabilizing'&&r.id==='CMInaprovaline'?'Mobs/CMMobStateSystem.cs':null;
  const fields='<details><summary>Prototype fields</summary><pre>'+esc([e.type,...e.detail].join('\n'))+'</pre>'+(source?gameSource(source,'Effect source'):'')+(trigger?' &middot; '+gameSource('Content.Shared/_RMC14/'+trigger,'Trigger source'):'')+'</details>';
  return '<div class="effect"><b>'+esc(model.heading)+'</b>'+(probability<1?' &middot; '+fmt(probability*100)+'% chance':'')+
    (cond.length?'<div class="effect-conditions"><strong>Applies when</strong>'+cond.map(c=>'<div>'+conditionText(c,{rate:m.rate,reagent:r.id})+'</div>').join('')+'</div>':'')+
    model.base.map(x=>line(x,predictable)).join('')+
    extra(model.od,'Additional overdose effects',r.overdose)+extra(model.critical,'Additional critical effects',r.criticalOverdose)+fields+'</div>';
 }).join('');
 if(cryo)conditions.push('<strong>Requires body temperature below 210 K</strong>');
 if(r.overdose!=null)conditions.push('<strong class="red">Overdose at '+fmt(r.overdose)+' u</strong>');
 if(r.criticalOverdose!=null)conditions.push('<strong class="red">Critical overdose at '+fmt(r.criticalOverdose)+' u</strong>');
 const other=[...thresholds].filter(t=>t!==r.overdose&&t!==r.criticalOverdose).sort((a,b)=>a-b);
 if(other.length)conditions.push('<span>Dose-triggered effects at '+other.map(t=>fmt(t)+' u').join(', ')+'</span>');
 if(r.overdose!=null){
  const hasExtra=rows.some(({model})=>model?.od.length||model?.critical.length)||thresholds.size;
  conditions.push(note(!hasExtra?'The prototype lists thresholds but specifies no additional overdose effect.':
    'Thresholds use the amount currently in the body. Active effects stack.'));
 }
 if(m.declaredRate)conditions.push(note('The game truncates the prototype rate of '+m.declaredRate+' u to hundredths.'));
 if(totals.size&&m.rate>0){
  const duration=dose/m.rate;
  conditions.push('<label class="rmc-dose">Reference dose (u) <input type="number" min="0.01" max="1000" step="0.01" data-rmc-dose value="'+esc(dose)+'"></label>'+
   '<div class="green">Up to '+[...totals].map(([k,v])=>fmt(v*duration)+' '+esc(title(k))).join(' + ')+' healing in '+fmt(duration)+' s</div>'+
   note('Estimate at the base rate'+(cryo?' while below 210 K':'')+'. Excludes damage, early removal and rounding on partial cycles.'));
 }
 return (conditions.length?'<div class="dose-summary">'+conditions.join('')+'</div>':'')+
  '<div class="muted cycle-note">Normal cycle: 1 second. Actual rate can vary by patient.</div>'+details;
}

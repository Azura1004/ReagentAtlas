/* Pure game-unit synthesis and acquisition planning. */
(function(root){
function makePlanner(data){
 const byProduct={};for(const r of data.reactions)for(const [id,n] of Object.entries(r.products))if(n>0)(byProduct[id]??=[]).push(r);
 const base=new Set([...data.dispenser,'Water']);
 const routes=id=>(byProduct[id]||[]).filter(r=>Object.entries(r.reactants).every(([k,v])=>k!==id&&v.amount>0));
 const sourceOptions=id=>(data.sources[id]||[]).filter(s=>s.amount>0&&!s.method.startsWith('Grown produce'));
 // Source-derived warnings for competing reactions within one isolated recipe.
 // The game reacts after each transfer and checks reactions in priority order:
 // priority descending, fewer products first, then ordinal prototype ID.
 const compareReaction=(a,b)=>(b.priority||0)-(a.priority||0)||Object.keys(a.products).length-Object.keys(b.products).length||(a.id<b.id?-1:a.id>b.id?1:0);
 const activeAt=(r,t)=>t>=(r.minTemp??0)&&t<=(r.maxTemp??Infinity);
 const room=293.15;
 const riskCache=new Map();
 function mixingRisks(r,groups=null){
  if(!riskCache.has(r.id)){
   const inputs=Object.keys(r.reactants),products=Object.keys(r.products),available=new Set([...inputs,...products]);
   const retained=new Set([...products,...inputs.filter(k=>r.reactants[k].catalyst)]);
   const intendedTemp=Math.min(r.maxTemp??Infinity,Math.max(room,r.minTemp??0));
   const list=[];
   for(const other of data.reactions){
    if(other.id===r.id||!other.equipment.every(e=>r.equipment.includes(e)))continue;
    const keys=Object.keys(other.reactants);
    if(!keys.length||!keys.every(k=>available.has(k)))continue;
    if(!keys.some(k=>!other.reactants[k].catalyst))continue;
    const before=keys.every(k=>inputs.includes(k));
    const postProducts=keys.filter(k=>products.includes(k));
    const sharedInputs=keys.filter(k=>inputs.includes(k));
    if(!before&&!postProducts.length)continue;
    const unavoidable=!before&&keys.every(k=>retained.has(k));
    const atRoom=activeAt(other,room),atTarget=activeAt(other,intendedTemp);
    const onPath=(other.minTemp??0)<=Math.max(room,intendedTemp)&&(other.maxTemp??Infinity)>=Math.min(room,intendedTemp);
    const earlier=compareReaction(other,r)<0;
    const beforeTarget=onPath&&(r.minTemp>room&&(other.minTemp??0)<r.minTemp||(r.maxTemp??Infinity)<room&&(other.maxTemp??Infinity)>r.maxTemp);
    list.push({reaction:other,kind:before?'input':'product',sharedInputs,postProducts,unavoidable,atRoom,atTarget,onPath,earlier,beforeTarget,intendedTemp});
   }
   list.sort((a,b)=>(a.kind==='product'?0:1)-(b.kind==='product'?0:1)||Number(b.onPath)-Number(a.onPath)||compareReaction(a.reaction,b.reaction));
   riskCache.set(r.id,list);
  }
  // Quantized alternatives require their full coefficients. Check each actual
  // batch separately; a reaction-card warning remains a general possibility.
  if(!groups)return riskCache.get(r.id);
  return riskCache.get(r.id).filter(risk=>!risk.reaction.quantized||groups.some(g=>{
   const volumes={};for(const x of g.inputs)volumes[x.id]=(volumes[x.id]||0)+x.amount;
   // Product/leftover overlap is conservative: not all input and output can
   // actually coexist at these maxima, but the risk is worth flagging.
   if(risk.kind==='product')for(const x of g.products)volumes[x.id]=(volumes[x.id]||0)+x.amount;
   return Object.entries(risk.reaction.reactants).every(([id,v])=>(volumes[id]||0)+1e-8>=v.amount);
  }));
 }
 function suggestedLast(r,risks){
  const inputs=Object.keys(r.reactants);
  const pre=risks.filter(x=>x.kind==='input'&&x.onPath);
  // No guaranteed last-ingredient trick if a competing reaction runs before
  // the target in the same mixture, or can consume a product with catalysts.
  if(pre.some(x=>x.atTarget&&x.earlier||x.beforeTarget))return [];
  if(risks.some(x=>x.kind==='product'&&x.unavoidable&&x.onPath))return [];
  const candidates=inputs.filter(id=>pre.every(x=>x.sharedInputs.includes(id)));
  const post=risks.filter(x=>x.kind==='product'&&x.onPath);
  // Favor the ingredient that consumes the newly formed product.
  const preferred=candidates.filter(id=>post.some(x=>x.sharedInputs.includes(id)&&!r.reactants[id].catalyst));
  return preferred.length?preferred:pre.length?candidates:[];
 }
 const machine=data.lab||{dispenserAmounts:[1,5,10,15,20,30,40,60,120],masterAmounts:[1,5,10,15,20,30,40,60,120],containers:{LargeBeaker:120,Jug:240}};
 const epsilon=1e-8,clean=n=>Math.round(n*1e8)/1e8,whole=n=>Math.ceil(n-epsilon);
 const gcd=(a,b)=>b?gcd(b,a%b):Math.abs(a);
 // Reaction coefficients are FixedPoint2. A factor of 100/gcd(coefficients*100)
 // is the smallest factor making every consumed input and the target output whole.
 function factorUnit(r,id){
  const nums=[r.products[id],...Object.values(r.reactants).filter(v=>!v.catalyst).map(v=>v.amount)].map(n=>Math.round(n*100));
  if(r.quantized)nums.push(100);
  return 100/nums.reduce(gcd,0);
 }
 function plan(target,amount,preferred='',useDispenser=true,practical=false,reusableCatalysts={}){
  if(!Number.isFinite(amount)||amount<=0||amount>1000000)throw new Error('Enter an amount between 0 and 1,000,000 u.');
  const requested=amount;if(practical)amount=whole(amount);let produced=amount;
  const stock={},catalysts={...reusableCatalysts},steps=[],warnings=new Set(),surplus={},acquisitionMap=new Map();
  const available=id=>useDispenser?base.has(id):id==='Water';
  function add(obj,id,n){obj[id]=(obj[id]||0)+n}
  function sources(id){return sourceOptions(id)}
  function directChoice(id){
   if(available(id))return {method:id==='Water'?'Water supply':'Chemical dispenser',name:id,id};
   if(data.gases?.[id])return sources(id).find(s=>s.method==='Gas condenser');
   if(/Blood$/.test(id)||['Slime','Sap'].includes(id)){const blood=sources(id).filter(s=>s.method.startsWith('Bloodstream')&&!/Debug|Admin|ReagentSlime|Salvage|AI/i.test(s.entity));const b=blood.find(s=>/^Mob(Cow|Pig|Chicken|Goat|Sheep)$/.test(s.entity))||blood[0];if(b)return b;}
   // Grinding, harvesting and grown produce are generally repeatable without a prefilled bottle.
   return sources(id).filter(s=>['Grind','Juice','Harvest','Grow & grind','Grow & pour'].includes(s.method)).sort((a,b)=>{
    const rank=s=>(!data.locations?.[s.entity]?.length?3:0)+(/debug|admin|anomal|syndicate|borg|reagent slime|\(ai\)|salvage/i.test(s.name+' '+s.entity)?20:0)+(s.method.startsWith('Grow')?1:0);
    return rank(a)-rank(b)||b.amount-a.amount||a.name.localeCompare(b.name);
   })[0]||sources(id).find(s=>s.method.includes('Pour'))||sources(id)[0];
  }
  const scoreMemo=new Map();
  function score(id,stack){
   if(available(id))return 0;if(stack.has(id))return 1e5;if(stack.size>10)return 1e4;
   const key=id+'|'+[...stack].sort().join(',');if(scoreMemo.has(key))return scoreMemo.get(key);
   const next=new Set(stack).add(id),opts=routes(id);
   const d=directChoice(id), direct=d?(d.method==='Gas condenser'?2:12):100;
   const result=Math.min(direct,...opts.map(r=>scoreRoute(r,next)));
   scoreMemo.set(key,result);return result;
  }
  function scoreRoute(r,stack){return 1+(r.sourceReaction?5:0)+(r.equipment.length?4:0)+(r.minTemp||r.maxTemp?1:0)+Object.keys(r.reactants).reduce((n,k)=>n+score(k,stack),0)}
  function obtain(id,n,s){
   add(stock,id,n);
   const key=id+'|'+(s?.method||'External')+'|'+(s?.entity||'')+'|'+(s?.plant||'');
   if(!acquisitionMap.has(key))acquisitionMap.set(key,{id,amount:0,source:s||{method:'External',name:id}});
   acquisitionMap.get(key).amount+=n;
   if(s?.mixture&&Object.keys(s.mixture).length>1)warnings.add('Mixed item and produce sources yield multiple reagents; isolate the required input using the ChemMaster or an appropriate reaction.');
   if(!s)warnings.add('Some inputs have no practical automatic acquisition route; obtain them separately.');
  }
  function need(id,n,stack,forced){
   if(n<=0)return;
   if(stack.has(id)){obtain(id,n,directChoice(id));warnings.add('A cyclic dependency was treated as a starting reagent.');return}
   if(forced?.startsWith('source:')){const s=sources(id)[Number(forced.slice(7))];if(s){obtain(id,n,s);return}}
   if(forced==='dispenser'&&base.has(id)){obtain(id,n,{method:id==='Water'?'Water supply':'Chemical dispenser',name:id});return}
   if(available(id)&&!forced){obtain(id,n,directChoice(id));return}
   const next=new Set(stack).add(id);
   let opts=routes(id).filter(r=>!Object.keys(r.reactants).some(k=>stack.has(k)));
   opts=opts.sort((a,b)=>scoreRoute(a,next)-scoreRoute(b,next)||a.id.localeCompare(b.id));
   const d=directChoice(id);
   const ordinary=opts.filter(r=>!r.sourceReaction);
   // Prefer an ordinary synthesis when it is practical, including reagents
   // like Ammonia that also have an atmos condenser route. Condensation
   // still takes priority over gas extraction via breakdown reactions.
   // An explicitly requested synthesis target should remain plannable even
   // if one of its ingredients must be obtained externally.
   const rootSynthesis=stack.size===0?ordinary.find(x=>scoreRoute(x,next)<1e4):null;
   let r=forced?opts.find(x=>x.id===forced):ordinary.find(x=>scoreRoute(x,next)<100)||rootSynthesis||opts[0];
   if(!forced&&d&&(!r||(scoreRoute(r,next)>=100&&r!==rootSynthesis)||(r.sourceReaction&&(d.method==='Gas condenser'||scoreRoute(r,next)>12)))){obtain(id,n,d);return}
   if(!r||(!forced&&scoreRoute(r,next)>=1e4)||stack.size>10){obtain(id,n,d);return}
   const unit=practical?factorUnit(r,id):null;
   const factor=practical?clean(whole(n/r.products[id]/unit)*unit):r.quantized?Math.ceil(n/r.products[id]-1e-9):n/r.products[id];
   const inputs=Object.entries(r.reactants).map(([k,v])=>({id:k,amount:practical?(v.catalyst?whole(v.amount):Math.round(v.amount*factor)):(v.catalyst?v.amount:v.amount*factor),catalyst:v.catalyst}));
   for(const x of inputs){if(x.catalyst){const old=catalysts[x.id]||0;if(x.amount>old){catalysts[x.id]=x.amount;need(x.id,x.amount-old,next)}}else need(x.id,x.amount,next);}
   const products=Object.entries(r.products).map(([k,v])=>({id:k,amount:practical?(k===id?Math.round(v*factor):clean(v*factor)):v*factor}));
   if(stack.size===0)produced=products.find(p=>p.id===id).amount;
   for(const p of products){if(p.id!==id)add(surplus,p.id,p.amount);else if(p.amount>n+1e-8)add(surplus,p.id,p.amount-n)}
   if(r.effects.length)warnings.add('Some steps have additional game reaction effects; inspect the reaction details.');
   steps.push({reaction:r,inputs,products,factor,unit,target:id});
  }
  need(target,amount,new Set(),preferred);
  return {stock,catalysts,steps,warnings:[...warnings],surplus,acquisitions:[...acquisitionMap.values()],requested,produced};
 }
 function practicalPlan(target,amount,preferred='',useDispenser=true,reusableCatalysts={}){return plan(target,amount,preferred,useDispenser,true,reusableCatalysts)}
 function batchLimits(step,capacity){
  const r=step.reaction,unit=step.unit||factorUnit(r,step.target);
  const reagents=Object.values(r.reactants).filter(v=>!v.catalyst).map(v=>v.amount);
  const catalyst=Object.values(r.reactants).filter(v=>v.catalyst).reduce((n,v)=>n+whole(v.amount),0);
  const load=Math.max(reagents.reduce((a,b)=>a+b,0),Object.values(r.products).reduce((a,b)=>a+b,0));
  const maxUnits=Math.floor((capacity-catalyst)/load/unit+epsilon);
  if(maxUnits<1)return {max:0,comfortable:0,unit};
  const buttons=machine.dispenserAmounts.filter(n=>machine.masterAmounts.includes(n)).sort((a,b)=>b-a);
  let comfortable=0;
  for(const n of buttons){
   const blocks=n/reagents[0]/unit;
   if(blocks<=maxUnits+epsilon&&Math.abs(blocks-Math.round(blocks))<epsilon&&reagents.every(x=>buttons.some(b=>Math.abs(b-x*unit*blocks)<epsilon))){comfortable=Math.round(blocks);break}
  }
  if(comfortable<maxUnits/2)comfortable=maxUnits;
  return {max:clean(maxUnits*unit),comfortable:clean(comfortable*unit),unit};
 }
 function batchGroups(step,capacity){
  const l=batchLimits(step,capacity);if(!l.max)return null;
  const group=(count,factor)=>({count,inputs:step.inputs.map(x=>({id:x.id,amount:x.catalyst?x.amount:Math.round(step.reaction.reactants[x.id].amount*factor),catalyst:x.catalyst})),products:step.products.map(x=>({id:x.id,amount:clean(step.reaction.products[x.id]*factor)}))});
  if(step.factor<=l.max+epsilon)return [group(1,step.factor)];
  // Count indivisible recipe units so each batch keeps whole transfers.
  const units=Math.round(step.factor/l.unit),limit=Math.round(l.max/l.unit);
  const batches=Math.ceil(units/limit);
  const make=(count,n)=>group(count,clean(n*l.unit));
  if(units%batches===0)return [make(batches,units/batches)];

  // Keep all but one batch identical. Prefer single-button transfers,
  // then the closest sizes. The search is bounded by vessel capacity.
  const repeated=batches-1;
  const buttons=new Set(machine.dispenserAmounts.filter(n=>machine.masterAmounts.includes(n)));
  const inputs=step.inputs.filter(x=>!x.catalyst);
  const hits=n=>inputs.filter(x=>buttons.has(Math.round(step.reaction.reactants[x.id].amount*l.unit*n))).length;
  let best=null;
  for(let n=Math.ceil((units-limit)/repeated);n<=limit&&n*repeated<units;n++){
   const last=units-n*repeated;
   const score=repeated*hits(n)+hits(last),gap=Math.abs(n-last);
   if(!best||score>best.score||score===best.score&&gap<=best.gap)best={n,last,score,gap};
  }
  return [make(repeated,best.n),make(1,best.last)];
 }
 // Heat 1u, then fill that same beaker from the ChemMaster buffer: the
 // game's temperature-less TryAddReagent path preserves solution temperature.
 // The final pour DOES average heat capacity, so the stock needs extra heat.
 function heatingAdvice(step,capacity){
  const r=step.reaction;
  if(!(r.minTemp>room))return null;
  if(step.inputs.length<2)return {reason:'Single-ingredient reaction: heat the intended reagent normally.',groups:[]};
  const batches=batchGroups(step,capacity);
  if(!batches)return null;
  const heat=x=>x.amount*(data.reagents[x.id]?.specificHeat??1);
  const canReact=(other,ids,volumes)=>Object.keys(other.reactants).every(id=>ids.has(id)&&(!other.quantized||volumes[id]+epsilon>=other.reactants[id].amount));
  const groups=batches.map(g=>{
   const total=g.inputs.reduce((sum,x)=>sum+heat(x),0),volumes=Object.fromEntries(g.inputs.map(x=>[x.id,x.amount]));
   const excluded=[],candidates=[];
   // Practical precaution: these inputs are too prone to overshoot and
   // unintended reactions when using the 1u hot-beaker shortcut.
   const avoidShortcut=new Set(['Hydrogen','Carbon','WeldingFuel']);
   for(const x of g.inputs){
    if(x.amount<1||heat(x)<=0)continue;
    const hot=Math.ceil((room+(r.minTemp-room)*total/heat(x))*10+1e-7)/10;
    if(avoidShortcut.has(x.id)){excluded.push({id:x.id,hot,reason:x.id==='WeldingFuel'?'1u shortcut: overheating and unwanted reactions':'1u shortcut: overheating and unintended Benzene formation'});continue}
    const final=room+(hot-room)*heat(x)/total;
    if(final>(r.maxTemp??Infinity))continue;
    const pure=data.reactions.find(other=>other.id!==r.id&&!other.equipment.length&&Object.keys(other.reactants).length===1&&canReact(other,new Set([x.id]),volumes)&&(other.minTemp??0)<=hot&&(other.maxTemp??Infinity)>=room);
    if(pure){excluded.push({id:x.id,hot,reaction:pure});continue}
    const cold=new Set(g.inputs.filter(y=>y.id!==x.id).map(y=>y.id));
    const risks=mixingRisks(r,[g]);
    // Prepare all the cold ingredients separately, then pour in the complete
    // hot portion at once. Avoid viable competitors before or at that pour.
    if(risks.some(v=>v.kind==='input'&&((!v.reaction.equipment.length&&activeAt(v.reaction,room)&&canReact(v.reaction,cold,volumes))||(activeAt(v.reaction,final)&&v.earlier))||v.kind==='product'&&v.unavoidable&&activeAt(v.reaction,final)))continue;
    candidates.push({id:x.id,amount:x.amount,hot,final});
   }
   const last=suggestedLast(r,mixingRisks(r,[g]));
   candidates.sort((a,b)=>Number(last.includes(b.id))-Number(last.includes(a.id))||a.hot-b.hot||Number(base.has(b.id))-Number(base.has(a.id))||Number(b.id==='Water')-Number(a.id==='Water')||a.id.localeCompare(b.id));
   return {count:g.count,recommended:candidates[0]||null,excluded};
  });
  return {groups};
 }
 function recommendations(p,target,preferred='',useDispenser=true){
  const step=p.steps.at(-1),out=new Map();
  function add(n,label){if(Number.isInteger(n)&&n>0&&n<=1000000){if(out.has(n))out.set(n,out.get(n)+' / '+label);else out.set(n,label)}}
  for(const [id,label] of [['LargeBeaker','Large beaker'],['Jug','Jug']]){
   const cap=machine.containers[id];
   if(!step){add(cap,label);add(cap*2,'2 '+label.toLowerCase()+'s');continue}
   const l=batchLimits(step,cap),yieldPer=step.reaction.products[step.target],easy=clean(l.comfortable*yieldPer),max=clean(l.max*yieldPer);
   if(easy){add(easy,label+' batch');add(easy*2,'2 '+label.toLowerCase()+' batches');add(easy*3,'3 '+label.toLowerCase()+' batches');if(id==='LargeBeaker')add(easy*5,'5 beaker batches')}
   if(max!==easy){add(max,label+' max mix');add(max*2,'2 full '+label.toLowerCase()+' batches')}
  }
  // Find a nearby quantity that needs no fractional transfers anywhere in the
  // theoretical dependency tree. Bound the search; practicalPlan still works
  // for all requested integer quantities even if no nearby exact ratio exists.
  if(target&&step){
   const n=whole(p.requested);
   const isWhole=x=>Math.abs(x-Math.round(x))<epsilon;
   const exact=q=>Math.abs(q.produced-q.requested)<epsilon&&Object.values(q.stock).every(isWhole)&&q.steps.every(s=>s.inputs.every(x=>isWhole(x.amount)));
   if(!exact(plan(target,n,preferred,useDispenser)))for(let a=n+1;a<=Math.min(n+48,1000000);a++){
    if(exact(plan(target,a,preferred,useDispenser))){add(a,'Nearby whole-ratio target');break}
   }
  }
  return [...out].sort((a,b)=>a[0]-b[0]).map(([amount,label])=>({amount,label}));
 }
 return {byProduct,routes,plan,practicalPlan,batchGroups,batchLimits,recommendations,mixingRisks,suggestedLast,heatingAdvice,machine,base,sourceOptions};
}
if(typeof module!=='undefined')module.exports=makePlanner;else root.makePlanner=makePlanner;
})(typeof window!=='undefined'?window:globalThis);

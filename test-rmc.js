const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const makePlanner=require('./planner');
global.window={};
require('./data');
require('./rmc-data');
const {CHEM_DATA:w,RMC_DATA:d}=window;
const p=makePlanner(d);
assert.match(d.meta.commit,/^[0-9a-f]{40}$/);
assert.equal(d.meta.profile,'rmc14');
assert(!d.reagents.Bicaridine);
assert.equal(w.reagents.Bicaridine.metabolism.Bloodstream.rate,0.5);
assert.equal(d.reagents.CMBicaridine.metabolism.Medicine.rate,0.1);
assert.equal(d.reagents.CMBicaridine.overdose,30);
assert.equal(d.reagents.CMBicaridine.criticalOverdose,50);
for(const r of d.reactions){
 for(const id of [...Object.keys(r.reactants),...Object.keys(r.products)])assert(d.reagents[id],id);
}
for(const id in d.reagents)assert(Number.isFinite(p.practicalPlan(id,90).produced),id);
assert.deepEqual(p.routes('CMMeralyne')[0].products,{CMMeralyne:3});
assert.deepEqual(p.practicalPlan('CMMeralyne',90).stock,{RMCCarbon:50,Water:30,RMCOxygen:5,RMCSugar:5});
assert.deepEqual(p.practicalPlan('CMLeporazine',90).catalysts,{RMCPhoron:5});
assert.equal(p.routes('RMCCherryJelly')[0].minTemp,342);
assert(p.sourceOptions('RMCPhoron').some(s=>s.entity==='CMSheetPhoron'&&s.amount===20));
assert(!p.base.has('Carbon')&&p.base.has('RMCCarbon'));
const saved=JSON.stringify({version:1,folders:[{id:'a',name:'Legacy',plans:[{id:'b',reagent:'Bicaridine',label:'Legacy',amount:42,route:{kind:'auto'}}]}]});
const store={'reagent-atlas.saved-plans.v1':saved};
const localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v};
function boot(data,hash=''){
 const nodes={};
 const getElementById=id=>nodes[id]??={value:'',classList:{toggle(){}},addEventListener(){}};
 const ctx=vm.createContext({window:{CHEM_DATA:data,localStorage,addEventListener(){}},document:{getElementById,addEventListener(){}},location:{hash},makePlanner});
 const run=code=>vm.runInContext(code,ctx);
 run(fs.readFileSync(__dirname+'/rmc-effects.js','utf8'));
 run(fs.readFileSync(__dirname+'/app.js','utf8'));
 return run;
}
const run=boot(d);
run("for(const r of Object.values(R))for(tab of ['overview','uses','recipes','sources'])catalog(r)");
assert.equal(run('savedFolders.length'),0);
assert.throws(()=>run('validSaved('+saved+')'),/matching profile/);
run("pillRecipeIndex=pillRecipes.findIndex(p=>p[1].CMBicaridine===15);pillCount=6");
assert.match(run('pillResults()'),/Bicaridine <strong>90u/);
assert.match(run('pillResults()'),/150 s at base rate.*30u .*2 pills/);
assert.match(run('pillIssue({CMEpinephrine:1})'),/IV-only/);
run("pillRecipes.push(['Test',{CMBicaridine:60},false,{key:'test'}]);pillRecipeIndex=pillRecipes.length-1;pillCount=9;persistPillRecipes();persistSaved()");
assert.match(run('pillResults()'),/1 x 8 pills.*480u.*1 x 1 pills/);
assert.equal(store['reagent-atlas.saved-plans.v1'],saved);
const wiz=boot(w,'#saved/a/b');
assert.equal(wiz('amount'),42);
assert.equal(wiz('selected'),'Bicaridine');
assert(!wiz("pillRecipes.some(p=>p[0]==='Test')"));
assert(boot(d)("pillRecipes.some(p=>p[0]==='Test')"));
console.log('Passed RMC14 data, synthesis, effects, pill batches and legacy storage isolation.');

// RMC14 property callbacks and triggered effects must survive data refreshes.
const overview=id=>run("tab='overview'; catalog(R."+id+")");
for(const r of Object.values(d.reagents)){
 const html=overview(r.id);
 assert.doesNotMatch(html,/NaN|undefined|Infinity/,r.id);
 for(const m of Object.values(r.metabolism))for(const e of m.effects){
  if(d.effectFiles[e.type])assert(html.includes(d.effectFiles[e.type]),r.id+' missing '+e.type);
 }
}
const bic=overview('CMBicaridine');
assert.match(bic,/25 Brute healing in 50 s/);
assert.match(bic,/Additional overdose effects at 30 u or more.*Deals 0.5 Heat/s);
assert.match(bic,/Additional critical effects at 50 u or more.*Deals 2.5 Heat.*Deals 1 Poison/s);
run('rmcReferenceDose=15');
assert.match(overview('CMBicaridine'),/75 Brute healing in 150 s/);
run('rmcReferenceDose=5');
assert.match(overview('CMInaprovaline'),/Prevents critical-state bleedout/);
assert.match(overview('CMDexalinPlus'),/Clears air loss/);
assert.match(overview('CMDexalin'),/Heals 1 total Airloss/);
assert.match(overview('CMClonexadone'),/below 210 K.*Heals 2.25 total Brute/s);
assert.match(overview('CMCryoxadone'),/50 Brute.*50 Burn.*75 Toxin/s);
assert.match(overview('CMEpinephrine'),/defibrillation.*20 each.*IV only.*10.5 u.*0.38 total Toxin/s);
assert.match(overview('CMImidazoline'),/Heals 1 eye damage.*Deals 1.5 total Toxin/s);
assert.match(overview('RMCUltrazine'),/Walking speed \u00d71\.3/);
assert.match(overview('RMCLexorin'),/Asphyxiation damage/);
console.log('Passed RMC14 effect cards, dose estimates, cumulative thresholds, cryo and event triggers.');

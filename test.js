const assert=require('node:assert/strict');
global.window={};require('./data.js');
const d=window.CHEM_DATA,p=require('./planner.js')(d);
assert(Object.keys(d.reagents).length>400);
assert(d.reactions.length>300);
for(const r of d.reactions){
 for(const k of [...Object.keys(r.reactants),...Object.keys(r.products)])assert(d.reagents[k],r.id+': '+k);
 for(const v of Object.values(r.products))assert(Number.isFinite(v));
}
assert.equal(d.reagents.Bicaridine.metabolism.Bloodstream.rate,.5);
assert.deepEqual(p.plan('Bicaridine',90).stock,{Oxygen:15,Carbon:60,Sugar:15});
assert.deepEqual(p.plan('Dylovene',90).stock,{Silicon:30,Nitrogen:30,Potassium:30});
assert.deepEqual(p.plan('DexalinPlus',90).catalysts,{Plasma:1});
assert.deepEqual(p.plan('Cream',90).stock,{Milk:180});
for(const id of Object.keys(d.reagents)){
 const a=p.plan(id,90);
 assert(Object.values(a.stock).every(n=>Number.isFinite(n)&&n>0),id);
}
assert.throws(()=>p.plan('Bicaridine',0));
console.log('Passed: integrity and all-reagent planning tests ('+Object.keys(d.reagents).length+' reagents).');
assert.deepEqual(d.lab.dispenserAmounts,[1,5,10,15,20,30,40,60,120]);
assert.deepEqual(d.lab.masterAmounts,d.lab.dispenserAmounts);
assert.deepEqual(d.lab.containers,{LargeBeaker:120,Jug:240});
assert.deepEqual(d.lab.hotplateContainers,['LargeBeaker']);
const pyra=p.practicalPlan('Pyrazine',90);
assert.equal(pyra.produced,90);
const fers=pyra.steps.find(s=>s.reaction.id==='Fersilicite');
assert.deepEqual(fers.inputs.map(x=>x.amount),[8,8]);
assert.equal(pyra.surplus.Fersilicite,1);
assert(p.recommendations(pyra,'Pyrazine').some(x=>x.amount===108&&x.label.includes('whole-ratio')));
const rounded=p.practicalPlan('Pyrazine',91);
assert.equal(rounded.produced,93);
const dip=p.practicalPlan('Diphenhydramine',300),final=dip.steps.at(-1);
const jugGroups=p.batchGroups(final,240);
assert.deepEqual(jugGroups.map(g=>[g.count,g.inputs[0].amount,g.products[0].amount]),[[2,40,120],[1,20,60]]);
assert(jugGroups.every(g=>g.inputs.reduce((n,x)=>n+x.amount,0)<=240));
assert(p.batchGroups(final,120).every(g=>g.inputs.reduce((n,x)=>n+x.amount,0)<=120));
assert.deepEqual(p.batchGroups(p.practicalPlan('Diphenhydramine',180).steps.at(-1),240).map(g=>[g.count,g.products[0].amount]),[[1,120],[1,60]]);
assert(p.recommendations(dip,'Diphenhydramine').some(x=>x.amount===300));
for(const id of Object.keys(d.reagents)){
 const a=p.practicalPlan(id,90);
 assert(Object.values(a.stock).every(Number.isInteger),id);
 assert(a.steps.every(s=>s.inputs.every(x=>Number.isInteger(x.amount))),id);
 for(const step of a.steps)for(const cap of Object.values(d.lab.containers)){
  const groups=p.batchGroups(step,cap);if(groups)for(const g of groups){
   assert(g.inputs.every(x=>Number.isInteger(x.amount)),id);
   assert(g.inputs.reduce((n,x)=>n+x.amount,0)<=cap+1e-8,id);
   assert(g.products.reduce((n,x)=>n+x.amount,0)+g.inputs.filter(x=>x.catalyst).reduce((n,x)=>n+x.amount,0)<=cap+1e-8,id);
  }
 }
}
console.log('Passed: source-derived lab sizes and button amounts, all-reagent whole input batches, Pyrazine rounding, capacity per mix, Diphenhydramine jug split.');
// Actual reaction overlaps, including partial synthesis and retained product.
const rx=id=>d.reactions.find(x=>x.id===id);
const hotAdvice=(id,amount=90,cap=120)=>p.heatingAdvice(p.practicalPlan(id,amount).steps.at(-1),cap);
const hotDip=hotAdvice('Diphenhydramine');
assert(hotDip.groups.every(g=>g.recommended.id==='Ethanol'&&g.recommended.hot===715.4&&g.excluded.some(x=>x.id==='Carbon'&&x.reason)&&g.excluded.some(x=>x.id==='Oil'&&x.reaction.id==='Ash'&&x.reaction.minTemp===520)));
assert.equal(hotAdvice('Ammonia').groups[0].recommended.id,'Nitrogen');
assert.equal(hotAdvice('Sigynate').groups[0].recommended.id,'Water');
assert.equal(hotAdvice('Insuzine').groups[0].recommended.id,'Silicon');
assert.equal(hotAdvice('Pyrazine').groups[0].recommended.hot,1033.8);
assert.equal(hotAdvice('Pyrazine').groups[0].recommended.id,'Dermaline');
assert(hotAdvice('Benzene').groups.every(g=>!g.recommended&&g.excluded.length===2));
// Synthetic heated fuel input verifies the global precaution even if the
// current game revision has no temperature-dependent fuel recipe.
const fuelStep=p.practicalPlan('Ammonia',40).steps.at(-1);
const fuelReaction={...fuelStep.reaction,id:'HeatingPrecautionTest',reactants:{WeldingFuel:{amount:3,catalyst:false},Nitrogen:{amount:1,catalyst:false}}};
const fuelAdvice=p.heatingAdvice({...fuelStep,reaction:fuelReaction,inputs:fuelStep.inputs.map(x=>x.id==='Hydrogen'?{...x,id:'WeldingFuel'}:x)},120);
assert(fuelAdvice.groups.every(g=>g.recommended?.id!=='WeldingFuel'&&g.excluded.some(x=>x.id==='WeldingFuel'&&x.reason)));
assert.match(hotAdvice('Ash').reason,/Single-ingredient/);
assert.equal(hotAdvice('Bicaridine'),null);
for(const r of d.reactions.filter(r=>r.minTemp>293.15&&Object.keys(r.products).length)){
 const id=Object.keys(r.products)[0],step=p.practicalPlan(id,90,r.id).steps.at(-1);
 if(!step||step.reaction.id!==r.id)continue;
 for(const cap of Object.values(d.lab.containers)){
  const advice=p.heatingAdvice(step,cap);
  for(const g of advice?.groups||[]){if(!g.recommended)continue;assert(g.recommended.final+1e-7>=r.minTemp,r.id);assert(g.recommended.final<=(r.maxTemp??Infinity),r.id);assert(!g.excluded.some(x=>x.id===g.recommended.id));assert(!['Hydrogen','Carbon','WeldingFuel'].includes(g.recommended.id),r.id);}
 }
}
console.log('Passed: heating recommendations and temperature ranges, including oil decomposition and unequal inputs.');
const inaproRisks=p.mixingRisks(rx('Inaprovaline'));
assert(inaproRisks.some(x=>x.kind==='product'&&x.reaction.id==='Bicaridine'&&x.sharedInputs.includes('Carbon')));
assert.deepEqual(p.suggestedLast(rx('Inaprovaline'),inaproRisks),['Carbon']);
for(const [id,rival] of [['Puncturase','BicarPuncturase'],['Bruizine','BicarBruizine'],['Lacerinol','BicarLacerinol']]){
 const risks=p.mixingRisks(rx(id));
 assert(risks.some(x=>x.reaction.id===rival&&x.reaction.products.Razorium>0));
 assert.deepEqual(p.suggestedLast(rx(id),risks),['Bicaridine']);
}
assert(p.mixingRisks(rx('Posca')).some(x=>x.kind==='input'&&x.reaction.id==='Saline'));
assert(p.suggestedLast(rx('Posca'),p.mixingRisks(rx('Posca'))).includes('TableSalt'));
const dipRisks=p.mixingRisks(rx('Diphenhydramine'));
assert(dipRisks.some(x=>x.reaction.id==='Ash'&&!x.onPath));
assert(!dipRisks.some(x=>x.reaction.equipment.length));
assert.deepEqual(p.mixingRisks(rx('Dylovene')),[]);
const cotton=rx('CreateDoughCotton');
assert(p.mixingRisks(cotton).some(x=>x.reaction.id==='CreateDough'));
assert(!p.mixingRisks(cotton,[{inputs:Object.entries(cotton.reactants).map(([id,v])=>({id,amount:v.amount})),products:[]}]).some(x=>x.reaction.id==='CreateDough'));
for(const r of d.reactions)p.mixingRisks(r);
console.log('Passed: competing input/product reactions, last-transfer suggestions, temperature and equipment filtering, quantized batch thresholds.');




const snake=d.sources.Toxin.find(s=>s.entity==='FoodMeatSnake'&&s.method==='Grind');
assert(snake);assert.equal(snake.amount,2);
assert.equal(snake.mixture.Fat,3);
assert.equal(d.gases.Plasma.ratio,0.2137);
assert.equal(Object.keys(d.gases).length,9);
assert(d.sources.Bicaridine.some(s=>s.plant==='PoppyPlants'&&s.amount===3&&s.max===20));
const carbon=p.plan('Carbon',20,'CarbonDioxideBreakdown',false);
assert.equal(carbon.stock.CarbonDioxide,60);
assert.equal(carbon.acquisitions[0].source.method,'Gas condenser');
assert.equal(carbon.steps[0].reaction.equipment[0],'Electrolysis');
const centrifuge=p.plan('Carbon',20,'NutrimentBreakdown',false);
assert.equal(centrifuge.stock.Nutriment,50);
assert.equal(centrifuge.steps[0].reaction.equipment[0],'Centrifuge');
const plasma=p.plan('Plasma',20,'',false);
assert.equal(plasma.acquisitions[0].source.method,'Gas condenser');
// A normal synthesis must take precedence over the optional gas condenser.
assert(!p.base.has('Ammonia'));
const ammoniaPlan=p.practicalPlan('Ammonia',40);
assert.deepEqual(ammoniaPlan.stock,{Hydrogen:30,Nitrogen:10});
assert.deepEqual(ammoniaPlan.steps.map(s=>s.reaction.id),['Ammonia']);
assert.equal(ammoniaPlan.steps[0].reaction.minTemp,370);
for(const id of ['Diethylamine','Diphenhydramine']){
 const plan=p.practicalPlan(id,90);
 assert(plan.steps.some(s=>s.reaction.id==='Ammonia'),id);
 assert(plan.steps.findIndex(s=>s.reaction.id==='Ammonia')<plan.steps.findIndex(s=>s.reaction.id==='Diethylamine'),id);
 assert(!Object.hasOwn(plan.stock,'Ammonia'),id);
 assert(!plan.acquisitions.some(a=>a.id==='Ammonia'&&a.source.method==='Gas condenser'),id);
}
const ammoniaGas=p.sourceOptions('Ammonia').findIndex(s=>s.method==='Gas condenser');
assert(ammoniaGas>=0);
assert.equal(p.practicalPlan('Ammonia',40,'source:'+ammoniaGas).acquisitions[0].source.method,'Gas condenser');
console.log('Passed: ammonia synthesis for direct and intermediate plans, with optional condenser route retained.');
// Zombie Blood is assigned by the zombification system, not an entity prototype.
const ambuzol=p.practicalPlan('Ambuzol',40);
assert.equal(ambuzol.produced,40);
assert.equal(ambuzol.stock.ZombieBlood,20);
assert(!Object.hasOwn(ambuzol.stock,'Ambuzol'));
assert.deepEqual(ambuzol.steps.at(-1).inputs.map(x=>[x.id,x.amount]),[['Ultravasculine',10],['Mannitol',20],['Romerodone',10]]);
assert.equal(ambuzol.steps.at(-1).reaction.id,'Ambuzol');
assert(ambuzol.steps.some(s=>s.reaction.id==='ZombieBloodBreakdown'&&s.reaction.equipment.includes('Centrifuge')));
assert(ambuzol.steps.some(s=>s.reaction.id==='Ultravasculine'));
assert(ambuzol.steps.some(s=>s.reaction.id==='Mannitol'));
assert(ambuzol.acquisitions.some(a=>a.id==='ZombieBlood'&&a.source.variableVolume&&a.source.entity==='ZombieComponent'));
assert.equal(p.practicalPlan('Ambuzol',90).produced,92);
const ambuzolSource=p.sourceOptions('Ambuzol').findIndex(s=>s.entity==='ChemistryBottleAmbuzol');
assert(ambuzolSource>=0);
assert.equal(p.practicalPlan('Ambuzol',30,'source:'+ambuzolSource).steps.length,0);
console.log('Passed: Ambuzol automatic synthesis, zombie blood centrifugation, ingredient amounts and optional direct acquisition.');
let i=p.sourceOptions('Toxin').findIndex(s=>s.entity==='FoodMeatSnake');
assert.equal(p.plan('Toxin',20,'source:'+i,false).acquisitions[0].source.entity,'FoodMeatSnake');
for(const id of Object.keys(d.reagents)){
 const a=p.plan(id,90,'',false);
 assert(Object.values(a.stock).every(n=>Number.isFinite(n)&&n>0),id);
}
console.log('Passed: inherited sources, potency, condenser, centrifuge, direct source selection and dispenser-free planning.');
// DOM-independent smoke test executes the actual event handlers and rendered HTML.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const elems={},handlers={};
const element=id=>elems[id]??={innerHTML:'',textContent:'',value:'',checked:true,classList:{toggle(){}},addEventListener(){}};
const storage={};const localStorage={getItem:k=>storage[k]??null,setItem:(k,v)=>{storage[k]=v}};
const ctx={console,window:{CHEM_DATA:d,addEventListener(){},localStorage},document:{getElementById:element,addEventListener:(k,v)=>handlers[k]=v},location:{hash:'#Toxin'},makePlanner:require('./planner.js')};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),ctx);
const heatHtml=vm.runInContext("heatingDetails(P.practicalPlan('Diphenhydramine',90).steps.at(-1))",ctx);
assert.match(heatHtml,/Heat 1 u of ethanol to ~715.4 K/i);
assert.match(heatHtml,/Avoid preheating: oil \(Ash reaction at 520 K\)/i);
assert.match(heatHtml,/ChemMaster buffer/);
assert.doesNotMatch(heatHtml,/Do not preheat Hydrogen, Carbon or Welding Fuel/);
assert.match(heatHtml,/carbon \(1u shortcut: overheating and unintended Benzene formation\)/i);
const ammoniaHeat=vm.runInContext("heatingDetails(P.practicalPlan('Ammonia',40).steps.at(-1))",ctx);
assert.match(ammoniaHeat,/Avoid preheating: hydrogen \(1u shortcut: overheating and unintended Benzene formation\)/i);
const sigynateHeat=vm.runInContext("heatingDetails(P.practicalPlan('Sigynate',90).steps.at(-1))",ctx);
assert.doesNotMatch(sigynateHeat,/Avoid preheating|Hydrogen, Carbon or Welding Fuel|Benzene/);
assert.match(vm.runInContext("heatingDetails(P.practicalPlan('Benzene',90).steps.at(-1))",ctx),/No suitable ingredient found/);
function click(dataset={},id=''){handlers.click({target:{closest:()=>({dataset,id})}});}
// Preserve game data while consistently capitalizing the catalog sidebar.
const sidebar=element('reagentList').innerHTML;
for(const r of Object.values(d.reagents)){
 const display=r.name.replace(/^./u,c=>c.toUpperCase());
 assert(sidebar.includes('data-select="'+r.id+'"') && sidebar.includes(display.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')+'</a>'),r.id);
}
assert.equal(d.reagents.Blood.name,'blood');
assert(sidebar.includes('EZ nutrient</a>'));
console.log('Passed: consistent sidebar capitalization without changing reagent data.');
click({tab:'sources'});assert(element('content').innerHTML.includes('raw snake meat'));
assert(element('content').innerHTML.includes('Full mixture'));click({sourceRoute:'source:'+i});
assert(element('plan').innerHTML.includes('raw snake meat'));
click({select:'Carbon'});click({},'openCatalog');click({tab:'sources'});assert(element('content').innerHTML.includes('Carbon Dioxide Breakdown'));
click({sourceRoute:'CarbonDioxideBreakdown'});assert(element('plan').innerHTML.includes('Gas condenser'));assert(element('plan').innerHTML.includes('Electrolysis'));
click({select:'Bicaridine'});click({},'openCatalog');click({tab:'recipes'});assert(element('content').innerHTML.includes('inaprovaline'));
console.log('Passed: UI smoke tests for sources, recipes and source-to-planner navigation.');


const bottles=d.sources.Toxin.filter(x=>x.entity==='ChemistryBottleToxin');
assert.equal(bottles.length,1);
assert.equal(bottles[0].method,'Draw / Pour');
assert.equal(bottles[0].amount,30);
assert.deepEqual([...bottles[0].methods].sort(),['Draw','Pour']);
const toxinLoc=d.locations.ChemistryBottleToxin;
assert(toxinLoc.some(x=>x.name==='ChemVend'&&x.kind==='Vending machine'&&x.detail.includes('Contraband stock')&&x.detail.includes('1 per machine')));
assert(toxinLoc.some(x=>x.name==='SyndieJuice'));
assert(toxinLoc.some(x=>x.kind==='Starting equipment'&&x.name==='Syndicate Reinforcement Medic'));
assert(toxinLoc.some(x=>x.kind==='Container contents'&&x.name.includes("smuggler's satchel")&&x.random));
assert(d.locations.ReagentSlimeToxin.some(x=>x.kind==='Anomaly spawn'&&x.detail.includes('Supercritical')));
assert(d.locations.FoodMeatSnake.some(x=>x.kind==='Butcher / refine'&&x.name==='snake'));
assert(d.locations.TrashCherryPit.some(x=>x.kind==='After eating / edible trash'&&x.name==='cherry'));
assert(d.locations.TrashCherryPit.some(x=>x.kind==='Hydroponics'&&x.name==='cherry tree'));
assert(d.locations.Plasma.some(x=>x.kind==='Atmospherics'&&x.name==='plasma canister'));
click({select:'Toxin'});click({},'openCatalog');click({tab:'sources'});
assert(element('content').innerHTML.includes('Where to find'));
assert(element('content').innerHTML.includes('ChemVend'));
assert(element('content').innerHTML.includes('Contraband stock'));
assert(element('content').innerHTML.includes('anomaly (Liquid)'));
assert(element('content').innerHTML.includes('smuggler'));
const bottleIdx=p.sourceOptions('Toxin').findIndex(x=>x.entity==='ChemistryBottleToxin');
click({sourceRoute:'source:'+bottleIdx});
assert(element('plan').innerHTML.includes('ChemVend'));
assert(element('plan').innerHTML.includes('Where to find'));
console.log('Passed: provenance lookup, vending/contraband, nested loot, starting gear, anomalies, butchering, plant routes, condenser, deduplication and source-to-planner UI.');


const hasRecipes=id=>Boolean(p.byProduct[id]?.length);
const hasUses=id=>d.reactions.some(r=>Object.hasOwn(r.reactants,id))||d.itemRecipes.some(r=>Object.hasOwn(r.reagents,id));
const both=Object.keys(d.reagents).find(id=>hasRecipes(id)&&hasUses(id));
const usagesOnly=Object.keys(d.reagents).find(id=>!hasRecipes(id)&&hasUses(id));
const recipesOnly=Object.keys(d.reagents).find(id=>hasRecipes(id)&&!hasUses(id));
const neither=Object.keys(d.reagents).find(id=>!hasRecipes(id)&&!hasUses(id));
assert(both&&usagesOnly&&recipesOnly&&neither);
const currentTab=()=>vm.runInContext('tab',ctx);
click({},'openCatalog');click({select:both});click({tab:'uses'});
click({chem:usagesOnly});assert.equal(currentTab(),'uses');
click({chem:recipesOnly});assert.equal(currentTab(),'recipes');
assert(!element('content').innerHTML.includes('data-tab="uses"'));
click({select:both});click({tab:'recipes'});
click({chem:recipesOnly});assert.equal(currentTab(),'recipes');
click({chem:usagesOnly});assert.equal(currentTab(),'uses');
assert(!element('content').innerHTML.includes('data-tab="recipes"'));
click({select:both});click({tab:'recipes'});click({chem:neither});
assert.equal(currentTab(),'overview');
assert(!element('content').innerHTML.includes('data-tab="recipes"'));
assert(!element('content').innerHTML.includes('data-tab="uses"'));
click({select:both});click({tab:'recipes'});click({select:both});assert.equal(currentTab(),'recipes');
console.log('Passed: recipe and usage navigation, fallbacks, sidebar selection, and hidden empty tabs.');



const sutures=d.itemRecipes.find(x=>x.id==='RecipeMedicatedSuture');
assert.deepEqual(sutures.reagents,{TranexamicAcid:20,Cryptobiolin:20});
assert.equal(sutures.time,10);
assert.equal(sutures.output.amount,10);
assert.equal(sutures.output.stackSize,10);
assert.equal(sutures.inputs.find(x=>x.id==='Brutepack').stackSize,10);
assert.equal(sutures.inputs.find(x=>x.id==='Cloth').stackSize,30);
assert.deepEqual(sutures.inputs.map(x=>[x.id,x.amount,x.unit]),[['FoodPoppy',1,'items'],['Brutepack',10,'stack units'],['Cloth',1,'stack units']]);
const mesh=d.itemRecipes.find(x=>x.id==='RecipeRegenerativeMesh');
assert.deepEqual(mesh.reagents,{Sigynate:20,Dermaline:20});
assert.equal(mesh.output.amount,10);
assert.equal(mesh.inputs.find(x=>x.id==='Ointment').amount,10);
assert(d.itemRecipes.filter(x=>x.kind==='Microwave').length>=84);
assert(d.itemRecipes.some(x=>x.kind==='Food assembly'&&x.reagents.Mayo.min===3&&x.reagents.Mayo.max===7));
assert(d.itemRecipes.some(x=>x.construction&&x.reagents.WeldingFuel.min===40));
for(const r of d.itemRecipes) for(const id of Object.keys(r.reagents)) assert(d.reagents[id],r.id+': '+id);
assert(!d.reactions.some(x=>x.id===sutures.id));
click({select:'TranexamicAcid'});click({tab:'uses'});
let html=element('content').innerHTML;
for(const s of ['medicated suture','Microwave','10 s','poppy','bruise pack','cloth','1 full stack (10 units)','1 unit','20 u','data-chem="Cryptobiolin"'])assert(html.includes(s),s);
click({chem:'Cryptobiolin'});assert.equal(currentTab(),'uses');
assert(element('content').innerHTML.includes('medicated suture'));
click({select:'Dermaline'});click({tab:'uses'});
assert(element('content').innerHTML.includes('regenerative mesh'));
click({select:'Mayo'});click({tab:'uses'});
assert(element('content').innerHTML.includes('Food assembly'));
click({select:'WeldingFuel'});click({tab:'uses'});
assert(element('content').innerHTML.includes('Construction requirement'));
assert(!element('content').innerHTML.includes('undefined u'));
assert.equal(vm.runInContext('itemQuantity({amount:25,unit:"stack units",stackSize:10})',ctx),'2 full stacks + 5 units (25 total)');
assert.equal(vm.runInContext('itemQuantity({amount:60,unit:"stack units",stackSize:30})',ctx),'2 full stacks (60 units)');
assert.equal(vm.runInContext('itemQuantity({amount:5,unit:"stack units",stackSize:30})',ctx),'5 units');
assert.equal(vm.runInContext('itemQuantity({amount:1,unit:"stack units",stackSize:null})',ctx),'1 unit');
console.log('Passed: microwave medical and food item recipes, food assembly, construction conditions, full and partial stack formatting and item-only usage navigation.');

assert.deepEqual(d.damageGroups.Burn,['Heat','Shock','Cold','Caustic']);
assert.deepEqual(d.damageGroups.Brute,['Blunt','Slash','Piercing']);
assert.equal(d.reagents.Aloxadone.worksOnTheDead,true);
assert.equal(d.reagents.Aloxadone.metabolism.Bloodstream.effects[1].fields.damage.Burn,-6);
click({select:'Aloxadone'});click({tab:'overview'});
html=element('content').innerHTML;
for(const s of ['Works on dead patients','80 kJ','Heals 6 total Burn damage per 0.5 u metabolized','Heat <strong>≈ 1.5','Shock <strong>≈ 1.5','Cold <strong>≈ 1.5','Caustic <strong>≈ 1.5','273.15 K (0 °C)','redistributed','Prototype fields','max: 273.15'])assert(html.includes(s),s);
click({select:'Bicaridine'});click({tab:'overview'});
html=element('content').innerHTML;
for(const s of ['Overdose damage threshold: 15 u','at least 15 u','at least 30 u','Heals 1.5 total Brute damage per 0.5 u metabolized','Blunt <strong>≈ 0.5','Slash <strong>≈ 0.5','Piercing <strong>≈ 0.5','2% chance'])assert(html.includes(s),s);
click({select:'Sigynate'});click({tab:'overview'});
html=element('content').innerHTML;
assert(html.includes('Overdose damage threshold: 16 u'));
assert(html.includes('Arithrazine')||html.includes('arithrazine'));
assert(html.includes('at least 1 u'));
assert(html.includes('Heals 1.25 Caustic damage per 0.25 u metabolized'));
click({select:'Dylovene'});click({tab:'overview'});
html=element('content').innerHTML;
assert(html.includes('Overdose damage threshold: 20 u'));
assert(html.includes('Dose-triggered effects from 15 u'));
assert(html.includes('at least 20 u'));
assert(html.includes('2% chance'));
vm.runInContext('for(const r of Object.values(R)) {tab="overview";catalog(r);}',ctx);
console.log('Passed: group healing distribution, direct damage, temperature, overdose and interaction thresholds, original snippets and all-reagent effect rendering.');

// Exercise the saved-plan workflow using the real click/change handlers.
const state=expr=>vm.runInContext(expr,ctx);
element('savedTab').onclick();
assert(element('content').innerHTML.includes('Saved plans'));
element('newSavedFolder').value='Round-start medical';
click({},'createSavedFolder');
const round=state('activeFolder');
assert(element('content').innerHTML.includes('Round-start medical'));
element('newSavedFolder').value='Med nukie';
click({},'createSavedFolder');
const nukie=state('activeFolder');
assert.notEqual(round,nukie);
click({select:'Bicaridine'});click({},'openPlanner');
element('desiredAmount').value='120';element('route').value='Bicaridine';element('dispenserToggle').checked=true;
handlers.change({target:{id:'desiredAmount'}});
click({},'toggleSavePlan');
element('saveFolder').value=round;element('savePlanLabel').value='Round start brute';
element('desiredAmount').value='120';element('route').value='Bicaridine';element('dispenserToggle').checked=true;
click({},'commitSavedPlan');
assert.equal(state('folderById("'+round+'").plans[0].amount'),120);
assert.equal(state('folderById("'+round+'").plans[0].route.id'),'Bicaridine');
assert(element('content').innerHTML.includes('Saved to Round-start medical'));
click({},'viewSavedPlans');
const firstPlan=state('folderById("'+round+'").plans[0].id');
click({openPlan:firstPlan,planFolder:round});
assert.equal(state('mode'),'synthesis');
assert.equal(state('selected'),'Bicaridine');
assert.equal(state('amount'),120);
assert.equal(state('recipe'),'Bicaridine');
assert(element('content').innerHTML.includes('Update saved plan'));
element('desiredAmount').value='150';element('route').value='Bicaridine';element('dispenserToggle').checked=false;
click({},'updateSavedPlan');
assert.equal(state('folderById("'+round+'").plans[0].amount'),150);
assert.equal(state('folderById("'+round+'").plans[0].dispenser'),false);
// Resaving from the library to the same folder must reuse the existing ID.
click({},'openCatalog');click({},'openPlanner');click({},'toggleSavePlan');
assert(element('content').innerHTML.includes('Round-start medical (updates existing plan)'));
element('saveFolder').value=round;element('savePlanLabel').value='';
element('desiredAmount').value='180';element('route').value='';element('dispenserToggle').checked=true;
click({},'commitSavedPlan');
assert.equal(state('folderById("'+round+'").plans.length'),1);
assert.equal(state('folderById("'+round+'").plans[0].id'),firstPlan);
assert.equal(state('openedPlan.id'),firstPlan);
assert.equal(state('folderById("'+round+'").plans[0].amount'),180);
assert.equal(state('folderById("'+round+'").plans[0].route.kind'),'auto');
assert.equal(state('folderById("'+round+'").plans[0].dispenser'),true);
assert.equal(state('folderById("'+round+'").plans[0].label'),'Round start brute');
assert(element('content').innerHTML.includes('Updated Round start brute in Round-start medical'));
click({},'toggleSavePlan');element('saveFolder').value=round;element('savePlanLabel').value='New name';
element('desiredAmount').value='150';element('route').value='Bicaridine';element('dispenserToggle').checked=false;
click({},'commitSavedPlan');
assert.equal(state('folderById("'+round+'").plans.length'),1);
assert.equal(state('folderById("'+round+'").plans[0].label'),'New name');
click({},'toggleSavePlan');element('saveFolder').value=round;element('savePlanLabel').value='Round start brute';
click({},'commitSavedPlan');
click({},'toggleSavePlan');element('saveFolder').value=nukie;element('savePlanLabel').value='';
click({},'commitSavedPlan');
assert.equal(state('folderById("'+nukie+'").plans.length'),1);
assert.notEqual(state('openedPlan.id'),firstPlan);
assert.equal(state('folderById("'+round+'").plans[0].amount'),150);
const independentCopy=state('openedPlan.id');
click({},'viewSavedPlans');click({removePlan:independentCopy,planFolder:nukie});
console.log('Passed: same-folder reagent saving updates in place, preserves custom names by default and allows copies in other folders.');
click({select:'Toxin'});click({tab:'sources'});
const sourceIdx=p.sourceOptions('Toxin').findIndex(x=>x.entity==='ChemistryBottleToxin');
assert(sourceIdx>=0);
click({sourceRoute:'source:'+sourceIdx});click({},'toggleSavePlan');
element('desiredAmount').value='30';element('route').value='source:'+sourceIdx;element('dispenserToggle').checked=false;element('saveFolder').value=nukie;element('savePlanLabel').value='Example source route';
click({},'commitSavedPlan');
const sourcePlan=state('folderById("'+nukie+'").plans[0].id');
assert.equal(state('folderById("'+nukie+'").plans[0].route.kind'),'source');
click({},'viewSavedPlans');click({openPlan:sourcePlan,planFolder:nukie});
assert.equal(state('recipe'),'source:'+sourceIdx);
assert.equal(state('amount'),30);
assert.equal(state('useDispenser'),false);
click({},'viewSavedPlans');
element('renameSavedFolder').value='Second folder';click({},'commitRenameFolder');
assert(element('content').innerHTML.includes('Second folder'));
assert.equal(JSON.parse(storage['reagent-atlas.saved-plans.v1']).folders.length,2);
// Reload into a fresh JS context with the same browser storage.
const reloadCtx={console,window:{CHEM_DATA:d,addEventListener(){},localStorage},document:{getElementById:element,addEventListener(){}},location:{hash:''},makePlanner:require('./planner.js')};
vm.createContext(reloadCtx);vm.runInContext(fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),reloadCtx);
assert.equal(vm.runInContext('savedFolders.find(f=>f.name==="Round-start medical").plans[0].amount',reloadCtx),150);
assert.equal(vm.runInContext('savedFolders.find(f=>f.name==="Second folder").plans[0].route.kind',reloadCtx),'source');
assert.equal(vm.runInContext('restoreRoute(savedFolders.find(f=>f.name==="Second folder").plans[0])',reloadCtx),'source:'+sourceIdx);
assert.throws(()=>state('validSaved({version:1,folders:[{id:"x",name:"x",plans:[{id:"a",amount:-1}]}]})'));
click({removePlan:sourcePlan,planFolder:nukie});
assert.equal(state('folderById("'+nukie+'").plans.length'),0);
click({},'requestDeleteFolder');assert(element('content').innerHTML.includes('Delete Second folder'));
click({},'confirmDeleteFolder');assert.equal(state('savedFolders.length'),1);
console.log('Passed: saved-plan folders, reaction and stable source routes, quantities and dispenser settings, updates, renaming, persistence, validation and deletion.');
// New saved plans with a blank optional name should use the capitalized title.
click({select:'Pyrazine'});click({},'openPlanner');click({},'toggleSavePlan');
assert(element('content').innerHTML.includes('placeholder="Pyrazine"'));
element('saveFolder').value=round;element('savePlanLabel').value='';
element('desiredAmount').value='90';element('route').value='';element('dispenserToggle').checked=true;
click({},'commitSavedPlan');
const autoPlan=state('folderById("'+round+'").plans.at(-1).id');
assert.equal(state('folderById("'+round+'").plans.at(-1).label'),'');
click({},'viewSavedPlans');
assert.equal(state('lastOpened'),null);
assert(!element('content').innerHTML.includes('last-opened'));
assert(element('content').innerHTML.includes('<strong>Pyrazine</strong>'));
assert(element('content').innerHTML.includes('<strong>Round start brute</strong>'));
click({openPlan:autoPlan,planFolder:round});click({},'viewSavedPlans');
assert.equal(state('lastOpened.id'),autoPlan);
assert(element('content').innerHTML.includes('last-opened'));
click({removePlan:autoPlan,planFolder:round});
console.log('Passed: saving a new plan does not highlight it; opening an existing plan still does.');
assert.equal(state('folderById("'+round+'").plans.length'),1);
console.log('Passed: new default saved plan titles and unchanged custom titles.');

(async()=>{
 const current=JSON.parse(storage['reagent-atlas.saved-plans.v1']);
 const file={size:JSON.stringify(current).length,text:async()=>JSON.stringify(current)};
 ctx.testImport=file;
 await state('importSaved(testImport)');
 assert.equal(state('savedFolders.length'),1);
 assert.equal(state('savedFolders[0].plans.length'),1);
 assert(element('content').innerHTML.includes('Backup imported'));
 const incoming={version:1,folders:[{id:'other-folder',name:'Imported plan folder',plans:[{id:'other-plan',label:'Old reaction',reagent:'Bicaridine',amount:10,dispenser:true,route:{kind:'reaction',id:'UnavailableReaction',label:'Old route'}}]}]};
 ctx.testImport={size:JSON.stringify(incoming).length,text:async()=>JSON.stringify(incoming)};
 await state('importSaved(testImport)');
 const imported=state('savedFolders.find(f=>f.name==="Imported plan folder").id');
 const stale=state('folderById("'+imported+'").plans[0].id');
 click({openPlan:stale,planFolder:imported});
 assert.equal(state('recipe'),'');
 assert(element('content').innerHTML.includes('unavailable in this revision'));
 console.log('Passed: backup import, duplicate avoidance and explicit missing-route fallback.');

 // Independent history/DOM fixture for mouse dragging and browser Back/Forward.
 const fixture={version:1,folders:[{id:'medical',name:'Round start medical',plans:[
  {id:'pyra',reagent:'Pyrazine',label:'',amount:60,dispenser:true,route:{kind:'auto',label:'Automatic'}},
  {id:'dylo',reagent:'Dylovene',label:'',amount:90,dispenser:true,route:{kind:'auto',label:'Automatic'}},
  {id:'bica',reagent:'Bicaridine',label:'',amount:120,dispenser:true,route:{kind:'auto',label:'Automatic'}}
 ]},{id:'other',name:'Other',plans:[]}]};
 const dataStore={'reagent-atlas.saved-plans.v1':JSON.stringify(fixture)};
 const browserStorage={getItem:k=>dataStore[k]??null,setItem:(k,v)=>{dataStore[k]=v}};
 const events={},webEvents={},dom={};
 const el=id=>dom[id]??={innerHTML:'',textContent:'',value:'',checked:true,classList:{toggle(){},add(){},remove(){}},addEventListener(){},scrollIntoView(){},focus(){}};
 const loc={hash:'#Pyrazine'},entries=[{hash:loc.hash,state:null}];
 let pos=0;
 const history={get state(){return entries[pos].state},
  pushState(state,_,hash){entries.splice(pos+1);entries.push({hash,state});pos++;loc.hash=hash},
  replaceState(state,_,hash){entries[pos]={hash,state};loc.hash=hash},
  back(){if(pos>0){loc.hash=entries[--pos].hash;webEvents.popstate();webEvents.hashchange()}},
  forward(){if(pos+1<entries.length){loc.hash=entries[++pos].hash;webEvents.popstate();webEvents.hashchange()}}};
 const navCtx={console,window:{CHEM_DATA:d,localStorage:browserStorage,history,addEventListener:(k,v)=>webEvents[k]=v,scrollTo(){}},document:{getElementById:el,addEventListener:(k,v)=>events[k]=v},location:loc,makePlanner:require('./planner.js')};
 vm.createContext(navCtx);vm.runInContext(fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),navCtx);
 const nstate=e=>vm.runInContext(e,navCtx),nclick=(dataset={},id='')=>events.click({target:{closest:()=>({dataset,id})}});
 el('savedTab').onclick();
 assert.equal(loc.hash,'#saved/medical');
 assert(el('content').innerHTML.includes('<strong>Pyrazine</strong>'));
 assert(el('content').innerHTML.includes('<strong>Dylovene</strong>'));
 assert.equal(nstate('folderById("medical").plans[0].label'),'');
 const totals=JSON.parse(nstate('JSON.stringify(folderTotals(folderById("medical")))'));
 assert.deepEqual(totals.made,{Fersilicite:10,Leporazine:20,Kelotane:8,Dermaline:21,Pyrazine:60,Dylovene:90,Inaprovaline:60,Bicaridine:120});
 assert.equal(totals.needed.Carbon,104);
 assert.equal(totals.needed.Silicon,39);
 assert.equal(totals.needed.Oxygen,27);
 assert.equal(totals.intermediate.Inaprovaline,60);
 assert.equal(totals.intermediate.Leporazine,20);
 assert.equal(totals.catalysts.Plasma,1);
 assert.match(el('content').innerHTML,/Intermediate reagents made/);
 const folderSummaryHtml=el('content').innerHTML.split('id="folderSummary"')[1];
 assert(folderSummaryHtml.indexOf('Total starting reagents needed')<folderSummaryHtml.indexOf('Intermediate reagents made'));
 assert(folderSummaryHtml.indexOf('Intermediate reagents made')<folderSummaryHtml.indexOf('Total made'));
 const directSummary=nstate('folderSummary({name:"Test",plans:[{reagent:"Water",amount:10,route:{kind:"auto"},dispenser:true}]})');
 assert(directSummary.indexOf('Obtain directly / references')<directSummary.indexOf('Total made'));
 assert.match(el('content').innerHTML,/Reusable catalysts:/);
 const shared=JSON.parse(nstate('JSON.stringify(folderTotals({plans:["DexalinPlus","Leporazine","Pyrazine"].map(reagent=>({reagent,amount:90,route:{kind:"auto"},dispenser:true}))}))'));
 assert.equal(shared.needed.Plasma,1);
 assert.equal(shared.catalysts.Plasma,1);
 assert.equal(shared.intermediate.Leporazine,30);
 assert.equal(shared.made.Leporazine,120);
 const plasmaDirect=JSON.parse(nstate('JSON.stringify(folderTotals({plans:["DexalinPlus","Leporazine","Plasma"].map(reagent=>({reagent,amount:90,route:{kind:"auto"},dispenser:true}))}))'));
 assert.equal(plasmaDirect.needed.Plasma,91);
 assert.equal(plasmaDirect.direct.Plasma,90);
 const sharedAcid=p.practicalPlan('Ultravasculine',90);
 const reusedAcid=p.practicalPlan('Ultravasculine',90,'',true,sharedAcid.catalysts);
 assert.equal(reusedAcid.catalysts.PhosphoricAcid,1);
 assert(!Object.hasOwn(reusedAcid.stock,'Plasma'));
 assert(!reusedAcid.steps.some(s=>s.target==='PhosphoricAcid'));
 assert.equal(sharedAcid.stock.Plasma,1);
 assert.equal(p.practicalPlan('DexalinPlus',90).stock.Plasma,1);
 console.log('Passed: folder catalyst reuse, direct plasma amounts, synthesized catalyst reuse and intermediate outputs.');
 assert.deepEqual(totals.direct,{});
 assert(el('content').innerHTML.includes('id="folderSummary"'));
 assert.match(el('content').innerHTML,/Total made <span class="muted">\(389 u\)/);
 assert.match(el('content').innerHTML,/Total starting reagents needed/);
 const special=JSON.parse(nstate('JSON.stringify(folderTotals({plans:[{reagent:"Pyrazine",amount:91,route:{kind:"auto"},dispenser:true},{reagent:"Water",amount:10,route:{kind:"auto"},dispenser:true},{reagent:"MissingReagent",amount:5,route:{kind:"auto"},dispenser:true},{reagent:"Dylovene",amount:3,route:{kind:"reaction",id:"OldRoute"},dispenser:true}]}))'));
 assert.equal(special.made.Pyrazine,93);
 assert.equal(special.made.Dylovene,3);
 assert.equal(special.direct.Water,10);
 assert(!Object.hasOwn(special.made,'Water'));
 const grossDylo=JSON.parse(nstate('JSON.stringify(folderTotals({plans:[{reagent:"Dylovene",amount:240,route:{kind:"auto"},dispenser:true},{reagent:"Arithrazine",amount:90,route:{kind:"auto"},dispenser:true}]}))'));
 assert.equal(grossDylo.intermediate.Dylovene,24);
 assert.equal(grossDylo.made.Dylovene,264);
 const grossByproducts=JSON.parse(nstate('JSON.stringify(folderTotals({plans:[{reagent:"Ambuzol",amount:40,route:{kind:"auto"},dispenser:true}]}))'));
 assert.equal(grossByproducts.made.Protein,5);
 assert.equal(grossByproducts.made.Mold,5);
 console.log('Passed: gross synthesis production includes intermediate and final quantities, by-products, and excludes direct acquisitions.');
 assert.equal(special.notices.length,2);
 assert.deepEqual(JSON.parse(nstate('JSON.stringify(folderTotals(folderById("other")))')).needed,{});
 console.log('Passed: selected folder reagent totals, shared starting inputs, rounded output, direct acquisition, missing routes and empty folders.');
 console.log('Passed: older automatically named saved plans display capitalized titles without modifying storage.');
 assert(el('content').innerHTML.includes('draggable="true"'));
 const handle={dataset:{dragPlan:'bica',planFolder:'medical'}};
 const row={dataset:{savedRow:'pyra',rowFolder:'medical'},getBoundingClientRect:()=>({top:0,height:100}),classList:{add(){},remove(){}}};
 const transfer={setData(){}};
 // Folder handles reorder the folder list independently of the plans inside it.
 assert(el('content').innerHTML.includes('data-drag-folder="medical"'));
 const folderHandle={dataset:{dragFolder:'medical'}};
 const folderRow={dataset:{savedFolderRow:'other'},getBoundingClientRect:()=>({top:0,height:100}),classList:{add(){},remove(){}}};
 events.dragstart({target:{closest:()=>folderHandle},dataTransfer:transfer});
 events.dragover({target:{closest:()=>folderRow},clientY:90,preventDefault(){},dataTransfer:transfer});
 events.drop({target:{closest:()=>folderRow},clientY:90,preventDefault(){}});
 assert.equal(nstate('savedFolders.map(f=>f.id).join(",")'),'other,medical');
 assert.equal(JSON.parse(dataStore['reagent-atlas.saved-plans.v1']).folders.map(f=>f.id).join(','),'other,medical');
 assert.equal(nstate('activeFolder'),'medical');assert.equal(loc.hash,'#saved/medical');
 assert.equal(nstate('folderById("medical").plans.map(p=>p.id).join(",")'),'pyra,dylo,bica');
 const reorderedDom={};const reorderedEl=id=>reorderedDom[id]??={innerHTML:'',textContent:'',value:'',checked:true,classList:{toggle(){},add(){},remove(){}},addEventListener(){},scrollIntoView(){},focus(){}};
 const reorderedCtx={console,makePlanner:require('./planner.js'),location:{hash:'#saved/medical'},document:{getElementById:reorderedEl,addEventListener(){}},window:{CHEM_DATA:d,localStorage:browserStorage,addEventListener(){}}};
 vm.createContext(reorderedCtx);vm.runInContext(fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),reorderedCtx);
 assert.equal(vm.runInContext('savedFolders.map(f=>f.id).join(",")',reorderedCtx),'other,medical');
 // A folder cannot be dropped on a plan row; keyboard ordering also persists.
 events.dragstart({target:{closest:()=>folderHandle},dataTransfer:transfer});
 events.drop({target:{closest:()=>row},clientY:15,preventDefault(){}});
 assert.equal(nstate('savedFolders.map(f=>f.id).join(",")'),'other,medical');
 assert.equal(nstate('draggedFolder'),null);
 events.keydown({target:{closest:()=>folderHandle},key:'ArrowUp',preventDefault(){}});
 assert.equal(nstate('savedFolders.map(f=>f.id).join(",")'),'medical,other');
 assert.equal(JSON.parse(dataStore['reagent-atlas.saved-plans.v1']).folders.map(f=>f.id).join(','),'medical,other');
 assert.equal(nstate('activeFolder'),'medical');
 console.log('Passed: folder drag/drop, keyboard order, active selection, cross-type rejection and order persistence.');
 events.dragstart({target:{closest:()=>handle},dataTransfer:transfer});
 events.dragover({target:{closest:()=>row},clientY:15,preventDefault(){},dataTransfer:transfer});
 events.drop({target:{closest:()=>row},clientY:15,preventDefault(){}});
 assert.equal(nstate('folderById("medical").plans.map(p=>p.id).join(",")'),'bica,pyra,dylo');
 assert.equal(JSON.parse(dataStore['reagent-atlas.saved-plans.v1']).folders[0].plans.map(p=>p.id).join(','),'bica,pyra,dylo');
 // Keyboard move down, then drag to the last place.
 events.keydown({target:{closest:()=>handle},key:'ArrowDown',preventDefault(){}});
 assert.equal(nstate('folderById("medical").plans.map(p=>p.id).join(",")'),'pyra,bica,dylo');
 const row2={...row,dataset:{savedRow:'dylo',rowFolder:'medical'}};
 events.dragstart({target:{closest:()=>handle},dataTransfer:transfer});
 events.drop({target:{closest:()=>row2},clientY:90,preventDefault(){}});
 assert.equal(nstate('folderById("medical").plans.map(p=>p.id).join(",")'),'pyra,dylo,bica');
 nclick({openPlan:'dylo',planFolder:'medical'});
 assert.equal(loc.hash,'#saved/medical/dylo');
 assert.equal(nstate('selected'),'Dylovene');
 assert(el('content').innerHTML.includes('Back to Round start medical'));
 assert(el('content').innerHTML.includes('Plan 2 of 3'));
 history.back();
 assert.equal(nstate('mode'),'saved');assert.equal(nstate('activeFolder'),'medical');
 assert.equal(loc.hash,'#saved/medical');
 assert(el('content').innerHTML.includes('last-opened'));
 history.forward();
 assert.equal(nstate('selected'),'Dylovene');assert.equal(nstate('mode'),'synthesis');
 nclick({adjacentPlan:'bica',planFolder:'medical'});
 assert.equal(loc.hash,'#saved/medical/bica');assert.equal(nstate('selected'),'Bicaridine');
 nclick({},'backSavedFolder');
 assert.equal(nstate('mode'),'saved');assert.equal(loc.hash,'#saved/medical');
 nclick({folder:'other'});assert.equal(loc.hash,'#saved/other');
 history.back();assert.equal(nstate('activeFolder'),'medical');
 nclick({openPlan:'dylo',planFolder:'medical'});history.back();
 assert.equal(nstate('mode'),'saved');assert.equal(nstate('activeFolder'),'medical');
 console.log('Passed: mouse drag/drop, keyboard ordering, persisted order, saved-folder Back/Forward, direct return and adjacent planner navigation.');
 // Returning highlights the last opened row, but reordering dismisses that cue immediately.
 const removed=[],added=[];
 el('saved-row-dylo').classList.remove=(...classes)=>removed.push(...classes);
 el('saved-row-bica').classList.add=(...classes)=>added.push(...classes);
 assert.equal(nstate('lastOpened.id'),'dylo');
 events.dragstart({target:{closest:()=>handle},dataTransfer:transfer});
 assert.equal(nstate('lastOpened'),null);
 assert(removed.includes('last-opened'));
 assert(added.includes('dragging'));
 events.dragend();
 // A cancelled drag leaves the list neutral, and opening/returning restores the cue.
 assert(!nstate('savedView().includes("last-opened")'));
 nclick({openPlan:'dylo',planFolder:'medical'});history.back();
 assert.equal(nstate('lastOpened.id'),'dylo');
 events.dragstart({target:{closest:()=>handle},dataTransfer:transfer});
 events.drop({target:{closest:()=>row},clientY:15,preventDefault(){}});
 assert(!el('content').innerHTML.includes('last-opened'));
 assert.equal(nstate('folderById("medical").plans.map(p=>p.id).join(",")'),'bica,pyra,dylo');
 nclick({openPlan:'dylo',planFolder:'medical'});history.back();
 events.keydown({target:{closest:()=>handle},key:'ArrowDown',preventDefault(){}});
 assert.equal(nstate('lastOpened'),null);
 assert(!el('content').innerHTML.includes('last-opened'));
 console.log('Passed: stale return highlight clears during drag, cancelled drag, drop and keyboard reorder; re-opening restores it.');
 // Click an empty/noninteractive part of the saved plans page.
 nclick({openPlan:'dylo',planFolder:'medical'});history.back();
 assert.equal(nstate('lastOpened.id'),'dylo');
 removed.length=0;events.click({target:{closest:()=>null}});
 assert.equal(nstate('lastOpened'),null);assert(removed.includes('last-opened'));
 assert(!nstate('savedView().includes("last-opened")'));
 // Click elsewhere before a navigation control's own handler runs.
 nclick({openPlan:'dylo',planFolder:'medical'});history.back();
 removed.length=0;events.pointerdown({target:{}});
 assert.equal(nstate('lastOpened'),null);assert(removed.includes('last-opened'));
 nclick({folder:'other'});nclick({folder:'medical'});
 assert(!el('content').innerHTML.includes('last-opened'));
 nclick({openPlan:'dylo',planFolder:'medical'});history.back();
 assert.equal(nstate('lastOpened.id'),'dylo');
 console.log('Passed: clicking blank space or navigating elsewhere dismisses the saved-plan return highlight.');

 // Labels derive their numbers from structured current game effects.
 assert.equal(nstate('labelStats(R.Dylovene,5).heals[0].value'),10);
 assert.equal(nstate('labelStats(R.Dylovene,5).od'),20);
 assert.equal(nstate('labelStats(R.Puncturase,5).heals[0].value'),50);
 assert.equal(nstate('labelStats(R.Puncturase,5).od'),12);
 assert(nstate('labelBuild(R.Puncturase).value.includes("NO MIX")'));
 assert(nstate('labelBuild(R.Aloxadone).value.includes("60Brn tot")'));
 assert(nstate('labelBuild(R.Aloxadone).value.includes("<=0C")'));
 assert(nstate('labelBuild(R.Aloxadone).value.includes("DEAD OK")'));
 assert(nstate('labelBuild(R.Dermaline).value.includes("15Heat/Shock/Cold ea")'));
 assert(nstate('labelBuild(R.Kelotane).value.includes("Thirst30")'));
 assert(nstate('labelBuild(R.PotassiumIodide).value.includes("ORAL")'));
 assert(nstate('labelBuild(R.PotassiumIodide).value.includes("OD20")'));
 assert(nstate('all.filter(r=>r.group==="Medicine").every(r=>labelBuild(r).value.length<=50)'));
 nclick({openPlan:'dylo',planFolder:'medical'});
 assert(el('content').innerHTML.includes('Medication label'));
 assert(el('content').innerHTML.includes('Copy label'));
 el('labelsTab').onclick();
 assert.equal(nstate('mode'),'labels');
 assert(el('content').innerHTML.includes('Medication labels'));
 assert(el('content').innerHTML.includes('labelSearch'));
 events.input({target:{id:'labelSearch',value:'Puncturase'}});
 assert(el('labelRows').innerHTML.includes('label-Puncturase'));
 assert(!el('labelRows').innerHTML.includes('label-Dylovene'));
 events.change({target:{dataset:{labelOption:'dose'},value:'10'}});
 assert(el('labelRows').innerHTML.includes('10u=100Pierce'));
 assert.equal(JSON.parse(dataStore['reagent-atlas.labels.v1']).dose,10);
 nclick({},'resetLabels');
 assert.equal(nstate('labelPrefs.dose'),5);
 // Clipboard and character-limit checks.
 const copied=[];
 navCtx.navigator={clipboard:{writeText:async t=>copied.push(t)}};
 el('label-Puncturase').value='Punc | Pierce | OD12';
 await nstate('copyMedicationLabel("Puncturase")');
 assert.equal(copied[0],'Punc | Pierce | OD12');
 assert.equal(el('label-Puncturase-status').textContent,'Copied!');
 el('label-Puncturase').value='X'.repeat(51);
 await nstate('copyMedicationLabel("Puncturase")');
 assert.equal(copied.length,1);
 console.log('Passed: current-source labels, group totals, conditional healing, default 50-character limit, search, reference dose, preferences, and clipboard guard.');
 // Hand-edited labels override the generator everywhere, while format resets
 // and saved plans remain independent of the override storage.
 events.input({target:{dataset:{labelText:'Dylovene'},value:'Dylo | Poison | OD20 | 5u=10'}});
 assert.equal(nstate('effectiveLabel(R.Dylovene).value'),'Dylo | Poison | OD20 | 5u=10');
 assert.equal(JSON.parse(dataStore['reagent-atlas.custom-labels.v1']).Dylovene,'Dylo | Poison | OD20 | 5u=10');
 events.input({target:{id:'labelSearch',value:'Dylovene'}});
 assert(el('labelRows').innerHTML.includes('Dylo | Poison | OD20 | 5u=10'));
 assert(el('labelRows').innerHTML.includes('Custom label - saved locally'));
 nclick({openPlan:'dylo',planFolder:'medical'});
 assert(el('content').innerHTML.includes('value="Dylo | Poison | OD20 | 5u=10"'));
 events.change({target:{dataset:{labelOption:'dose'},value:'10'}});
 assert.equal(nstate('effectiveLabel(R.Dylovene).value'),'Dylo | Poison | OD20 | 5u=10');
 assert(nstate('effectiveLabel(R.Puncturase).value.includes("10u=100Pierce")'));
 nclick({},'resetLabels');
 assert(el('content').innerHTML.includes('value="Dylo | Poison | OD20 | 5u=10"'));
 // Reload using the same local storage, including the custom label.
 const reloadCtx={console,window:{CHEM_DATA:d,localStorage:browserStorage,addEventListener(){},scrollTo(){}},document:{getElementById:el,addEventListener(){}},location:{hash:'#Dylovene'},makePlanner:require('./planner.js')};
 vm.createContext(reloadCtx);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),reloadCtx);
 assert.equal(vm.runInContext('effectiveLabel(R.Dylovene).value',reloadCtx),'Dylo | Poison | OD20 | 5u=10');
 // Long drafts survive, but cannot be copied. Restore removes only this override.
 el('label-Dylovene').value='a'.repeat(51);
 events.input({target:{dataset:{labelText:'Dylovene'},value:el('label-Dylovene').value}});
 assert.equal(nstate('effectiveLabel(R.Dylovene).value.length'),51);
 await nstate('copyMedicationLabel("Dylovene")');
 assert.equal(copied.length,1);
 nclick({resetCustomLabel:'Dylovene'});
 assert.equal(nstate('effectiveLabel(R.Dylovene).value'),nstate('labelBuild(R.Dylovene).value'));
 assert(!Object.hasOwn(JSON.parse(dataStore['reagent-atlas.custom-labels.v1']),'Dylovene'));
 console.log('Passed: per-reagent override, planner synchronization, independent format settings, persisted reload, long drafts, and individual reset.');
 // Browser links contain real hash destinations and support native modified clicks.
 const loadLink=hash=>{
  const dom2={},ev2={};
  const get=id=>dom2[id]??={innerHTML:'',textContent:'',value:'',checked:true,classList:{toggle(){},add(){},remove(){}},addEventListener(){},focus(){},scrollIntoView(){}};
  const c={console,window:{CHEM_DATA:d,localStorage:browserStorage,addEventListener:(k,v)=>ev2[k]=v,scrollTo(){}},document:{getElementById:get,addEventListener:(k,v)=>ev2[k]=v},location:{hash},makePlanner:require('./planner.js')};
  vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),c);
  return {get,c,ev2,state:x=>vm.runInContext(x,c)};
 };
 const newUsage=loadLink('#reagent/Bicaridine/uses');
 assert.equal(newUsage.state('selected'),'Bicaridine');assert.equal(newUsage.state('tab'),'uses');
 assert(newUsage.get('content').innerHTML.includes('<a data-atlas-nav href="#reagent/'));
 assert(newUsage.get('content').innerHTML.includes('data-tab="uses"'));
 assert(newUsage.get('content').innerHTML.includes('href="#planner/Bicaridine/90//1"'));
 const newRecipe=loadLink('#reagent/Dylovene/recipes');
 assert.equal(newRecipe.state('tab'),'recipes');
 const newPlanner=loadLink('#planner/Dylovene/120/Dylovene/0');
 assert.equal(newPlanner.state('mode'),'synthesis');assert.equal(newPlanner.state('selected'),'Dylovene');
 assert.equal(newPlanner.state('amount'),120);assert.equal(newPlanner.state('recipe'),'Dylovene');assert(!newPlanner.state('useDispenser'));
 assert(newPlanner.get('content').innerHTML.includes('value="120"'));
 const newSource=loadLink('#planner/Plasma/90/source%3A0/0');
 assert.equal(newSource.state('recipe'),'source:0');
 assert(newSource.get('plan').innerHTML.includes('Gas condenser'));
 const newSaved=loadLink('#saved/medical/dylo');
 assert.equal(newSaved.state('mode'),'synthesis');assert.equal(newSaved.state('openedPlan.id'),'dylo');
 const newFolder=loadLink('#saved/medical');
 assert(newFolder.get('content').innerHTML.includes('href="#saved/medical/dylo"'));
 assert(newFolder.get('content').innerHTML.includes('href="#saved/medical"'));
 const originalState=nstate('selected'),originalMode=nstate('mode'),originalHash=loc.hash;
 const anchor={tagName:'A',dataset:{chem:'Toxin'}};
 for(const mods of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{button:1}]){
  events.click({target:{closest:()=>anchor},...mods,preventDefault(){throw Error('Native tab-opening click prevented')}});
  assert.equal(nstate('selected'),originalState);assert.equal(nstate('mode'),originalMode);assert.equal(loc.hash,originalHash);
 }
 let prevented=false;
 events.click({target:{closest:()=>anchor},button:0,preventDefault(){prevented=true}});
 assert(prevented);assert.equal(nstate('selected'),'Toxin');
 console.log('Passed: native links, recipe and usage deep links, planner amount/route/dispenser, saved-plan deep links and modifier-click preservation.');
 const pills=loadLink('#pills');
 assert.equal(pills.state('mode'),'pills');
 assert(pills.get('content').innerHTML.includes('Pill planner'));
 assert(pills.get('content').innerHTML.includes('6 pills at 20u each'));
 assert(pills.state('pillRecipes.every(([,ingredients])=>Object.values(ingredients).reduce((a,b)=>a+b,0)===20 && Object.keys(ingredients).every(id=>Object.hasOwn(R,id)))'));
 pills.ev2.input({target:{id:'pillCount',valueAsNumber:13}});
 assert(pills.get('pillResults').innerHTML.includes('2 \u00d7 6 pills'));
 assert(pills.get('pillResults').innerHTML.includes('1 \u00d7 1 pills'));
 const pillTotals=()=>pills.state('pillResults()').split('id="pillReagentTotals"')[1];
 assert.match(pillTotals(),/Total reagents to prepare \(260u\)/);
 assert.match(pillTotals(),/dylovene<\/a>.*?130 u/i);
 assert.match(pillTotals(),/water<\/a>.*?130 u/i);
 pills.ev2.change({target:{id:'pillSource',value:'10'}});
 assert(pills.get('content').innerHTML.includes('1 \u00d7 10 pills'));
 assert(pills.get('content').innerHTML.includes('1 \u00d7 3 pills'));
 assert.match(pillTotals(),/Total reagents to prepare \(260u\)/);
 pills.ev2.change({target:{id:'pillRecipe',value:'4'}});
 assert(pills.get('content').innerHTML.includes('id="pillSource" disabled'));
 assert(pills.get('content').innerHTML.includes('Keep ingredients separate.'));
 pills.ev2.change({target:{id:'pillRecipe',value:'13'}});
 assert(pills.get('content').innerHTML.includes('remaining 20u'));
 assert.match(pillTotals(),/Total reagents to prepare \(280u\)/);
 assert.match(pillTotals(),/insuzine<\/a>.*?105 u/i);
 assert.match(pillTotals(),/water<\/a>.*?175 u/i);
 assert.match(pillTotals(),/Includes 20u extra/);
 // Fractions requiring more than a canister's worth use a separate buffer plan.
 assert.match(pills.state('(()=>{const old=pillRecipes[pillRecipeIndex][1];try{pillRecipes[pillRecipeIndex][1]={Water:10.01,Dylovene:9.99};return pillResults()}finally{pillRecipes[pillRecipeIndex][1]=old}})()'),/Total reagents to prepare \(2,000u\)/);
 pills.ev2.input({target:{id:'pillCount',valueAsNumber:0}});
 assert(pills.get('pillResults').textContent.includes('Enter a whole number'));
 pills.get('catalogTab').onclick({preventDefault(){}});
 assert.equal(pills.state('mode'),'catalog');
 pills.get('pillsTab').onclick({preventDefault(){}});
 assert.equal(pills.state('mode'),'pills');
 console.log('Passed: pill planner direct links, counts, batch splitting, separate buffer recipes, fractional transfers and navigation.');
 // Pill labels are scoped to the recipe and per-pill quantities are independent of batch size.
 assert(pills.state('pillRecipes.every((_,i)=>defaultPillLabel(i).length<=LABEL_LIMIT)'));
 pills.ev2.change({target:{id:'pillRecipe',value:'0'}});
 const originalPillLabel=pills.state('defaultPillLabel()');
 assert(pills.get('content').innerHTML.includes('value="'+originalPillLabel+'"'));
 assert(pills.get('content').innerHTML.includes('id="copyPillLabel"'));
 pills.ev2.input({target:{id:'pillCount',valueAsNumber:100}});
 assert.equal(pills.state('effectivePillLabel()'),originalPillLabel);
 const pillInput=pills.get('pillLabel');pillInput.value='My poison pill';
 pills.ev2.input({target:{id:'pillLabel',value:pillInput.value}});
 assert.equal(pills.state('effectivePillLabel()'),'My poison pill');
 assert.equal(loadLink('#pills').state('effectivePillLabel()'),'My poison pill');
 pills.ev2.change({target:{id:'pillRecipe',value:'1'}});
 assert.notEqual(pills.state('effectivePillLabel()'),'My poison pill');
 pills.ev2.change({target:{id:'pillRecipe',value:'0'}});
 assert(pills.get('content').innerHTML.includes('value="My poison pill"'));
 const copiedPills=[];pills.c.navigator={clipboard:{writeText:async text=>copiedPills.push(text)}};
 await pills.ev2.click({target:{closest:()=>({id:'copyPillLabel',dataset:{}})}});
 assert.deepEqual(copiedPills,['My poison pill']);
 assert.equal(pills.get('pillLabel-status').textContent,'Copied!');
 pillInput.value='X'.repeat(51);
 pills.ev2.input({target:{id:'pillLabel',value:pillInput.value}});
 assert(pills.get('copyPillLabel').disabled);
 await pills.ev2.click({target:{closest:()=>({id:'copyPillLabel',dataset:{}})}});assert.equal(copiedPills.length,1);
 pills.ev2.click({target:{closest:()=>({id:'resetPillLabel',dataset:{}})}});
 assert.equal(pills.state('effectivePillLabel()'),originalPillLabel);
 assert.equal(pillInput.value,originalPillLabel);
 assert(!pills.get('copyPillLabel').disabled);
 console.log('Passed: copyable pill labels, per-recipe edits, persistence, batch independence, reset and length guard.');
 assert.equal(pills.state('defaultPillLabel(0)'),'PSN- | Heals 20 Poison | OD 3');
 assert.equal(pills.state('defaultPillLabel(4)'),'RADS+ | Heals 60 Radiation | OD 2 | DONT MIX');
 assert.equal(pills.state('pillEffectLabels.length'),pills.state('pillRecipes.length'));
 const pillClick=(id,dataset={})=>pills.ev2.click({target:{closest:()=>({id,dataset})}});
 const setPillAmount=(id,value)=>pills.ev2.input({target:{dataset:{pillAmount:id},valueAsNumber:value}});
 pillClick('pillNewRecipe');
 assert(pills.get('content').innerHTML.includes('Create pill recipe'));
 pills.ev2.input({target:{id:'pillEditorName',value:'Trauma support'}});
 assert(pills.get('content').innerHTML.includes('id="pillReagentSearch"'));
 const searchPills=value=>pills.ev2.input({target:{id:'pillReagentSearch',value}});
 searchPills('  dexalin plus  ');
 assert.equal(pills.get('pillIngredientSelect').value,'DexalinPlus');
 assert(pills.get('pillIngredientSelect').innerHTML.includes('Dexalin plus'));
 assert(!pills.get('pillIngredientSelect').innerHTML.includes('Saline'));
 searchPills('tranexamicacid');assert.equal(pills.get('pillIngredientSelect').value,'TranexamicAcid');
 searchPills('no matching reagent xyz');assert.equal(pills.get('pillIngredientResults').textContent,'No matching reagents.');assert(pills.get('pillAddIngredient').disabled);
 searchPills('puncturase');assert(!pills.get('pillAddIngredient').disabled);
 pills.ev2.keydown({target:{id:'pillReagentSearch'},key:'Enter',preventDefault(){}});
 assert.equal(pills.state('pillEditor.ingredients.Puncturase'),1);assert.equal(pills.state('pillEditor.search'),'');
 setPillAmount('Puncturase',7);searchPills('puncturase');assert.equal(pills.get('pillIngredientResults').textContent,'No matching reagents.');
 assert.equal(pills.state('pillEditor.ingredients.Puncturase'),7);assert.equal(pills.state('pillEditor.name'),'Trauma support');
 searchPills('');assert(!pills.get('pillIngredientSelect').innerHTML.includes('value="Puncturase"'));
 console.log('Passed: live reagent name and ID search, no-match handling, keyboard add, and preserving recipe edits.');
 for(const [id,n] of [['Saline',8],['TranexamicAcid',4],['DexalinPlus',4]]){
  pills.get('pillIngredientSelect').value=id;pillClick('pillAddIngredient');setPillAmount(id,n);
 }
 assert(pills.get('pillEditorIssue').textContent.includes('Remove 3u'));
 assert(pills.get('pillSaveRecipe').disabled);pillClick('pillSaveRecipe');
 assert.equal(pills.state('pillRecipes.length'),22);assert(pills.state('pillEditor!==null'));
 setPillAmount('Saline',5);
 assert.equal(pills.get('pillEditorIssue').textContent,'');assert(!pills.get('pillSaveRecipe').disabled);
 assert(pills.get('pillEditorSuggestion').textContent.includes('70Pierce'));
 pillClick('pillSaveRecipe');assert.equal(pills.state('pillRecipes.length'),23);
 assert.equal(pills.state('pillTotal(pillRecipes[pillRecipeIndex][1])'),20);
 assert(pills.get('content').innerHTML.includes('Trauma support'));
 const customLabel=pills.state('defaultPillLabel()');
 assert(customLabel.includes('70Pierce')&&customLabel.includes('28Asph')&&customLabel.includes('24Bld')&&customLabel.includes('Bleed')&&customLabel.length<=50);
 const customIndex=pills.state('pillRecipeIndex'),customKey=pills.state('pillLabelKey()');
 const reloadedPills=loadLink('#pills');assert.equal(reloadedPills.state('pillRecipes.length'),23);
 reloadedPills.ev2.change({target:{id:'pillRecipe',value:String(customIndex)}});
 assert.equal(reloadedPills.state('defaultPillLabel()'),customLabel);
 pillClick('pillEditRecipe');setPillAmount('Saline',1);pillClick('pillSaveRecipe');
 assert.equal(pills.state('pillLabelKey()'),customKey);assert.equal(pills.state('pillTotal(pillRecipes[pillRecipeIndex][1])'),16);
 pills.ev2.change({target:{id:'pillSource',value:'6'}});
 pills.ev2.input({target:{id:'pillCount',valueAsNumber:15}});
 assert(pills.get('pillResults').innerHTML.includes('15 pills at 16u each'));
 assert(pills.get('pillResults').innerHTML.includes('2 \u00d7 7 pills'));
 pillClick('pillEditRecipe');pillClick('',{removePillIngredient:'Saline'});pillClick('pillSaveRecipe');
 assert.equal(pills.state('pillTotal(pillRecipes[pillRecipeIndex][1])'),15);
 pillClick('pillDeleteRecipe');pillClick('pillCancelDelete');assert.equal(pills.state('pillRecipes.length'),23);
 pillClick('pillDeleteRecipe');pillClick('pillConfirmDelete');assert.equal(pills.state('pillRecipes.length'),22);
 assert.equal(loadLink('#pills').state('pillRecipes.length'),22);
 // Presets are editable and removable, and fractional mixes use integer preparation multiples.
 pills.ev2.change({target:{id:'pillRecipe',value:'0'}});pillClick('pillEditRecipe');setPillAmount('Dylovene',6);pillClick('pillSaveRecipe');
 assert.equal(pills.state('pillTotal(pillRecipes[0][1])'),16);assert.notEqual(pills.state('defaultPillLabel(0)'),'PSN- | Heals 20 Poison | OD 3');
 assert.equal(pills.state('pillMixMultiple({Puncturase:7.25,Water:12.75})'),4);
 pillClick('pillDeleteRecipe');pillClick('pillConfirmDelete');assert.equal(loadLink('#pills').state('pillRecipes.length'),21);
 console.log('Passed: custom pill creation, 20u limit, editing, dynamic batch capacity, effect labels, fractional ratios and deletion persistence.');
 const reference=loadLink('#reagent/Singulo/overview');
 assert(!p.routes('Singulo').length&&!p.sourceOptions('Singulo').length&&!p.base.has('Singulo'));
 assert(reference.get('content').innerHTML.includes('id="openPlanner"'));
 reference.ev2.click({target:{closest:()=>({id:'openPlanner',dataset:{}})}});
 assert.equal(reference.state('mode'),'synthesis');
 assert(reference.get('content').innerHTML.includes('Save to folder'));
 reference.ev2.click({target:{closest:()=>({id:'toggleSavePlan',dataset:{}})}});
 reference.get('saveFolder').value='new';reference.get('saveNewFolder').value='Reagent references';
 reference.get('savePlanLabel').value='';reference.get('desiredAmount').value='90';reference.get('route').value='';
 reference.ev2.click({target:{closest:()=>({id:'commitSavedPlan',dataset:{}})}});
 assert.equal(reference.state('folderById(activeFolder).plans[0].reagent'),'Singulo');
 reference.ev2.click({target:{closest:()=>({id:'viewSavedPlans',dataset:{}})}});
 assert(reference.get('content').innerHTML.includes('href="#reagent/Singulo/overview"'));
 assert(reference.get('content').innerHTML.includes('data-chem="Singulo"'));
 const refFolder=reference.state('activeFolder'),refId=reference.state('folderById(activeFolder).plans[0].id');
 reference.ev2.click({target:{closest:()=>({dataset:{chem:'Singulo'},tagName:'A'})},preventDefault(){}});
 assert.equal(reference.state('mode'),'catalog');assert.equal(reference.state('selected'),'Singulo');
 const savedRef=loadLink('#saved/'+refFolder+'/'+refId);
 assert.equal(savedRef.state('mode'),'synthesis');assert.equal(savedRef.state('selected'),'Singulo');
 assert(loadLink('#saved/medical').get('content').innerHTML.includes('href="#reagent/Dylovene/overview"'));
 console.log('Passed: spreadsheet labels, saving reagents without synthesis or sourcing, and saved reagent library links.');
 const pyraView=loadLink('#planner/Pyrazine/90//1');
 assert(pyraView.get('plan').innerHTML.includes('8 u'));
 assert(pyraView.get('plan').innerHTML.includes('Extra products'));
 assert(pyraView.get('batchRecommendations').innerHTML.includes('108 u'));
 // Alphabetical presentation must not rearrange the dependency-ordered steps.
 const pyraHtml=pyraView.get('plan').innerHTML;
 const obtained=pyraHtml.split('How to obtain</h2>')[1].split('</div><h2')[0].split('Extra products</h2>')[0];
 assert.deepEqual([...obtained.matchAll(/data-acquisition="([^"]+)"/g)].map(m=>m[1]),['Carbon','Copper','Iron','Oxygen','Phosphorus','Plasma','Silicon']);
 const pyraSteps=pyraHtml.split('<article class="card step">').slice(1);
 assert.deepEqual(pyraSteps.map(s=>s.match(/<h3 style="margin:0">([^<]+)<\/h3>/)[1]),['Fersilicite','Leporazine','Kelotane','Dermaline','Pyrazine']);
 const pyraInputs=pyraSteps.at(-1).split('<div class="arrow">')[0];
 assert.deepEqual([...pyraInputs.matchAll(/data-chem="([^"]+)"/g)].map(m=>m[1]),['Carbon','Dermaline','Leporazine']);
 console.log('Passed: alphabetical acquisition and ingredient lists, with dependency-ordered preparation steps.');
 const dipView=loadLink('#planner/Diphenhydramine/300//1');
 assert(dipView.get('plan').innerHTML.includes('3 batches'));
 assert(dipView.get('plan').innerHTML.includes('120 u per batch'));
 assert(dipView.get('plan').innerHTML.includes('60 u per batch'));
 assert(dipView.get('plan').innerHTML.includes('does not fit the chemistry hotplate'));
 dipView.ev2.change({target:{id:'batchVessel',value:'LargeBeaker'}});
 assert(dipView.get('plan').innerHTML.includes('Large beaker'));
 dipView.ev2.click({target:{closest:()=>({dataset:{targetAmount:'180'}})}});
 assert.equal(dipView.state('amount'),180);
 assert(dipView.get('plan').innerHTML.includes('Planned output: 180 u'));
 console.log('Passed: practical planner UI, recommended target controls and container switching.');
 const inapView=loadLink('#planner/Inaprovaline/90//1');
 assert(inapView.get('plan').innerHTML.includes('Mixing caution'));
 assert(/Add carbon \(30 u per batch\) LAST, all at once/i.test(inapView.get('plan').innerHTML));
 assert(inapView.get('plan').innerHTML.includes('data-chem="Bicaridine"'));
 const inapRecipe=loadLink('#reagent/Inaprovaline/recipes');
 assert(/Add carbon LAST, all at once/i.test(inapRecipe.get('content').innerHTML));
 const bicaView=loadLink('#planner/Bicaridine/90//1');
 assert(/Add carbon \(15 u per batch\) LAST, all at once/i.test(bicaView.get('plan').innerHTML));
 const punctView=loadLink('#planner/Puncturase/90//1');
 assert(/Add bicaridine .*LAST, all at once/i.test(punctView.get('plan').innerHTML));
 assert(punctView.get('plan').innerHTML.includes('data-chem="Razorium"'));
 const plainView=loadLink('#planner/Dylovene/90//1');
 assert(!plainView.get('plan').innerHTML.includes('Mixing caution'));
 console.log('Passed: mixing warnings in recipe cards, whole-portion amounts in intermediate steps, and no warning for an unaffected recipe.');





})().catch(e=>{console.error(e);process.exitCode=1});

// Verify the catalog permits every reagent to be opened in the planner.
const heroCtx={D:d,P:p,mode:'catalog',amount:90,recipe:'',useDispenser:true,tab:'overview',esc:String,color:()=>'#000000',plannerHref:()=>'#planner',catalogHref:()=>'#reagent',R:d.reagents};
vm.createContext(heroCtx);
const heroApp=fs.readFileSync(path.join(__dirname,'app.js'),'utf8');
vm.runInContext(heroApp.slice(heroApp.indexOf('function hero(r){'),heroApp.indexOf('function locationsFor(s){')),heroCtx);
for(const r of Object.values(d.reagents))assert.equal(vm.runInContext('hero(R['+JSON.stringify(r.id)+'])',heroCtx).includes('id="openPlanner"'),true,r.id);
assert(vm.runInContext('hero(R.Diphenhydramine)',heroCtx).includes('id="openPlanner"'));
assert(vm.runInContext('hero(R.Silicon)',heroCtx).includes('id="openPlanner"'));
assert(vm.runInContext('hero(R.Toxin)',heroCtx).includes('id="openPlanner"'));
console.log('Passed: planner button visibility for every reagent.');

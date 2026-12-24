"""Build the RMC14 profile from a clean checkout, without executing game code."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
from collections import defaultdict
from generate import chemistry, records, listval, val

repo = Path(sys.argv[1]).resolve()
dest = Path(__file__).parent
root = repo/'Resources/Prototypes'
cm = root/'_RMC14'
code = repo/'Content.Shared/_RMC14/Chemistry'

def git(*args):
    return subprocess.check_output(['git','-C',repo,*args], text=True).strip()

def relative(path):
    return path.relative_to(repo).as_posix()

def read(path):
    return path.read_text(encoding='utf-8-sig')

if git('status','--porcelain','--','Resources/Prototypes','Resources/Locale/en-US','Content.Shared'):
    raise ValueError('Import from a clean RMC14 checkout')
reagents, reactions = chemistry(repo, root, True)
dispenser = read(code/'RMCChemicalDispenserComponent.cs')
base = re.findall(r'"(\w+)"', re.search(r'\bReagents\s*=\s*\[(.*?)\]',dispenser,re.S)[1])
settings = json.loads(re.search(r'Settings = (\[.*?\])',dispenser)[1])
assert base and set(base) <= reagents.keys()
# ChemicalReactionSystem indexes all reactions. Keep shared ones reachable
# from RMC prototypes, explicit recipe references and stocked solutions.
active = set(base) | {k for k,v in reagents.items() if v.get('isCM') or '_RMC14/' in v['source']}
for r in reactions:
    if '_RMC14/' in r['source']:
        active.update(r['reactants'])
        active.update(r['products'])

sources = defaultdict(list)
pills = []
medical = cm/'Entities/Objects/Medical'
for path, fields, _ in records(cm/'Entities','entity'):
    if val(fields,'abstract') or 'components' not in fields:
        continue
    entity = val(fields,'id')
    components = '\n'.join(fields['components'][1])
    for match in re.finditer(r'^( +)reagents:\s*\n((?: +- [Rr]eagentId: \w+\n +[Qq]uantity: [\d.]+[ \t]*(?:\n|$))+)',components,re.M):
        mix = {k:float(v) for k,v in re.findall(r'[Rr]eagentId: (\w+)\n +[Qq]uantity: ([\d.]+)',match[2])}
        if not mix or not mix.keys() <= reagents.keys():
            continue
        active.update(mix)
        if path == medical/'pills.yml' and 'CMPill' in listval(fields,'parent'):
            pills.append([' + '.join(reagents[k]['name'] for k in mix),mix,False])
        grind = 'grindableSolutionName:' in components
        if not grind and path.name not in ('reagent_tank.yml','beaker.yml','bottles.yml'):
            continue
        for k,n in mix.items():
            sources[k].append(dict(entity=entity, name=val(fields,'name',entity), amount=n,
                method='Grind' if grind else 'Draw / pour', mixture=mix, source=relative(path)))
# No shared centrifuge/electrolysis equipment verified in RMC entities.
reactions = [r for r in reactions if '_RMC14/' in r['source'] or not (r['equipment'] or r['sourceReaction'])]
while True:
    before = len(active)
    for r in reactions:
        if r['reactants'].keys() <= active:
            active.update(r['products'])
    for k in list(active):
        for m in reagents[k]['metabolism'].values():
            active.update(m['metabolites'])
    if len(active)==before:
        break
reactions = [r for r in reactions if r['reactants'].keys() <= active]
reagents = {k:v for k,v in reagents.items() if k in active}
# FixedPoint2.New truncates to hundredths after adding a float epsilon.
for reagent in reagents.values():
    for m in reagent['metabolism'].values():
        rate = int(m['rate']*100+0.00001)/100
        if rate != m['rate']:
            m['declaredRate'], m['rate'] = m['rate'], rate
effects = {p.stem:relative(p) for p in sorted((code/'Effects').rglob('*.cs'))}
def volume(file,entity):
    body = read(medical/file).split('  id: '+entity+'\n')[1].split('\n- type: entity')[0]
    return int(re.search(r'maxVol: (\d+)',body)[1])
lab = dict(dispenserAmounts=settings,masterAmounts=[],
           containers=dict(LargeBeaker=volume('beaker.yml','CMBeakerLarge'),Jug=volume('beaker.yml','RMCReagentJug')),
           labelLimit=int(re.search(r'MaxLabelLength = (\d+)',read(code/'ChemMaster/RMCChemMasterComponent.cs'))[1]),
           buffer=int(re.search(r'buffer:\s+maxVol: (\d+)',read(cm/'Entities/Structures/Machines/Science/chem_master.yml'))[1]),
           pillMax=volume('pills.yml','CMPill'),
           bottleSize=1+int(re.search(r'0,0,(\d+),1',read(medical/'pill_canisters.yml'))[1]))
assert pills and len(reactions)>=66 and all(r['reactants'] for r in reactions)
payload = dict(meta=dict(profile='rmc14',branch=git('branch','--show-current') or 'detached',
    commit=git('rev-parse','HEAD'),date=git('show','-s','--format=%cs','HEAD')),
    reagents=reagents,reactions=reactions,sources=sources,dispenser=base,lab=lab,pills=pills,
    effectFiles=effects,locations={},gases={},itemRecipes=[],
    damageGroups={val(f,'id'):listval(f,'damageTypes') for _,f,_ in records(root/'Damage','damageGroup')})
(dest/'rmc-data.js').write_text('window.RMC_DATA = '+json.dumps(payload,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
shutil.copyfile(repo/'LICENSE.TXT',dest/'RMC14-LICENSE.txt')
shutil.copyfile(repo/'LICENSE-UPSTREAM.TXT',dest/'RMC14-UPSTREAM.txt')
print(payload['meta'],len(reagents),len(reactions),len(pills),lab)

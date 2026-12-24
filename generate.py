"""Export the SS14 chemistry prototypes without changing the game checkout."""
import argparse, json, re, subprocess, pathlib, shutil
from collections import defaultdict

def clean(line):
    # Strip YAML comments only when outside quoted values.
    q=None
    for i,c in enumerate(line):
        if c in ('"', "'"):
            if q==c and (i==0 or line[i-1]!='\\'): q=None
            elif q is None and (i==0 or line[i-1].isspace() or line[i-1] in '[,:'): q=c
        elif c=='#' and q is None and (i==0 or line[i-1].isspace()):
            return line[:i].rstrip()
    return line.rstrip()

def scalar(s):
    s=s.strip()
    if not s: return ''
    if s.startswith('"') and s.endswith('"'):
        try: return json.loads(s)
        except ValueError: return s[1:-1]
    if s.startswith("'") and s.endswith("'"): return s[1:-1]
    if s.lower() in ('true','false'): return s.lower()=='true'
    if s.startswith('[') and s.endswith(']'): return [scalar(x) for x in s[1:-1].split(',') if x.strip()]
    try: return float(s) if '.' in s or 'e' in s.lower() else int(s)
    except ValueError: return s

def fields(lines,indent=2):
    if indent is None: indent=min((len(l)-len(l.lstrip()) for l in lines if l.strip()),default=0)
    out={}; key=None
    for line in lines:
        m=re.match(r'^\s{'+str(indent)+r'}([\w.-]+)[ \t]*:(?:\s*(.*))?$',line)
        if m:
            key=m[1]; out[key]=[m[2] or '', []]
        elif key is not None: out[key][1].append(line)
    return out
def val(f,k,default=None): return scalar(f[k][0]) if k in f and f[k][0] else default
def block(f,k): return f.get(k,['',[]])[1]
def listval(f,k):
    x=val(f,k)
    if isinstance(x,list): return x
    if x is not None: return [x]
    return [scalar(l.strip()[2:]) for l in block(f,k) if l.strip().startswith('- ')]

def records(path,typ):
    for p in sorted(path.rglob('*.yml')):
        s=p.read_text(encoding='utf-8-sig')
        # Resolve simple solution-name scalar anchors used by inherited drink containers.
        # Keep the original record offsets and leave complex YAML aliases untouched.
        solution_anchors={}
        for m in re.finditer(r'^- type:\s*'+re.escape(typ)+r'[ \t]*(?:#[^\n]*)?\n(?P<body>.*?)(?=^- type:|\Z)',s,re.M|re.S):
            lines=[]
            for raw in m['body'].splitlines():
                line=clean(raw)
                anchor=re.fullmatch(r'(\s*solution:\s*)&([\w.-]+)\s+([\w.-]+)',line)
                alias=re.fullmatch(r'(\s*solution:\s*)\*([\w.-]+)',line)
                if anchor:
                    solution_anchors[anchor[2]]=anchor[3]
                    line=anchor[1]+anchor[3]
                elif alias and alias[2] in solution_anchors:
                    line=alias[1]+solution_anchors[alias[2]]
                lines.append(line)
            yield p,fields([l for l in lines if l.strip()]),m.start()

def effect_groups(f):
    out={}
    for group, (v,lines) in fields(block(f,'metabolisms'),4).items():
        gf=fields(lines,6)
        out[group]={'rate':val(gf,'metabolismRate',0.5),'effects':effect_list(block(gf,'effects')),'metabolites':{k:scalar(x[0]) for k,x in fields(block(gf,'metabolites'),8).items()}}
    return out

def effect_list(lines):
    if not lines: return []
    indent=min(len(l)-len(l.lstrip()) for l in lines if l.strip())
    out=[]
    for l in lines:
        if re.match(r'^\s{'+str(indent)+r'}- !type:',l):
            out.append({'type':l.strip()[8:].split()[0], 'detail':[]})
        elif out: out[-1]['detail'].append(l.strip() if not l.strip() else l[indent+2:])
    for e in out:
        ef=fields(e['detail'],0)
        def metadata(f):
            result={}
            for k,(v,ls) in f.items():
                if v: result[k]=scalar(v)
                elif ls:
                    child=fields(ls,None)
                    result[k]=metadata(child) if child else listval(f,k)
            return result
        e['fields']=metadata({k:v for k,v in ef.items() if k!='conditions'})
        e['conditions']=effect_list(block(ef,'conditions'))
    return out

def chemistry(repo,root,rmc=False):
    roots=[root]
    locales=['reagents']
    if rmc:
        roots.append(root/'_RMC14')
        locales.append('_RMC14')
    loc={}
    for p in sorted(p for folder in locales for p in (repo/'Resources'/'Locale'/'en-US'/folder).rglob('*.ftl')):
        key=None
        for line in p.read_text(encoding='utf-8-sig').splitlines():
            m=re.match(r'^([\w-]+)\s*=\s*(.*)',line)
            if m: key=m[1]; loc[key]=m[2]
            elif key and line.startswith('    ') and not line.lstrip().startswith('.'): loc[key]+=' '+line.strip()
            else: key=None
    raw={}
    for p,f,_ in (x for folder in roots for x in records(folder if folder!=root else folder/'Reagents','reagent')):
        id=val(f,'id'); assert id and id not in raw, id
        raw[id]=(p,f)
    def resolve(id,seen=()):
        if id in seen: raise ValueError('Inheritance cycle: '+id)
        p,f=raw[id]; merged={}
        parents=listval(f,'parent')
        for parent in (reversed(parents) if rmc else parents):
            if parent in raw: merged.update(resolve(parent,seen+(id,)))
        merged.update(f)
        return merged
    reagents={}
    for id,(p,own) in raw.items():
        if val(own,'abstract',False): continue
        f=resolve(id)
        name=val(f,'name',id); desc=val(f,'desc',''); phys=val(f,'physicalDesc','')
        reagents[id]={'id':id,'name':loc.get(name,id),'description':loc.get(desc,''),'group':val(f,'group','Other'),'color':val(f,'color','#8b9aaf'),'physical':loc.get(phys,phys.replace('reagent-physical-desc-','')),'specificHeat':val(f,'specificHeat',1.0),'worksOnTheDead':val(f,'worksOnTheDead',False),'metabolism':effect_groups(f),'plants':effect_list(block(f,'plantMetabolism')),'reactive': '\n'.join(block(f,'reactiveEffects')),'tiles':effect_list(block(f,'tileReactions')),'source':str(p.relative_to(repo)).replace('\\','/'),'parent':listval(own,'parent')}
        if rmc:
            for key in ('overdose','criticalOverdose','isCM'):
                if key in f: reagents[id][key]=val(f,key)
    reactions=[]
    for p,f,_ in (x for folder in roots for x in records(folder if folder!=root else folder/'Recipes'/'Reactions','reaction')):
        r={'id':val(f,'id'),'reactants':{},'products':{},'source':str(p.relative_to(repo)).replace('\\','/')}
        for k,(_,lines) in fields(block(f,'reactants'),None).items():
            x=fields(lines,None); amount=val(x,'amount')
            # Reactions with omitted amount use the prototype default of 0.
            r['reactants'][k]={'amount':amount if amount is not None else 0,'catalyst':val(x,'catalyst',False)}
        for k,(v,_) in fields(block(f,'products'),None).items(): r['products'][k]=scalar(v)
        for k in ['minTemp','maxTemp','quantized','impact','priority','conserveEnergy']:
            if k in f:r[k]=val(f,k)
        r['equipment']=listval(f,'requiredMixerCategories'); r['effects']=effect_list(block(f,'effects')); r['sourceReaction']=val(f,'source',False)
        if not r['id'] or not r['reactants']: raise ValueError(r)
        for key in [*r['reactants'],*r['products']]:
            if key not in reagents: print('Unknown reagent in reaction',r['id'],key)
        reactions.append(r)
    return reagents,reactions

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('repo',type=pathlib.Path,help='Path to the SS14 source checkout')
    args=ap.parse_args(); repo=args.repo.resolve(); root=repo/'Resources'/'Prototypes'; dest=pathlib.Path(__file__).parent
    assert (root/'Reagents').is_dir(), 'SS14 reagent folder not found'
    reagents,reactions=chemistry(repo,root)
    dispenser=(root/'Entities'/'Structures'/'Dispensers'/'chem.yml').read_text(encoding='utf-8-sig')
    base=[x for x in re.findall(r'- id: Jug(\w+)',dispenser) if x in reagents]
    from entity_sources import collect
    sources,gases,locations,resolve_entity=collect(repo,root,reagents,records,fields,val,block,listval)
    from item_recipes import collect_item_recipes
    item_recipes=collect_item_recipes(repo,root,reagents,records,fields,val,block,listval,resolve_entity)
    def git(*argv):
        try:return subprocess.check_output(['git','-C',str(repo),*argv],text=True,stderr=subprocess.DEVNULL).strip()
        except Exception:return 'unknown'
    damage_groups={val(f,'id'):listval(f,'damageTypes') for _,f,_ in records(root/'Damage','damageGroup')}
    def amounts(file, enum):
        code=(repo/'Content.Shared'/'Chemistry'/file).read_text(encoding='utf-8-sig')
        body=re.search(r'enum '+enum+r'\s*\{([^}]+)\}',code).group(1)
        return [int(x) for x in re.findall(r'U\d+\s*=\s*(\d+)',body)]
    containers={}
    hotplate_containers=[]
    for eid in ('LargeBeaker','Jug'):
        _,cs=resolve_entity(eid)
        containers[eid]=val(fields(block(cs['Solution'],'solution'),None),'maxVol')
        assert containers[eid]>0
        if 'FitsInDispenser' in cs: hotplate_containers.append(eid)
    lab={'dispenserAmounts':amounts('SharedReagentDispenser.cs','ReagentDispenserDispenseAmount'),'masterAmounts':amounts('SharedChemMaster.cs','ChemMasterReagentAmount'),'containers':containers,'hotplateContainers':hotplate_containers}
    payload={'lab':lab,'damageGroups':damage_groups,'meta':{'commit':git('rev-parse','HEAD'),'date':git('show','-s','--format=%cs','HEAD'),'dirty':bool(git('status','--porcelain','--','Resources/Prototypes','Resources/Locale/en-US/reagents'))},'reagents':reagents,'reactions':reactions,'itemRecipes':item_recipes,'dispenser':base,'sources':sources,'gases':gases,'locations':locations}
    (dest/'data.js').write_text('window.CHEM_DATA = '+json.dumps(payload,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
    shutil.copyfile(repo/'LICENSE.TXT',dest/'SS14-LICENSE.txt')
    print(f"Exported {len(reagents)} reagents, {len(reactions)} reactions, {len(item_recipes)} reagent-dependent item recipes, {len(base)} dispenser reagents, {sum(map(len,sources.values()))} extraction entries.")
if __name__=='__main__': main()







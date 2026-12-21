"""Acquire routes from inherited entity and plant prototypes and gas definitions."""
from collections import defaultdict
from functools import lru_cache
import re

def collect(repo, root, reagents, records, fields, val, block, listval):
    entities={}
    for folder in (root,):
        for p,f,_ in records(folder,'entity'):
            eid=val(f,'id')
            if eid:
                lines=block(f,'components')
                cs={}
                if lines:
                    indent=min((len(l)-len(l.lstrip()) for l in lines if l.strip()),default=2)
                    # Components may be written with either indentless or indented lists.
                    parts=re.split(r'(?m)^\s{'+str(indent)+r'}- type:\s*', '\n'.join(lines))
                    for part in parts[1:]:
                        ls=part.splitlines(); kind=ls[0].strip()
                        cs[kind]=fields(ls[1:],None)
                entities[eid]=(p,f,cs)
    def merge(a,b):
        """Push missing mapping fields down; explicit child lists/values replace parent lists."""
        result=dict(a)
        for k,v in b.items():
            if k in result and not v[0] and v[1] and not result[k][0] and result[k][1]:
                left=fields(result[k][1],None); right=fields(v[1],None)
                # Only recurse into mappings, never sequences such as reagent lists.
                if left and right:
                    current=merge(left,right)
                    indentation=min(len(l)-len(l.lstrip()) for l in v[1] if l.strip())
                    lines=[]
                    for field,(s,children) in current.items():
                        lines.append(' '*indentation+field+':'+(' '+s if s else ''))
                        # Nested fields from both parents need consistent relative indentation.
                        if children:
                            old=min(len(l)-len(l.lstrip()) for l in children if l.strip())
                            # Indentless sequence nodes are valid YAML.
                            new=indentation if children[0].lstrip().startswith('- ') else indentation+2
                            lines.extend(' '*new+l[old:] for l in children)
                    result[k]=['',lines]; continue
            result[k]=v
        return result
    @lru_cache(None)
    def resolve(eid):
        if eid not in entities: return {},{}
        _, f, own=entities[eid]; props={}; comps={}
        # Parents are ordered from highest to lowest priority.
        for parent in reversed(listval(f,'parent')):
            if parent==eid: continue
            pp,cp=resolve(parent)
            props.update(pp)
            for k,v in cp.items(): comps[k]=merge(comps.get(k,{}),v)
        props.update(f)
        for k,v in own.items(): comps[k]=merge(comps.get(k,{}),v)
        for k in listval(f,'removeComponents'):
            if isinstance(k,str): comps.pop(k,None)
        return props,comps
    def pairs(lines):
        out=defaultdict(float)
        s='\n'.join(lines)
        for m in re.finditer(r'(?m)^\s*-\s+ReagentId:\s*([\w]+)\s*$([\s\S]*?)(?=^\s*-\s+ReagentId:|\Z)',s):
            q=re.search(r'(?m)^\s*Quantity:\s*([\d.]+)',m[2])
            if q and m[1] in reagents: out[m[1]]+=float(q[1])
        return dict(out)
    def solution(c):
        return val(c,'id','solution'),pairs(block(c,'solution'))
    outputs=defaultdict(list); seen=set()
    def add(rid,eid,n,method,**kw):
        if rid not in reagents:return
        prop,_=resolve(eid) if eid in entities else ({},{})
        title=kw.pop('name',None) or val(prop,'name',eid)
        suffix=val(prop,'suffix',None)
        if suffix and method in ('Pour','Draw','Grind','Juice','Bloodstream (available volume varies)'): title=f'{title} ({suffix})'
        key=(rid,eid,method,kw.get('plant'),kw.get('solution'))
        if key in seen:return
        seen.add(key); outputs[rid].append(dict(name=title,entity=eid,method=method,amount=n,**kw))
    for eid,(p,own,_) in entities.items():
        if val(own,'abstract',False):continue
        f,cs=resolve(eid)
        if eid.startswith('Solution') or p.is_relative_to(root/'Hydroponics'):continue
        source=str(p.relative_to(repo)).replace('\\','/')
        sols={}
        if 'Solution' in cs:
            sid,contents=solution(cs['Solution']);sols[sid]=contents
        for sub in listval(cs.get('SolutionManager',{}),'solutions'):
            if sub not in entities:continue
            _,sc=resolve(sub)
            if 'Solution' not in sc:continue
            sid,contents=solution(sc['Solution']);sols[sid]=contents
            if 'HarvestableSolution' in cs and val(cs['HarvestableSolution'],'solutionName')==sid:
                for rid,n in contents.items():add(rid,eid,n,'Harvest',solution=sid,source=source)
                for rid,n in pairs(block(sc.get('SolutionProducer',{}),'generated')).items():
                    if not contents.get(rid): add(rid,eid,n,'Harvest',solution=sid,source=source)
        ext=cs.get('Extractable',{}); gm=val(ext,'grindableSolutionName')
        if gm:
            contents=sols.get(gm,{})
            for rid,n in contents.items():add(rid,eid,n,'Grind',solution=gm,source=source,perUnit='Stack' in cs,mixture=contents)
        juiced=pairs(block(ext,'juiceSolution'))
        for rid,n in juiced.items():add(rid,eid,n,'Juice',source=source,perUnit='Stack' in cs,mixture=juiced)
        for component,method in [('DrainableSolution','Pour'),('DrawableSolution','Draw')]:
            if component not in cs:continue
            sid=val(cs[component],'solution','solution')
            for rid,n in sols.get(sid,{}).items():add(rid,eid,n,method,solution=sid,source=source,mixture=sols.get(sid,{}))
        blood=cs.get('Bloodstream',{})
        if 'Bloodstream' in cs:
            ref=pairs(block(blood,'bloodReferenceSolution')) if 'bloodReferenceSolution' in blood else {'Blood':600}
            for rid,n in ref.items():
                add(rid,eid,n,'Bloodstream (available volume varies)',source=source)
    # Zombification changes the bloodstream at runtime, not in a mob YAML.
    # The component's one-unit NewBloodReagents is a composition reference,
    # not a fixed amount that can be drawn from a transformed creature.
    zombie=repo/'Content.Shared'/'Zombies'/'ZombieComponent.cs'
    transform=repo/'Content.Server'/'Zombies'/'ZombieSystem.Transform.cs'
    if zombie.is_file() and transform.is_file():
        match=re.search(r'NewBloodReagents\s*=\s*new\(\[new\("(\w+)",\s*([\d.]+)\)\]\)',zombie.read_text(encoding='utf-8-sig'))
        if match and 'ChangeBloodReagents(target, zombiecomp.NewBloodReagents)' in transform.read_text(encoding='utf-8-sig'):
            add(match[1],'ZombieComponent',float(match[2]),'Bloodstream (available volume varies)',name='Zombified humanoid',source=zombie.relative_to(repo).as_posix(),variableVolume=True)
    # Grown produce is overwritten by PlantChemicals, distinct from spawned item composition.
    for eid,(p,f,_) in entities.items():
        if not p.is_relative_to(root/'Hydroponics') or val(f,'abstract',False):continue
        _,cs=resolve(eid);plant=cs.get('Plant',{});potency=val(plant,'potency',1)
        products=listval(cs.get('PlantData',{}),'productPrototypes')
        chemfields=fields(block(cs.get('PlantChemicals',{}),'chemicals'),None)
        mixture={}
        for rid,(v,ls) in chemfields.items():
            q=fields(ls,None);lo=val(q,'min',0.01);hi=val(q,'max',lo);div=val(q,'potencyDivisor',0)
            if isinstance(hi,(float,int)) and hi>0: mixture[rid]=min(hi,max(lo,lo+(potency/div if div>0 and potency>0 else 0)))
        for rid,(v,ls) in chemfields.items():
            q=fields(ls,None); lo=val(q,'min',0.01);hi=val(q,'max',lo);div=val(q,'potencyDivisor',0)
            if not isinstance(hi,(float,int)) or hi<=0:continue
            n=min(hi,max(lo,lo+(potency/div if div>0 and potency>0 else 0)))
            for prod in products:
                if prod not in entities:continue
                _,pcs=resolve(prod)
                ext=pcs.get('Extractable',{});target=val(pcs.get('Produce',{}),'targetSolution','food')
                if val(ext,'grindableSolutionName')==target:
                    method='Grow & grind'
                elif 'DrainableSolution' in pcs and val(pcs['DrainableSolution'],'solution')==target:method='Grow & pour'
                else:method='Grown produce (contains reagent)'
                add(rid,prod,n,method,plant=eid,min=lo,max=hi,potency=potency,divisor=div,mixture=mixture,source=str(p.relative_to(repo)).replace('\\','/'))
    # Condenser mapping is directly from gas prototypes, conversion rate from its component.
    gasfile=repo/'Content.Server'/'Atmos'/'Piping'/'Unary'/'Components'/'GasCondenserComponent.cs'
    m=re.search(r'MolesToReagentMultiplier\s*=\s*([\d.]+)f',gasfile.read_text(encoding='utf-8-sig'))
    if not m:raise ValueError('Gas condenser ratio not found')
    ratio=float(m[1]); gases={}
    for p,f,_ in records(root/'Atmospherics','gas'):
        rid=val(f,'reagent');g=val(f,'id')
        if rid not in reagents:continue
        label=re.sub(r'(?<=[a-z])(?=[A-Z])',' ',g)
        gases[rid]={'gas':g,'name':label,'ratio':ratio,'source':str(p.relative_to(repo)).replace('\\','/')}
        add(rid,g,ratio,'Gas condenser',name=label+' gas',ratio=ratio,gas=g,source=gases[rid]['source'])
    from acquisition_locations import build
    locations=build(repo,root,entities,resolve,records,fields,val,block,listval,
                    {s['entity'] for entries in outputs.values() for s in entries}|{g['gas']+'Canister' for g in gases.values()})
    for rid,gas in gases.items():
        canister=gas['gas']+'Canister'
        if canister in entities:
            p,f,_=entities[canister]
            locations[gas['gas']]=[dict(kind='Atmospherics',name=val(f,'name',canister),detail='Feed the gas into a powered condenser',source=str(p.relative_to(repo)).replace('\\','/'))]+locations.get(canister,[])
    # The same container can be drawn from or poured out. It still contains just one dose.
    for rid in outputs:
        merged={};rest=[]
        for s in outputs[rid]:
            if s['method'] not in ('Draw','Pour'):rest.append(s);continue
            key=(s['entity'],s.get('solution'),s['amount'])
            if key not in merged:
                merged[key]=dict(s,methods=[s['method']])
            else:merged[key]['methods'].append(s['method'])
        for s in merged.values():
            if len(s['methods'])>1:s['method']='Draw / Pour'
            rest.append(s)
        outputs[rid]=rest
        outputs[rid].sort(key=lambda x:(x['method'],x['name'].lower(),x['entity']))
    return outputs,gases,locations,resolve



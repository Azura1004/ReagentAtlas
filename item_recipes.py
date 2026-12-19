"""Index item-producing recipes separately from chemical synthesis reactions."""
import re

def collect_item_recipes(repo, root, reagents, records, fields, val, block, listval, resolve):
    def mapping(f,k):
        return {id:val({id:x},id) for id,x in fields(block(f,k),None).items()}
    def source(p): return str(p.relative_to(repo)).replace('\\','/')
    def name(id):
        f,_=resolve(id)
        return val(f,'name',id)
    stack_prototypes={val(f,'id'):f for _,f,_ in records(root/'Stacks','stack')}
    def stack_fields(id,seen=()):
        if id not in stack_prototypes or id in seen: return {}
        f=stack_prototypes[id]
        merged={}
        for parent in reversed(listval(f,'parent')):
            merged.update(stack_fields(parent,seen+(id,)))
        merged.update(f)
        return merged
    def stack_size(id,component):
        n=val(component,'maxCountOverride',val(stack_fields(id),'maxCount'))
        return n if isinstance(n,int) and n>0 else None
    def output(id):
        _,cs=resolve(id)
        component=cs.get('Stack')
        if component is None:
            return dict(id=id,name=name(id),amount=1,unit='items')
        return dict(id=id,name=name(id),amount=val(component,'count',30),unit='stack units',
                    stackSize=stack_size(val(component,'stackType'),component))
    def inputs(f,k,stack=False):
        result=[]
        for id,n in mapping(f,k).items():
            if stack:
                entity=val(stack_fields(id),'spawn',id)
                _,cs=resolve(entity)
                result.append(dict(id=id,name=name(entity),amount=n,unit='stack units',
                                   stackSize=stack_size(id,cs.get('Stack',{}))))
            else:
                result.append(dict(id=id,name=name(id),amount=n,unit='items'))
        return result
    out=[]
    for p,f,_ in records(root/'Recipes','microwaveMealRecipe'):
        amounts=mapping(f,'reagents')
        if not amounts: continue
        id=val(f,'id')
        out.append(dict(id=id,kind='Microwave',group=val(f,'group','Other'),time=val(f,'time',5),
                        reagents=amounts,inputs=inputs(f,'solids')+inputs(f,'stacks',True),
                        output=output(val(f,'result')),source=source(p),secret=val(f,'secretRecipe',False)))
    for p,f,_ in records(root/'Recipes','metamorphRecipe'):
        rules=block(f,'rules')
        requirements={}; details=[]
        for part in re.split(r'(?m)^\s*- !type:', '\n'.join(rules))[1:]:
            lines=part.splitlines(); kind=lines[0].strip(); rf=fields(lines[1:],None)
            if kind=='FoodHasReagent':
                id=val(rf,'reagent')
                bounds=fields(block(rf,'count'),None)
                requirements[id]=dict(min=val(bounds,'min'),max=val(bounds,'max'))
            else:
                tags=listval(rf,'tags')
                count=fields(block(rf,'count' if kind!='SequenceLength' else 'range'),None)
                if tags or count:
                    label={'IngredientsWithTags':'Ingredients with tags','LastElementHasTags':'Last ingredient tags','SequenceLength':'Sequence length'}.get(kind,kind)
                    details.append(label+(': '+', '.join(tags) if tags else '')+(' ('+str(val(count,'min','?'))+'-'+str(val(count,'max','?'))+')' if count else ''))
        if requirements:
            out.append(dict(id=val(f,'id'),kind='Food assembly',group=val(f,'key',''),reagents=requirements,
                            inputs=[],output=output(val(f,'result')),source=source(p),conditions=details,requirement=True))
    # Construction graph conditions check solution contents rather than consume them.
    # Group repeated checks in a graph so a retained reagent is not double-counted.
    for p,f,_ in records(root/'Recipes','constructionGraph'):
        requirements={}; notes=[]
        for m in re.finditer(r'(?m)^(\s*)- !type:MinSolution\s*$', '\n'.join(block(f,'graph'))):
            indent=len(m[1])
            lines=[]
            for line in m.string[m.end():].splitlines():
                if not line.strip(): continue
                if len(line)-len(line.lstrip())<=indent: break
                lines.append(line)
            rf=fields(lines,None)
            rid=val(fields(block(rf,'reagent'),None),'ReagentId')
            if not rid: continue
            n=val(rf,'quantity',1)
            requirements[rid]={'min':max(n,requirements.get(rid,{}).get('min',0))}
            desc='Solution: '+str(val(rf,'solution',''))
            if desc not in notes: notes.append(desc)
        if requirements:
            id=val(f,'id')
            out.append(dict(id=id,kind='Construction requirement',group='Construction',reagents=requirements,
                            inputs=[],output=output(id),source=source(p),conditions=notes+['Reagent must be present to advance construction; it is not consumed by the check. Full construction steps are separate.'],requirement=True,construction=True))
    for r in out:
        for id in r['reagents']:
            if id not in reagents: print('Unknown reagent in item recipe',r['id'],id)
    return out

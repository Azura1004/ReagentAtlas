"""Index concrete in-game acquisition routes from game prototypes and map placements.

Only explicit outputs, inventories, loot selectors and map prototype references are
used. A map reference is evidence of placement, not a guaranteed live-round item.
"""
from collections import defaultdict, deque
import re

def build(repo, root, entities, resolve, records, fields, val, block, listval, source_ids):
    links=defaultdict(list); endpoints=defaultdict(list); maps=defaultdict(set)
    def rel(p):return str(p.relative_to(repo)).replace('\\','/')
    def human(id):return re.sub(r'(?<=[a-z0-9])(?=[A-Z])',' ',id)
    def label(eid):
        if eid not in entities:return human(eid)
        f,_=resolve(eid); n=val(f,'name',human(eid));suffix=val(f,'suffix')
        if suffix and str(suffix).lower() not in ('full','do not map','ai') and 'Do Not Map' not in str(suffix):n=f'{n} ({suffix})'
        return n
    def edge(item,owner,kind,p,detail='',random=False):
        if not item or item==owner:return
        row=(owner,kind,detail,rel(p),random)
        if row not in links[item]:links[item].append(row)
    def end(item,kind,name,p,detail=''):
        row=dict(kind=kind,name=name,detail=detail,source=rel(p))
        if not any(all(x.get(k)==v for k,v in row.items()) for x in endpoints[item]):endpoints[item].append(row)
    def text(f):
        return '\n'.join(s for k,(v,ls) in f.items() for s in [k+': '+v,*ls])
    def selectors(f,item_owner,kind,p,random=False):
        body=text(f)
        for m in re.finditer(r'(?m)^\s*(?:-\s+)?id:\s*([\w.-]+)\s*$',body):
            it=m[1]
            if it in entities:edge(it,item_owner,kind,p,random=random or 'GroupSelector' in body)
        for m in re.finditer(r'(?m)^\s*tableId:\s*([\w.-]+)\s*$',body):
            edge('@table:'+m[1],item_owner,kind,p,random=random or 'GroupSelector' in body)
    # Vending-machine pack links, including inherited packs/access variants.
    packs=defaultdict(list); cargo=defaultdict(list)
    for eid,(p,own,_) in entities.items():
        if val(own,'abstract',False):continue
        f,cs=resolve(eid)
        pack=val(cs.get('VendingMachine',{}),'pack')
        if pack:
            packs[pack].append(eid)
        # Examine true result fields only, not arbitrary references to an entity.
        tool=cs.get('ToolRefinable',{})
        for m in re.finditer(r'(?m)^\s*(?:-\s+)?id:\s*([\w.-]+)\s*$', '\n'.join(block(tool,'refineResult'))):
            if m[1] in entities:edge(m[1],eid,'Butcher / refine' if eid.startswith('Mob') else 'Slice / refine',p,'Butcher the creature' if eid.startswith('Mob') else 'Slice or refine the item')
        for it in listval(cs.get('Edible',{}),'trash'):
            if it in entities:edge(it,eid,'After eating / edible trash',p,'Left over after eating the item')
        for component in ('EntityTableContainerFill','StorageFill','ContainerFill'):
            if component in cs:selectors(cs[component],eid,'Container contents',p)
        if 'EntityTableSpawner' in cs:selectors(cs['EntityTableSpawner'],eid,'Random spawner',p,True)
        if 'EntitySpawnAnomaly' in cs:
            body=text(cs['EntitySpawnAnomaly'])
            for m in re.finditer(r'(?m)^\s*-\s+([\w.-]+)\s*$',body):
                if m[1] in entities:edge(m[1],eid,'Anomaly spawn',p,'Supercritical spawn' if 'spawnOnSuperCritical: true' in body else 'Anomaly event',True)
        plant=cs.get('PlantData',{})
        for it in listval(plant,'productPrototypes'):
            if it in entities:
                seed=val(plant,'packetPrototype')
                edge(it,eid,'Hydroponics',p,('Grow '+label(seed)+' and harvest') if seed else 'Grow and harvest')
                end(eid,'Hydroponics',label(eid),p,('Seed: '+label(seed)) if seed else 'Grow plant')
                if seed:
                    edge(eid,seed,'Grow from seed',p,'Plant the seed')
                    edge(seed,it,'Seed extraction',p,'Extract seeds from grown produce')
        for kind,comp in [('Spawner','SpawnOnDespawn'),('Spawner','SpawnOnLand')]:
            if comp in cs:
                for k in ('prototype','spawnPrototype','entity'):
                    it=val(cs[comp],k)
                    if it in entities:edge(it,eid,kind,p,random=True)
    for p,f,_ in records(root/'Catalog'/'VendingMachines'/'Inventories','vendingMachineInventory'):
        pack=val(f,'id')
        if pack not in packs:continue
        lines=block(f,'categories')
        # Inventory maps may appear within category lists. Scan their exact indentation.
        mode=None;indent=-1
        for line in lines:
            m=re.match(r'^(\s*)(startingInventory|contrabandInventory|emaggedInventory):\s*$',line)
            if m:mode=m[2];indent=len(m[1]);continue
            if mode:
                if len(line)-len(line.lstrip())<=indent:mode=None;continue
                m=re.match(r'^\s+([\w.-]+):\s*(\d+)\s*$',line)
                if not m or m[1] not in entities:continue
                for eid in packs[pack]:
                    detail=('Contraband stock (requires unlocking contraband)' if mode=='contrabandInventory' else 'Emagged stock' if mode=='emaggedInventory' else 'Regular stock')+f' · {m[2]} per machine at round start'
                    machine=val(resolve(eid)[0],'name',label(eid))
                    end(m[1],'Vending machine',machine,p,detail)
                    # Merge identical inventories across access variants while retaining placement evidence.
                    entry=next(x for x in endpoints[m[1]] if x['kind']=='Vending machine' and x['name']==machine and x['detail']==detail)
                    if eid not in entry.setdefault('owners',[]):entry['owners'].append(eid)
    for p,f,_ in records(root,'entityTable'):
        tid=val(f,'id')
        if tid:selectors({'table':f.get('table',['',[]])},'@table:'+tid,'Loot table',p)
    for p,f,_ in records(root/'Catalog'/'Cargo','cargoProduct'):
        it=val(f,'product')
        if it in entities:
            cost=val(f,'cost');group=val(f,'group','')
            end(it,'Cargo order',label(it),p,('Cost: '+str(cost)+' spesos' if cost is not None else '')+(f' · {group}' if group else ''))
    for p,f,_ in records(root,'startingGear'):
        gear=val(f,'id')
        if not gear:continue
        items=set()
        for k in ('equipment','inhand','storage'):
            body='\n'.join(block(f,k))
            for t in re.findall(r'[\w.-]+',body):
                if t in entities:items.add(t)
        for it in items:end(it,'Starting equipment',human(gear),p,'Role / loadout prototype')
    for p,f,_ in records(root/'Recipes'/'Lathes','latheRecipe'):
        it=val(f,'result')
        if it in entities:end(it,'Fabrication recipe',human(val(f,'id',it)),p,'May require research or compatible lathe')
    # Direct placement index; include named nonstation maps but mark as map-file references.
    # This does not infer which game maps are in a round's rotation.
    for p in sorted((repo/'Resources'/'Maps').rglob('*.yml')):
        try:
            s=p.read_text(encoding='utf-8-sig')
        except UnicodeError:continue
        short=str(p.relative_to(repo/'Resources'/'Maps')).replace('\\','/')[:-4]
        if short.startswith(('Test/','Shuttles/AdminSpawn/')) or short in ('test-map','centcomm'):continue
        for eid in re.findall(r'(?m)^- proto:\s*([\w.-]+)\s*$',s):
            if eid in entities:maps[eid].add(short)
    # Traverse reverse provenance edges, collapsing intermediate abstract loot table names.
    routes={}
    def locate(eid):
        result=[];seen=set(); visited=set()
        q=deque([(eid,[],False,0)])
        def put(x):
            key=(x['kind'],x['name'],x.get('detail'),x.get('via',''))
            if key not in seen:
                seen.add(key);result.append(x)
        while q and len(visited)<250:
            node,path,random,depth=q.popleft()
            if node in visited:continue
            visited.add(node)
            via=' → '.join(label(x[0]) for x in reversed(path) if not x[0].startswith('@table:') and x[0]!=eid)
            for r in endpoints.get(node,[]):
                rr=dict(r)
                owners=rr.pop('owners',[])
                placement=sorted({m for o in owners for m in maps.get(o,[])})
                if placement:rr['maps']=placement
                if random:rr['detail']=(rr['detail']+' · ' if rr['detail'] else '')+'Possible randomized contents'
                if via:rr['via']=via
                if node!=eid and not node.startswith('@table:'):rr['provides']=label(node)
                put(rr)
            if node in maps:
                put(dict(kind='Map placement',name=label(node),detail='Referenced on map(s); availability varies',maps=sorted(maps[node]),via=via,source='Resources/Maps'))
            if depth>=6:continue
            for owner,kind,detail,src,rnd in sorted(links.get(node,[]),key=lambda x:(x[1],x[0])):
                if owner in visited:continue
                newpath=path+[(node,kind)]
                # Record real providers immediately, then continue to their own sources.
                if not owner.startswith('@table:'):
                    via=' → '.join(label(x[0]) for x in reversed(newpath) if not x[0].startswith('@table:') and x[0]!=eid)
                    rr=dict(kind=kind,name=label(owner),detail=detail or ('Possible randomized contents' if rnd or random else 'Defined prototype output / contents'),source=src)
                    if via:rr['via']=via
                    if owner in maps:rr['maps']=sorted(maps[owner])
                    if random or rnd:rr['random']=True
                    put(rr)
                q.append((owner,newpath,random or rnd,depth+1))
        order={'Vending machine':0,'Cargo order':1,'Hydroponics':2,'Butcher / refine':3,'After eating / edible trash':4,'Container contents':5,'Anomaly spawn':6,'Starting equipment':7,'Fabrication recipe':8,'Slice / refine':9,'Random spawner':10,'Map placement':11}
        return sorted(result,key=lambda x:(bool(x.get('random',False) or 'randomized' in x.get('detail','').lower()),bool(x.get('via')),order.get(x['kind'],12),len(x.get('via','')),x['name']))[:70]
    for eid in sorted(source_ids):
        rr=locate(eid)
        if rr:routes[eid]=rr
    return routes


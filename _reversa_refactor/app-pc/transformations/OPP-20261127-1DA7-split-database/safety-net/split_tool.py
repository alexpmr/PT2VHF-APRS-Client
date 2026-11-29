"""Move top-level defs [start_name, end_name) of database.py to a new module.

Every load of a database.py module-level name inside the moved code becomes db.<name>,
so lookups still happen in the database namespace (monkeypatch keeps working).
"""
import ast, sys, io, tokenize, builtins
src_path, new_mod, start_name, end_name, doc = sys.argv[1:6]
src = open(src_path, encoding='utf-8').read()
tree = ast.parse(src)
lines = src.split('\n')
body = tree.body
idx = {getattr(n,'name',None): i for i,n in enumerate(body) if isinstance(n,(ast.FunctionDef,ast.ClassDef))}
i0 = idx[start_name]
if end_name == 'IMPORT':
    i1 = next(i for i in range(i0, len(body)) if isinstance(body[i], ast.ImportFrom))
else:
    i1 = idx[end_name]
moved = body[i0:i1]
for n in moved:
    assert isinstance(n,(ast.FunctionDef,ast.ClassDef,ast.Assign,ast.AnnAssign,ast.Expr)), (type(n), getattr(n,'lineno',None))
# module-level names of database.py
top = set()
imported = {}
for n in body:
    if isinstance(n,(ast.FunctionDef,ast.ClassDef)): top.add(n.name)
    elif isinstance(n,(ast.Assign,)):
        for t in n.targets:
            for x in ast.walk(t):
                if isinstance(x,ast.Name): top.add(x.id)
    elif isinstance(n,ast.AnnAssign) and isinstance(n.target,ast.Name): top.add(n.target.id)
    elif isinstance(n,(ast.Import,ast.ImportFrom)):
        for a in n.names:
            nm=(a.asname or a.name).split('.')[0]
            imported[nm]=ast.get_source_segment(src,n) if False else n
# start line includes decorators/comments directly above
def start_line(n):
    l = min([n.lineno]+[d.lineno for d in getattr(n,'decorator_list',[])])
    if isinstance(n, ast.ImportFrom):
        while l-2 >= 0 and (not lines[l-2].strip() or lines[l-2].startswith('#')): l -= 1
        return l
    # include contiguous comment lines above
    while l-2 >= 0 and lines[l-2].startswith('#'): l -= 1
    return l
s_line = start_line(moved[0]); e_line = start_line(body[i1]) - 1
block_lines = lines[s_line-1:e_line]
block = '\n'.join(block_lines)
btree = ast.parse(block)
# check no global statements / module assigns of top names
for x in ast.walk(btree):
    if isinstance(x, ast.Global): raise SystemExit(f'global stmt in block: {x.names}')
# collect local bindings per function scope to avoid prefixing locals/params
edits=[]
used_imports=set()
class V(ast.NodeVisitor):
    def __init__(s): s.scopes=[]
    def visit_FunctionDef(s,n):
        local=set(a.arg for a in n.args.args+n.args.kwonlyargs+getattr(n.args,'posonlyargs',[]))
        if n.args.vararg: local.add(n.args.vararg.arg)
        if n.args.kwarg: local.add(n.args.kwarg.arg)
        for x in ast.walk(n):
            if isinstance(x,ast.Name) and isinstance(x.ctx,(ast.Store,ast.Del)): local.add(x.id)
            elif isinstance(x,(ast.FunctionDef,ast.AsyncFunctionDef,ast.ClassDef)) and x is not n: local.add(x.name)
            elif isinstance(x,ast.arg): local.add(x.arg)
            elif isinstance(x,(ast.Import,ast.ImportFrom)):
                for a in x.names: local.add((a.asname or a.name).split('.')[0])
            elif isinstance(x,ast.ExceptHandler) and x.name: local.add(x.name)
        # decorators and defaults evaluated in enclosing scope
        for d in n.decorator_list+n.args.defaults+[d for d in n.args.kw_defaults if d]:
            s.visit(d)
        s.scopes.append(local)
        for st in n.body: s.visit(st)
        s.scopes.pop()
    visit_AsyncFunctionDef=visit_FunctionDef
    def visit_Lambda(s,n):
        local=set(a.arg for a in n.args.args+n.args.kwonlyargs)
        s.scopes.append(local); s.visit(n.body); s.scopes.pop()
    def visit_comp(s,n):
        local=set()
        for g in n.generators:
            for x in ast.walk(g.target):
                if isinstance(x,ast.Name): local.add(x.id)
        s.scopes.append(local); s.generic_visit(n); s.scopes.pop()
    visit_ListComp=visit_SetComp=visit_DictComp=visit_GeneratorExp=visit_comp
    def visit_Name(s,n):
        if isinstance(n.ctx,ast.Load) and not any(n.id in sc for sc in s.scopes):
            if n.id in imported: used_imports.add(n.id)
            elif n.id in top: edits.append((n.lineno,n.col_offset,n.id))
    def visit_arg(s,n):
        pass  # annotations are strings (from __future__ import annotations)
V().visit(btree)
# names defined at block top-level (moved defs) are also re-exported; prefix them too
blines = block_lines[:]
for (ln,col,name) in sorted(edits, reverse=True):
    L = blines[ln-1]
    # ast col_offset is in utf-8 bytes
    b = L.encode('utf-8'); prefix = b[:col].decode('utf-8')
    assert L[len(prefix):].startswith(name), (ln, L, name)
    blines[ln-1] = prefix + 'db.' + L[len(prefix):]
moved_names = []
for n in moved:
    if isinstance(n,(ast.FunctionDef,ast.ClassDef)): moved_names.append(n.name)
    elif isinstance(n,ast.Assign):
        for t in n.targets:
            for x in ast.walk(t):
                if isinstance(x,ast.Name): moved_names.append(x.id)
    elif isinstance(n,ast.AnnAssign): moved_names.append(n.target.id)
imp_lines=[]
for nm in sorted(used_imports):
    seg = imported[nm]
    if isinstance(seg, ast.Import):
        a=[x for x in seg.names if (x.asname or x.name).split('.')[0]==nm][0]
        imp_lines.append(f"import {a.name}" + (f" as {a.asname}" if a.asname else ""))
    else:
        a=[x for x in seg.names if (x.asname or x.name)==nm][0]
        mod = '.'*seg.level + (seg.module or '')
        imp_lines.append(f"from {mod} import {a.name}" + (f" as {a.asname}" if a.asname else ""))
header = f'"""{doc}\n\nExtraído de database.py. Nomes do banco são lidos via ``db.<nome>`` para que\nmonkeypatch em ``database`` continue valendo aqui.\n"""\nfrom __future__ import annotations\n\n' + '\n'.join(sorted(set(imp_lines))) + '\n\nfrom . import database as db\n\n\n'
open(new_mod,'w',encoding='utf-8').write(header + '\n'.join(blines).rstrip('\n') + '\n')
modname = new_mod.rsplit('/',1)[1][:-3]
reexport = [f'from .{modname} import (  # noqa: E402,F401  (extraído; mantém db.<nome>)'] + [f'    {n},' for n in moved_names] + [')']
new_lines = lines[:s_line-1] + reexport + ['', ''] + lines[e_line:]
open(src_path,'w',encoding='utf-8').write('\n'.join(new_lines))
print('moved', len(moved_names), 'defs,', e_line-s_line+1, 'lines; prefixed', len(edits), 'names; imports', sorted(used_imports))

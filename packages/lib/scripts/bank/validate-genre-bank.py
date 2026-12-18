# -*- coding: utf-8 -*-
"""
Validates src/lib/nodes/genre-bank.json and warns about what is weak:
  · a measured profile built on fewer than MIN_WORDS words or fewer than 2 works;
  · an editorial mechanic with no weight, or with a weight outside 0–1;
  · a mechanic that no author or genre uses (dead weight) or an author that points to a mechanic that does not exist;
  · a genre or author with no measured profile and no proxy (it can only give editorial guidance);
  · a proxy with no analogue, or a metric missing from a measured profile.
  python3 scripts/bank/validate-genre-bank.py [path]        exit code 1 if there are errors (not warnings)
"""
import json, sys
MIN_WORDS = 40000
b = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'src/lib/nodes/genre-bank.json', encoding='utf8'))
errors, warns = [], []
mech = {m['id']: m for g in b['genres'] for m in g['editorial']['mechanics']}
for g in b['genres']:
    for m in g['editorial']['mechanics']:
        w = m.get('weight')
        if w is None: errors.append(f"mecánica sin peso: {g['id']}/{m['id']}")
        elif not 0 <= w <= 1: errors.append(f"peso fuera de 0–1: {g['id']}/{m['id']} = {w}")
    if not g['measured']: warns.append(f"género sin perfil medido (solo criterio editorial): {g['id']}")
    elif g['measured']['sample']['sampleWords'] < MIN_WORDS: warns.append(f"género {g['id']}: perfil con solo {g['measured']['sample']['sampleWords']} palabras")
used = set()
for a in b['authors']:
    for m in a['editorial']['mechanics']:
        used.add(m)
        if m not in mech: errors.append(f"el autor {a['id']} usa una mecánica que no existe: {m}")
    me, px = a['measured'], a['proxy']
    if me:
        if me['sample']['sampleWords'] < MIN_WORDS: warns.append(f"autor {a['id']}: perfil medido con {me['sample']['sampleWords']} palabras (< {MIN_WORDS}) → confianza {me['confidence']}")
        if me['sample']['works'] < 2: warns.append(f"autor {a['id']}: perfil medido con una sola obra")
        miss = [k for k in b['metrics'] if k not in me['profile'] or me['profile'][k] is None]
        if miss: errors.append(f"autor {a['id']}: faltan métricas {miss}")
    elif px:
        warns.append(f"autor {a['id']}: perfil ESTIMADO desde {[e['author'] for e in px['estimated_from']]} (confianza baja)")
        if not px['estimated_from']: errors.append(f"proxy sin análogo: {a['id']}")
    else: warns.append(f"autor sin perfil medido ni proxy: {a['id']}")
for mid in mech:
    if mid not in used and not any(g['editorial']['mechanics'] and any(m['id'] == mid for m in g['editorial']['mechanics']) for g in b['genres']): warns.append(f"mecánica sin uso: {mid}")
print(f"géneros {len(b['genres'])} · autores {len(b['authors'])} · medidos {sum(1 for a in b['authors'] if a['measured'])} · proxy {sum(1 for a in b['authors'] if a['proxy'])}")
for e in errors: print('ERROR ', e)
for w in warns: print('aviso ', w)
print(f"{len(errors)} errores, {len(warns)} avisos")
sys.exit(1 if errors else 0)

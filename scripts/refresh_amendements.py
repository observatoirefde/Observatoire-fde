#!/usr/bin/env python3
"""Amendements déposés par les parlementaires des Français établis hors de France.

Sources (données ouvertes officielles, bibliothèque standard Python uniquement) :
- Assemblée nationale : archive des amendements de la XVIIe législature (JSON) et dossiers législatifs ;
- Sénat : base Ameli (export PostgreSQL publié sur data.senat.fr).
Périmètre : amendements dont le premier signataire est l'un des 11 députés (data/deputes-2026.json)
ou des 12 sénateurs (data/senateurs-2026.json) FDE en fonction, déposés depuis le 8 juillet 2024.
Écrit data/legislatif/amendements.json ; en cas de rupture d'une source, rien n'est réécrit.
"""
import argparse, collections, datetime as dt, html, io, json, re, shutil, sys, tempfile, zipfile
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
from refresh_legislatif import subject, START  # même détection thématique et même période que les propositions de loi

AN = 'https://data.assemblee-nationale.fr/static/openData/repository/17/loi/'
SOURCES = {
    'an-amendements.zip': AN + 'amendements_div_legis/Amendements.json.zip',
    'an-dossiers.zip': AN + 'dossiers_legislatifs/Dossiers_Legislatifs.json.zip',
    'ameli.zip': 'https://data.senat.fr/data/ameli/ameli.zip',
}
OUT = ROOT / 'data/legislatif/amendements.json'
SORTS = ROOT / 'data/legislatif/sorts-definitifs.json'  # fichier éditorial : sort dans la loi définitive
NUL = '\\N'
# Aucun sort dans les données officielles : examen à venir, ou texte adopté ou retiré sans examen de l'amendement
# (article 49, alinéa 3, de la Constitution, discussion interrompue…). L'Observatoire ne tranche pas entre ces cas.
SANS_SORT = 'Sans sort enregistré'
# Seuils de vraisemblance : en dessous, la source est jugée tronquée et rien n'est réécrit (abaissés par les tests).
MIN = {'dossiers': 1000, 'amendements_an': 50000, 'signatures_senat': 100000}


def fetch(name, cache, tmp):
    """Fichier du dossier partagé (--cache), téléchargé une seule fois pour tous les scripts, ou fichier temporaire sans --cache."""
    path = Path(cache or tmp) / name
    if path.exists(): return path
    path.parent.mkdir(parents=True, exist_ok=True); part = path.with_suffix('.part')
    with urlopen(Request(SOURCES[name], headers={'User-Agent': 'ObservatoireFDE/1.0 (open data)'}), timeout=300) as r, open(part, 'wb') as f:
        shutil.copyfileobj(r, f, 1 << 20)
    # en maintenance, l'Assemblée renvoie une page HTML avec un code HTTP 200 : elle n'est jamais rangée comme une archive
    if open(part, 'rb').read(15).lstrip().lower().startswith((b'<!doctype', b'<html')) or name.endswith('.zip') and not zipfile.is_zipfile(part):
        part.unlink(); raise RuntimeError(f"{name} : le site a renvoyé une page au lieu du fichier (maintenance probable)")
    part.replace(path)
    return path


def text(h, limit=None):
    """HTML officiel -> texte brut, éventuellement tronqué sur un mot."""
    h = re.sub(r'\\[nrt]', ' ', h or '')  # séquences d'échappement de l'export PostgreSQL du Sénat
    t = ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', h)).split())
    if limit and len(t) > limit: t = t[:limit].rsplit(' ', 1)[0].rstrip(' ,;:.') + '…'
    return t


def nom_propre(s):
    """« CONWAY-MOURET » -> « Conway-Mouret », « LE GLEUT » -> « Le Gleut »."""
    return re.sub(r"[A-Za-zÀ-ÿ]+", lambda m: m[0][0].upper() + m[0][1:].lower(), s)


def nil(v):
    return v is None or isinstance(v, dict)  # les champs vides de l'Assemblée sont des objets {"@xsi:nil": "true"}


# ---------------------------------------------------------------- Assemblée nationale
def statut_an(cv):
    e = cv.get('etatDesTraitements') or {}
    etat = (e.get('etat') or {}).get('libelle') or ''
    sous = (e.get('sousEtat') or {}).get('libelle') or ''
    sort = cv.get('sort') if not nil(cv.get('sort')) else ''
    if etat.startswith('Irrecevable'):
        if etat == 'Irrecevable 40': return 'Irrecevable', 'Irrecevable : article 40 de la Constitution' + (' (' + sous.lower() + ')' if sous else '')
        return 'Irrecevable', 'Irrecevable' + (' : ' + sous.lower() if sous else '')
    if etat == 'Retiré': return 'Retiré', sous
    if etat == 'Discuté' and (sort or sous): return (sort or sous), ''
    if etat in ('En traitement', 'A discuter', 'En recevabilité'): return SANS_SORT, ''
    return (sort or SANS_SORT), ''


def assemblee(amd_zip, dos_zip, deputes):
    titres = {}
    with zipfile.ZipFile(dos_zip) as z:
        for n in z.namelist():
            if '/dossierParlementaire/' not in n: continue
            d = json.loads(z.read(n))['dossierParlementaire']
            chemin = d['titreDossier'].get('titreChemin')
            titres[d['uid']] = (d['titreDossier']['titre'], 'https://www.assemblee-nationale.fr/dyn/17/dossiers/' + chemin if chemin else '')
    if len(titres) < MIN['dossiers']: raise RuntimeError(f'Dossiers de l\'Assemblée incomplets : {len(titres)}')
    cles = [k.encode() for k in deputes]
    out, cosign, total = [], collections.Counter(), 0
    with zipfile.ZipFile(amd_zip) as z:
        for n in z.namelist():
            if not n.endswith('.json'): continue
            total += 1
            b = z.read(n)
            if not any(k in b for k in cles): continue  # pré-filtre rapide sur les identifiants PA…
            a = json.loads(b)['amendement']; s = a['signataires']; cv = a['cycleDeVie']
            depot = '' if nil(cv.get('dateDepot')) else cv['dateDepot']  # amendement non encore publié : pas de date
            auteur = (s.get('auteur') or {}).get('acteurRef')
            refs = (s.get('cosignataires') or {}).get('acteurRef')
            refs = refs if isinstance(refs, list) else [refs] if isinstance(refs, str) else []
            for r in refs:  # cosignatures, y compris sur l'amendement d'un autre élu FDE
                if r in deputes and r != auteur and depot >= START: cosign[deputes[r]] += 1
            if auteur not in deputes: continue
            if depot < START: continue
            dossier = n.split('/')[1]
            titre, url_dossier = titres.get(dossier, ('Texte ' + a['texteLegislatifRef'], ''))
            statut, detail = statut_an(cv)
            corps = (a.get('corps') or {}).get('contenuAuteur') or {}
            div = (a.get('pointeurFragmentTexte') or {}).get('division') or {}
            organe = a['identification'].get('prefixeOrganeExamen') or ''
            out.append(dict(
                id=a['uid'], ch='AN', num=a['identification']['numeroLong'], auteur=deputes[auteur],
                date=depot, sort_date=(cv.get('dateSort') or '')[:10] if not nil(cv.get('dateSort')) else '',
                texte=titre, dossier=dossier, url_dossier=url_dossier,
                article=div.get('titre') if not nil(div.get('titre')) else '',
                lieu='Séance publique' if organe == 'AN' else 'Commission',
                statut=statut, detail=detail, avis_gvt='', avis_com='',
                objet=text(corps.get('exposeSommaire'), 260),
                fde=subject(text(corps.get('exposeSommaire')) + ' ' + text(corps.get('dispositif'))),
                cosignataires=len(refs),
                url='https://www.assemblee-nationale.fr/dyn/17/amendements/' + a['uid']))
    if total < MIN['amendements_an']: raise RuntimeError(f'Archive des amendements de l\'Assemblée incomplète : {total}')
    return out, cosign


# ---------------------------------------------------------------- Sénat (Ameli)
def copy_rows(path, tables):
    """Lit en flux les blocs COPY de l'export PostgreSQL et rend (table, dict) pour les tables demandées."""
    with zipfile.ZipFile(path) as z:
        name = next(n for n in z.namelist() if n.endswith('.sql'))
        with io.TextIOWrapper(z.open(name), encoding='cp1252', errors='replace') as f:
            cur = None
            for line in f:
                if line.startswith('COPY '):
                    t = line.split()[1]
                    cur = t if t in tables else None
                    if cur: cols = [c.strip(' "') for c in line[line.index('(') + 1:line.index(')')].split(',')]
                elif cur:
                    if line.startswith('\\.'): cur = None
                    else: yield cur, dict(zip(cols, line.rstrip('\n').split('\t')))


SORT_SN = {'A': 'Adopté', 'B': 'Adopté', '1': 'Adopté', '2': 'Adopté', 'J': 'Rejeté', 'K': 'Rejeté', '3': 'Rejeté',
           'R': 'Retiré', '4': 'Retiré', 'N': 'Non soutenu', 'S': 'Tombé', '5': 'Satisfait ou sans objet'}
AVIS = {'F': 'Favorable', 'D': 'Défavorable', 'S': 'Sagesse', 'R': 'Demande de retrait'}


def statut_sn(d, sor, irr):
    if d['irrid'] != NUL:
        return 'Irrecevable', 'Irrecevable : ' + re.sub(r'^irrecevabilité ', '', irr.get(d['irrid'], 'motif non publié'))
    s = d['sorid']
    if s in SORT_SN: return SORT_SN[s], sor.get(s, '') if sor.get(s, '') not in ('', SORT_SN[s]) else ''
    return SANS_SORT, ''


def senat(path, senateurs):
    petites = {'amdsen', 'sen_ameli', 'sor', 'irr', 'txt_ameli', 'ses', 'sub', 'nat'}
    T = collections.defaultdict(list)
    for t, r in copy_rows(path, petites): T[t].append(r)
    if len(T['amdsen']) < MIN['signatures_senat'] or not T['txt_ameli']: raise RuntimeError('Base Ameli incomplète')
    ent = {r['entid']: senateurs[r['mat'].strip().upper()] for r in T['sen_ameli'] if r['mat'].strip().upper() in senateurs}
    if len(set(ent.values())) != len(senateurs): raise RuntimeError(f'Sénateurs introuvables dans Ameli : {set(senateurs.values()) - set(ent.values())}')
    premier, cosig = {}, collections.defaultdict(set)
    for r in T['amdsen']:
        if r['senid'] in ent:
            if r['rng'] == '0': premier[r['amdid']] = ent[r['senid']]
            else: cosig[r['amdid']].add(ent[r['senid']])
    nsig = collections.Counter(r['amdid'] for r in T['amdsen'])
    sor = {r['id']: r['lib'].strip() for r in T['sor']}
    irr = {r['id']: (r['lilmin'] if r['lilmin'] != NUL else r['lib']).strip() for r in T['irr']}
    nat = {r['id']: r['lib'].strip() for r in T['nat']}
    ses = {r['id']: r['lil'].strip() for r in T['ses']}
    sub = {r['id']: r['lib'].strip() for r in T['sub']}
    txt = {r['id']: r for r in T['txt_ameli']}
    out, cosign = [], collections.Counter()
    for _, d in copy_rows(path, {'amd'}):
        if d['datdep'][:10] < START: continue
        for nom in cosig.get(d['id'], ()):  # cosignatures (hors premier signataire)
            cosign[nom] += 1
        if d['id'] not in premier: continue
        tx = txt.get(d['txtid'], {}); session = ses.get(tx.get('sesdepid'), '')
        num = d['num'].strip(); commission = num.startswith('COM-')
        statut, detail = statut_sn(d, sor, irr)
        titre = (nat.get(tx.get('natid'), '') + ' ' + text(tx.get('inl'))).strip() or 'Texte n° ' + tx.get('num', '?')
        signet = tx.get('doslegsignet', NUL)
        out.append(dict(
            id='SN-' + d['id'], ch='SN', num=num, auteur=premier[d['id']], date=d['datdep'][:10], sort_date='',
            texte=titre[:1].upper() + titre[1:], dossier='',
            url_dossier='https://www.senat.fr/dossier-legislatif/' + signet + '.html' if signet != NUL else '',
            article=sub.get(d['subid'], ''), lieu='Commission' if commission else 'Séance publique',
            statut=statut, detail=detail,
            avis_com=AVIS.get(d['avcid'], ''), avis_gvt=AVIS.get(d['avgid'], ''),
            objet=text(d['obj'] if d['obj'] != NUL else '', 260),
            fde=subject(text(d['obj'] if d['obj'] != NUL else '') + ' ' + text(d['dis'] if d['dis'] != NUL else '')),
            cosignataires=max(nsig[d['id']] - 1, 0),
            url=('https://www.senat.fr/amendements/' + ('commissions/' if commission else '') + session + '/' + tx.get('num', '') + '/Amdt_' + num + '.html') if session and tx.get('num') else ''))
    if not out: raise RuntimeError('Aucun amendement de sénateur FDE trouvé : collecte suspecte')
    return out, cosign


def ecrire(out, payload):
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix('.tmp')
    # Un amendement par ligne : historique Git lisible et différences légères d'un jour à l'autre.
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    head = dump({k: v for k, v in payload.items() if k not in ('amendements', 'definitif')})[:-1]
    # Sorts définitifs en fin de fichier : la première ligne change chaque jour (date), les séparer évite des conflits de fusion.
    fin = ',"definitif":' + dump(payload['definitif']) if 'definitif' in payload else ''
    tmp.write_text(head + ',"amendements":[\n' + ',\n'.join(dump(a) for a in payload['amendements']) + '\n]' + fin + '}\n', encoding='utf-8'); tmp.replace(out)


def appliquer_sorts(amendements, sorts):
    """Ajoute à chaque amendement d'un texte suivi son sort dans la version définitive (champ « final »).

    Ordre : relevé vérifié par l'éditeur, puis amendement non adopté, puis première lecture rejetée ; sinon « Non établi ».
    Le sort après contrôle n'est renseigné que pour les mesures retenues. Renvoie l'état de chaque texte pour l'affichage."""
    docs, etats = sorts['documents'], []
    refs = lambda ids: [dict(titre=docs[i]['titre'], url=docs[i]['url']) for i in ids]
    for t in sorts['textes']:
        c, p, n = t['conseil'], t.get('premiere_lecture'), collections.Counter()
        for a in (x for x in amendements if x['texte'] == t['texte']):
            v = t['verifies'].get(a['id'])
            if not v and a['statut'] not in ('Adopté', SANS_SORT):
                v = dict(sort='Non retenu', texte="Cet amendement n'a pas été adopté. Une mesure voisine peut venir d'un autre amendement.", source=[])
            if not v and p and p['motif'] in a['id']: v = p
            if not v: v = dict(sort='Non établi', texte="Les documents consultés ne permettent pas d'établir si la mesure est retenue.", source=[])
            a['final'] = dict(sort=v['sort'], texte=v['texte'])
            if v['source']: a['final']['sources'] = refs(v['source'])
            if v['sort'].startswith('Retenu'):
                a['final']['conseil'] = 'En attente' if c['etat'] != 'rendue' else 'Censuré' if a['id'] in c['censures'] else 'Non censuré'
            n[v['sort']] += 1
        etats.append(dict(texte=t['texte'], cle=t['cle'], adopte_le=t['adopte_le'], url=docs[t['definitif']]['url'],
                          conseil={k: c[k] for k in ('etat', 'saisi_le', 'date', 'url')}, sorts=dict(n)))
    return etats


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--cache', type=Path, help='Dossier contenant des archives déjà téléchargées (mêmes noms que SOURCES)')
    p.add_argument('--out', type=Path, default=OUT)
    p.add_argument('--sorts-seuls', action='store_true', help='réapplique sorts-definitifs.json au fichier existant, sans téléchargement')
    args = p.parse_args()
    sorts = json.loads(SORTS.read_text(encoding='utf-8'))
    if args.sorts_seuls:
        payload = json.loads(args.out.read_text(encoding='utf-8'))
        for a in payload['amendements']: a.pop('final', None)
        payload['definitif'] = appliquer_sorts(payload['amendements'], sorts)
        ecrire(args.out, payload); print(payload['definitif']); return
    dep = json.loads((ROOT / 'data/deputes-2026.json').read_text(encoding='utf-8'))['deputes']
    deputes = {x['pa']: x['prenom'] + ' ' + x['nom'] for x in dep}
    sen = json.loads((ROOT / 'data/senateurs-2026.json').read_text(encoding='utf-8'))['senateurs']
    senateurs = {re.search(r'(\d+[a-z])$', x['slug'])[1].upper(): x['prenom'] + ' ' + nom_propre(x['nom']) for x in sen}
    if len(deputes) != 11 or len(senateurs) != 12: raise RuntimeError('Listes des parlementaires FDE inattendues')
    with tempfile.TemporaryDirectory() as tmp:
        an, cos_an = assemblee(fetch('an-amendements.zip', args.cache, tmp), fetch('an-dossiers.zip', args.cache, tmp), deputes)
        sn, cos_sn = senat(fetch('ameli.zip', args.cache, tmp), senateurs)
    amendements = sorted(an + sn, key=lambda a: (a['date'], a['id']), reverse=True)
    parl = []
    for ch, noms, cos in (('Assemblée nationale', deputes.values(), cos_an), ('Sénat', senateurs.values(), cos_sn)):
        for nom in noms:
            mine = [a for a in amendements if a['auteur'] == nom]
            parl.append(dict(nom=nom, chambre=ch, deposes=len(mine), adoptes=sum(a['statut'] == 'Adopté' for a in mine), cosignatures=cos[nom]))
    payload = dict(updated=dt.date.today().isoformat(), start=START,
                   sources={'an': SOURCES['an-amendements.zip'], 'senat': SOURCES['ameli.zip']},
                   parlementaires=parl, definitif=appliquer_sorts(amendements, sorts), amendements=amendements)
    ecrire(args.out, payload)
    c = collections.Counter(a['statut'] for a in amendements)
    print(f'{len(amendements)} amendements ({len(an)} Assemblée, {len(sn)} Sénat) · ' + ', '.join(f'{k} {v}' for k, v in c.most_common()))


if __name__ == '__main__':
    main()

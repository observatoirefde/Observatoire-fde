#!/usr/bin/env python3
"""Tests du collecteur des amendements (scripts/refresh_amendements.py) sur des archives miniatures.
Lancés avant chaque collecte par le workflow « Actualiser le suivi législatif FDE ».
    python3 tests/amendements_test.py
"""
import json, sys, tempfile, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import refresh_amendements as R

NIL = {'@xsi:nil': 'true'}
CAURE, AUTRE, BEN_CHEIKH = 'PA842311', 'PA000001', 'PA795454'  # identifiants pris dans data/deputes-2026.json (contrôlés plus bas)


def amd_an(uid, auteur, cos, depot, etat, sous=None, sort=NIL, organe='AN', expose='<p>Objet</p>'):
    return {'amendement': {
        'uid': uid, 'identification': {'numeroLong': uid[-3:], 'prefixeOrganeExamen': organe}, 'texteLegislatifRef': 'PIONANR5L17B0001',
        'signataires': {'auteur': {'acteurRef': auteur}, 'cosignataires': {'acteurRef': cos}},
        'pointeurFragmentTexte': {'division': {'titre': 'Article 2'}},
        'corps': {'contenuAuteur': {'dispositif': '<p>Supprimer cet article.</p>', 'exposeSommaire': expose}},
        'cycleDeVie': {'dateDepot': depot, 'dateSort': NIL if sort == NIL else '2025-02-01T10:00:00+01:00', 'sort': sort,
                       'etatDesTraitements': {'etat': {'libelle': etat}, 'sousEtat': {'libelle': sous} if sous else NIL}}}}


def archives(dossier):
    deputes = {x['pa']: x for x in json.loads((ROOT / 'data/deputes-2026.json').read_text(encoding='utf-8'))['deputes']}
    assert CAURE in deputes and BEN_CHEIKH in deputes and AUTRE not in deputes, 'identifiants de test à mettre à jour'
    with zipfile.ZipFile(dossier / 'an-amendements.zip', 'w') as z:
        for nom, a in {
            'A1': amd_an('AMANR5L17A01', CAURE, [AUTRE, BEN_CHEIKH], '2025-01-10', 'Discuté', 'Adopté', 'Adopté', 'CION-LOIS',
                         '<p>Vote des Fran&#231;ais &#233;tablis hors de France</p>'),
            'A2': amd_an('AMANR5L17A02', BEN_CHEIKH, AUTRE, '2025-01-11', 'Irrecevable 40', 'Charge'),
            'A3': amd_an('AMANR5L17A03', CAURE, NIL, '2025-01-12', 'En traitement'),
            'A4': amd_an('AMANR5L17A04', AUTRE, BEN_CHEIKH, '2025-01-12', 'Discuté', 'Rejeté', 'Rejeté'),
            'A5': amd_an('AMANR5L17A05', CAURE, NIL, '2024-03-01', 'Discuté', 'Adopté', 'Adopté'),  # avant la période suivie
            'A6': amd_an('AMANR5L17A06', CAURE, NIL, NIL, 'En traitement'),  # non encore publié : sans date
        }.items():
            z.writestr(f'json/DLR5L17N1/PIONANR5L17B0001/{nom}.json', json.dumps(a))
    with zipfile.ZipFile(dossier / 'an-dossiers.zip', 'w') as z:
        z.writestr('json/dossierParlementaire/DLR5L17N1.json', json.dumps({'dossierParlementaire': {
            'uid': 'DLR5L17N1', 'titreDossier': {'titre': 'Texte de test', 'titreChemin': 'texte_test'}}}))
    sen = json.loads((ROOT / 'data/senateurs-2026.json').read_text(encoding='utf-8'))['senateurs']
    mats = [x['slug'][-6:].upper() for x in sen]
    sql = ['COPY sen_ameli (entid, mat, nomuse) FROM stdin;']
    sql += [f'{100 + i}\t{m}\tX' for i, m in enumerate(mats)] + ['999\t99999Z\tAUTRE', '\\.']
    sql += ['COPY sor (id, lib, cod, typ) FROM stdin;', 'A\tAdopté\tA\tS', 'J\tRejeté\tRJS\tS', '2\tAdopté avec modification\tAM\tC', '\\.']
    sql += ['COPY irr (id, lib, cod, libirr, art, lilmin, par) FROM stdin;', '1\tart 40\t40\tx\tde l\'\tarticle 40 de la Constitution\tx', '\\.']
    sql += ['COPY nat (id, lib, libcourt) FROM stdin;', '2\tProposition de loi\tPPL', '\\.']
    sql += ['COPY ses (id, typid, ann, lil) FROM stdin;', '68\t1\t2025\t2025-2026', '\\.']
    sql += ['COPY sub (id, lib) FROM stdin;', '7\tArticle 1er', '\\.']
    sql += ['COPY txt_ameli (id, natid, sesdepid, num, inl, doslegsignet) FROM stdin;', '50\t2\t68\t120\tvisant à tester\tppl25-120', '\\.']
    # amd est placé avant amdsen, comme dans l'export réel
    sql += ['COPY amd (id, subid, sorid, avcid, avgid, irrid, txtid, num, dis, obj, datdep, etaid) FROM stdin;',
            '1\t7\tA\tF\tS\t\\N\t50\t12\t<p>Dispositif</p>\t<p>Pour les Fran&#231;ais de l&#8217;&#233;tranger.\\r\\nSuite</p>\t2025-10-02 10:00:00\t9',
            '2\t7\t\\N\t\\N\t\\N\t1\t50\tCOM-3\t\\N\t\\N\t2025-10-03 10:00:00\t10',
            '3\t7\t\\N\t\\N\t\\N\t\\N\t50\t13\t\\N\t\\N\t2025-10-04 10:00:00\t9',
            '4\t7\tJ\tD\tD\t\\N\t50\t14\t\\N\t\\N\t2025-10-05 10:00:00\t9',
            '5\t7\t2\t\\N\t\\N\t\\N\t50\tCOM-4\t\\N\t\\N\t2025-10-05 10:00:00\t9', '\\.']
    sql += ['COPY amdsen (amdid, senid, rng) FROM stdin;', '1\t100\t0', '1\t999\t1', '2\t101\t0', '3\t100\t0',
            '4\t999\t0', '4\t101\t1', '5\t102\t0', '\\.']
    with zipfile.ZipFile(dossier / 'ameli.zip', 'w') as z:
        z.writestr('var/opt/opendata/ameli.sql', ('\n'.join(sql) + '\n').encode('cp1252'))
    return sen


def main():
    R.MIN.update(dossiers=1, amendements_an=1, signatures_senat=1)
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp); sen = archives(tmp)
        sys.argv = ['x', '--cache', str(tmp), '--out', str(tmp / 'out.json')]
        R.main()
        d = json.loads((tmp / 'out.json').read_text(encoding='utf-8'))
    A = {a['id']: a for a in d['amendements']}
    an = {k: v for k, v in A.items() if v['ch'] == 'AN'}
    assert set(an) == {'AMANR5L17A01', 'AMANR5L17A02', 'AMANR5L17A03'}, an.keys()  # A4 : autre auteur ; A5 : trop ancien ; A6 : sans date
    a1 = A['AMANR5L17A01']
    assert a1['auteur'] == 'Vincent Caure' and a1['statut'] == 'Adopté' and a1['lieu'] == 'Commission' and a1['fde'] is True
    assert a1['texte'] == 'Texte de test' and a1['url_dossier'].endswith('/texte_test') and a1['cosignataires'] == 2
    assert A['AMANR5L17A02']['statut'] == 'Irrecevable' and A['AMANR5L17A02']['detail'] == 'Irrecevable : article 40 de la Constitution (charge)'
    assert A['AMANR5L17A03']['statut'] == R.SANS_SORT and A['AMANR5L17A03']['lieu'] == 'Séance publique'
    s1, s2, s3, s5 = A['SN-1'], A['SN-2'], A['SN-3'], A['SN-5']
    assert 'SN-4' not in A  # premier signataire hors FDE
    assert s1['statut'] == 'Adopté' and s1['avis_com'] == 'Favorable' and s1['avis_gvt'] == 'Sagesse' and s1['fde'] is True
    assert s1['objet'] == 'Pour les Français de l’étranger. Suite', s1['objet']  # entités HTML et \r\n de l'export décodés
    assert s1['texte'] == 'Proposition de loi visant à tester' and s1['article'] == 'Article 1er'
    assert s1['url'] == 'https://www.senat.fr/amendements/2025-2026/120/Amdt_12.html'
    assert s1['url_dossier'] == 'https://www.senat.fr/dossier-legislatif/ppl25-120.html' and s1['cosignataires'] == 1
    assert s2['statut'] == 'Irrecevable' and s2['detail'] == 'Irrecevable : article 40 de la Constitution' and s2['lieu'] == 'Commission'
    assert s2['url'] == 'https://www.senat.fr/amendements/commissions/2025-2026/120/Amdt_COM-3.html'
    assert s3['statut'] == R.SANS_SORT
    assert s5['statut'] == 'Adopté' and s5['detail'] == 'Adopté avec modification'
    P = {p['nom']: p for p in d['parlementaires']}
    assert len(P) == 23
    assert P['Vincent Caure']['deposes'] == 2 and P['Vincent Caure']['adoptes'] == 1
    assert P['Karim Ben Cheikh']['cosignatures'] == 2  # A1 et A4 (A2 : premier signataire)
    second = sen[1]['prenom'] + ' ' + R.nom_propre(sen[1]['nom'])
    assert P[second]['cosignatures'] == 1 and P[second]['deposes'] == 1
    assert R.nom_propre('CONWAY-MOURET') == 'Conway-Mouret' and R.nom_propre('LE GLEUT') == 'Le Gleut'
    # sort dans la loi définitive : relevé vérifié, non adopté, première lecture rejetée, puis « Non établi »
    ref = json.loads(R.SORTS.read_text(encoding='utf-8')); docs = {'d': {'titre': 'Texte', 'url': 'https://x'}}
    am = [dict(id=i, texte='T', statut=s) for i, s in (('SN-1', 'Adopté'), ('SN-2', 'Rejeté'), ('AMB1N1', 'Adopté'), ('SN-3', R.SANS_SORT), ('SN-4', 'Adopté'))] + [dict(id='SN-9', texte='Autre', statut='Adopté')]
    regle = lambda etat, censures=(): dict(documents=docs, textes=[dict(texte='T', cle='t', definitif='d', adopte_le='2026-12-18', conseil=dict(etat=etat, saisi_le=None, date=None, url=None, censures=list(censures)),
        premiere_lecture=dict(motif='B1', sort='Non retenu', texte='rejet', source=['d']), verifies={i: dict(sort='Retenu', texte='x', source=['d']) for i in ('SN-1', 'SN-4')})])
    etats = R.appliquer_sorts(am, regle('en_attente'))
    assert [a['final']['sort'] for a in am[:5]] == ['Retenu', 'Non retenu', 'Non retenu', 'Non établi', 'Retenu'] and 'final' not in am[5]
    assert am[0]['final']['conseil'] == 'En attente' and 'conseil' not in am[1]['final'] and etats[0]['sorts'] == {'Retenu': 2, 'Non retenu': 2, 'Non établi': 1}
    R.appliquer_sorts(am, regle('rendue', ['SN-4']))
    assert am[0]['final']['conseil'] == 'Non censuré' and am[4]['final']['conseil'] == 'Censuré'
    # fichier éditorial : identifiants connus, sorts reconnus, sources définies, aucune décision sans date ni adresse
    base = {a['id']: a for a in json.loads(R.OUT.read_text(encoding='utf-8'))['amendements']}
    for t in ref['textes']:
        for i, v in t['verifies'].items():
            assert i in base and base[i]['texte'] == t['texte'], i
            assert v['sort'] in ('Retenu', 'Retenu en partie', 'Non retenu', 'Non établi') and v['source'] and all(s in ref['documents'] for s in v['source']), i
        c = t['conseil']; assert c['etat'] in ('en_attente', 'rendue') and (c['etat'] == 'en_attente' or (c['date'] and c['url'])), t['cle']
        assert all(i in t['verifies'] for i in c['censures'])
        # tout amendement adopté au Sénat doit avoir été vérifié un par un
        assert not [i for i, a in base.items() if a['texte'] == t['texte'] and a['ch'] == 'SN' and a['statut'] == 'Adopté' and i not in t['verifies']]
    print('Tests des amendements : OK')


if __name__ == '__main__':
    main()

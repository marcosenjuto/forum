import sys, json, collections
sys.path.insert(0, '/app/scripts')
from extract_votaciones import process_pdf

votes = process_pdf('/data/pdf/diario_202605203.pdf', 'diario_202605203.pdf')

by_acta = collections.defaultdict(list)
for v in votes:
    by_acta[v['ley_id']].append(v)

for acta in sorted(by_acta):
    vlist = by_acta[acta]
    by_voto = collections.Counter(v['voto'] for v in vlist)
    print(f'{acta}: {len(vlist)} votos')
    print(f'  Distribucion: {dict(by_voto)}')
    for v in vlist[:3]:
        print(f'  - {v["legislador_id"]}: {v["voto"]}')
    print()
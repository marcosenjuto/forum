import sys
sys.path.insert(0, '/app/scripts')
from extract_speeches import extract_speeches_from_pdf, merge_consecutive

votes = extract_speeches_from_pdf('/data/pdf/diario_202605203.pdf', 'diario_202605203.pdf')
votes = merge_consecutive(votes)

correa = [v for v in votes if v['speaker'] == 'CORREA LLANO']
print(f'CORREA LLANO speeches: {len(correa)}')
for v in correa[:3]:
    print(f'  Speaker: {v["speaker"]!r}, title: {v["title"]!r}')
    print(f'  Text: {v["text"][:200]}')
    print()

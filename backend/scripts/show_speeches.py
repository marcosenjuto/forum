import sys, json
sys.path.insert(0, '/app/scripts')
from extract_speeches import extract_speeches_from_pdf, merge_consecutive

speeches = extract_speeches_from_pdf('/data/pdf/diario_202605203.pdf', 'diario_202605203.pdf')
speeches = merge_consecutive(speeches)

# Show 3 substantial speeches (not Presidente/Secretario)
count = 0
for s in speeches:
    if s['speaker'] not in ('PRESIDENTE', 'SECRETARIO') and len(s['text']) > 500:
        print(f'=== {s["speaker"]} (p. {s["page"]}, {s["od"]}) ===')
        print(s['text'][:800])
        print('...\n')
        count += 1
        if count >= 3:
            break
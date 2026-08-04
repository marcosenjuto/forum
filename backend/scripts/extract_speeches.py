#!/usr/bin/env python3
"""
Extract speeches from Argentine Chamber of Deputies session diaries.
Parses debate transcripts and groups text by speaker.

Speaker patterns found:
  - "Diputado Martínez: texto..."
  - "Sr. Rossi. – texto..."
  - "Sra. Frade. – texto..."
  - "Sr. Presidente (Menem). – texto..."
"""

import pdfplumber
import re
import json
import sys
from collections import defaultdict

# ─── Speaker detection patterns ───

# Pattern 1: "Diputado APELLIDO:" or "Diputada APELLIDO:"
RE_DIPUTADO = re.compile(
    r'(Diputad[oa])\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑa-záéíóúñ\s]+?):',
    re.UNICODE
)

# Pattern 2: "Sr. APELLIDO. –" or "Sra. APELLIDO. –" with optional parenthetical
# Allow ALL-CAPS surnames like "Correa Llano" (from PDF rendering)
RE_SR = re.compile(
    r'(Sr\.|Sra\.|Señor|Señora)\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑa-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑa-záéíóúñ]+)*(?:\s*\([^)]+\))?)\s*[.–-]',
    re.UNICODE
)

# Pattern 3: "Señor presidente:" (start of speech, no name prefix)
RE_SENOR_PRESIDENTE = re.compile(
    r'(Señor\s+presidente|Señora\s+presidenta)\s*:',
    re.IGNORECASE
)

# ─── Context markers ───

RE_TIENE_PALABRA = re.compile(
    r'Tiene\s+la\s+palabra\s+(?:el\s+señor\s+ diputado|la\s+señora\s+diputada)?\s*([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑa-záéíóúñ\s,]+?)(?:,|\.|por)',
    re.IGNORECASE
)

RE_OD = re.compile(
    r'(?:O\.?\s*D\.?\s*|Orden\s+del\s+D[ií]a)\s*(?:N[º°]?)?\s*(\d+)',
    re.IGNORECASE
)

# ─── Helpers ───

def clean_text(text: str) -> str:
    """Normalize whitespace and remove page artifacts."""
    # Remove page numbers and headers
    text = re.sub(r'\d+\s+CÁMARA\s+DE\s+DIPUTADOS\s+DE\s+LA\s+NACI[ÓO]N\s+Reuni[óo]n\s+\d+[ªa]', '', text)
    text = re.sub(r'[A-Z][a-záéíóúñ]+\s+\d+\s+de\s+\d{4}\s+CÁMARA\s+DE\s+DIPUTADOS.*?\d+', '', text)
    # Normalize whitespace
    text = re.sub(r'\s+', ' ', text).strip()
    return text


def normalize_speaker(name: str) -> str:
    """Normalize speaker name for matching."""
    name = name.strip()
    # Remove parenthetical like "(Menem)", "(G. P.)"
    name = re.sub(r'\s*\([^)]*\)', '', name)
    # Remove trailing period
    name = name.rstrip('.')
    return name.upper().strip()


def extract_speeches_from_pdf(pdf_path: str, filename: str) -> list:
    """
    Extract all speeches from a session diary PDF.
    Handles two-column layout by processing each column independently.
    """
    speeches = []
    current_od = None
    
    with pdfplumber.open(pdf_path) as pdf:
        debate_end = max(0, len(pdf.pages) - 40)
        
        for page_num in range(debate_end):
            page = pdf.pages[page_num]
            chars = page.chars
            if not chars:
                continue
            
            mid = page.width / 2
            left_chars = [c for c in chars if c['x0'] < mid]
            right_chars = [c for c in chars if c['x0'] >= mid]
            is_two_column = len(left_chars) > 100 and len(right_chars) > 100
            
            if is_two_column:
                columns = [
                    ('left', page.within_bbox((0, 0, mid, page.height)).extract_text() or ''),
                    ('right', page.within_bbox((mid, 0, page.width, page.height)).extract_text() or ''),
                ]
            else:
                columns = [('single', page.extract_text() or '')]
            
            for col_name, text in columns:
                if not text.strip():
                    continue
                
                # Track O.D. context
                od_match = RE_OD.search(text)
                if od_match:
                    current_od = f"O.D. {od_match.group(1)}"
                
                # Find all speaker positions
                segments = []
                
                for m in RE_DIPUTADO.finditer(text):
                    segments.append({
                        'start': m.start(), 'end': m.end(),
                        'speaker': normalize_speaker(m.group(2)),
                        'title': m.group(1), 'type': 'diputado'
                    })
                
                for m in RE_SR.finditer(text):
                    segments.append({
                        'start': m.start(), 'end': m.end(),
                        'speaker': normalize_speaker(m.group(2)),
                        'title': m.group(1), 'type': 'sr'
                    })
                
                segments.sort(key=lambda s: s['start'])
                
                for i, seg in enumerate(segments):
                    start = seg['end']
                    end = segments[i + 1]['start'] if i + 1 < len(segments) else len(text)
                    speech_text = text[start:end].strip()
                    
                    if len(speech_text) > 20:
                        speeches.append({
                            'speaker': seg['speaker'],
                            'title': seg['title'],
                            'text': clean_text(speech_text),
                            'page': page_num + 1,
                            'od': current_od,
                            'source': filename,
                        })
    
    return speeches


def merge_consecutive(speeches: list) -> list:
    """Merge consecutive speeches by the same speaker."""
    if not speeches:
        return []
    
    merged = [speeches[0].copy()]
    for s in speeches[1:]:
        prev = merged[-1]
        if s['speaker'] == prev['speaker'] and s['od'] == prev['od']:
            prev['text'] += ' ' + s['text']
            prev['page'] = s['page']  # update to last page
        else:
            merged.append(s.copy())
    
    return merged


def main():
    if len(sys.argv) < 2:
        print('Usage: python3 extract_speeches.py <pdf_path>', file=sys.stderr)
        sys.exit(1)
    
    pdf_path = sys.argv[1]
    filename = pdf_path.split('/')[-1]
    
    print(f'Processing {filename}...', file=sys.stderr)
    speeches = extract_speeches_from_pdf(pdf_path, filename)
    print(f'Raw segments: {len(speeches)}', file=sys.stderr)
    
    speeches = merge_consecutive(speeches)
    print(f'Merged speeches: {len(speeches)}', file=sys.stderr)
    
    # Stats
    speakers = defaultdict(lambda: {'count': 0, 'total_chars': 0})
    for s in speeches:
        sp = s['speaker']
        speakers[sp]['count'] += 1
        speakers[sp]['total_chars'] += len(s['text'])
    
    print(f'Unique speakers: {len(speakers)}', file=sys.stderr)
    
    # Show top speakers
    top = sorted(speakers.items(), key=lambda x: x[1]['total_chars'], reverse=True)[:15]
    for name, stats in top:
        print(f'  {name}: {stats["count"]} interventions, {stats["total_chars"]} chars', file=sys.stderr)
    
    # Output JSON
    print(json.dumps(speeches, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
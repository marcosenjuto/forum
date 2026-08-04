#!/usr/bin/env python3
"""
PDF Voting Extractor for forum project.
Parses Argentine Chamber of Deputies session diary PDFs and extracts
voting tables ("Votación Nominal") as JSON.

Usage:
    python3 extract_votaciones.py <pdf_dir> [output.json]

Output: JSON array of RawVotacion objects.
"""

import sys
import os
import json
import re
import pdfplumber


def map_voto(raw: str) -> str:
    upper = raw.upper().strip()
    if 'AFIRMATIVO' in upper or upper == 'SI' or 'POSITIVO' in upper:
        return 'AFIRMATIVO'
    if 'NEGATIVO' in upper or upper == 'NO':
        return 'NEGATIVO'
    if 'ABSTENCION' in upper or 'ABSTENCI' in upper:
        return 'ABSTENCION'
    if 'AUSENTE' in upper:
        return 'AUSENTE'
    if 'PRESIDENTE' in upper:
        return 'PRESIDENTE'
    return 'AUSENTE'


def normalize_distrito(distrito: str) -> str:
    d = distrito.strip()
    if re.match(r'^C\.?\s*A\.?\s*B\.?\s*A\.?$', d, re.I) or d.upper() == 'CABA':
        return 'CIUDAD DE BUENOS AIRES'
    return d


def parse_acta_header(text: str) -> dict | None:
    """Extract acta metadata from voting section header."""
    # Acta number
    acta_match = re.search(r'Acta\s*(?:N[º°o]?)\s*(\d+)', text, re.I)
    if not acta_match:
        return None

    # O.D. title — normalize doubled chars from PDF rendering
    od_match = re.search(r'(?:O\.\s*D\.\s*|OD\s*)(\d+)\s*[-–—]\s*(.+?)(?:\n|Acta)', text, re.I)
    od = f"O.D. {od_match.group(1)} - {od_match.group(2).strip()}" if od_match else ''
    od = re.sub(r'(.)\1+', r'\1', od)  # Fix: doubled chars

    # Date
    fecha_match = re.search(r'Fecha:\s*(\d{2}/\d{2}/\d{4})', text)
    fecha = fecha_match.group(1) if fecha_match else ''

    # Result
    resultado_match = re.search(r'Resultado\s*(?:de\s*)?Votaci(?:o|ó)n:\s*(\w+)', text, re.I)
    resultado = resultado_match.group(1).upper() if resultado_match else ''

    # Majority type — normalize doubled chars
    tipo_match = re.search(r'Tipo\s*Mayor(?:i|í)a:\s*(.+?)(?:\s+Miembros|\n)', text, re.I)
    tipo_mayoria = tipo_match.group(1).strip() if tipo_match else ''
    tipo_mayoria = re.sub(r'(.)\1+', r'\1', tipo_mayoria)  # Fix: "MMááss" → "Más"

    # Date — normalize to ISO format
    fecha_match = re.search(r'Fecha:\s*(\d{2})/(\d{2})/(\d{4})', text)
    fecha = f'{fecha_match.group(3)}-{fecha_match.group(2)}-{fecha_match.group(1)}' if fecha_match else ''

    return {
        'actaNro': int(acta_match.group(1)),
        'od': od,
        'fecha': fecha,
        'resultado': resultado,
        'tipoMayoria': tipo_mayoria,
    }


def parse_votos_table(text: str) -> list:
    """Parse voting rows from a voting section."""
    votos = []
    lines = [l.strip() for l in text.split('\n') if l.strip()]

    # Find header row — handle doubled characters (PDF rendering quirk: "AAppeelllliiddoo")
    # Look for "Bloque" and "Distrito" which only appear in the table header, not in page headers
    start_idx = -1
    for i, line in enumerate(lines):
        normalized = re.sub(r'(.)\1+', r'\1', line).lower()
        if ('bloque' in normalized and 'distrito' in normalized) or \
           ('apelido' in normalized and 'distrito' in normalized):
            start_idx = i + 1
            break
    if start_idx < 0:
        return votos

    pending_line = ''

    for i in range(start_idx, len(lines)):
        line = lines[i]

        # Stop at next section
        if 'Resultado de Votación' in line or 'Votación Nominal' in line or 'Votaci\u00f3n Nominal' in line:
            break
        if 'Apellido y Nombre' in line or 'Base Mayoría' in line or 'Base Mayor\u00eda' in line:
            continue

        combined = f'{pending_line} {line}' if pending_line else line
        pending_line = ''

        # Match: APELLIDO, NOMBRE ... VOTO
        # The vote word is always at the end of the line
        voto_match = re.search(
            r'^([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ\s\'-]+,\s*[A-ZÁÉÍÓÚÑ\s\'."-]+?)\s+(.+?)\s+(AFIRMATIVO|NEGATIVO|ABSTENCION|AUSENTE|PRESIDENTE)\s*$',
            combined, re.I
        )

        if voto_match:
            nombre = voto_match.group(1).strip()
            bloque_y_distrito = voto_match.group(2).strip()
            voto = voto_match.group(3).upper()

            # Split bloque from distrito — distrito is the last word(s)
            # Known distritos: single word (Misiones, Salta, Jujuy) or multi-word (Buenos Aires, La Rioja, C.A.B.A.)
            distrito_patterns = [
                r'(Buenos Aires)$',
                r'(C\.?\s*A\.?\s*B\.?\s*A\.?)$',
                r'(CABA)$',
                r'(La Rioja)$',
                r'(La Pampa)$',
                r'(Rio Negro)$',
                r'(Santa Fe)$',
                r'(Santa Cruz)$',
                r'(Tierra del Fuego)$',
                r'(Santiago del Estero)$',
                r'(Ciudad de Buenos Aires)$',
                r'(Misiones|Salta|Jujuy|Chaco|Chubut|Formosa|Corrientes|Misiones|Neuquén|Neuquen|Entre Ríos|Entre Rios|San Juan|San Luis|Mendoza|Córdoba|Cordoba|Catamarca|La Rioja|Tucumán|Tucuman|Santa Cruz)$',
            ]

            distrito = ''
            bloque = bloque_y_distrito

            for pattern in distrito_patterns:
                m = re.search(pattern, bloque_y_distrito, re.I)
                if m:
                    distrito = m.group(1)
                    bloque = bloque_y_distrito[:m.start()].strip()
                    break

            # If no distrito pattern matched, try last word
            if not distrito:
                words = bloque_y_distrito.split()
                if len(words) >= 2:
                    distrito = words[-1]
                    bloque = ' '.join(words[:-1])

            distrito = normalize_distrito(distrito)

            votos.append({
                'diputado_nombre': nombre,
                'bloque': bloque,
                'distrito': distrito,
                'voto': voto,
            })
        else:
            # Check if it's a continuation line (no comma, no vote word)
            if not re.search(r'[A-Z]+,\s*[A-Z]', line) and \
               not re.search(r'\b(AFIRMATIVO|NEGATIVO|ABSTENCION|AUSENTE|PRESIDENTE)\b', line, re.I) and \
               len(line) > 5 and not line.isdigit() and not re.match(r'^\d+\s*/\s*\d+', line):
                pending_line = combined

    return votos


def process_pdf(pdf_path: str, filename: str) -> list:
    """Process a single PDF and extract all votaciones."""
    votaciones = []

    try:
        with pdfplumber.open(pdf_path) as pdf:
            # Voting tables are near the end — scan last 40 pages
            start_page = max(0, len(pdf.pages) - 40)

            for i in range(start_page, len(pdf.pages)):
                text = pdf.pages[i].extract_text() or ''

                # Detect a voting section by the "Votación Nominal" header
                # Handle doubled characters (PDF rendering quirk)
                normalized = re.sub(r'(.)\1+', r'\1', text)
                if 'Votación Nominal' in normalized or 'Votaci\u00f3n Nominal' in normalized:
                    acta = parse_acta_header(text)
                    votos = parse_votos_table(text)

                    if acta and votos:
                        base_name = filename.replace('.pdf', '')
                        for j, v in enumerate(votos):
                            # Keep the comma: "DE LA SOTA, NATALIA" → split on comma in ETL
                            legislador_nombre = v['diputado_nombre']
                            votaciones.append({
                                'id': f'pdf-{base_name}-{acta["actaNro"]}-{j}',
                                'legislador_id': legislador_nombre,
                                'ley_id': f'{base_name}-acta-{acta["actaNro"]}',
                                'voto': map_voto(v['voto']),
                                'ley_titulo': acta['od'],
                                'ley_fecha': acta['fecha'],
                                'ley_tipo': acta['tipoMayoria'],
                                'ley_expediente': None,
                                'sesion_id': None,
                                'bloque': v['bloque'],
                                'distrito': v['distrito'],
                            })
    except Exception as e:
        print(f'ERROR processing {filename}: {e}', file=sys.stderr)

    return votaciones


def main():
    if len(sys.argv) < 2:
        print('Usage: python3 extract_votaciones.py <pdf_dir> [output.json]', file=sys.stderr)
        sys.exit(1)

    pdf_dir = sys.argv[1]
    output_file = sys.argv[2] if len(sys.argv) > 2 else None

    if not os.path.isdir(pdf_dir):
        print(f'Error: directory not found: {pdf_dir}', file=sys.stderr)
        sys.exit(1)

    files = sorted([f for f in os.listdir(pdf_dir) if f.endswith('.pdf') and 'asamblea' not in f])
    print(f'Found {len(files)} session PDFs', file=sys.stderr)

    all_votaciones = []
    total_votos = 0

    for idx, filename in enumerate(files):
        pdf_path = os.path.join(pdf_dir, filename)
        votos = process_pdf(pdf_path, filename)
        all_votaciones.extend(votos)
        total_votos += len(votos)

        if (idx + 1) % 50 == 0 or idx + 1 == len(files):
            print(f'Progress: {idx + 1}/{len(files)} PDFs, {total_votos} votes', file=sys.stderr)

    print(f'Total: {len(all_votaciones)} votes from {len(files)} PDFs', file=sys.stderr)

    if output_file:
        with open(output_file, 'w', encoding='utf-8') as f:
            json.dump(all_votaciones, f, ensure_ascii=False)
        print(f'Written to {output_file}', file=sys.stderr)
    else:
        print(json.dumps(all_votaciones, ensure_ascii=False))


if __name__ == '__main__':
    main()

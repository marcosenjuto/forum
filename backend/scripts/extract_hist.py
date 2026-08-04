#!/usr/bin/env python3
"""Extract hist- legislators from backup as COPY format."""
import sys

backup_path = sys.argv[1] if len(sys.argv) > 1 else '/tmp/backup.sql'

hist_lines = []
in_legisladores = False

with open(backup_path, 'r', encoding='utf-16-le') as f:
    for line in f:
        if line.startswith('COPY public.legisladores'):
            in_legisladores = True
            continue
        if in_legisladores:
            if line == '\\.\n':
                break
            if 'hist-' in line:
                hist_lines.append(line.rstrip('\n'))

print(f'Found {len(hist_lines)} hist- legislators', file=sys.stderr)

with open('/tmp/hist_only.sql', 'w', encoding='utf-8') as out:
    out.write('COPY public.legisladores (id, nombre, apellido, "fotoUrl", "provinciaId", "bloqueId", camara, "fechaInicio", "fechaFin", email, "externoId") FROM stdin;\n')
    for l in hist_lines:
        out.write(l + '\n')
    out.write('\\.\n')
print('Written to /tmp/hist_only.sql', file=sys.stderr)
#!/usr/bin/env python3
"""Extract hist- legislators from backup and generate INSERT statements."""
import sys

backup_path = sys.argv[1] if len(sys.argv) > 1 else 'forum_backup_2026-07-26.sql'

in_legisladores = False
hist_count = 0

print("BEGIN;")

with open(backup_path, 'r', encoding='utf-16-le') as f:
    for line in f:
        line = line.rstrip('\n')
        
        if line.startswith('COPY public.legisladores'):
            in_legisladores = True
            continue
        
        if in_legisladores:
            if line == '\\.':
                break
            
            if 'hist-' not in line:
                continue
            
            # Parse tab-separated: id\tnombre\tapellido\tfotoUrl\tprovinciaId\tbloqueId\tcamara\tfechaInicio\tfechaFin\temail\texternoId
            parts = line.split('\t')
            if len(parts) < 11:
                continue
            
            def esc(val):
                """Escape for SQL. \\N means NULL in pg_dump."""
                val = val.strip()
                if val == '\\N' or val == '':
                    return 'NULL'
                return "'" + val.replace("'", "''") + "'"
            
            id_val = parts[0].strip()
            nombre = esc(parts[1].strip())
            apellido = esc(parts[2].strip())
            foto_url = esc(parts[3].strip())
            provincia_id = parts[4].strip()
            bloque_id = parts[5].strip()
            camara = esc(parts[6].strip())
            fecha_inicio = esc(parts[7].strip())
            fecha_fin = esc(parts[8].strip())
            email = esc(parts[9].strip())
            externo_id = esc(parts[10].strip())
            
            print(f'INSERT INTO legisladores (id, nombre, apellido, "fotoUrl", "provinciaId", "bloqueId", camara, "fechaInicio", "fechaFin", email, "externoId") VALUES ({id_val}, {nombre}, {apellido}, {foto_url}, {provincia_id}, {bloque_id}, {camara}, {fecha_inicio}, {fecha_fin}, {email}, {externo_id}) ON CONFLICT (id) DO NOTHING;')
            hist_count += 1

print("COMMIT;")
print(f"-- Restored {hist_count} historical legislators", file=sys.stderr)
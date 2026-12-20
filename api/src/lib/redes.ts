import type { CuentaRed, RedSocial } from '../contracts/api';
import type { Row } from './sql';

/** Dirección de cada red, en el orden en que se muestran. La fuente solo aporta el usuario, ya validado por el pipeline. */
const PERFIL: Record<RedSocial, (usuario: string) => string> = {
  x: (u) => `https://x.com/${u}`,
  instagram: (u) => `https://www.instagram.com/${u}/`,
  facebook: (u) => `https://www.facebook.com/${u}`,
  tiktok: (u) => `https://www.tiktok.com/@${u}`,
  // "@nombre" o id de canal (UC…).
  youtube: (u) => (u.startsWith('%40') ? `https://www.youtube.com/@${u.slice(3)}` : `https://www.youtube.com/channel/${u}`),
  linkedin: (u) => `https://www.linkedin.com/in/${u}/`,
};
const ORDEN = Object.keys(PERFIL) as RedSocial[];

/** Filas de `persona_redes` (red, usuario) → cuentas en orden fijo. */
export function toRedes(rows: Row[]): CuentaRed[] {
  return ORDEN.flatMap((red) =>
    rows.filter((row) => row.red === red).map((row) => ({ red, usuario: row.usuario, url: PERFIL[red](encodeURIComponent(row.usuario)) })),
  );
}

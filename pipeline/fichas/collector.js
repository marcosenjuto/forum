// Recolector de las fichas oficiales de los diputados en ejercicio.
//
// Se corre en una pestaña de navegador abierta en https://www.hcdn.gob.ar (el sitio rechaza a los
// clientes que no son navegador). Lee la nómina (`/diputados/`) y, de cada diputado, la página
// principal y la de comisiones; junta todo en UN archivo JSON que se descarga con un solo
// "Guardar como":
//
//   forum-data/hcdn_diputados_fichas.json
//
// Uso (consola del navegador, en www.hcdn.gob.ar):
//   1. Pegar este archivo.
//   2. const bundle = await collectFichas()   // ~3 min; progreso en window.__fichasProgress
//   3. Revisar window.__fichasProgress.errors: si no está vacío, volver a correrlo.
//   4. saveFichas(bundle)
//   5. Mover el archivo a forum-data/ y correr `python -m pipeline stage fichas`.
//
// Formato: { source, endpoint, fetched, version, fichas: [{ slug, nombre, distrito, bloque, inicio,
// fin, nacimiento, profesion, email, comisiones: [{ comision, cargo }] }] }. Fechas en ISO.
//
// A PROPÓSITO no se guarda la URL de la foto: el nombre del archivo lleva un número con formato de
// CUIL (un dato personal que la ficha no muestra). Las fotos salen de la etapa `fotos`.
// Tampoco se guardan la oficina (vacía en todas las fichas) ni el CV (lo completan muy pocos despachos).

async function collectFichas({ pauseMs = 250, attempts = 3, retryMs = 2000 } = {}) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const iso = (s) => {
    const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(clean(s))
    return m ? `${m[3]}-${m[2]}-${m[1]}` : null
  }
  const get = async (path) => {
    const res = await fetch(path, { credentials: 'same-origin' })
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
    return new DOMParser().parseFromString(await res.text(), 'text/html')
  }
  // El HTML trae el correo codificado (`data-cfemail`); el propio sitio lo decodifica al mostrar la página.
  const decodeEmail = (hex) => {
    const bytes = hex.match(/../g).map((b) => parseInt(b, 16))
    return bytes.slice(1).map((b) => String.fromCharCode(b ^ bytes[0])).join('').toLowerCase()
  }

  const nomina = await get('/diputados/')
  const rows = [...nomina.querySelectorAll('table tbody tr')].map((tr) => {
    const td = [...tr.children].map((cell) => clean(cell.textContent))
    return {
      slug: tr.querySelector('a').getAttribute('href').replace(/\//g, ''),
      nombre: td[1], distrito: td[2], bloque: td[3], inicio: iso(td[5]), fin: iso(td[6]), nacimiento: iso(td[7]),
    }
  })

  const fichas = []
  const errors = []
  window.__fichasProgress = { done: 0, total: rows.length, errors }
  for (const row of rows) {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const principal = await get(`/diputados/${row.slug}/`)
        await sleep(pauseMs)
        const comisiones = await get(`/diputados/${row.slug}/comisiones.html`)
        await sleep(pauseMs)
        const email = principal.querySelector('.box-datosPersonales [data-cfemail]')
        fichas.push({
          ...row,
          profesion: clean(principal.querySelector('.encabezadoProfesion span')?.textContent) || null,
          email: email ? decodeEmail(email.dataset.cfemail) : null,
          comisiones: [...comisiones.querySelectorAll('#tablaComisiones tbody tr')].map((tr) => ({
            comision: clean(tr.children[0]?.textContent),
            cargo: clean(tr.children[1]?.textContent),
          })),
        })
        break
      } catch (error) {
        if (attempt === attempts) errors.push(`${row.slug}: ${error.message}`)
        else await sleep(retryMs)
      }
    }
    window.__fichasProgress.done++
  }
  return {
    source: location.origin,
    endpoint: '/diputados/{slug}/ + /diputados/{slug}/comisiones.html',
    fetched: new Date().toISOString(),
    version: 1,
    fichas,
  }
}

function saveFichas(bundle, filename = 'hcdn_diputados_fichas.json') {
  const blob = new Blob([JSON.stringify(bundle, null, 1)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

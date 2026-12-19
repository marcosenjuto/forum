// Recolector de fotos oficiales de diputados.
//
// Se corre en una pestaña de navegador abierta en https://votaciones.hcdn.gob.ar (el sitio
// devuelve 403 a clientes que no son navegador y no deja hotlinkear las imágenes). Pide
// `/assets/diputados/{foto_code}` para cada código, del mismo origen, y junta todo en UN
// archivo JSON que se descarga con un solo "Guardar como":
//
//   forum-data/hcdn_votaciones_fotos.json
//
// Uso (consola del navegador, en votaciones.hcdn.gob.ar):
//   1. Pegar este archivo.
//   2. const codes = [...]   // los foto_code de forum-data/normalized/persona_codigos.csv
//                           // (`python -m pipeline.fotos.codes` los imprime como JSON)
//   3. const bundle = await collectFotos(codes)   // progreso en window.__fotosProgress
//   4. saveBundle(bundle)
//   5. Mover el archivo a forum-data/ y correr `python -m pipeline stage fotos`.
//
// Formato del bundle: { source, endpoint, fetched, version, fotos: { [code]: { status, type, b64 } } }.
// `b64` es null cuando la respuesta no fue una imagen (404, desafío de Cloudflare, error de red).

async function collectFotos(codes, { concurrency = 3, pauseMs = 150, retries = 2 } = {}) {
  const unique = [...new Set(codes)].sort()
  const queue = [...unique]
  const fotos = {}
  let done = 0
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  const toBase64 = async (blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
  }

  const fetchOne = async (code) => {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(`/assets/diputados/${encodeURIComponent(code)}`, { credentials: 'same-origin' })
        const type = res.headers.get('content-type') || ''
        if (res.ok && type.startsWith('image/')) return { status: res.status, type, b64: await toBase64(await res.blob()) }
        // 404 es definitivo; 403/429/5xx pueden ser transitorios (desafío o límite de tasa).
        if (res.status === 404 || attempt >= retries) return { status: res.status, type, b64: null }
      } catch (error) {
        if (attempt >= retries) return { status: 0, type: '', b64: null, error: String(error) }
      }
      await sleep(1000 * 2 ** attempt)
    }
  }

  const worker = async () => {
    while (queue.length) {
      const code = queue.shift()
      fotos[code] = await fetchOne(code)
      done++
      window.__fotosProgress = { done, total: unique.length }
      await sleep(pauseMs)
    }
  }

  window.__fotosProgress = { done, total: unique.length }
  await Promise.all(Array.from({ length: concurrency }, worker))
  return {
    source: location.origin,
    endpoint: '/assets/diputados/{foto_code}',
    fetched: new Date().toISOString(),
    version: 1,
    fotos: Object.fromEntries(Object.keys(fotos).sort().map((k) => [k, fotos[k]])),
  }
}

function saveBundle(bundle, filename = 'hcdn_votaciones_fotos.json') {
  const blob = new Blob([JSON.stringify(bundle)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

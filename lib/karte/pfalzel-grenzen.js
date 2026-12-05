// @ts-nocheck – Leaflet-Geometrie, bewusst schlank gehalten
// Staatsgebiet des Großherzogtums Pfalzel für jede Leaflet-Karte:
// Außengrenze wie eine Staatsgrenze, Regionen wie Bundesländer – im Stil der
// Verwaltungsgrenzen von OpenStreetMap (openstreetmap-carto), mit Beschriftung entlang
// der Grenzlinien beim Hineinzoomen (innen der eigene Name, außen der Nachbar).
// Quelle: QGIS-Projekt „Großherzogtum von Pfalzel“ (GVP.qgz), als /geo/pfalzel.json abgelegt.
//
// Gleiche Darstellung wie auf mvb.pfalzel.gd (ministerien/components/pfalzelGrenzen.js).
// Verwendung:  pfalzelEinzeichnen(L, karte)   – nach dem Anlegen der Karte aufrufen

const OSM_GRENZE = '#8d618b'   // @admin-boundaries in openstreetmap-carto
const STAAT = 'Großherzogtum Pfalzel'
const NACHBAR = 'Deutschland'

/** Ab welcher Zoomstufe Regionsnamen in der Fläche bzw. Namen entlang der Grenzen erscheinen */
const NAMEN_AB = 13
const GRENZTEXT_AB = 15
const GRENZTEXT_ABSTAND = 420   // Pixel zwischen zwei Beschriftungen auf derselben Grenze

let daten = null                // einmal laden, für alle Karten der Seite
function laden() {
  if (!daten) daten = fetch('/geo/pfalzel.json').then(r => (r.ok ? r.json() : Promise.reject(r.status))).catch(e => { daten = null; throw e })
  return daten
}

/** äußere Ringe eines (Multi-)Polygons als [[breite, länge], …] */
const ringe = geometrie => (geometrie.type === 'Polygon' ? [geometrie.coordinates] : geometrie.coordinates).map(p => p[0].map(([x, y]) => [y, x]))

// ─── Bildschirmgeometrie ─────────────────────────────────────────────────────

function innen(p, ring) {
  let drin = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) drin = !drin
  }
  return drin
}

function abstandZurLinie(p, linie) {
  let min = Infinity
  for (let i = 1; i < linie.length; i++) {
    const a = linie[i - 1], b = linie[i]
    const dx = b.x - a.x, dy = b.y - a.y
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    min = Math.min(min, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)))
  }
  return min
}

/** Stellen entlang eines Rings im Abstand `schritt`: Punkt, lesbarer Winkel und Normale nach innen */
function stellen(ring, schritt) {
  const laenge = [0]
  for (let i = 1; i < ring.length; i++) laenge[i] = laenge[i - 1] + ring[i].distanceTo(ring[i - 1])
  const gesamt = laenge[laenge.length - 1]
  const bei = d => {
    d = ((d % gesamt) + gesamt) % gesamt
    let i = 1
    while (i < laenge.length - 1 && laenge[i] < d) i++
    const f = (d - laenge[i - 1]) / ((laenge[i] - laenge[i - 1]) || 1)
    return ring[i - 1].add(ring[i].subtract(ring[i - 1]).multiplyBy(f))
  }
  const ergebnis = []
  if (gesamt < schritt * 0.6) return ergebnis
  for (let d = schritt / 2; d < gesamt; d += schritt) {
    const p = bei(d), v = bei(d + 25).subtract(bei(d - 25))
    const l = Math.hypot(v.x, v.y) || 1
    let winkel = (Math.atan2(v.y, v.x) * 180) / Math.PI
    if (winkel > 90) winkel -= 180
    if (winkel < -90) winkel += 180
    let n = { x: -v.y / l, y: v.x / l }
    if (!innen({ x: p.x + n.x * 6, y: p.y + n.y * 6 }, ring)) n = { x: -n.x, y: -n.y }
    ergebnis.push({ p, winkel, n })
  }
  return ergebnis
}

// ─── Einzeichnen ─────────────────────────────────────────────────────────────

export function pfalzelEinzeichnen(L, karte, { namen = true } = {}) {
  if (!karte.getPane('pfalzel')) {
    karte.createPane('pfalzel').style.zIndex = 350        // unter Linien und Markern (400+)
    karte.getPane('pfalzel').style.pointerEvents = 'none'
  }
  const gruppe = L.layerGroup().addTo(karte)
  const schrift = L.layerGroup().addTo(gruppe)

  laden().then(geo => {
    if (!karte.getContainer()?.isConnected) return
    const staat = geo.features.filter(f => f.properties.art === 'staat')
    const regionen = geo.features.filter(f => f.properties.art === 'region')
    const linie = (features, stil) => L.geoJSON({ type: 'FeatureCollection', features }, { pane: 'pfalzel', interactive: false, style: () => ({ fill: false, lineJoin: 'bevel', ...stil }) }).addTo(gruppe)

    // Farben und Deckkraft aus den OSM-Kacheln gemessen (Grenze DE/LU bei Wasserbillig):
    // Band #8d618b mit 40 % (auf Land #cab7c5), gestrichelte Kernlinie darauf → zusammen ca. 80 % (#a17b9d)
    // Binnengrenzen (wie Bundesländer): schmaleres Band, dünnere Strich-Punkt-Linie
    linie(regionen, { color: OSM_GRENZE, weight: 3, opacity: 0.22 })
    linie(regionen, { color: OSM_GRENZE, weight: 1.2, opacity: 0.6, dashArray: '8 3 2 3', lineCap: 'butt' })
    // Außengrenze wie Staatsgrenze (admin_level 2)
    linie(staat, { color: OSM_GRENZE, weight: 8, opacity: 0.4 })
    linie(staat, { color: OSM_GRENZE, weight: 2, opacity: 0.67, dashArray: '9 3', lineCap: 'butt' })

    if (!namen) return
    const schild = (koord, text, klasse, winkel = 0) => L.marker(koord, {
      pane: 'pfalzel', interactive: false, keyboard: false,
      icon: L.divIcon({ className: `pfz-schrift ${klasse}`, html: `<span style="transform:translate(-50%,-50%) rotate(${winkel.toFixed(1)}deg)">${text}</span>`, iconSize: null }),
    })
    const mitten = regionen.map(f => schild(L.geoJSON(f).getBounds().getCenter(), f.properties.name, 'pfz-region'))

    const neu = () => {
      schrift.clearLayers()
      const z = karte.getZoom()
      if (z >= NAMEN_AB) mitten.forEach(m => m.addTo(schrift))
      if (z < GRENZTEXT_AB) return

      const sicht = karte.getPixelBounds().pad(0.15)
      const imBild = p => sicht.contains(p.add(karte.getPixelOrigin()))
      const pkt = ll => karte.latLngToLayerPoint(ll)
      const setzen = (p, n, abstand, text, klasse, winkel) => schild(karte.layerPointToLatLng(L.point(p.x + n.x * abstand, p.y + n.y * abstand)), text, klasse, winkel).addTo(schrift)
      const aussen = staat.flatMap(f => ringe(f.geometry)).map(r => r.map(pkt))

      // Staatsgrenze: innen „Großherzogtum Pfalzel“, außen „Deutschland“
      aussen.forEach(r => stellen(r, GRENZTEXT_ABSTAND).filter(s => imBild(s.p)).forEach(s => {
        setzen(s.p, s.n, 13, STAAT, 'pfz-staat', s.winkel)
        setzen(s.p, s.n, -13, NACHBAR, 'pfz-staat', s.winkel)
      }))
      // Regionsgrenzen: Name jeweils auf der eigenen Seite (nicht auf der Staatsgrenze)
      regionen.forEach(f => ringe(f.geometry).map(r => r.map(pkt)).forEach(r => {
        stellen(r, GRENZTEXT_ABSTAND * 0.8).filter(s => imBild(s.p) && aussen.every(a => abstandZurLinie(s.p, a) > 6))
          .forEach(s => setzen(s.p, s.n, 10, f.properties.name, 'pfz-land', s.winkel))
      }))
    }
    karte.on('zoomend moveend', neu)
    neu()
  }).catch(() => { /* Karte funktioniert auch ohne Grenzen */ })

  return gruppe
}

// ─── OSM-Kacheln ohne die Verwaltungsgrenzen rund um Pfalzel ─────────────────
// Die OSM-Kacheln zeigen unter dem Staatsgebiet die echten Grenzen (Stadt Trier,
// Stadtteile wie Biewer | Pfalzel | Ehrang-Quint) samt Beschriftung entlang der Linien.
// Diese Pixel werden im Umkreis des Großherzogtums erkannt und mit der Umgebung
// übermalt; außerhalb bleiben die Kacheln unverändert.

const BEREINIGEN = { s: 49.745, w: 6.585, n: 49.85, o: 6.755 }   // Staatsgebiet + ca. 3 km Rand
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const OSM_TEXT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende'

/** Grenzlinien und ihre Beschriftung: violett (admin 6–8) bzw. blau gepunktet (Stadtteile) */
const istGrenze = (r, g, b) =>
  (r - g > 18 && b - g > 18 && Math.abs(r - b) < 45 && g < 195) ||
  (b > 215 && Math.abs(r - g) < 25 && b - r > 55)

function grenzenEntfernen(ctx, W, H, x0, x1) {
  const bild = ctx.getImageData(0, 0, W, H), d = bild.data
  const M = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) for (let x = x0[y]; x < x1[y]; x++) {
    const i = y * W + x, j = i * 4
    if (istGrenze(d[j], d[j + 1], d[j + 2])) M[i] = 1
  }
  // größere zusammenhängende Flächen (z. B. Gebäude in ähnlichem Ton) nicht anfassen
  const flaeche = new Uint8Array(W * H)
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    let voll = true
    for (let dy = -2; dy <= 2 && voll; dy++) for (let dx = -2; dx <= 2; dx++) if (!M[(y + dy) * W + x + dx]) { voll = false; break }
    if (voll) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const xx = x + dx, yy = y + dy
      if (xx >= 0 && xx < W && yy >= 0 && yy < H) flaeche[yy * W + xx] = 1
    }
  }
  // Kantenglättung der Linien mitnehmen (1 Pixel)
  const weg = new Uint8Array(W * H)
  let anzahl = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!M[y * W + x] || flaeche[y * W + x]) continue
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy, k = yy * W + xx
      if (xx >= 0 && xx < W && yy >= 0 && yy < H && !flaeche[k] && !weg[k]) { weg[k] = 1; anzahl++ }
    }
  }
  if (!anzahl) return
  // von außen nach innen mit dem Mittel der Nachbarn auffüllen
  let offen = []
  for (let i = 0; i < W * H; i++) if (weg[i]) offen.push(i)
  while (offen.length) {
    const rest = [], neu = []
    for (const i of offen) {
      const x = i % W, y = (i / W) | 0
      let r = 0, g = 0, b = 0, n = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy
        if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue
        const k = yy * W + xx
        if (weg[k]) continue
        r += d[k * 4]; g += d[k * 4 + 1]; b += d[k * 4 + 2]; n++
      }
      if (n) neu.push(i, r / n, g / n, b / n)
      else rest.push(i)
    }
    if (!neu.length) break
    for (let t = 0; t < neu.length; t += 4) {
      const i = neu[t]
      d[i * 4] = neu[t + 1]; d[i * 4 + 1] = neu[t + 2]; d[i * 4 + 2] = neu[t + 3]; d[i * 4 + 3] = 255
      weg[i] = 0
    }
    offen = rest
  }
  ctx.putImageData(bild, 0, 0)
}

/** OpenStreetMap-Kachelebene, die um Pfalzel die echten Verwaltungsgrenzen ausblendet */
export function pfalzelKacheln(L, optionen = {}) {
  const Ebene = L.TileLayer.extend({
    createTile(coords, fertig) {
      const leinwand = document.createElement('canvas')
      const groesse = this.getTileSize()
      leinwand.width = groesse.x; leinwand.height = groesse.y
      const bild = new Image()
      bild.crossOrigin = 'anonymous'
      bild.onload = () => {
        const ctx = leinwand.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(bild, 0, 0, groesse.x, groesse.y)
        try {
          // Pixelbereich des Bereinigungsgebiets in dieser Kachel
          const z = coords.z, oben = L.point(coords.x * groesse.x, coords.y * groesse.y)
          const a = this._map.project([BEREINIGEN.n, BEREINIGEN.w], z).subtract(oben)
          const b = this._map.project([BEREINIGEN.s, BEREINIGEN.o], z).subtract(oben)
          const xa = Math.max(0, Math.floor(a.x)), xb = Math.min(groesse.x, Math.ceil(b.x))
          const ya = Math.max(0, Math.floor(a.y)), yb = Math.min(groesse.y, Math.ceil(b.y))
          if (z >= 11 && xa < xb && ya < yb) {
            const x0 = new Int16Array(groesse.y), x1 = new Int16Array(groesse.y)
            for (let y = ya; y < yb; y++) { x0[y] = xa; x1[y] = xb }
            grenzenEntfernen(ctx, groesse.x, groesse.y, x0, x1)
          }
        } catch { /* ohne CORS: Kachel unverändert lassen */ }
        fertig(null, leinwand)
      }
      bild.onerror = e => fertig(e, leinwand)
      bild.src = this.getTileUrl(coords)
      return leinwand
    },
  })
  return new Ebene(OSM_URL, { maxZoom: 19, attribution: OSM_TEXT, crossOrigin: 'anonymous', ...optionen })
}

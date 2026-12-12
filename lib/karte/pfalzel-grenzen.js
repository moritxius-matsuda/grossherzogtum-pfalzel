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
const ZONENNAME_AB = 15          // Name der Sonderverwaltungszone (kleine Fläche) erst nah herangezoomt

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

// ─── Sonderverwaltungszone ───────────────────────────────────────────────────
// Unter Pfalzeler Verwaltung, aber nicht Teil des Staatsgebiets: dezent schraffiert,
// mit feiner gestrichelter Kante. Leaflet kennt keine Musterfüllung, daher ein eigenes
// SVG-Muster im Renderer der Zone.

const SCHRAFFUR = 'pfz-schraffur'

function zoneEinzeichnen(L, gruppe, zonen) {
  const renderer = L.svg({ pane: 'pfalzel' })
  const ebene = L.geoJSON({ type: 'FeatureCollection', features: zonen }, {
    pane: 'pfalzel', renderer, interactive: false,
    style: () => ({ color: OSM_GRENZE, weight: 1.3, opacity: 0.75, dashArray: '4 3', lineJoin: 'bevel', fillColor: `url(#${SCHRAFFUR})`, fillOpacity: 1 }),
  }).addTo(gruppe)
  const svg = renderer._container
  if (svg && !svg.querySelector(`#${SCHRAFFUR}`)) {
    const ns = 'http://www.w3.org/2000/svg'
    const el = (name, attr) => { const e = document.createElementNS(ns, name); Object.entries(attr).forEach(([k, v]) => e.setAttribute(k, v)); return e }
    const muster = el('pattern', { id: SCHRAFFUR, width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' })
    muster.append(el('rect', { width: 7, height: 7, fill: OSM_GRENZE, 'fill-opacity': 0.09 }))
    muster.append(el('line', { x1: 0, y1: 0, x2: 0, y2: 7, stroke: OSM_GRENZE, 'stroke-width': 1.5, 'stroke-opacity': 0.55 }))
    const defs = el('defs', {})
    defs.append(muster)
    svg.insertBefore(defs, svg.firstChild)
  }
  return ebene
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
    const zonen = geo.features.filter(f => f.properties.art === 'sonderzone')
    const linie = (features, stil) => L.geoJSON({ type: 'FeatureCollection', features }, { pane: 'pfalzel', interactive: false, style: () => ({ fill: false, lineJoin: 'bevel', ...stil }) }).addTo(gruppe)

    // Farben und Deckkraft aus den OSM-Kacheln gemessen (Grenze DE/LU bei Wasserbillig):
    // Band #8d618b mit 40 % (auf Land #cab7c5), gestrichelte Kernlinie darauf → zusammen ca. 80 % (#a17b9d)
    // Binnengrenzen (wie Bundesländer): schmaleres Band, dünnere Strich-Punkt-Linie
    if (zonen.length) zoneEinzeichnen(L, gruppe, zonen)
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
    const zonenNamen = zonen.map(f => schild(L.geoJSON(f).getBounds().getCenter(), f.properties.name.replace(' ', '<br>'), 'pfz-zone'))

    const neu = () => {
      schrift.clearLayers()
      const z = karte.getZoom()
      if (z >= NAMEN_AB) mitten.forEach(m => m.addTo(schrift))
      if (z >= ZONENNAME_AB) zonenNamen.forEach(m => m.addTo(schrift))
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
// Der genaue Verlauf dieser Grenzen liegt als /geo/osm-grenzen.json vor (aus OSM,
// admin_level 6–10). Je Kachel wird ein schmaler Korridor entlang der Linien
// gerastert: Pixel darin, deren Farbe sonst in der Kachel kaum vorkommt (Linie,
// Halo, Beschriftung), werden entfernt und aus der Umgebung aufgefüllt.
// Außerhalb des Korridors bleibt die Kachel unverändert.

const BEREINIGEN = { s: 49.745, w: 6.585, n: 49.85, o: 6.755 }   // Staatsgebiet + ca. 3 km Rand
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const OSM_TEXT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende'

let osmLinien = null
function osmLinienLaden() {
  if (!osmLinien) {
    osmLinien = fetch('/geo/osm-grenzen.json')
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(j => j.features.map(f => {
        const p = f.geometry.coordinates
        let s = 90, w = 180, n = -90, o = -180
        for (const [x, y] of p) { if (y < s) s = y; if (y > n) n = y; if (x < w) w = x; if (x > o) o = x }
        return { p, s, w, n, o }
      }))
      .catch(() => [])
  }
  return osmLinien
}

/** halbe Breite des Linienkorridors (Linie samt Halo) je Zoomstufe */
const linienBreite = z => (z <= 13 ? 3 : z <= 15 ? 4 : z === 16 ? 5 : z === 17 ? 6 : 7)

/** Korridore entlang der Grenzlinien als Masken (eine je halber Breite) */
function korridore(linien, projizieren, rand, W, H, breiten) {
  const pfade = []
  for (const l of linien) {
    if (l.n < rand.s || l.s > rand.n || l.o < rand.w || l.w > rand.o) continue
    pfade.push(l.p.map(([x, y]) => projizieren(y, x)))
  }
  if (!pfade.length) return breiten.map(() => null)
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d', { willReadFrequently: true })
  return breiten.map(hw => {
    ctx.clearRect(0, 0, W, H)
    ctx.lineWidth = 2 * hw + 1; ctx.lineJoin = 'round'; ctx.lineCap = 'butt'; ctx.strokeStyle = '#000'
    ctx.beginPath()
    for (const p of pfade) { ctx.moveTo(p[0].x, p[0].y); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y) }
    ctx.stroke()
    const a = ctx.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H)
    for (let i = 0; i < W * H; i++) m[i] = a[i * 4 + 3] > 127 ? 1 : 0
    return m
  })
}

/** Maske um n Pixel wachsen lassen (4er-Nachbarschaft) */
function wachsen(m, W, H, n = 1) {
  let a = m
  for (let k = 0; k < n; k++) {
    const b = a.slice()
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x
      if (!a[i] && ((x > 0 && a[i - 1]) || (x < W - 1 && a[i + 1]) || (y > 0 && a[i - W]) || (y < H - 1 && a[i + W]))) b[i] = 1
    }
    a = b
  }
  return a
}

let zaehler = null
function grenzenEntfernen(ctx, W, H, [C, Lk, K], gebiet) {
  const bild = ctx.getImageData(0, 0, W, H), d = bild.data, N = W * H
  const leer = new Uint8Array(N)
  C = C || leer; Lk = Lk || leer; K = K || leer
  // wie oft kommt jede Farbe (6 Bit je Kanal) außerhalb der Grenzbeschriftung vor?
  if (!zaehler) zaehler = new Uint16Array(262144)
  zaehler.fill(0)
  const q = new Int32Array(N)
  for (let i = 0; i < N; i++) {
    const j = i * 4
    q[i] = (d[j] >> 2) * 4096 + (d[j + 1] >> 2) * 64 + (d[j + 2] >> 2)
    if (!Lk[i] && zaehler[q[i]] < 65535) zaehler[q[i]]++
  }
  let weg = new Uint8Array(N)
  const schrift = new Uint8Array(N), punkte = new Uint8Array(N)
  let etwas = false
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, j = i * 4, r = d[j], g = d[j + 1], b = d[j + 2]
    // blau gepunktete Linien (Stadtteilgrenzen), überall im Gebiet
    if (x >= gebiet.xa && x < gebiet.xb && y >= gebiet.ya && y < gebiet.yb && b > 215 && Math.abs(r - g) < 25 && b - r > 55) { punkte[i] = 1; etwas = true }
    if (!Lk[i] || zaehler[q[i]] >= 8) continue
    const lila = r - g > 10 && b - g > 5 && g < 215
    const blau = b - Math.max(r, g) > 25 && Math.abs(r - g) < 30
    if (C[i] || lila || blau) { weg[i] = 1; etwas = true }
    if (r - g > 6 && b - g > 4 && g < 225) { schrift[i] = 1; etwas = true }
  }
  if (!etwas && !K.some(v => v)) return
  // Beschriftung samt hellem Schein (2 px) darum
  const schein = wachsen(schrift, W, H, 2)
  for (let i = 0; i < N; i++) if (schein[i] && Lk[i]) weg[i] = 1
  // Kantenglättung der Linie mitnehmen
  const rand = wachsen(weg, W, H, 1), pk = wachsen(punkte, W, H, 1)
  for (let i = 0; i < N; i++) {
    const j = i * 4, r = d[j], g = d[j + 1], b = d[j + 2]
    if ((rand[i] && C[i] && zaehler[q[i]] < 8) || pk[i]) weg[i] = 1
    // Kernlinie (±2 px): grau-violette Striche auch dann, wenn die Farbe anderswo vorkommt
    if (K[i] && Math.abs(r - g) < 14 && g - b < 14 && b - g < 16 && g > 115 && g < 190) weg[i] = 1
    // dunkle Schrift und Autobahnen/Bundesstraßen nie anfassen
    if (weg[i] && ((Math.max(r, g, b) < 130 && !(r - g > 6 && b - g > 6)) || (r - g > 50 && r > 180))) weg[i] = 0
  }
  // von außen nach innen mit dem Mittel der Nachbarn auffüllen
  let offen = []
  for (let i = 0; i < N; i++) if (weg[i]) offen.push(i)
  if (!offen.length) return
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
      const W = groesse.x, H = groesse.y
      leinwand.width = W; leinwand.height = H
      const bild = new Image()
      bild.crossOrigin = 'anonymous'
      bild.onload = () => {
        const ctx = leinwand.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(bild, 0, 0, W, H)
        const z = coords.z, karte = this._map
        if (z < 12 || !karte) { fertig(null, leinwand); return }
        osmLinienLaden().then(linien => {
          try {
            const oben = L.point(coords.x * W, coords.y * H)
            const projizieren = (breite, laenge) => karte.project([breite, laenge], z).subtract(oben)
            const a = projizieren(BEREINIGEN.n, BEREINIGEN.w), b = projizieren(BEREINIGEN.s, BEREINIGEN.o)
            const gebiet = {
              xa: Math.max(0, Math.floor(a.x)), xb: Math.min(W, Math.ceil(b.x)),
              ya: Math.max(0, Math.floor(a.y)), yb: Math.min(H, Math.ceil(b.y)),
            }
            if (gebiet.xa < gebiet.xb && gebiet.ya < gebiet.yb) {
              // geografischer Rahmen der Kachel plus 60 px, um Linien vorab auszusortieren
              const nw = karte.unproject(oben.subtract([60, 60]), z), so = karte.unproject(oben.add([W + 60, H + 60]), z)
              const rand = { n: nw.lat, w: nw.lng, s: so.lat, o: so.lng }
              const masken = korridore(linien, projizieren, rand, W, H, [linienBreite(z), z >= 15 ? 22 : 14, 2])
              grenzenEntfernen(ctx, W, H, masken, gebiet)
            }
          } catch { /* ohne CORS: Kachel unverändert lassen */ }
          fertig(null, leinwand)
        })
      }
      bild.onerror = e => fertig(e, leinwand)
      bild.src = this.getTileUrl(coords)
      return leinwand
    },
  })
  return new Ebene(OSM_URL, { maxZoom: 19, attribution: OSM_TEXT, crossOrigin: 'anonymous', ...optionen })
}

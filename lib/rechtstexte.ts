// Impressum und Datenschutzerklärung aus dem Zentralregister (dort unter „Impressum & Datenschutz“,
// nur Großherzog und Premierminister). Solange dort nichts veröffentlicht ist, zeigt die Seite den statischen Text.
const BASIS = (process.env.RECHTSTEXTE_API_URL || "https://justiz.pfalzel.gd/api/public/rechtstexte").replace(/\/+$/, "")
const AKTUALISIEREN = 60

export type Rechtstext = { titel: string; inhalt: string; geaendert_am: string; pdf: string }
export type RechtstextKey = "impressum" | "datenschutz"

const frisch = (url: string) => `${url}?t=${Math.floor(Date.now() / (AKTUALISIEREN * 1000))}`

export async function rechtstext(key: RechtstextKey): Promise<Rechtstext | null> {
  try {
    const res = await fetch(frisch(`${BASIS}/${key}`), { next: { revalidate: AKTUALISIEREN } })
    if (!res.ok) return null
    const d = (await res.json()) as Partial<Rechtstext>
    if (typeof d.inhalt !== "string" || !d.inhalt.trim()) return null
    return { titel: d.titel ?? "", inhalt: d.inhalt, geaendert_am: d.geaendert_am ?? "", pdf: `${BASIS}/${key}/pdf` }
  } catch (err) {
    console.error(`Rechtstext ${key} nicht abrufbar:`, err)
    return null
  }
}

const slug = (s: string) =>
  s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, "").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/^\s*\d+\.\s*/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "abschnitt"

/** Versieht alle h2 mit Ankern und liefert das Inhaltsverzeichnis dazu */
export function mitAnkern(html: string) {
  const toc: { id: string; titel: string }[] = []
  const vergeben = new Set<string>()
  const out = html.replace(/<h2([^>]*)>([\s\S]*?)<\/h2>/g, (_m, attrs: string, inner: string) => {
    let id = slug(inner)
    for (let i = 2; vergeben.has(id); i++) id = `${slug(inner)}-${i}`
    vergeben.add(id)
    toc.push({ id, titel: inner.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").trim() })
    return `<h2${attrs.replace(/\sid="[^"]*"/, "")} id="${id}" class="scroll-mt-24">${inner}</h2>`
  })
  return { html: out, toc }
}

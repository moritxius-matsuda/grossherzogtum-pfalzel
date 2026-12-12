import { FileDown } from "lucide-react"
import { PageHero } from "@/components/site/section-heading"
import { mitAnkern, type Rechtstext } from "@/lib/rechtstexte"

const datum = (d: string) =>
  new Date(d).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" })

/** Rechtstext aus dem Zentralregister; mit Inhaltsverzeichnis, sobald er mehrere Abschnitte hat */
export function RechtstextSeite({ titel, text, intro }: { titel: string; text: Rechtstext; intro?: string }) {
  const { html, toc } = mitAnkern(text.inhalt)
  const mitToc = toc.length >= 3
  return (
    <>
      <PageHero eyebrow="Rechtliches" title={titel} intro={intro} />
      <section className={`mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 ${mitToc ? "grid gap-10 lg:grid-cols-[16rem_1fr]" : ""}`}>
        {mitToc && (
          <nav aria-label="Inhalt" className="hidden lg:block">
            <div className="sticky top-24">
              <p className="eyebrow">Inhalt</p>
              <ol className="mt-4 space-y-1.5 text-sm">
                {toc.map((t) => (
                  <li key={t.id}>
                    <a href={`#${t.id}`} className="text-ink-soft hover:text-ink">{t.titel}</a>
                  </li>
                ))}
              </ol>
            </div>
          </nav>
        )}
        <article className="min-w-0 max-w-3xl">
          {/* Inhalt wird im Zentralregister beim Speichern bereinigt (nur Textformatierungen, keine Skripte) */}
          <div className="beitrag-text" dangerouslySetInnerHTML={{ __html: html }} />
          <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6 text-sm text-ink-soft">
            {text.geaendert_am && <span>Stand: {datum(text.geaendert_am)}</span>}
            <a href={text.pdf} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-medium text-ink underline decoration-gold underline-offset-2">
              <FileDown className="size-4" /> Als PDF herunterladen
            </a>
          </div>
        </article>
      </section>
    </>
  )
}

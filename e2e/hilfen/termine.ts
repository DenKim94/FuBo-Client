import type { Page, Route } from '@playwright/test'

/**
 * Nachbildung der Termin-Endpunkte fuer die E2E-Tests (ohne Server), C5.
 *
 * **Zustandsbehaftet:** Das Modell ist die Quelle, Liste und Einzelansicht werden
 * bei jedem Abruf daraus berechnet. So aendert eine Zu- oder Absage beide, wie
 * beim echten Server; eine Nachbildung mit festen Antworten koennte nicht zeigen,
 * dass die Ansicht nach der Rueckmeldung den neuen Stand liest.
 *
 * **Zaehlt mit:** Der Kopf `X-FuBo-Kein-Refresh` je Abruf. Lesen im Hintergrund muss
 * ihn tragen (sonst verlaengerte die offene Ansicht die Sitzung und der
 * Ablauf-Dialog kaeme nie), die Rueckmeldung darf ihn nicht tragen (sie ist eine
 * echte Aktivitaet). Die Tests pruefen beides.
 *
 * Wird nach `sitzungNachbilden` aufgerufen: Die zuletzt angemeldete Route gewinnt
 * und ersetzt dort die leere Terminliste.
 */

/** Eigener Anzeigename der nachgebildeten Sitzung (`hilfen/sitzung.ts`). */
export const EIGENER_NAME = 'Beispielspieler 03'

/** Eine Zusage in Meldereihenfolge. */
/** Eine Zusage; `stufe` nur bei Gaesten (ohne Angabe rechnet der Server mit MITTEL). */
export type Zusage = { name: string; gast: boolean; stufe?: 'STARK' | 'MITTEL' | 'SCHWACH' }

/** Zustand eines Termins am nachgebildeten Server. */
export type TerminModell = {
  terminId: number
  datum: string
  uhrzeit: string
  ort: string | null
  status: 'GEPLANT' | 'ABGESAGT' | 'ABGESCHLOSSEN'
  min: number
  max: number
  zusagen: Zusage[]
  /** Eigene Rueckmeldung, dreiwertig. Bei `true` steht der eigene Name in `zusagen`, bei `false` in den Absagen. */
  eigene: boolean | null
  /** Absagen anderer (seit 06.11.2026; ungesetzt: keine). Die eigene folgt aus `eigene === false`. */
  absagen?: Zusage[]
  teilnehmerVersion: number
  /** Einteilung (`teams`) oder `null`: „noch nicht generiert“. */
  teams: Einteilung | null
  /** `teilnehmerVersion`, zu der die Einteilung entstand; `veraltet` folgt dem Vergleich (wie am Server). */
  teamsVersion: number | null
  /** Erlaubte Laeufe der Teamgenerierung je Nutzer und Kontingentstand. */
  kontingent: number
  /**
   * Kontingentstand des Servers (seit 22.10.2026, nach aussen unsichtbar); ungesetzt gilt `teilnehmerVersion`. Seit
   * 28.11.2026 oeffnet auch eine Absage aus der Besetzung, nicht eine von der Warteschlange (`zaehlerErhoehen`).
   */
  kontingentVersion?: number
  /** Die nachgebildete Sitzung ist der Admin: Er darf ohne Zusage generieren. */
  adminSitzung?: boolean
  /** Erfasstes Ergebnis oder `null`: „noch nicht eingetragen“ (`hilfen/ergebnisse.ts`). */
  ergebnis: ErgebnisModell | null
  /** Verbrauchte Laeufe je `teilnehmerVersion`. */
  laeufe: Record<number, number>
  /** Stand des Datensatzes fuer die Verwaltung (`version` der Einzelansicht); jede Aenderung zaehlt hoch (C7). */
  version: number
  /** Serie, zu der der Termin gehoert, oder `null` (C7). */
  serieId: number | null
  /** Zeitpunkt der Hallenabsage oder `null`/ungesetzt: noch nicht abgesagt (C8, Stufe 5). */
  halleAbgesagtAm?: string | null
  /** Letzter Zeitpunkt der Hallenabsage; ungesetzt gilt der Beginn des Termins (C8, Stufe 5). */
  halleAbsageMoeglichBis?: string
}

/** Das erfasste Ergebnis eines Termins, wie `Ergebnis` es liefert. */
export type ErgebnisModell = {
  sieger: 'A' | 'B' | 'U'
  deutlich: boolean
  erfasstVon: string
  erfasstAm: string
  korrigiertAm: string | null
  version: number
}

/** Ein Eintrag der Einteilung (`TeamEintrag`). */
export type TeamEintrag = { anzeigeName: string; gast: boolean; auswechselspieler: boolean }

/** Die Teameinteilung eines Termins, wie `Teameinteilung` sie liefert, ohne das abgeleitete `veraltet`. */
export type Einteilung = {
  erzeugtAm: string
  erzeugtVon: string
  auswechselspieler: string | null
  teamA: TeamEintrag[]
  teamB: TeamEintrag[]
}

/** Was der nachgebildete Server gesehen hat und wie er sich verhalten soll. */
export type Termine = {
  modelle: TerminModell[]
  /** `X-FuBo-Kein-Refresh` je Abruf der Liste (`undefined`, wenn der Kopf fehlte). */
  listenabrufe: (string | undefined)[]
  /** Dasselbe je Abruf einer Einzelansicht. */
  detailabrufe: (string | undefined)[]
  /** Eingegangene Rueckmeldungen samt Kopf. */
  rueckmeldungen: { terminId: number; zusage: boolean; kopf: string | undefined }[]
  /** Eingegangene Teamgenerierungen samt Kopf (`hilfen/teams.ts`). */
  generierungen: { terminId: number; kopf: string | undefined }[]
  /**
   * Gesetzt: Die naechste Rueckmeldung scheitert mit `409 TERMIN_GESCHLOSSEN` – der
   * Server hat zwischen Anzeige und Tipp etwas entschieden, das der Client nicht
   * kannte. `'abgesagt'`: Der Termin steht danach auf `ABGESAGT`. `'begonnen'`: Er
   * bleibt `GEPLANT` (der Server sieht den Beginn schon, die Uhr des Geraets noch nicht).
   */
  konfliktBeiRueckmeldung: 'abgesagt' | 'begonnen' | null
}

/** Baut ein Terminmodell: ein geplanter Termin im Jahr 2099 mit acht Zusagen, ohne eigene Rueckmeldung. */
export function terminModell(teil: Partial<TerminModell> & { terminId: number }): TerminModell {
  return {
    datum: '2099-01-13',
    uhrzeit: '19:00:00',
    ort: 'Beispielhalle',
    status: 'GEPLANT',
    min: 6,
    max: 22,
    zusagen: [
      ...Array.from({ length: 7 }, (_, i) => ({ name: `Beispielspieler ${String(i + 11)}`, gast: false })),
      { name: 'Beispielgast', gast: true },
    ],
    eigene: null,
    teilnehmerVersion: 1,
    teams: null,
    teamsVersion: null,
    kontingent: 2,
    laeufe: {},
    ergebnis: null,
    version: 1,
    serieId: null,
    ...teil,
  }
}

/** Datum und Uhrzeit (Ortszeit des Browsers) in `minuten` Minuten, auf die Minute gekuerzt. */
export function inMinuten(minuten: number): { datum: string; uhrzeit: string } {
  const t = new Date(Date.now() + minuten * 60_000)
  const zwei = (n: number) => String(n).padStart(2, '0')
  return {
    datum: `${String(t.getFullYear())}-${zwei(t.getMonth() + 1)}-${zwei(t.getDate())}`,
    uhrzeit: `${zwei(t.getHours())}:${zwei(t.getMinutes())}:00`,
  }
}

/** Absagen wie am Server (Vertrag vom 06.11.2026): alphabetisch, die eigene aus `eigene === false`. */
function absagenVon(m: TerminModell) {
  const andere = (m.absagen ?? []).filter((a) => a.name !== EIGENER_NAME || a.gast)
  const alle = m.eigene === false ? [...andere, { name: EIGENER_NAME, gast: false }] : andere
  return alle.map((a) => ({ anzeigeName: a.name, gast: a.gast })).sort((x, y) => x.anzeigeName.localeCompare(y.anzeigeName, 'de'))
}

function uebersicht(m: TerminModell) {
  return {
    terminId: m.terminId,
    serieId: m.serieId,
    datum: m.datum,
    uhrzeit: m.uhrzeit,
    ort: m.ort,
    status: m.status,
    teilnehmerVersion: m.teilnehmerVersion,
    zusagen: m.zusagen.length,
    absagen: absagenVon(m).length,
    eigeneRueckmeldung: m.eigene,
  }
}

/** Die Einzelansicht; `admin`: Die Sitzung ist der Admin und sieht `gastStufe` je Gast (Vertrag seit 24.10.2026). */
function details(m: TerminModell, admin = false) {
  return {
    ...uebersicht(m),
    version: m.version,
    teilnehmerliste: {
      minTeilnehmer: m.min,
      maxTeilnehmer: m.max,
      mindestzahlErreicht: m.zusagen.length >= m.min,
      teilnehmer: m.zusagen.map((z, i) => ({
        position: i + 1,
        anzeigeName: z.name,
        gast: z.gast,
        wartet: i + 1 > m.max,
        // Fuer alle anderen fehlt der Schluessel ganz (nicht null).
        ...(admin && z.gast ? { gastStufe: z.stufe ?? 'MITTEL' } : {}),
      })),
      absagen: absagenVon(m),
    },
    teams: m.teams
      ? { ...m.teams, veraltet: m.teamsVersion !== null && m.teamsVersion !== m.teilnehmerVersion }
      : null,
    ergebnis: m.ergebnis,
    halleAbgesagtAm: m.halleAbgesagtAm ?? null,
    halleAbsageMoeglichBis: m.halleAbsageMoeglichBis ?? `${m.datum}T${m.uhrzeit.slice(0, 5)}:00`,
    kontingentGenerierung: kontingentVon(m),
  }
}

/**
 * Zaehlt nach einer Teilnehmeraenderung hoch wie der Server (Vertrag 1.1.0, Ergaenzung vom 28.11.2026):
 * `teilnehmerVersion` immer, den Kontingentstand nur mit `kontingentOeffnen` – bei einer neuen Zusage, einer Absage
 * **aus der Besetzung** (Position bis `max`), einer Gast-Stufe. Eine Absage von der Warteschlange, eine wiederholte
 * Absage oder Zusage oeffnet nichts. Der neue Stand liegt ueber jedem bisher verwendeten Schluessel von `laeufe`.
 */
export function zaehlerErhoehen(m: TerminModell, kontingentOeffnen: boolean) {
  const stand = m.kontingentVersion ?? m.teilnehmerVersion
  m.teilnehmerVersion += 1
  m.kontingentVersion = kontingentOeffnen ? Math.max(stand + 1, m.teilnehmerVersion) : stand
}

/** Stand die Zusage an `index` (0-basiert) in der Besetzung, also nicht auf der Warteschlange? */
export function inBesetzung(m: TerminModell, index: number) {
  return index >= 0 && index < m.max
}

/**
 * Restkontingent der Sitzung wie am Server (seit 22.10.2026): `null` ohne Zusage (und nicht Admin) oder bei einem
 * Termin, der nicht `GEPLANT` ist; sonst `erlaubt` und `uebrig` im aktuellen Kontingentstand.
 */
export function kontingentVon(m: TerminModell): { erlaubt: number; uebrig: number } | null {
  if (m.status !== 'GEPLANT' || (m.eigene !== true && !m.adminSitzung)) return null
  const verbraucht = m.laeufe[m.kontingentVersion ?? m.teilnehmerVersion] ?? 0
  return { erlaubt: m.kontingent, uebrig: Math.max(0, m.kontingent - verbraucht) }
}

export function problem(route: Route, status: number, code: string, detail: string) {
  return route.fulfill({
    status,
    contentType: 'application/problem+json',
    json: { type: 'about:blank', status, code, detail },
  })
}

/**
 * Baut eine Einteilung aus den Zusagen: die ersten in Team A, der Rest in Team B, bei
 * ungerader Zahl ist der letzte Eintrag des groesseren Teams Springer (Startteam).
 * Wartende (ab `max`) spielen nicht mit.
 */
export function einteilungAus(m: TerminModell): Einteilung {
  const spieler = m.zusagen.slice(0, m.max)
  const haelfte = Math.ceil(spieler.length / 2)
  const eintrag = (z: Zusage): TeamEintrag => ({ anzeigeName: z.name, gast: z.gast, auswechselspieler: false })
  const teamA = spieler.slice(0, haelfte).map(eintrag)
  const teamB = spieler.slice(haelfte).map(eintrag)
  const ungerade = spieler.length % 2 === 1
  if (ungerade && teamA.length > 0) teamA[teamA.length - 1].auswechselspieler = true
  return {
    erzeugtAm: new Date().toISOString(),
    erzeugtVon: EIGENER_NAME,
    auswechselspieler: ungerade ? (teamA.at(-1)?.anzeigeName ?? null) : null,
    teamA,
    teamB,
  }
}

/** Bildet die Termin-Endpunkte nach und gibt den veraenderbaren Zustand zurueck. */
export async function termineNachbilden(page: Page, modelle: TerminModell[], optionen: { admin?: boolean } = {}): Promise<Termine> {
  const welt: Termine = {
    modelle,
    listenabrufe: [],
    detailabrufe: [],
    rueckmeldungen: [],
    generierungen: [],
    konfliktBeiRueckmeldung: null,
  }
  const pfad = (url: URL) => url.pathname

  await page.route(
    (url) => pfad(url) === '/api/v1/termine/lesen',
    (route) => {
      welt.listenabrufe.push(route.request().headers()['x-fubo-kein-refresh'])
      const stichtag = new URL(route.request().url()).searchParams.get('ab')
      const liste = stichtag ? welt.modelle.filter((m) => m.datum >= stichtag) : welt.modelle
      return route.fulfill({ json: liste.map(uebersicht) })
    },
  )

  await page.route(
    (url) => /^\/api\/v1\/termine\/[^/]+\/lesen$/.test(pfad(url)),
    (route) => {
      welt.detailabrufe.push(route.request().headers()['x-fubo-kein-refresh'])
      const id = new URL(route.request().url()).pathname.split('/')[4]
      const modell = welt.modelle.find((m) => String(m.terminId) === id)
      return modell ? route.fulfill({ json: details(modell, optionen.admin) }) : problem(route, 404, 'INHALT_NICHT_GEFUNDEN', 'Der Termin wurde nicht gefunden.')
    },
  )

  await page.route(
    (url) => pfad(url) === '/api/v1/termine/rueckmeldung',
    async (route) => {
      const { terminId, zusage } = route.request().postDataJSON() as { terminId: number; zusage: boolean }
      welt.rueckmeldungen.push({ terminId, zusage, kopf: route.request().headers()['x-fubo-kein-refresh'] })
      const modell = welt.modelle.find((m) => m.terminId === terminId)
      if (!modell) return problem(route, 404, 'INHALT_NICHT_GEFUNDEN', 'Der Termin wurde nicht gefunden.')
      if (welt.konfliktBeiRueckmeldung) {
        if (welt.konfliktBeiRueckmeldung === 'abgesagt') {
          modell.status = 'ABGESAGT'
          modell.zusagen = []
          modell.eigene = null
        }
        welt.konfliktBeiRueckmeldung = null
        return problem(route, 409, 'TERMIN_GESCHLOSSEN', 'Der Termin ist geschlossen. Eine Rückmeldung ist nicht mehr möglich.')
      }
      // Position vor der Aenderung, wie am Server in derselben Anweisung gelesen.
      const vorher = modell.zusagen.findIndex((z) => z.name === EIGENER_NAME && !z.gast)
      modell.zusagen = modell.zusagen.filter((z) => z.name !== EIGENER_NAME || z.gast)
      if (zusage) modell.zusagen.push({ name: EIGENER_NAME, gast: false })
      modell.eigene = zusage
      zaehlerErhoehen(modell, zusage ? vorher < 0 : inBesetzung(modell, vorher))
      return route.fulfill({ status: 204 })
    },
  )

  return welt
}

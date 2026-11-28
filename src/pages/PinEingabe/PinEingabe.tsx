import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react'
import { ApiFehler } from '@/api/common/fehler'
import { APP_VERSION } from '@/app/version'
import Aktionsleiste from '@/components/Aktionsleiste/Aktionsleiste'
import CustomButton from '@/components/CustomButton/CustomButton'
import Fehlermeldung from '@/components/Fehlermeldung/Fehlermeldung'
import Hinweis from '@/components/Hinweis/Hinweis'
import PinFeld from '@/components/PinFeld/PinFeld'
import { useNavigationsHinweis } from '@/hooks/useNavigationsHinweis'
import { usePinPruefen } from '@/hooks/usePinPruefen'
import { useSperre } from '@/hooks/useSperre'
import style from './PinEingabe.module.scss'

/**
 * Länge der zentralen PIN: vier Ziffern (DESIGN.md, `PinAendernRequest`).
 * Bestimmt die Zahl der Kästchen und begrenzt die Eingabe.
 */
const PIN_LAENGE = 4

/** Rückfalltext, falls der Fehler weder vom Server stammt noch ein Netzfehler ist. */
const FEHLER_ERSATZ = 'Die PIN konnte nicht geprüft werden. Bitte versuche es erneut.'

/** Ziel des Logos: das Repository des Clients. */
const QUELLCODE_URL = 'https://github.com/DenKim94/FuBo-Client'

/**
 * Erste Stufe des Logins: Eingabe der zentralen PIN (A1/A3, Screen 01 der Prototypen).
 *
 * **Ein echtes Eingabefeld unter vier Kästchen** – siehe {@link PinFeld}, aus
 * dieser Ansicht herausgelöst (C4, 5.2).
 *
 * **Die Eingabe ist auf vier Zeichen begrenzt** (Entscheidung vom 03.10.2026),
 * passend zu den vier Kästchen. Der Kontrakt schreibt der PIN beim *Prüfen*
 * bewusst kein Format vor, damit ein abweichender Bestandswert aus
 * `FUBO_INITIAL_PIN` eingebbar bleibt; der Betrieb muss deshalb eine
 * vierstellige Anfangs-PIN setzen. Das Feld zwingt die Eingabe deshalb auch
 * nicht auf Ziffern (`nurZiffern={false}`).
 *
 * **Automatische Prüfung nach dem vierten Zeichen** (Vorgabe des Entwicklers,
 * 28.11.2026; löst die Entscheidung vom 03.10.2026 ab). Ausgelöst wird sie im
 * Änderungsereignis, nicht in einem Effekt auf `pin`: Nur eine *Eingabe* prüft.
 * Bleibt die PIN nach einem Netzfehler stehen oder endet eine Sperre, schickt
 * die Ansicht nicht von selbst erneut ab – dafür bleibt „Absenden“, ebenso für
 * eine kürzere Bestands-PIN. Preis: Ein Vertipper im vierten Zeichen kostet
 * einen der gedrosselten Versuche, weil keine Gelegenheit zur Korrektur bleibt.
 *
 * **Kein Einstieg in die Admin-Anmeldung hier** (C4, E5): Sie verlangt serverseitig
 * `PIN_VERIFIED`, vor der PIN wäre sie nicht nutzbar. Der Link steht in der
 * Namensauswahl.
 *
 * **Nach dem Erfolg navigiert die Ansicht nicht selbst.** Die Sitzung steht dann
 * auf `PIN_VERIFIED`, und `LoginSchrittRoute` leitet zur Namensauswahl um.
 *
 * Bei einer Sperre (`429`) bleibt „Zutritt" für die vom Server genannte
 * Wartezeit gesperrt (`useSperre`). Danach verschwindet die Meldung, weil ihre
 * Zeitangabe nicht mehr stimmt.
 */
export default function PinEingabe() {
  const [pin, setPin] = useState('')
  const pruefung = usePinPruefen()
  const sperre = useSperre({ beimEnde: pruefung.reset })
  const hinweis = useNavigationsHinweis()
  const feld = useRef<HTMLInputElement>(null)

  const fehlerId = `${useId()}-fehler`

  // Die Ansicht hat genau eine Aufgabe; das Feld bekommt den Fokus sofort.
  useEffect(() => {
    feld.current?.focus()
  }, [])

  /**
   * Prüft die PIN; reagiert auf Fehler mit geleertem Feld und Sperre.
   *
   * Der Wert kommt als Parameter, nicht aus `pin`: Bei der automatischen Prüfung
   * ist der State im selben Ereignis noch der alte.
   */
  function pruefen(wert: string) {
    if (wert === '' || pruefung.isPending || sperre.aktiv) return

    hinweis.verbergen()
    pruefung.mutate(wert, {
      onError: (fehler) => {
        // Eine abgelehnte PIN wird geleert, damit der nächste Versuch nicht auf
        // den Resten des letzten aufbaut. Kam gar keine Antwort, war die PIN
        // nicht falsch – dann bleibt sie stehen.
        if (fehler instanceof ApiFehler) setPin('')
        sperre.ausFehler(fehler)
        feld.current?.focus()
      },
    })
  }

  /** „Absenden“ und die Eingabetaste der Tastatur. */
  function absenden(ereignis: SubmitEvent<HTMLFormElement>) {
    ereignis.preventDefault()
    pruefen(pin)
  }

  /** Übernimmt die Eingabe und prüft, sobald alle vier Zeichen stehen. */
  function geaendert(wert: string) {
    hinweis.verbergen()
    setPin(wert)
    if (wert.length === PIN_LAENGE) pruefen(wert)
  }

  const fehlerhaft = pruefung.error !== null

  return (
    <form className={style.pinEingabe} onSubmit={absenden} noValidate data-testid="pin-eingabe">
      <div className={style.bereich}>
        {/* Das Logo führt zum Quellcode (Vorgabe des Entwicklers, 24.10.2026). Neuer Tab, damit die
            PIN-Eingabe offen bleibt; `noopener noreferrer`, damit die fremde Seite keinen Zugriff auf
            `window.opener` bekommt. Der Linktext steht im `aria-label`, das Bild ist darum stumm. */}
        <a
          className={style.logoLink}
          href={QUELLCODE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Quellcode auf GitHub (öffnet in neuem Tab)"
          data-testid="pin-logo-link"
        >
          <img
            className={style.logo}
            src="/icons/pwa/app-icon-384.png"
            alt=""
            width={120}
            height={120}
            data-testid="pin-logo"
          />
        </a>
        <h1 className={style.titel}>MONTAGS-KICKER</h1>

        {/* Nach einem erzwungenen Sitzungsende mit Begründung (C4, E4), etwa nach
            dem Passwortwechsel. Neutral, kein Fehler; weg mit der nächsten Eingabe. */}
        {hinweis.hinweis !== null && <Hinweis data-testid="pin-hinweis">{hinweis.hinweis}</Hinweis>}

        <PinFeld
          ref={feld}
          stellen={PIN_LAENGE}
          wert={pin}
          beiAenderung={geaendert}
          beschriftung="Eingabe der zentralen PIN"
          pflicht
          // Ohne Stern (Vorgabe des Entwicklers, 28.11.2026): einziges Feld der Ansicht. Pflicht bleibt es für
          // Screenreader (`aria-required`).
          pflichtMarke={false}
          hinweis="Die PIN erhältst du vom Admin."
          fehlerhaft={fehlerhaft}
          beschriebenDurch={fehlerId}
          // Kein "one-time-code": iOS böte sonst Codes aus SMS an, und die
          // zentrale PIN ist kein Einmalcode.
          autoComplete="off"
          // Der Kontrakt schreibt beim Prüfen kein Format vor (siehe oben).
          nurZiffern={false}
          readOnly={pruefung.isPending}
        />

        {/* Bei einer Antwort des Servers dessen `detail` – er kennt Restversuche
            und Wartezeit genauer als der Client. Ein Netzfehler ersetzt hier den
            Offline-Hinweis. */}
        {fehlerhaft && (
          <Fehlermeldung id={fehlerId} fehler={pruefung.error} ersatz={FEHLER_ERSATZ} data-testid="pin-fehler" />
        )}
      </div>

      {/* Versionsnummer (Vorgabe des Entwicklers, 03.11.2026): nur hier, direkt über der Aktion, als
          Nebentext. Kein Bedienelement; Farbe über ein Token mit hellem und dunklem Wert. */}
      <p className={style.version} data-testid="pin-version">
        Version {APP_VERSION}
      </p>

      <Aktionsleiste>
        <CustomButton
          type="submit"
          art="primaer"
          breit
          symbol="login_icon_dark"
          laedt={pruefung.isPending}
          disabled={pin === '' || sperre.aktiv}
          data-testid="pin-absenden"
        >
          Absenden
        </CustomButton>
      </Aktionsleiste>
    </form>
  )
}

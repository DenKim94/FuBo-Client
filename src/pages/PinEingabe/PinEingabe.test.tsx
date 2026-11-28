import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, test } from 'vitest'
import { queryClient, sitzungsendeBehandeln } from '@/app/queryClient'
import { APP_VERSION } from '@/app/version'
import { problem } from '@/test/mocks/handlers'
import { mockServer } from '@/test/mocks/server'
import PinEingabe from './PinEingabe'

/** Rendert die Ansicht mit dem echten Query-Client und einem Router für den Admin-Link. */
function rendern(state?: unknown) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: '/pin/pruefen', state }]}>
        <PinEingabe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** Tippt eine PIN in das native Feld. */
function eintippen(pin: string) {
  fireEvent.change(screen.getByTestId('pin-feld'), { target: { value: pin } })
}

/** Schreibt die gesendeten PINs mit; der Server antwortet mit Erfolg. */
function mitschreiben() {
  const gesendet: unknown[] = []
  mockServer.use(
    http.post('*/auth/pin/pruefen', async ({ request }) => {
      gesendet.push(await request.json())
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return gesendet
}

/** Antwort des Servers bei gesperrter PIN-Prüfung. */
function sperrAntwort(wartesekunden: number) {
  return HttpResponse.json(
    {
      type: 'about:blank',
      status: 429,
      code: 'PIN_GESPERRT',
      detail: `Zu viele Fehlversuche. Bitte in ${wartesekunden} Sekunden erneut versuchen.`,
      wartesekunden,
    },
    { status: 429, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

afterEach(() => {
  sitzungsendeBehandeln(() => {})
  queryClient.clear()
})

describe('PinEingabe', () => {
  test('zeigt die Versionsnummer aus dem Bau als Nebentext, nicht als Bedienelement', () => {
    rendern()

    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/)
    const version = screen.getByTestId('pin-version')
    expect(version).toHaveTextContent(`Version ${APP_VERSION}`)
    expect(version.tagName).toBe('P')
    // Steht vor der Aktionsleiste, die das letzte Kind der Seite bleibt.
    expect(version.nextElementSibling).toContainElement(screen.getByTestId('pin-absenden'))
  })

  test('bietet ein beschriftetes natives Feld mit Zifferntastatur an', () => {
    rendern()
    const feld = screen.getByLabelText('Eingabe der zentralen PIN')
    // Kein nachgebauter Ziffernblock: Das Geraet zeigt seine eigene Tastatur.
    expect(feld).toHaveAttribute('inputmode', 'numeric')
    expect(feld).toHaveAttribute('type', 'text')
    expect(feld).toHaveFocus()
    expect(feld).toHaveAccessibleDescription('Die PIN erhältst du vom Admin.')
  })

  test('zeigt vier Kaestchen und fuellt sie mit der Eingabe', () => {
    rendern()
    expect(screen.getAllByTestId('pin-kasten')).toHaveLength(4)

    eintippen('12')

    const gefuellt = screen
      .getAllByTestId('pin-kasten')
      .filter((k) => k.getAttribute('data-gefuellt') === 'true')
    expect(gefuellt).toHaveLength(2)
  })

  test('ist Pflichtfeld ohne sichtbaren Stern (28.11.2026)', () => {
    rendern()
    expect(screen.getByText('Eingabe der zentralen PIN')).not.toHaveClass('pflichtMarke')
    expect(screen.getByTestId('pin-feld')).toHaveAttribute('aria-required', 'true')
  })

  test('begrenzt die Eingabe auf vier Zeichen und vier Kaestchen', () => {
    // Die zentrale PIN ist vierstellig; mehr Kaestchen als Ziffern gibt es nicht.
    rendern()
    const feld = screen.getByTestId('pin-feld')
    expect(feld).toHaveAttribute('maxlength', '4')
    eintippen('1234')
    expect(screen.getAllByTestId('pin-kasten')).toHaveLength(4)
    expect(
      screen.getAllByTestId('pin-kasten').filter((k) => k.getAttribute('data-gefuellt') === 'true'),
    ).toHaveLength(4)
  })

  test('sperrt „Zutritt", solange nichts eingegeben ist', () => {
    rendern()
    expect(screen.getByTestId('pin-absenden')).toBeDisabled()
    eintippen('1')
    expect(screen.getByTestId('pin-absenden')).toBeEnabled()
  })

  describe('automatische Prüfung (28.11.2026)', () => {
    test('prüft die PIN nach dem vierten Zeichen ohne Klick', async () => {
      const gesendet = mitschreiben()
      rendern()

      eintippen('471')
      expect(gesendet).toEqual([])

      eintippen('4711')
      await waitFor(() => expect(gesendet).toEqual([{ pin: '4711' }]))
    })

    test('prüft nur einmal, auch wenn währenddessen „Absenden“ kommt', async () => {
      const gesendet = mitschreiben()
      rendern()

      eintippen('4711')
      fireEvent.submit(screen.getByTestId('pin-eingabe'))

      await waitFor(() => expect(gesendet).toHaveLength(1))
      // Ein zweiter Lauf wäre ein verschenkter Versuch der gedrosselten PIN-Prüfung.
      await new Promise((fertig) => setTimeout(fertig, 50))
      expect(gesendet).toHaveLength(1)
    })

    test('„Absenden“ bleibt und prüft auch eine kürzere Eingabe', async () => {
      // Der Kontrakt schreibt beim Prüfen kein Format vor (Bestands-PIN aus FUBO_INITIAL_PIN).
      const gesendet = mitschreiben()
      rendern()
      eintippen('471')

      fireEvent.submit(screen.getByTestId('pin-eingabe'))

      await waitFor(() => expect(gesendet).toEqual([{ pin: '471' }]))
    })
  })

  test('zeigt bei falscher PIN den Servertext, leert das Feld und behaelt den Fokus', async () => {
    mockServer.use(
      http.post('*/auth/pin/pruefen', () => problem(401, 'PIN_FALSCH', 'Die PIN ist nicht korrekt.')),
    )
    rendern()
    eintippen('9999')

    // Der Text des Servers, nicht eine eigene Fassung im Client.
    expect(await screen.findByRole('alert')).toHaveTextContent('Die PIN ist nicht korrekt.')
    const feld = screen.getByTestId('pin-feld')
    expect(feld).toHaveValue('')
    expect(feld).toHaveFocus()
    expect(feld).toHaveAttribute('aria-invalid', 'true')
  })

  test('behaelt die PIN, wenn gar keine Antwort kam, und prueft erst auf Tipp erneut', async () => {
    let anfragen = 0
    mockServer.use(
      http.post('*/auth/pin/pruefen', () => {
        anfragen += 1
        return HttpResponse.error()
      }),
    )
    rendern()
    eintippen('1234')

    // Ohne Antwort war die PIN nicht falsch – sie muss nicht neu getippt werden.
    expect(await screen.findByRole('alert')).toHaveTextContent('Der Server ist nicht erreichbar.')
    expect(screen.getByTestId('pin-feld')).toHaveValue('1234')
    expect(anfragen).toBe(1)

    // Kein selbsttätiger zweiter Versuch; „Absenden“ wiederholt ihn.
    fireEvent.submit(screen.getByTestId('pin-eingabe'))
    await waitFor(() => expect(anfragen).toBe(2))
  })

  test('sperrt „Zutritt" fuer die Wartezeit des Servers und gibt es danach frei', async () => {
    let anfragen = 0
    mockServer.use(
      http.post('*/auth/pin/pruefen', () => {
        anfragen += 1
        return sperrAntwort(1)
      }),
    )
    rendern()
    eintippen('9999')
    expect(await screen.findByRole('alert')).toHaveTextContent('Zu viele Fehlversuche.')

    // Während der Sperre prüft auch das vierte Zeichen nicht.
    eintippen('1234')
    expect(screen.getByTestId('pin-absenden')).toBeDisabled()
    expect(anfragen).toBe(1)

    // Nach Ablauf: wieder frei, und die Meldung mit der veralteten Zeitangabe ist weg.
    await waitFor(() => expect(screen.getByTestId('pin-absenden')).toBeEnabled(), { timeout: 2500 })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    // Das Ende der Sperre schickt nichts von selbst ab.
    expect(anfragen).toBe(1)
  })

  describe('Hinweis aus der Navigation (C4, E4)', () => {
    const HINWEIS = 'Passwort geändert. Bitte melde dich mit dem neuen Passwort an.'

    test('zeigt den Grund des Sitzungsendes neutral als Status, nicht als Fehler', () => {
      rendern({ hinweis: HINWEIS })

      const hinweis = screen.getByTestId('pin-hinweis')
      expect(hinweis).toHaveTextContent(HINWEIS)
      expect(hinweis).toHaveAttribute('role', 'status')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    test('zeigt ohne Hinweis keinen', () => {
      rendern()
      expect(screen.queryByTestId('pin-hinweis')).not.toBeInTheDocument()
    })

    test('verschwindet mit der nächsten Eingabe', async () => {
      rendern({ hinweis: HINWEIS })

      eintippen('1')

      await waitFor(() => expect(screen.queryByTestId('pin-hinweis')).not.toBeInTheDocument())
    })

    test('bleibt stehen, solange nichts abgeschickt wird', () => {
      rendern({ hinweis: HINWEIS })
      // Das Feld ist leer: Es wird nichts abgeschickt, also ist auch nichts geschehen.
      fireEvent.submit(screen.getByTestId('pin-eingabe'))
      expect(screen.getByTestId('pin-hinweis')).toBeInTheDocument()
    })
  })

  test('bietet den Einstieg in die Admin-Anmeldung nicht mehr an', () => {
    // Die Admin-Anmeldung verlangt serverseitig PIN_VERIFIED (Vertrag): Vor der
    // PIN waere sie nicht nutzbar. Der Link steht in der Namensauswahl (C4, E5).
    // Einziger Link der Ansicht ist das Logo (Quellcode).
    rendern()
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.queryByRole('link', { name: /admin/i })).not.toBeInTheDocument()
    expect(screen.queryByTestId('pin-admin-link')).not.toBeInTheDocument()
  })

  test('das Logo oeffnet das Repository des Clients in einem neuen Tab', () => {
    rendern()
    const link = screen.getByRole('link', { name: 'Quellcode auf GitHub (öffnet in neuem Tab)' })
    expect(link).toHaveAttribute('href', 'https://github.com/DenKim94/FuBo-Client')
    expect(link).toHaveAttribute('target', '_blank')
    // Ohne `noopener` bekaeme die fremde Seite Zugriff auf `window.opener`.
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(link).toHaveAttribute('rel', expect.stringContaining('noreferrer'))
    // Das Bild steht im Link und ist stumm; der Name kommt aus `aria-label`.
    const logo = screen.getByTestId('pin-logo')
    expect(link).toContainElement(logo)
    expect(logo).toHaveAttribute('alt', '')
  })
})

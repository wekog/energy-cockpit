# Fork: deutsche Zeit und Ferraris-Bilanz

Dieser Fork basiert auf dem Original msucimaker3112/energy-cockpit v0.52.1. Die ursprüngliche MIT-Lizenz und Autorenhinweise bleiben erhalten.

## Installation

Ab `v0.52.1-wekog.2` verwendet der Fork das Bundle `energy-cockpit-wekog.js` und eigene Kartentypen. Für den Parallelbetrieb das Release-Bundle getrennt unter `www` ablegen und als JavaScript-Modul registrieren. Die Ressource des Originals bleibt separat registriert.

### Bestehendes Dashboard migrieren

1. Dashboard-Konfiguration und Ressourcenliste sichern. Zuerst eine Kopie des Dashboards verwenden.
2. Das Release-Bundle als JavaScript-Modul mit der URL `/local/energy-cockpit-wekog.js?v=0.52.1-wekog.2` registrieren. Die Ressource des Originals anhand ihres Pfads identifizieren. Die alte Fork-Ressource beim Wechsel aus der Ressourcenliste entfernen, weil sie noch die Kartentypen des Originals registriert.
3. In der Dashboard-Kopie nur die `type:`-Werte der **Fork-Karten** ändern. Entitäten und alle anderen Einstellungen beibehalten:

| Alt | Neu |
| --- | --- |
| `custom:energy-cockpit-flow-card` | `custom:energy-cockpit-wekog-flow-card` |
| `custom:energy-cockpit-devices-card` | `custom:energy-cockpit-wekog-devices-card` |
| `custom:energy-cockpit-room-card` | `custom:energy-cockpit-wekog-room-card` |
| `custom:energy-cockpit-stats-card` | `custom:energy-cockpit-wekog-stats-card` |
| `custom:energy-cockpit-ferraris-card` | `custom:energy-cockpit-wekog-ferraris-card` |

4. Browser neu laden und Karten sowie Editoren in der Kopie prüfen. Die lokale Periodenauswahl und Karten-Caches beginnen im Fork neu; die Messhistorie in Home Assistant bleibt unverändert.
5. Rückweg: Gesicherte Dashboard-Konfiguration und vorherige Ressourcen wiederherstellen, zum bisherigen Fork-Release zurückgehen und den Browser neu laden. Alte Fork- und Originalressource nicht gleichzeitig laden.

## Feste deutsche Zeit

Kalendertage, Zeitbeschriftungen und Statistikabfragen der Karten verwenden `Europe/Berlin`, einschließlich Sommerzeit. Der Standort und die Zeitzone des Browsers ändern die Tagesgrenzen nicht. Home Assistant sollte ebenfalls auf `Europe/Berlin` eingestellt sein, damit serverseitige Tagesstatistiken dazu passen. Die Statistik nutzt die Kalenderlogik des Originals mit fest vorgegebener Zone. Für die sichtbare Uhr und die anderen Karten bleibt die eigene Zeitlogik nötig. Die globale JavaScript-Date-Klasse bleibt unangetastet.

## Zusätzliche Karte

```yaml
type: custom:energy-cockpit-wekog-ferraris-card
title: Ferraris-Bilanz
grid_import_total: sensor.netzbezug_gesamt
grid_export_total: sensor.einspeisung_gesamt
pv_totals:
  - sensor.pv_ertrag_gesamt
price_ct: 40
billing_month: 1
billing_day: 1
start_period: day
```

Die Sensor-IDs und der Preis sind Beispiele. Persönliche Konfigurationen gehören ausschließlich nach Home Assistant.

Die drei Energiequellen müssen voneinander getrennte, positive Energie-Gesamtzähler mit Langzeitstatistik sein; jede PV-Anlage genau einmal auswählen. Die Statistik wird von Home Assistant in kWh angefordert. Die Karte bietet Heute, Monat, Jahr und Abrechnung. Arbeitspreis (Cent/kWh), Beginn des jährlichen Abrechnungszeitraums und Startansicht sind im Karteneditor jederzeit änderbar. Ein 29. Februar wird in Nichtschaltjahren als 28. Februar behandelt.

- Nettoänderung Ferraris = Netzbezug − Einspeisung.
- Hausverbrauch = Solarproduktion + Netzbezug − Einspeisung.
- Netto-Arbeitskosten = Nettoänderung × Arbeitspreis.
- Wert der Solarproduktion = gesamte Solarproduktion × Arbeitspreis.

Dieses Modell bildet eine vom Anwender vorausgesetzte vollständige Verrechnung von Bezug und Einspeisung ab. Es liest keinen mechanischen Zählerstand aus und verspricht keine Auszahlung bei negativem Saldo. Grundpreise und historische Tarifwechsel werden nicht berechnet. Die physische Direktnutzung von Solarstrom bleibt in den Originalkarten separat sichtbar.

Es werden ausschließlich gemeinsam vorhandene Statistikintervalle addiert. Fehlende Werte werden nicht als null behandelt. Fehlende abgeschlossene Intervalle ergeben einen deutlichen Teilbilanz-Hinweis; vorhandene Daten ab Herbst ergeben somit keine vollständige Jahresabrechnung ab Januar.

## Zwei PV-Anlagen in der Verbraucherkarte

Im erweiterten YAML-Bereich `home_energy` unterstützt dieser Fork neben `pv` auch `pv2` als zweiten PV-Ertragszähler. Beide werden für den physischen Strommix summiert; bei identischer ID wird nur einmal gezählt. Bezug und Einspeisung stehen weiterhin unter `import` und `export`. Die Originalkarten und ihre Gestaltung bleiben erhalten. Die neue Bilanzkarte nutzt dieselben Farbschemen (`theme`) und Kacheloberflächen wie das Original.

## Gerätekarte mit gemeinsamem Messzeitraum

In der Verbraucherkarte können ein Hausgesamtzähler (`house_energy_total`) und der Beginn des Messvergleichs (`comparison_start`, Datum als Zeichenfolge `JJJJ-MM-TT`) eingerichtet werden. Der Vergleich beginnt frühestens an diesem Datum, in einem späteren Kalenderjahr am 1. Januar. Die Summen verwenden nur Intervalle mit verwertbarer Hausstatistik. Alte Gerätewerte bleiben in der Statistik der jeweiligen Entität erhalten.

Neue Geräte werden ab ihren vorhandenen Statistikdaten mitgerechnet. Optional begrenzt `since` die Daten eines Geräts auf den Einsatz am aktuellen Messpunkt. `shared: true` nimmt eine Detailmessung aus der Teilsumme, wenn sie bereits in einem anderen eingebundenen Zähler enthalten ist.

## Entwicklerupdates übernehmen

Das Original bleibt als Git-Remote `upstream` bestehen. Vor einer Übernahme neue Upstream-Commits in einem Arbeitsbranch zusammenführen, Konflikte in den fünf Karten/Common-Zeitadaptern, Editor-Kit und Build-Reihenfolge prüfen, anschließend `npm test`, `npm run build` und `npm run check` ausführen. Die eigenständigen Dateien `german-time.js`, `ferraris.js` und `ferraris-card.js` begrenzen die Eingriffe in den Originalcode. Erst nach Prüfung ein eigenes Release mit `dist/energy-cockpit-wekog.js` veröffentlichen und dieses in HA installieren.

Die zusätzliche Bilanzkarte hat deutsche Beschriftungen. Die Übersetzungen der Originalkarten bleiben erhalten.

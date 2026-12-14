/**
 * Version Configuration
 * 
 * Update this file when releasing a new version.
 */

export const VERSION = '2.0.3';
export const APP_VERSION = VERSION; // Alias für Kompatibilität
export const VERSION_DATE = '2026-12-14';
export const CHANGELOG = [
  {
    version: VERSION,
    date: VERSION_DATE,
    changes: ['Durchgehend abgerundete Tagesauswahl und kompaktere Zeitfenster-Bearbeitung.'],
  },
  {
    version: '2.0.2',
    date: VERSION_DATE,
    changes: [
      'Kompakte Messetage mit Buchbar-Schalter und ausklappbarer Bearbeitung in der Event-Konfiguration.',
      'Buchungsansicht wieder mit blauer Tagesauswahl und fünf Uhrzeiten pro Reihe.',
    ],
  },
  {
    version: '2.0.1',
    date: VERSION_DATE,
    changes: ['Messetage und Zeitfenster direkt in der Event-Konfiguration der Einstellungen.'],
  },
  {
    version: '2.0.0',
    date: VERSION_DATE,
    changes: [
      'Messekalender mit frei konfigurierbaren Tagen, Zeitfenstern, Dauer und Kapazität.',
      'Kalendervorschau und Schutz bestehender Termine beim Veröffentlichen.',
      'Buchung, Umbuchung und Team-Ansichten verwenden den veröffentlichten Kalender.',
      'Klarere Messetag-Auswahl und besser lesbare Aktionen in der Terminbestätigung.',
    ],
  },
  {
    version: '1.2.1',
    date: VERSION_DATE,
    changes: [
      'Heller Umbuchungsdialog mit Messetagen und kompaktem Raster für freie Uhrzeiten.',
      'Team-Übersicht als eigene Dashboard-Ansicht mit Tageskennzahlen, Suche und Check-in.',
    ],
  },
  {
    version: '1.2.0',
    date: VERSION_DATE,
    changes: [
      'Termine über den Bestätigungslink umbuchen.',
      'Team-Übersicht mit Tagesansicht, Suche und Check-in.',
      'Terminbestätigung mit Messezeit, Stand und Kalender-Download.',
      'Parallele Buchungen beachten die Kapazität des Zeitslots.',
      'Terminzeiten und Kalenderexporte verwenden die Zeitzone Europe/Berlin.',
    ],
  },
  {
    version: '1.1.11',
    date: '2025-01-25',
    changes: [
      '🔧 ICS-Anhänge aus E-Mails entfernt (Final)',
      '📧 E-Mail-Account Einstellungen führten zu doppelten ICS',
      '💡 ICS-Download weiterhin über QR-Code & Termin-Detailseite',
      '✅ Google Calendar API bleibt primäre Integration',
      '📝 Hinweis in Bestätigungs-E-Mail auf ICS-Download via QR-Code'
    ]
  },
  {
    version: '1.1.10',
    date: '2025-01-25',
    changes: [
      '📧 ICS-Anhänge wieder aktiviert für Bestätigungs-E-Mails',
      '✅ Nur für Customer Confirmation (instant-booked + confirmed)',
      '❌ Kein ICS für: requested, cancelled, rejected, reminder, admin',
      '🔧 Google Calendar API bleibt primäre Integration',
      '📎 ICS ist Backup/Alternative für Kunden ohne Google'
    ]
  },
  {
    version: '1.1.9',
    date: '2025-01-25',
    changes: [
      '🔧 ICS-Generierung vereinfacht (Test 1)',
      '📧 Alle ICS-Anhänge aus E-Mails entfernt',
      '✅ Google Calendar API generiert automatisch ICS',
      '📎 ICS nur noch für Download-Links (QR-Code, Detail-Seite)'
    ]
  },
  {
    version: '1.1.8',
    date: '2025-01-25',
    changes: [
      '🔧 ICS-Generierung zurück zu backup-24-11 Verhalten',
      '📧 Minimalistisches ICS: KEIN attendees, KEIN method',
      '✅ Problem liegt an Gmail-Konto Einstellungen, nicht am Code'
    ]
  },
  {
    version: '1.1.7',
    date: '2025-01-25',
    changes: [
      '🔧 ICS method auf PUBLISH gesetzt',
      '📧 Verhindert doppelte ICS-Dateien durch Gmail/Outlook',
      '✅ Fix für mail-anhang.ics Problem'
    ]
  },
  {
    version: '1.1.6',
    date: '2025-01-24',
    changes: [
      '🔧 method=REQUEST aus ICS entfernt',
      '📧 Verhindert doppelte ICS-Dateien (mail-anhang.ics)',
      '🎨 Logo-URL auf neue URL geändert'
    ]
  },
  {
    version: '1.1.5',
    date: '2025-01-24',
    changes: [
      '🔧 attendees komplett aus ICS entfernt',
      '📧 Verhindert unerwünschte E-Mails von Google Calendar',
      '✅ sendUpdates=none zu allen Google Calendar API Calls hinzugefügt'
    ]
  },
  {
    version: '1.1.4',
    date: '2025-01-24',
    changes: [
      '🔧 Slot-Zähler Fix: Dynamische Anzeige basierend auf Admin-Einstellungen',
      '📊 Slot-Status-Indikator zeigt korrekte Anzahl',
      '🎨 Visuelle Verbesserungen bei Slot-Status'
    ]
  },
  {
    version: '1.1.3',
    date: '2025-01-24',
    changes: [
      '🔧 Google Calendar Event-Erstellung ohne RSVP',
      '📧 sendUpdates=none für alle Google Calendar API Calls',
      '✅ Audit-Log Bugfixes'
    ]
  },
  {
    version: '1.1.2',
    date: '2025-01-24',
    changes: [
      '🔧 Slot-Berechnung korrekt implementiert',
      '🐛 maxBookingsPerSlot vs maxAppointmentsPerSlot geklärt',
      '📧 E-Mail-Versand Fehlerbehandlung verbessert'
    ]
  },
  {
    version: '1.1.1',
    date: '2025-01-24',
    changes: [
      '🔧 RSVP aus ICS entfernt',
      '📧 Verhindert Spam durch doppelte E-Mails',
      '✅ ICS-Dateien werden sauber generiert'
    ]
  },
  {
    version: '1.1.0',
    date: '2025-01-24',
    changes: [
      '🎉 Erste stabile Version nach Migration',
      '✅ Alle Features funktionsfähig',
      '📧 E-Mail-System mit ICS-Anhängen',
      '📅 Google Calendar Integration'
    ]
  }
];

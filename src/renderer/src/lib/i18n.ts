/**
 * Languages. The UI is written in English; for another language Vanta swaps the text on screen
 * (and tooltips and placeholders) for the translation as pages render, so every page is covered
 * without each one knowing about languages. Text with no translation stays English.
 */
export type Lang = 'en' | 'de'

export const LANGUAGES: { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'de', name: 'Deutsch' }
]

const DE: Record<string, string> = {
  'Main menu': 'Hauptmenü',
  'Active': 'Aktiv',
  'Wi-Fi mode active: scans paused': 'WLAN-Modus aktiv: Suche pausiert',
  'Aim': 'Zielen',
  'Aim trainer': 'Aim-Trainer',
  'Practise with the same mouse feel and view as in your game.': 'Übe mit demselben Mausgefühl und Sichtfeld wie in deinem Spiel.',
  'Warm-up': 'Aufwärmen',
  'Small orbs': 'Kleine Kugeln',
  'Tracking': 'Verfolgen',
  'Fast flicks': 'Schnelle Flicks',
  'Start': 'Start',
  'Best': 'Bestwert',
  'Still': 'Still',
  'Orbs stay where they are': 'Kugeln bleiben, wo sie sind',
  'Strafe': 'Seitlich',
  'Left and right, with soft turns': 'Links und rechts mit weichen Wechseln',
  'Hard': 'Schwer',
  'Strafes and jumps like in Minecraft': 'Läuft und springt wie in Minecraft',
  'Bounce': 'Abprallen',
  'Straight on until it hits an edge': 'Geradeaus bis zum Rand',
  'Circle': 'Kreis',
  'Round and round': 'Immer im Kreis',
  'Fly': 'Fliegen',
  'Wanders in smooth curves': 'Zieht in weichen Kurven umher',
  'Shrink': 'Schrumpfen',
  'Gets smaller until it is gone': 'Wird kleiner, bis sie weg ist',
  'Mode': 'Modus',
  'Click': 'Klicken',
  'Track': 'Verfolgen',
  'Time': 'Zeit',
  'Orbs': 'Kugeln',
  'Size': 'Größe',
  'Speed': 'Tempo',
  'Distance': 'Abstand',
  'Mouse and view': 'Maus und Sichtfeld',
  'My own values': 'Eigene Werte',
  'Sensitivity': 'Empfindlichkeit',
  'Field of view': 'Sichtfeld',
  'Scene': 'Umgebung',
  'Day': 'Tag',
  'Dark': 'Dunkel',
  'Full screen': 'Vollbild',
  'Sound': 'Ton',
  'Score': 'Punkte',
  'Time left': 'Restzeit',
  'On target': 'Im Ziel',
  'Accuracy': 'Genauigkeit',
  'Esc: pause · R: restart': 'Esc: Pause · R: Neustart',
  'Paused': 'Pausiert',
  'Resume': 'Weiter',
  'Restart': 'Neu starten',
  'Leave': 'Verlassen',
  'New best': 'Neuer Bestwert',
  'Seconds on target': 'Sekunden im Ziel',
  'Hits': 'Treffer',
  'Time per hit': 'Zeit pro Treffer',
  'Got away': 'Entwischt',
  'Misses': 'Daneben',
  'Play again': 'Nochmal',
  'Change settings': 'Einstellungen ändern',
  '3D graphics are not available on this PC.': '3D-Grafik ist auf diesem PC nicht verfügbar.',
  'The mouse could not be locked. Click Resume to try again.': 'Die Maus konnte nicht gesperrt werden. Klicke auf „Weiter“, um es erneut zu versuchen.',
  'Main menu in Minecraft': 'Hauptmenü in Minecraft',
  'Pick the design you see when Minecraft opens. It also changes in a game that is already running.': 'Wähle das Design, das du beim Start von Minecraft siehst. Es ändert sich auch in einem laufenden Spiel.',
  'Centred': 'Zentriert',
  'Side buttons': 'Tasten an der Seite',
  'Minecraft style': 'Minecraft-Stil',
  'Original Minecraft': 'Original-Minecraft',
  'Cinematic': 'Kino',
  'Side card': 'Seitenkarte',
  'Black and white': 'Schwarzweiß',
  'Bottom bar': 'Leiste unten',
  'Heavy mods box': 'Hinweis auf schwere Mods',
  'Names installed mods that cost a lot of FPS, on Mods, Installed.': 'Nennt installierte Mods, die viele FPS kosten (Mods, Installiert).',
  'Advanced': 'Erweitert',
  'Online service address': 'Adresse des Online-Dienstes',
  'Only for people who run their own Vanta online service.': 'Nur für Leute, die einen eigenen Vanta-Online-Dienst betreiben.',
  // navigation and shell
  Home: 'Start',
  Mods: 'Mods',
  'Skin & Cape': 'Skin & Umhang',
  Skins: 'Skins',
  Screenshots: 'Screenshots',
  Friends: 'Freunde',
  Servers: 'Server',
  Bedrock: 'Bedrock',
  Settings: 'Einstellungen',
  'Playing as': 'Spielt als',
  Instances: 'Instanzen',
  'Add account': 'Konto hinzufügen',
  'Sign in with Microsoft': 'Mit Microsoft anmelden',
  'Bedrock running': 'Bedrock läuft',
  'Starting Bedrock': 'Bedrock startet',
  'Closing Bedrock': 'Bedrock wird geschlossen',
  'Playing Minecraft': 'Spielt Minecraft',
  'Wi-Fi mode ready': 'WLAN-Modus bereit',
  Minimise: 'Minimieren',
  Maximise: 'Maximieren',
  Close: 'Schließen',
  'Remove account': 'Konto entfernen',
  'No instances yet. Press': 'Noch keine Instanzen. Drücke',
  'to create one or import a modpack.': 'um eine zu erstellen oder ein Modpack zu importieren.',
  'Create or import an instance': 'Instanz erstellen oder importieren',
  Play: 'Spielen',
  PLAY: 'SPIELEN',
  STOP: 'STOPP',
  'STARTING…': 'STARTET…',
  'CLOSING…': 'WIRD BEENDET…',
  'CHECKING…': 'PRÜFE…',
  'INSTALLING…': 'INSTALLIERE…',
  'INSTALL & PLAY': 'INSTALLIEREN & SPIELEN',
  'GET IT': 'HOLEN',
  Starting: 'Startet',
  'Starting…': 'Startet…',
  Closing: 'Wird beendet',
  'Closing…': 'Wird beendet…',
  Playing: 'Spielt',
  Stop: 'Stopp',
  'Stop game': 'Spiel beenden',
  'Stop the game': 'Spiel beenden',
  'Stop starting': 'Start abbrechen',
  'Starting: click to stop': 'Startet: zum Abbrechen klicken',
  Running: 'Läuft',
  'Running now': 'Läuft gerade',
  // home
  'Last played': 'Zuletzt gespielt',
  'Play time': 'Spielzeit',
  'Never played': 'Nie gespielt',
  'Just now': 'Gerade eben',
  Console: 'Konsole',
  'Add mods': 'Mods hinzufügen',
  'Browse Modrinth': 'Modrinth durchsuchen',
  'Needs a modded instance': 'Braucht eine Instanz mit Mods',
  'Game folder': 'Spielordner',
  'Worlds & configs': 'Welten & Einstellungen',
  'Wi-Fi mode': 'WLAN-Modus',
  'Active now': 'Gerade aktiv',
  'On when you play': 'An, wenn du spielst',
  'Not set up': 'Nicht eingerichtet',
  Off: 'Aus',
  'Play Bedrock Edition': 'Bedrock Edition spielen',
  'Not installed': 'Nicht installiert',
  'Recent screenshots': 'Neueste Screenshots',
  'Recent servers': 'Letzte Server',
  'Instance settings': 'Instanz-Einstellungen',
  'Repair files': 'Dateien reparieren',
  'Crash report': 'Absturzbericht',
  Dismiss: 'Ausblenden',
  Copy: 'Kopieren',
  'No output yet. Start the game to see its log here.': 'Noch keine Ausgabe. Starte das Spiel, um sein Protokoll hier zu sehen.',
  'Welcome to Vanta Client': 'Willkommen bei Vanta Client',
  'Create your first instance': 'Erste Instanz erstellen',
  'Create an instance for any Minecraft version with Fabric, Forge, NeoForge or vanilla, or import a Modrinth modpack. Your instances live in the right sidebar.':
    'Erstelle eine Instanz für jede Minecraft-Version mit Fabric, Forge, NeoForge oder Vanilla, oder importiere ein Modrinth-Modpack. Deine Instanzen findest du in der rechten Leiste.',
  'Play now': 'Jetzt spielen',
  'Discover mods': 'Mods entdecken',
  'Choose instance': 'Instanz wählen',
  'Open game folder': 'Spielordner öffnen',
  Join: 'Beitreten',
  // instances
  'New instance': 'Neue Instanz',
  'Create from scratch': 'Neu erstellen',
  'Import a Modrinth modpack': 'Modrinth-Modpack importieren',
  'Edit instance': 'Instanz bearbeiten',
  'Delete instance': 'Instanz löschen',
  Duplicate: 'Duplizieren',
  'Instance duplicated': 'Instanz dupliziert',
  Name: 'Name',
  Icon: 'Symbol',
  'Use your own image': 'Eigenes Bild verwenden',
  'Minecraft version': 'Minecraft-Version',
  'Mod loader': 'Mod-Loader',
  'Loader version': 'Loader-Version',
  'Pick a version': 'Version wählen',
  'Memory (RAM)': 'Arbeitsspeicher (RAM)',
  Memory: 'Arbeitsspeicher',
  Java: 'Java',
  'Automatic (official Mojang runtime)': 'Automatisch (offizielle Mojang-Laufzeit)',
  'Default (inside the instance)': 'Standard (in der Instanz)',
  'Vanta in-game client': 'Vanta-Ingame-Client',
  'Adds the Vanta menu and Right Shift HUD editor to this instance.': 'Fügt dieser Instanz das Vanta-Menü und den HUD-Editor (Rechte Umschalttaste) hinzu.',
  'Not available for this Minecraft version and loader yet.': 'Für diese Minecraft-Version und diesen Loader noch nicht verfügbar.',
  'Pick any Minecraft version (releases, snapshots, old versions) and Fabric, Forge, NeoForge or vanilla. Vanta downloads everything it needs.':
    'Wähle eine beliebige Minecraft-Version (Releases, Snapshots, alte Versionen) und Fabric, Forge, NeoForge oder Vanilla. Vanta lädt alles Nötige herunter.',
  'Browse and install modpacks from Modrinth, or import a .mrpack file you already have. Each pack gets its own new instance.':
    'Durchsuche und installiere Modpacks von Modrinth oder importiere eine vorhandene .mrpack-Datei. Jedes Pack bekommt eine eigene neue Instanz.',
  'Drop a .mrpack file here, or click to choose one': 'Ziehe eine .mrpack-Datei hierher oder klicke, um eine zu wählen',
  'Modrinth modpack files and Modrinth App profile exports (.mrpack)': 'Modrinth-Modpacks und Modrinth-App-Profilexporte (.mrpack)',
  'Search modpacks…': 'Modpacks suchen…',
  'Import failed': 'Import fehlgeschlagen',
  'Its custom game folder is not touched.': 'Der eigene Spielordner bleibt unverändert.',
  Cancel: 'Abbrechen',
  Create: 'Erstellen',
  Save: 'Speichern',
  Delete: 'Löschen',
  Remove: 'Entfernen',
  Done: 'Fertig',
  Next: 'Weiter',
  Back: 'Zurück',
  Previous: 'Zurück',
  Retry: 'Erneut versuchen',
  'Try again': 'Erneut versuchen',
  Refresh: 'Aktualisieren',
  Open: 'Öffnen',
  'Open folder': 'Ordner öffnen',
  'Show in folder': 'Im Ordner zeigen',
  Reset: 'Zurücksetzen',
  'Something went wrong': 'Etwas ist schiefgelaufen',
  'Loading…': 'Lädt…',
  'Loading more…': 'Lädt mehr…',
  'Checking…': 'Prüfe…',
  'Searching…': 'Suche…',
  'Nothing found': 'Nichts gefunden',
  'No matches': 'Keine Treffer',
  Saved: 'Gespeichert',
  'Everything is saved as you change it.': 'Alles wird beim Ändern gespeichert.',
  // mods
  Browse: 'Durchsuchen',
  Installed: 'Installiert',
  Install: 'Installieren',
  'Install anyway': 'Trotzdem installieren',
  'Install into': 'Installieren in',
  Installing: 'Installiere',
  Reinstall: 'Neu installieren',
  Update: 'Aktualisieren',
  'Resource packs': 'Ressourcenpakete',
  Shaders: 'Shader',
  Modpacks: 'Modpacks',
  Relevance: 'Relevanz',
  'Most downloaded': 'Meiste Downloads',
  'Most followed': 'Meiste Follower',
  Newest: 'Neueste',
  'Recently updated': 'Kürzlich aktualisiert',
  'Works with': 'Passt zu',
  'Only show things that work with this instance': 'Nur zeigen, was mit dieser Instanz funktioniert',
  All: 'Alle',
  Optimization: 'Optimierung',
  Utility: 'Werkzeuge',
  Adventure: 'Abenteuer',
  Decoration: 'Dekoration',
  Equipment: 'Ausrüstung',
  'Game mechanics': 'Spielmechanik',
  Mobs: 'Mobs',
  Storage: 'Speicher',
  'World generation': 'Weltgenerierung',
  Description: 'Beschreibung',
  Gallery: 'Galerie',
  'Versions & changelog': 'Versionen & Änderungen',
  Compatibility: 'Kompatibilität',
  Loaders: 'Loader',
  Minecraft: 'Minecraft',
  'Client / server': 'Client / Server',
  'This instance': 'Diese Instanz',
  Dependencies: 'Abhängigkeiten',
  'Required dependencies are installed with it.': 'Benötigte Abhängigkeiten werden mitinstalliert.',
  Links: 'Links',
  'Modrinth page': 'Modrinth-Seite',
  'Source code': 'Quellcode',
  Issues: 'Probleme',
  Download: 'Herunterladen',
  'Not for this instance': 'Nicht für diese Instanz',
  'Show versions for other Minecraft versions and loaders': 'Versionen für andere Minecraft-Versionen und Loader zeigen',
  'Checking versions and dependencies…': 'Prüfe Versionen und Abhängigkeiten…',
  'No matching version': 'Keine passende Version',
  'Filter installed…': 'Installierte filtern…',
  'Could not read installed content': 'Installierte Inhalte konnten nicht gelesen werden',
  'Manage mods': 'Mods verwalten',
  'Find, install and manage content for one instance at a time.': 'Finde, installiere und verwalte Inhalte für jeweils eine Instanz.',
  'Create an instance in the right sidebar first. Mods are installed into the selected instance.':
    'Erstelle zuerst eine Instanz in der rechten Leiste. Mods werden in die gewählte Instanz installiert.',
  'Mods and modpacks come from Modrinth\'s public API.': 'Mods und Modpacks stammen aus der öffentlichen Modrinth-API.',
  'Vanilla instances can\'t use mods.': 'Vanilla-Instanzen können keine Mods nutzen.',
  // accounts / sign-in
  'Microsoft account': 'Microsoft-Konto',
  'Microsoft accounts': 'Microsoft-Konten',
  'Minecraft account': 'Minecraft-Konto',
  'Add a Minecraft account': 'Minecraft-Konto hinzufügen',
  'Sign in': 'Anmelden',
  'Sign in again': 'Erneut anmelden',
  'Signed in': 'Angemeldet',
  'Signed in as': 'Angemeldet als',
  'Signed in. This account is now selected.': 'Angemeldet. Dieses Konto ist jetzt ausgewählt.',
  'Other ways to sign in': 'Andere Anmeldemöglichkeiten',
  'Contacting Microsoft…': 'Verbinde mit Microsoft…',
  'Checking your Xbox profile': 'Prüfe dein Xbox-Profil',
  'Checking you own the game and loading your profile': 'Prüfe, ob du das Spiel besitzt, und lade dein Profil',
  'Pick or sign in to your account on Microsoft\'s page': 'Wähle dein Konto auf der Microsoft-Seite oder melde dich an',
  'Microsoft\'s page opened in your browser. Type this code there, then sign in.': 'Die Microsoft-Seite wurde im Browser geöffnet. Gib dort diesen Code ein und melde dich an.',
  'Copy code': 'Code kopieren',
  'No accounts yet.': 'Noch keine Konten.',
  'Different account': 'Anderes Konto',
  'Refresh profile': 'Profil aktualisieren',
  'Profile refreshed': 'Profil aktualisiert',
  'Its stored sign-in is deleted from this PC.': 'Die gespeicherte Anmeldung wird von diesem PC gelöscht.',
  'Remembered Microsoft accounts': 'Gespeicherte Microsoft-Konten',
  Forget: 'Vergessen',
  Forgotten: 'Vergessen',
  'Sign-ins are stored encrypted with Windows data protection on this PC. Passwords are never seen or stored: you sign in on Microsoft\'s own page.':
    'Anmeldungen werden mit dem Windows-Datenschutz verschlüsselt auf diesem PC gespeichert. Passwörter werden nie gesehen oder gespeichert: Du meldest dich auf Microsofts eigener Seite an.',
  'Sign-ins are stored encrypted with Windows data protection, on this PC only.': 'Anmeldungen werden mit dem Windows-Datenschutz verschlüsselt, nur auf diesem PC, gespeichert.',
  // skins
  'My skin': 'Mein Skin',
  'Current skin': 'Aktueller Skin',
  'Default skin': 'Standard-Skin',
  'Add a skin': 'Skin hinzufügen',
  'Apply to account': 'Auf Konto anwenden',
  'Apply skin': 'Skin anwenden',
  'Wear cape': 'Umhang tragen',
  Capes: 'Umhänge',
  'No cape': 'Kein Umhang',
  'Cape off': 'Umhang aus',
  'Cape changed: everyone sees it': 'Umhang geändert: alle sehen ihn',
  Classic: 'Klassisch',
  Slim: 'Schmal',
  'Classic (wide arms)': 'Klassisch (breite Arme)',
  'Slim (thin arms)': 'Schmal (dünne Arme)',
  'Arm model': 'Armmodell',
  Walk: 'Laufen',
  'Save preset': 'Vorlage speichern',
  'Save a copy': 'Kopie speichern',
  'Saved to your skins': 'Bei deinen Skins gespeichert',
  'Skin reset': 'Skin zurückgesetzt',
  'Use default skin': 'Standard-Skin verwenden',
  'Go back to a default skin?': 'Zu einem Standard-Skin zurückkehren?',
  'Pick a skin to try it on.': 'Wähle einen Skin zum Anprobieren.',
  'Previewing on your skin. Nothing changes until you wear it.': 'Vorschau auf deinem Skin. Nichts ändert sich, bis du ihn trägst.',
  'Sign in to change the skin and cape on your account.': 'Melde dich an, um Skin und Umhang deines Kontos zu ändern.',
  'Sign in to see your skin': 'Melde dich an, um deinen Skin zu sehen',
  'Could not load your skin': 'Dein Skin konnte nicht geladen werden',
  'It is removed from Vanta. The skin on your account doesn\'t change.': 'Er wird aus Vanta entfernt. Der Skin auf deinem Konto ändert sich nicht.',
  'Sign in with Microsoft to apply skins and capes to your account. You can still save and preview skins.':
    'Melde dich mit Microsoft an, um Skins und Umhänge auf dein Konto anzuwenden. Speichern und Vorschau gehen auch so.',
  'Saving keeps the skin on this PC. Use "Apply to account" afterwards to change your real Minecraft skin.':
    'Speichern behält den Skin auf diesem PC. Nutze danach „Auf Konto anwenden“, um deinen echten Minecraft-Skin zu ändern.',
  // screenshots
  'All instances': 'Alle Instanzen',
  'Search by file or instance…': 'Nach Datei oder Instanz suchen…',
  'No screenshots yet': 'Noch keine Screenshots',
  'Looking for screenshots…': 'Suche Screenshots…',
  'Delete this screenshot?': 'Diesen Screenshot löschen?',
  'It goes to the Recycle Bin, so you can restore it.': 'Er kommt in den Papierkorb, du kannst ihn wiederherstellen.',
  'Copy image': 'Bild kopieren',
  'Copy file': 'Datei kopieren',
  'Image copied': 'Bild kopiert',
  'File copied': 'Datei kopiert',
  'Could not read screenshots': 'Screenshots konnten nicht gelesen werden',
  'Bedrock screenshots': 'Bedrock-Screenshots',
  // friends
  'Add a friend by username': 'Freund per Benutzername hinzufügen',
  'Friend requests': 'Freundschaftsanfragen',
  'Sent requests': 'Gesendete Anfragen',
  Accept: 'Annehmen',
  Decline: 'Ablehnen',
  'Remove friend': 'Freund entfernen',
  Online: 'Online',
  Offline: 'Offline',
  'Online in Vanta': 'Online in Vanta',
  'Nobody is online yet.': 'Noch niemand ist online.',
  'Pick a friend to chat': 'Wähle einen Freund zum Chatten',
  Send: 'Senden',
  'Message not sent': 'Nachricht nicht gesendet',
  'Could not load messages': 'Nachrichten konnten nicht geladen werden',
  'Could not add friend': 'Freund konnte nicht hinzugefügt werden',
  'Sign in to use friends': 'Melde dich an, um Freunde zu nutzen',
  'Connecting to the Vanta online service…': 'Verbinde mit dem Vanta-Onlinedienst…',
  'Add friends by username, see when they\'re online and what they\'re playing, and chat.': 'Füge Freunde per Benutzername hinzu, sieh, wann sie online sind und was sie spielen, und chatte.',
  'No friends yet. Type a friend\'s Minecraft username above. They see your request next time they open Vanta.':
    'Noch keine Freunde. Gib oben den Minecraft-Namen eines Freundes ein. Er sieht deine Anfrage beim nächsten Öffnen von Vanta.',
  'Friends are linked to your Minecraft account, so other players can find you by your username.': 'Freunde sind mit deinem Minecraft-Konto verknüpft, damit andere dich per Benutzername finden.',
  // servers
  'Host a Minecraft server on this PC and play with your friends.': 'Hoste einen Minecraft-Server auf diesem PC und spiele mit deinen Freunden.',
  'New server': 'Neuer Server',
  'Create a server': 'Server erstellen',
  'Delete server': 'Server löschen',
  'Server deleted': 'Server gelöscht',
  'Join with a code': 'Mit Code beitreten',
  'A friend hosting with Vanta gives you a code. Works from any network.': 'Ein Freund, der mit Vanta hostet, gibt dir einen Code. Funktioniert aus jedem Netzwerk.',
  Find: 'Finden',
  Disconnect: 'Trennen',
  'Connected to': 'Verbunden mit',
  'Connecting to': 'Verbinde mit',
  'Connected. Minecraft is starting…': 'Verbunden. Minecraft startet…',
  'Join code not found': 'Code nicht gefunden',
  'Invite friends': 'Freunde einladen',
  'Friends on your Wi-Fi': 'Freunde in deinem WLAN',
  'Anyone with Vanta, anywhere': 'Alle mit Vanta, überall',
  'Anyone, like a normal server': 'Alle, wie ein normaler Server',
  'Turn on to get a join code. No router setup needed.': 'Einschalten für einen Beitrittscode. Keine Router-Einrichtung nötig.',
  'You get a join code when the server is running.': 'Du bekommst einen Code, sobald der Server läuft.',
  'Getting a code…': 'Hole einen Code…',
  'Gives your server an address anyone can join, with no router setup. Uses playit.gg (free).': 'Gibt deinem Server eine Adresse, der jeder beitreten kann, ohne Router-Einrichtung. Nutzt playit.gg (kostenlos).',
  'Link playit.gg': 'playit.gg verknüpfen',
  'Connecting to playit.gg…': 'Verbinde mit playit.gg…',
  'Anyone adds it in Multiplayer → Add Server. Through playit.gg.': 'Jeder fügt sie unter Mehrspieler → Server hinzufügen hinzu. Über playit.gg.',
  'Or use your router instead': 'Oder stattdessen deinen Router nutzen',
  'Hide router option': 'Router-Option ausblenden',
  'Open a port on your router': 'Port am Router öffnen',
  'Gives your own internet address. Needs UPnP on your router, or a port forward.': 'Gibt deine eigene Internetadresse. Braucht UPnP am Router oder eine Portweiterleitung.',
  'Opens when the server is running.': 'Öffnet, wenn der Server läuft.',
  'Opening…': 'Öffne…',
  'Open router settings': 'Router-Einstellungen öffnen',
  'Allow in Windows Firewall': 'In der Windows-Firewall erlauben',
  'Allowed in Windows Firewall': 'In der Windows-Firewall erlaubt',
  'Friends can\'t connect? Allow the server in Windows Firewall': 'Freunde kommen nicht rein? Server in der Windows-Firewall erlauben',
  'Come back and press Try again.': 'Komm zurück und drücke „Erneut versuchen“.',
  'Open your router\'s settings and sign in (the password is usually on a sticker on the router).':
    'Öffne die Einstellungen deines Routers und melde dich an (das Passwort steht meist auf einem Aufkleber am Router).',
  'Address copied': 'Adresse kopiert',
  Players: 'Spieler',
  'Start the server to see who joins.': 'Starte den Server, um zu sehen, wer beitritt.',
  'Make op': 'Zum Operator machen',
  Kick: 'Rauswerfen',
  Files: 'Dateien',
  "The server's output shows here once it starts.": 'Die Ausgabe des Servers erscheint hier, sobald er startet.',
  'Start the server to send commands': 'Starte den Server, um Befehle zu senden',
  'Empty. Files appear after the server\'s first start.': 'Leer. Dateien erscheinen nach dem ersten Serverstart.',
  'Stop the server to delete files': 'Stoppe den Server, um Dateien zu löschen',
  'File saved': 'Datei gespeichert',
  'Saved. Restart the server to apply.': 'Gespeichert. Starte den Server neu, um es anzuwenden.',
  'Message in the server list': 'Nachricht in der Serverliste',
  'Max players': 'Max. Spieler',
  'Game mode': 'Spielmodus',
  Difficulty: 'Schwierigkeit',
  Hardcore: 'Hardcore',
  'Allow flight': 'Fliegen erlauben',
  'Spawn protection (blocks)': 'Spawnschutz (Blöcke)',
  'Simulation distance (chunks)': 'Simulationsdistanz (Chunks)',
  Port: 'Port',
  Server: 'Server',
  'My server': 'Mein Server',
  'No servers yet': 'Noch keine Server',
  'Fast, supports plugins. Best for most servers.': 'Schnell, unterstützt Plugins. Am besten für die meisten Server.',
  'For Fabric server mods.': 'Für Fabric-Servermods.',
  "Mojang's own server, no changes.": 'Mojangs eigener Server, ohne Änderungen.',
  'Minecraft End User License Agreement': 'Minecraft-Endbenutzer-Lizenzvertrag',
  '2–4 GB is plenty for a few friends. Your game needs its own memory too.': '2–4 GB reichen für ein paar Freunde. Dein Spiel braucht auch eigenen Speicher.',
  // bedrock
  'Bedrock Edition': 'Bedrock Edition',
  'Minecraft for Windows': 'Minecraft für Windows',
  'Minecraft for Windows, started through the official game. Java instances stay separate.': 'Minecraft für Windows, gestartet über das offizielle Spiel. Java-Instanzen bleiben getrennt.',
  'Vanta for Bedrock': 'Vanta für Bedrock',
  'Right Shift HUD': 'HUD mit rechter Umschalttaste',
  'Performance boost': 'Leistungsschub',
  'Runs Bedrock on your fast graphics card (from its next start) and gives it above-normal CPU priority while it runs.':
    'Lässt Bedrock auf deiner schnellen Grafikkarte laufen (ab dem nächsten Start) und gibt ihm höhere CPU-Priorität, solange es läuft.',
  'Graphics settings': 'Grafikeinstellungen',
  Performance: 'Leistung',
  Balanced: 'Ausgewogen',
  Quality: 'Qualität',
  'Performance preset saved': 'Leistungsvorlage gespeichert',
  'Balanced preset saved': 'Ausgewogene Vorlage gespeichert',
  'Quality preset saved': 'Qualitätsvorlage gespeichert',
  'Render distance': 'Sichtweite',
  'Particle distance': 'Partikelweite',
  'Smooth lighting': 'Weiche Beleuchtung',
  Clouds: 'Wolken',
  'Bedrock settings saved': 'Bedrock-Einstellungen gespeichert',
  'Close the game first': 'Schließe zuerst das Spiel',
  'No options.txt yet. Start Bedrock once, then come back.': 'Noch keine options.txt. Starte Bedrock einmal und komm dann zurück.',
  // settings
  General: 'Allgemein',
  Interface: 'Oberfläche',
  Accounts: 'Konten',
  Network: 'Netzwerk',
  About: 'Über',
  Theme: 'Design',
  'Accent colour': 'Akzentfarbe',
  'Button colour': 'Schaltflächenfarbe',
  'Button background': 'Schaltflächen-Hintergrund',
  Language: 'Sprache',
  'Start with Windows': 'Mit Windows starten',
  Notifications: 'Benachrichtigungen',
  'Pop-ups for finished installs, crashes and updates.': 'Hinweise zu fertigen Installationen, Abstürzen und Updates.',
  'When a game starts': 'Wenn ein Spiel startet',
  'Keep Vanta open': 'Vanta offen lassen',
  'Minimise Vanta': 'Vanta minimieren',
  'Hide to the tray': 'In den Infobereich ausblenden',
  'Default instance': 'Standardinstanz',
  'Selected when Vanta opens.': 'Wird beim Öffnen von Vanta ausgewählt.',
  'Java runtime': 'Java-Laufzeit',
  'Automatic uses Mojang\'s official runtime for each version (Java 8, 17, 21 or 25 as needed).': 'Automatisch nutzt Mojangs offizielle Laufzeit für jede Version (Java 8, 17, 21 oder 25).',
  'Default memory': 'Standard-Arbeitsspeicher',
  'For new instances. Each instance can override it.': 'Für neue Instanzen. Jede Instanz kann es ändern.',
  'Extra JVM arguments': 'Zusätzliche JVM-Argumente',
  'Game window size': 'Spielfenstergröße',
  'Start in fullscreen': 'Im Vollbild starten',
  'Show snapshots by default': 'Snapshots standardmäßig zeigen',
  'Performance profile': 'Leistungsprofil',
  'High FPS': 'Hohe FPS',
  Competitive: 'Kompetitiv',
  Custom: 'Eigene',
  'Speed mods in every instance': 'Leistungsmods in jeder Instanz',
  'Parallel downloads': 'Parallele Downloads',
  'How many files download at once. Lower it on slow connections.': 'Wie viele Dateien gleichzeitig laden. Bei langsamer Verbindung verringern.',
  'Interface size': 'Oberflächengröße',
  'Makes everything in the launcher bigger or smaller.': 'Macht alles im Launcher größer oder kleiner.',
  Corners: 'Ecken',
  'How rounded buttons, cards and panels are.': 'Wie rund Schaltflächen, Karten und Felder sind.',
  Sharp: 'Eckig',
  Normal: 'Normal',
  Round: 'Rund',
  Sidebar: 'Seitenleiste',
  'Icons + names': 'Symbole + Namen',
  'Icons only': 'Nur Symbole',
  'Icons with names, or icons only (names show on hover).': 'Symbole mit Namen oder nur Symbole (Namen beim Überfahren).',
  'Grid background': 'Gitterhintergrund',
  'The faint grid behind the instance and page headers.': 'Das feine Gitter hinter den Seitenköpfen.',
  'Reduce motion': 'Bewegung reduzieren',
  'Turns off page and dialog animations.': 'Schaltet Seiten- und Dialoganimationen aus.',
  'HUD layouts': 'HUD-Layouts',
  'Where the in-game HUD editor saves layouts: one per instance, or one shared by all instances.': 'Wo der Ingame-HUD-Editor Layouts speichert: eines pro Instanz oder eines für alle.',
  'Per instance': 'Pro Instanz',
  Shared: 'Gemeinsam',
  'In-game menu key': 'Taste fürs Ingame-Menü',
  'Right Shift': 'Rechte Umschalttaste',
  'Data folder': 'Datenordner',
  'Move data folder': 'Datenordner verschieben',
  'Move…': 'Verschieben…',
  Cache: 'Zwischenspeicher',
  'Clear cache': 'Zwischenspeicher leeren',
  'Screenshot thumbnails, temporary downloads and installer leftovers. Safe to clear.': 'Screenshot-Vorschauen, temporäre Downloads und Installationsreste. Kann gefahrlos geleert werden.',
  Logs: 'Protokolle',
  'Open logs': 'Protokolle öffnen',
  'The launcher log (tokens are always redacted).': 'Das Launcher-Protokoll (Tokens werden immer geschwärzt).',
  'Set up Wi-Fi mode': 'WLAN-Modus einrichten',
  'Set up and replace old task': 'Einrichten und alte Aufgabe ersetzen',
  'Restore Wi-Fi now': 'WLAN jetzt wiederherstellen',
  'Remove helper': 'Helfer entfernen',
  'Helper removed': 'Helfer entfernt',
  'Remove the Wi-Fi mode helper?': 'WLAN-Modus-Helfer entfernen?',
  'Activity log': 'Aktivitätsprotokoll',
  'No activity yet.': 'Noch keine Aktivität.',
  'Applies to': 'Gilt für',
  'Any Minecraft client': 'Jeder Minecraft-Client',
  'Network check': 'Netzwerkprüfung',
  Privacy: 'Datenschutz',
  'Friends and online': 'Freunde und online',
  'Share the server I\'m on with friends': 'Den Server, auf dem ich bin, mit Freunden teilen',
  'Friends see which server you joined next to your status. Turn off to only show the game.': 'Freunde sehen neben deinem Status, welchem Server du beigetreten bist. Ausschalten, um nur das Spiel zu zeigen.',
  English: 'English',
  Deutsch: 'Deutsch',
  'Not affiliated': 'Nicht verbunden',
  // bedrock HUD overlay
  'HUD modules': 'HUD-Module',
  Appearance: 'Aussehen',
  'Edit layout': 'Layout bearbeiten',
  'Search modules': 'Module suchen',
  'Drag modules to move them': 'Ziehe Module, um sie zu verschieben',
  'Close (Right Shift)': 'Schließen (rechte Umschalttaste)',
  Colour: 'Farbe',
  'Show the name': 'Namen zeigen',
  'HUD size': 'HUD-Größe',
  'Box behind text': 'Kasten hinter dem Text',
  'Box opacity': 'Kasten-Deckkraft',
  'Corner roundness': 'Eckenrundung',
  'Text colour': 'Textfarbe',
  Keystrokes: 'Tastenanschläge',
  Clock: 'Uhr',
  Date: 'Datum',
  'Session time': 'Sitzungszeit',
  Stopwatch: 'Stoppuhr',
  'Custom text': 'Eigener Text',
  'Bedrock memory': 'Bedrock-Speicher',
  'Clicks per second, left | right': 'Klicks pro Sekunde, links | rechts',
  'W A S D, mouse buttons and jump': 'W A S D, Maustasten und Springen',
  'Ping to a server you choose': 'Ping zu einem Server deiner Wahl',
  "Bedrock's graphics card use": 'Grafikkartenauslastung von Bedrock',
  'Processor use of your PC': 'Prozessorauslastung deines PCs',
  'Memory use of your PC': 'Speichernutzung deines PCs',
  'Memory Bedrock itself uses': 'Speicher, den Bedrock selbst nutzt',
  'The time': 'Die Uhrzeit',
  "Today's date": 'Das heutige Datum',
  'How long Bedrock has been open': 'Wie lange Bedrock schon offen ist',
  'Starts when switched on': 'Startet beim Einschalten',
  'Any text you like': 'Beliebiger Text',
  'Ping: set a server': 'Ping: Server festlegen',
  'Same as accent': 'Wie Akzentfarbe',
  'Theme shade': 'Design-Ton',
  'Add & chat': 'Hinzufügen & chatten',
  'Home card style': 'Stil der Startkarte',
  Glow: 'Leuchten',
  Gradient: 'Verlauf',
  Plain: 'Schlicht',
  'Card & button colour': 'Farbe für Karten & Schaltflächen',
  'Sidebar & top bar colour': 'Farbe für Seitenleisten & obere Leiste',
  'until 12 Jan': 'bis 12. Jan.',
  Christmas: 'Weihnachten',
  'Christmas Red': 'Weihnachten Rot',
  'English or German.': 'Englisch oder Deutsch.',
  optimization: 'Optimierung',
  utility: 'Werkzeuge',
  adventure: 'Abenteuer',
  decoration: 'Dekoration',
  equipment: 'Ausrüstung',
  'game mechanics': 'Spielmechanik',
  mobs: 'Mobs',
  storage: 'Lager',
  worldgen: 'Weltgenerierung',
  library: 'Bibliothek',
  magic: 'Magie',
  technology: 'Technik',
  transportation: 'Transport',
  food: 'Essen',
  combat: 'Kampf',
  realistic: 'Realistisch',
  simplistic: 'Schlicht',
  themed: 'Thematisch',
  'vanilla like': 'Wie Vanilla',
  'Good morning': 'Guten Morgen',
  'All versions': 'Alle Versionen',
  'View all': 'Alle ansehen',
  'Last used': 'Zuletzt benutzt',
  'No servers yet. Servers you add in Minecraft\'s multiplayer list, or join, show up here.': 'Noch keine Server. Server aus der Mehrspielerliste von Minecraft oder die du betrittst, erscheinen hier.',
  'Server address, e.g. play.example.net': 'Serveradresse, z. B. play.example.net'
}

/** Text with something in it that changes (counts, names): matched by pattern. */
const DE_PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^(\d+) min ago$/, (m) => `vor ${m[1]} Min.`],
  [/^(\d+) h ago$/, (m) => `vor ${m[1]} Std.`],
  [/^(\d+) days? ago$/, (m) => `vor ${m[1]} ${m[1] === '1' ? 'Tag' : 'Tagen'}`],
  [/^Minecraft (.+) installs when you press Play\.$/, (m) => `Minecraft ${m[1]} wird installiert, wenn du auf Spielen drückst.`],
  [/^Last played (.+) · (.+) played$/, (m) => `Zuletzt gespielt ${tr(m[1])} · ${m[2]} gespielt`],
  [/^Minecraft (.+) is ready\.$/, (m) => `Minecraft ${m[1]} ist bereit.`],
  [/^(\d+) online$/, (m) => `${m[1]} online`],
  [/^(\d+) requests?$/, (m) => `${m[1]} ${m[1] === '1' ? 'Anfrage' : 'Anfragen'}`],
  [/^Playing (.+)$/, (m) => `Spielt ${m[1]}`],
  [/^Starting (.+)$/, (m) => `Startet ${m[1]}`],
  [/^Installed (.+)$/, (m) => `Installiert ${m[1]}`],
  [/^Works with (.+)$/, (m) => `Passt zu ${m[1]}`],
  [/^Popular for (.+)$/, (m) => `Beliebt für ${m[1]}`],
  [/^Search (mods|shaders|resource packs) on Modrinth…$/, (m) => `${m[1] === 'mods' ? 'Mods' : m[1] === 'shaders' ? 'Shader' : 'Ressourcenpakete'} auf Modrinth suchen…`],
  [/^([\d.,]+) (mods|shaders|packs)$/, (m) => `${m[1]} ${m[2] === 'mods' ? 'Mods' : m[2] === 'shaders' ? 'Shader' : 'Pakete'}`],
  [/^by (.+)$/, (m) => `von ${m[1]}`],
  [/^Install into (.+)$/, (m) => `In ${m[1]} installieren`],
  [/^Installed in (.+)$/, (m) => `Installiert in ${m[1]}`],
  [/^Signed in as (.+)$/, (m) => `Angemeldet als ${m[1]}`]
]

let lang: Lang = 'en'
let observer: MutationObserver | undefined
const ATTRS = ['title', 'placeholder', 'aria-label']
/** what each translated text/attribute said in English, and what we set, to switch back without a reload */
const textOrig = new WeakMap<Node, { en: string; set: string }>()
const attrOrig = new WeakMap<Element, Record<string, { en: string; set: string }>>()

/** The translation of one English string (the string itself when there is none). */
export function tr(text: string): string {
  if (lang === 'en' || !text) return text
  const key = text.trim()
  const hit = DE[key]
  if (hit !== undefined) return text.replace(key, hit)
  for (const [re, fn] of DE_PATTERNS) {
    const m = key.match(re)
    if (m) return text.replace(key, fn(m))
  }
  return text
}

function translateNode(n: Node): void {
  if (n.nodeType === Node.TEXT_NODE) {
    const v = n.nodeValue
    if (v && /[A-Za-z]/.test(v)) {
      const t = tr(v)
      if (t !== v) {
        n.nodeValue = t
        textOrig.set(n, { en: v, set: t })
      }
    }
    return
  }
  if (n.nodeType !== Node.ELEMENT_NODE) return
  const el = n as Element
  if (el.closest('.no-translate, .console, .code-edit, .markdown, input, textarea')) {
    // user content, logs and code stay as they are (but placeholders still translate)
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      const p = el.getAttribute('placeholder')
      if (p) {
        const t = tr(p)
        if (t !== p) el.setAttribute('placeholder', t)
      }
    }
    return
  }
  for (const a of ATTRS) {
    const v = el.getAttribute(a)
    if (v) {
      const t = tr(v)
      if (t !== v) {
        el.setAttribute(a, t)
        const o = attrOrig.get(el) ?? {}
        o[a] = { en: v, set: t }
        attrOrig.set(el, o)
      }
    }
  }
  for (const c of Array.from(el.childNodes)) translateNode(c)
}

/** Puts back the English text (only where the page still shows what we translated it to). */
function restoreEnglish(root: Node): void {
  const walk = (n: Node): void => {
    const o = textOrig.get(n)
    if (o && n.nodeValue === o.set) n.nodeValue = o.en
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as Element
      const ao = attrOrig.get(el)
      if (ao) for (const [a, v] of Object.entries(ao)) if (el.getAttribute(a) === v.set) el.setAttribute(a, v.en)
    }
    n.childNodes.forEach(walk)
  }
  walk(root)
}

/** Switches the UI language. */
export function setLanguage(next: Lang): void {
  if (next === lang) return
  const wasOther = lang !== 'en'
  lang = next
  document.documentElement.lang = next
  if (next === 'en') {
    observer?.disconnect()
    observer = undefined
    if (wasOther) restoreEnglish(document.body)
    return
  }
  translateNode(document.body)
  if (!observer) {
    observer = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') translateNode(m.target)
        else if (m.type === 'attributes') translateNode(m.target)
        else m.addedNodes.forEach(translateNode)
      }
    })
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
  }
}

/** "Good morning, Name!" etc.; "Welcome" the very first time. */
export function greeting(name: string | undefined, firstTime: boolean): string {
  const h = new Date().getHours()
  const de = lang === 'de'
  let g: string
  if (firstTime) g = de ? 'Willkommen' : 'Welcome'
  else if (h >= 5 && h < 12) g = de ? 'Guten Morgen' : 'Good morning'
  else if (h >= 12 && h < 18) g = de ? 'Guten Tag' : 'Good afternoon'
  else if (h >= 18 && h < 23) g = de ? 'Guten Abend' : 'Good evening'
  else g = de ? 'Hallo' : 'Hello'
  return name ? `${g}, ${name}!` : `${g}!`
}

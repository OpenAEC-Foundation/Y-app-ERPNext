import { ExternalLink, Tag } from "lucide-react";
import { APP_VERSION, APP_NAME } from "../lib/version";
import { useTranslation } from "react-i18next";

// Lokaal onderhouden release-historie (zie CLAUDE.md "Release notes").
// Newest first.
const LOCAL_RELEASES = [
  {
    version: "0.41.0",
    date: "2026-12-03",
    url: "",
    sections: [
      {
        title: "Toegevoegd",
        items: [
          "Calc en Writer: rekenbladen en documenten bewerk je in Y-next zelf. CAD en Planner openen als studio in de app.",
          "Werkplekken: zie wie wanneer op welke plek zit. De indeling volgt je eigen agenda; per bureau stel je in of het een vast bureau of een flexplek is. De beheerder zet deze pagina aan.",
          "Ecosysteem: een overzicht van de apps met productmanager en team. De beheerder zet deze pagina aan.",
          "Brainstorm: ideeën op volgorde van prioriteit, die je afvinkt als ze klaar zijn. De beheerder zet deze pagina aan.",
        ],
      },
      {
        title: "Verbeterd",
        items: [
          "Een lichtere werkplek: uren boeken en je projecten staan centraal op het dashboard, met je apps en de agenda van vandaag ernaast.",
          "De to-dopagina toont ook de taken die aan je zijn toegewezen.",
          "Bij uren boeken is de omschrijving een groter tekstvak.",
        ],
      },
      {
        title: "Opgelost",
        items: [
          "Concepten en geplande mails zijn alleen voor de maker en staan niet meer in de tijdlijn van een project, contact of klant.",
          "Berichten en foto's versturen werkt weer voor alle medewerkers.",
          "Een verstuurd bericht kan achteraf niet meer worden herschreven.",
          "Wie geen medewerkersrechten heeft, krijgt uitleg in plaats van een lege app.",
        ],
      },
    ],
  },
  {
    version: "0.40.0",
    date: "2026-10-10",
    url: "",
    sections: [
      {
        title: "Y-next als app voor ERPNext",
        items: [
          "Y-next is nu een app die je op een eigen ERPNext 16-site installeert. De app brengt haar eigen velden, rechten en instellingen mee; er hoeft niets met de hand te worden ingericht.",
          "Op een site met alleen ERPNext werkt alles wat geen extra app nodig heeft. Verlof, declaraties en de kennisbank verschijnen vanzelf zodra HRMS of Wiki is geïnstalleerd.",
          "Agenda, afwezigheid, uitnodigingen en het verwijderen van mail lopen via de mailserver zodra de beheerder die heeft ingesteld.",
        ],
      },
      {
        title: "Ondertekening met de huisstijl van je bedrijf",
        items: [
          "De ondertekening onder je mail komt uit ERPNext: naam, telefoon en foto van jou, en logo, website en adres van het bedrijf.",
          "Bij het bedrijf vult de beheerder de huisstijl in: handelsnaam, groet, kleuren en LinkedIn. Zonder huisstijl is de ondertekening neutraal en gaat je eigen handtekening voor.",
          "Een postbus kan aan een bedrijf gekoppeld worden. Wie vanuit die postbus schrijft, ondertekent met dat bedrijf.",
        ],
      },
      {
        title: "Verbeterd",
        items: [
          "Bij een factuur kies je uit de afdrukformaten van je eigen site; het ingestelde formaat staat vooraan.",
          "Welke postbussen gedeeld zijn, stelt de beheerder in.",
          "Een afspraak die je in de agenda maakt, draagt het adres van je eigen site.",
          "Feedback en de lijst met wijzigingen verwijzen naar de juiste plek op GitHub.",
        ],
      },
    ],
  },
  {
    version: "0.39.5",
    date: "2026-10-09",
    url: "",
    sections: [
      {
        title: "Mail: afbeeldingen bekijken",
        items: [
          "Een afbeelding in de bijlagen (jpg, png, gif, webp) opent nu naast de mail, net als een pdf. Je hoeft er geen nieuw tabblad meer voor te openen.",
          "Klik op de afbeelding voor de ware grootte; dan kun je het beeld verschuiven. Nog een klik maakt hem weer passend.",
          "Heeft een mail meer afbeeldingen, dan blader je met de pijlen (of de pijltjestoetsen) van de ene naar de andere; de teller laat zien waar je bent.",
          "Met de knop Schermvullend opent de afbeelding in een eigen tabblad. Op een telefoon gaat een afbeelding meteen over het hele scherm.",
        ],
      },
    ],
  },
  {
    version: "0.39.4",
    date: "2026-09-28",
    url: "",
    sections: [
      {
        title: "Kennisbank: links naar een artikel",
        items: [
          "Elk artikel in de kennisbank heeft nu een eigen adres, bijvoorbeeld …/y-next#/wiki/kennisbank/procedures/algemeen/archiefonderzoek. Wie de link opent, staat meteen in het artikel.",
          "Nieuwe knop \"Link kopiëren\" bij een artikel, om de link door te sturen.",
          "Verwijzingen van het ene artikel naar het andere openen binnen de Y-app; terugbladeren brengt je naar het vorige artikel.",
          "Een link naar een artikel dat verplaatst of hernoemd is, geeft een melding in plaats van een lege pagina.",
          "Moet je eerst inloggen, dan kom je daarna alsnog bij het artikel uit de link.",
        ],
      },
      {
        title: "Kennisbank: opmaak",
        items: [
          "Koppen, opsommingen, tabellen en citaten zijn in artikelen weer als zodanig te zien; bij artikelen die in de Y-app bewerkt waren, stond alles als platte tekst.",
          "Tabellen in oudere artikelen blijven tabellen als je het artikel bewerkt. Tabellen die bij een eerdere bewerking uit elkaar vielen, worden weer als tabel getoond.",
          "Genummerde lijsten, citaten en afbeeldingen in oudere artikelen worden goed omgezet.",
        ],
      },
    ],
  },
  {
    version: "0.39.3",
    date: "2026-09-28",
    url: "",
    sections: [
      {
        title: "Agenda: omschrijving en Teams-link",
        items: [
          "Afspraken uit je agenda tonen nu ook hun omschrijving, met klikbare links, zoals in een mailprogramma.",
          "Staat er een Teams-vergadering in de omschrijving, dan krijgt de afspraak de knop \"Teams-vergadering openen\", net als bij Jitsi.",
          "In het blok met genodigden staat nu ook de locatie van de afspraak, zodat je niet naar beneden hoeft te kijken.",
        ],
      },
    ],
  },
  {
    version: "0.39.2",
    date: "2026-09-26",
    url: "",
    sections: [
      {
        title: "Mail: knoppen om te plakken",
        items: [
          "In het opstelvenster staan vooraan in de werkbalk twee nieuwe knoppen: \"Plak\" en \"Plak als platte tekst\". Handig als je niet met Ctrl+V werkt, of als je tekst zonder opmaak wilt plakken.",
          "\"Plak\" neemt de opmaak mee (vet, cursief, lijstjes) maar laat de rommel uit Word en Outlook weg. \"Plak als platte tekst\" plakt alleen de tekst, in het lettertype van je mail.",
          "De browser vraagt de eerste keer of Y-Next het klembord mag lezen; kies Toestaan. Lukt het plakken niet, dan zie je waarom: geen toestemming, of niets bruikbaars op het klembord.",
        ],
      },
    ],
  },
  {
    version: "0.39.1",
    date: "2026-09-26",
    url: "",
    sections: [
      {
        title: "Mail: met Tab van Aan naar de tekst",
        items: [
          "Tab in het Aan-veld springt meteen naar de tekst van de mail, in plaats van eerst langs Cc, het onderwerp en het project. De cursor staat bovenaan, boven je ondertekening.",
          "Wat je in Aan getypt hebt, wordt bij die Tab een adresblokje. Staat de suggestielijst open, dan wordt de gemarkeerde suggestie gekozen.",
          "Shift+Tab werkt zoals altijd, en vanuit Cc en Bcc gaat Tab gewoon naar het volgende veld.",
        ],
      },
    ],
  },
  {
    version: "0.39.0",
    date: "2026-09-21",
    url: "",
    sections: [
      {
        title: "Mail",
        items: [
          "Links in een mail zijn aanklikbaar, ook tijdens het opstellen: een geplakt of getypt webadres wordt meteen een link. Klik erop voor een balkje met het adres, of open hem direct met Ctrl+klik.",
          "Lukt het versturen niet door een bijlage, dan zie je nu welk bestand het is, hoe groot het is en waarom (bijvoorbeeld te groot), in plaats van alleen een foutcode.",
          "Staat er een projectnummer in het onderwerp, dan weegt dat zwaar mee in de projectsuggestie. Datums en bedragen tellen niet als projectnummer.",
          "Zoeken vindt ook mails die aan een project, klant, leverancier of lead gekoppeld zijn waarvan de naam of het nummer past, ook als het woord niet in het onderwerp staat.",
          "Onder de zoekbalk staan passende projecten en relaties: kies er één en je ziet alle mail die eraan gekoppeld is.",
          "Projecten in de connectiekolom staan van hoog naar laag op projectnummer, de nieuwste bovenaan.",
          "Kies je in een nieuwe mail een project, dan komt het e-mailadres van de opdrachtgever meteen in Aan. Alleen als Aan nog leeg is; bij een antwoord blijft staan wat er staat.",
        ],
      },
      {
        title: "Agenda",
        items: [
          "Terugkerende afspraken: kies bij Herhalen elke dag, elke werkdag, elke week, om de week, elke maand of elk jaar, eventueel met een einddatum.",
          "Herhalende afspraken staan nu op alle dagen waarop ze vallen. Het wekelijkse overleg stond eerder alleen in de eerste week.",
          "Een afspraak die je versleept of langer maakt, beweegt direct met de muis mee, ook naar een andere dag, in plaats van pas na het loslaten.",
          "Concepten kunnen nu ook op de server staan in plaats van alleen in deze browser: ze staan bovenaan Postvak IN bij de concepten, en zijn te openen, te versturen of weg te gooien.",
          "Afwezigheidsmelding: de tekst wordt ingevuld met de datums, een collega naar keuze en je eigen ondertekening.",
          "Bij een geopende mail staat het mail-kenmerk in beeld, met een kopieerknop.",
          "Nieuw veld Tijdsduur: kies hoe lang de afspraak duurt en de eindtijd schuift mee. Verzet je de begintijd, dan schuift de eindtijd ook mee.",
          "Locatie kiezen uit de bedrijfsadressen in ERPNext. Een nieuwe afspraak krijgt standaard het adres van je eigen bedrijf; alleen actieve bedrijven staan in de lijst.",
          "De agenda van deze en de komende twee weken wordt bij het openen van de app al opgehaald, en bij het bladeren telkens de volgende week. Daardoor staat hij sneller op het scherm.",
        ],
      },
      {
        title: "Opgelost",
        items: [
          "Het vinkje \"Gedeeld\" bij een nieuwe afspraak deed niets; de afspraak bleef altijd privé.",
          "Het versienummer in de app liep achter op de release notes.",
        ],
      },
    ],
  },
  {
    version: "0.38.1",
    date: "2026-09-19",
    url: "",
    sections: [
      {
        title: "Y-messaging: knop om berichten te verwijderen",
        items: [
          "Bovenin elk gesprek staat nu de knop \"Berichten verwijderen\". Klik daarna op de berichten die weg moeten, of kies \"Alles selecteren\" om het hele gesprek op te ruimen.",
          "\"Voor mij verwijderen\" haalt ze alleen bij jou weg; de ander houdt ze. \"Voor iedereen verwijderen\" haalt ze bij allebei weg, en kan alleen als alle gekozen berichten van jou zijn. Je krijgt altijd eerst een bevestigingsvraag.",
          "Het prullenbakje bij een los bericht blijft ook bestaan.",
        ],
      },
      {
        title: "Mail: project als onderwerp",
        items: [
          "Bij het kiezen van een project in een nieuwe mail staat bovenin de projectlijst het vinkje \"Nummer + naam als onderwerp\". Staat het aan, dan wordt het onderwerp meteen bijvoorbeeld \"3312 Woonhuis Platteweg 14 Reeuwijk\". Het vinkje wordt onthouden.",
          "Heb je al een project gekozen, dan staat ernaast de knop \"Als onderwerp\": één klik en projectnummer + naam worden het onderwerp.",
          "In het losse mailvenster kies je bij de knop \"Project\" naast het onderwerp of het project vóór het onderwerp komt of het hele onderwerp wordt.",
          "Staat het projectnummer al in de projectnaam, zoals bij \"(3077) Nieuwbouw …\", dan komt het er niet meer twee keer in.",
        ],
      },
      {
        title: "Kilometers: één tarief per maand",
        items: [
          "Heeft iemand in een maand nog geen ritten, dan krijgt zijn eerste rit het tarief dat collega's die maand al hebben. Zo rekent iedereen in dezelfde maand met hetzelfde tarief.",
        ],
      },
    ],
  },
  {
    version: "0.38.0",
    date: "2026-09-18",
    url: "",
    sections: [
      {
        title: "Kilometers komen in de reisaanvraag",
        items: [
          "Een rit die je in Y-Next boekt, komt nu direct in je reisaanvraag van die maand in ERPNext, als extra regel. Totale afstand en reiskosten worden bijgewerkt. Is er voor die maand nog geen reisaanvraag, dan wordt die aangemaakt. Je hoeft de rit dus niet meer ook in ERPNext in te voeren.",
          "Onder het formulier en op de declaratiepagina zie je de ritten die in je reisaanvraag staan, ook de ritten die je in ERPNext zelf hebt ingevoerd. Zolang de werkgever de reisaanvraag niet heeft ingediend, kun je ze hier nog wijzigen of verwijderen.",
          "Staat er op die dag al een rit met dezelfde afstand, dan krijg je eerst een waarschuwing. Druk nog een keer op Boeken als je hem toch wilt toevoegen.",
          "Het bedrag rekent met het tarief dat al in de reisaanvraag van die maand staat. De hint bij Retour klopt weer: vul de enkele reis in, retour telt hem dubbel.",
        ],
      },
      {
        title: "Urenregistratie: rapporten",
        items: [
          "Nieuw tabblad Rapporten in Urenregistratie. Kies een week, maand, kwartaal, jaar of eigen periode en blader vooruit of terug. Zet medewerkers, projecten of activiteiten in de rijen en dagen, weken, maanden, projecten of medewerkers in de kolommen, met totalen. Filter op medewerker, project of alleen declarabel.",
          "Klik op een getal en je ziet de boekingen die erachter zitten. \"Exporteren (Excel)\" geeft de tabel als bestand dat Excel meteen goed opent; \"Afdrukken / pdf\" maakt er een nette pagina van.",
          "Het rapport haalt de uren van een hele periode in één keer op, en telt alleen regels die echt in de periode vallen — ook als een urenstaat ernaast regels met een verkeerde datum bevat.",
        ],
      },
      {
        title: "Y-messaging: berichten verwijderen",
        items: [
          "Berichten heet nu Y-messaging.",
          "Een bericht is te verwijderen via het prullenbakje ernaast. Een eigen bericht haal je weg voor iedereen of alleen voor jezelf; een ontvangen bericht alleen voor jezelf. \"Voor iedereen\" haalt het bericht en de likes erop ook bij de ander weg.",
        ],
      },
      {
        title: "Agenda: afspraken zo breed als er ruimte is",
        items: [
          "Afspraken zijn zo breed als er plaats is. Eerst bepaalde het drukste moment van de dag de breedte van álle afspraken die dag: stonden er om 10:00 drie naast elkaar, dan was een afspraak om 14:00 ook een derde breed, terwijl hij daar alleen stond. Nu delen alleen afspraken die elkaar werkelijk raken de breedte, en groeit een afspraak naar rechts zolang daar niets staat.",
        ],
      },
      {
        title: "Mail: verkoopfacturen en klikbare adressen",
        items: [
          "Mails die vanuit een verkoopfactuur verstuurd zijn, hangen aan die factuur — dat deed ERPNext al, maar Y-Next liet het niet zien. Nu staat het factuurnummer als chip bij de mail, in de lijst én in de mail zelf, en klik je in één keer door naar de factuur. In de zijkolom staat \"Verkoopfacturen\" als eigen ingang.",
          "Klik op de afzender of op een adres bij Aan of Cc, en je schrijft die persoon meteen een nieuwe mail.",
        ],
      },
    ],
  },
  {
    version: "0.37.0",
    date: "2026-09-15",
    url: "",
    sections: [
      {
        title: "Mail: kolommen op breedte, en de adressen bij allen beantwoorden",
        items: [
          "Plaatjes uit de mailtekst, zoals de logo's in een handtekening (image001.png en verder), staan niet meer tussen de bijlagen. Je ziet ze al in de mail zelf. Met \"afbeeldingen uit de tekst tonen\" haal je ze er toch bij, en \"Alles downloaden\" neemt alleen de echte bijlagen mee.",
          "Afhandelen hoort bij binnengekomen post: de knop Afgehandeld, het filter \"alleen open\", de sneltoets E en het vinkje in de lijst staan alleen nog in Postvak IN, en in de map Afgehandeld om iets terug te zetten. In Verzonden, de Prullenbak en eigen mappen zijn ze weg.",
          "De mappen en de berichtenlijst zijn nu breder of smaller te slepen aan hun rechterrand. Dubbelklik op de rand voor de standaardbreedte. De breedte blijft bewaard op dit apparaat, en het leespaneel houdt altijd genoeg ruimte over.",
          "Bij allen beantwoorden stonden Aan en Cc als halfgetypte tekst in het veld in plaats van als blokjes. Een naam met een komma, zoals \"Hoeven, Maarten van der\", werd daarbij ook nog in twee stukken geknipt. Beide staan nu goed: elk adres een blokje, en een naam tussen aanhalingstekens blijft heel.",
        ],
      },
      {
        title: "Inkoopfactuur: al ingeboekt of betaald, en niet dubbel inboeken",
        items: [
          "Btw bij het inboeken: je kiest of het bedrag inclusief of exclusief btw is en welk btw-tarief geldt, en eronder staan netto, btw en totaal. Staat er in de mail \"21% btw\", \"BTW (9%)\" of \"btw verlegd\", dan staat het juiste tarief al klaar; anders het standaardtarief van het bedrijf. De btw-regels gaan mee naar de conceptfactuur in ERPNext, en bij een bedrag inclusief btw rekent ERPNext het netto zelf uit.",
          "Een inkoopfactuur die je pas na zijn vervaldatum inboekt, wordt niet meer geweigerd. ERPNext keurde die af omdat de betalingstermijn op de boekdatum al verstreken was. Nu wordt de vervaldatum in dat geval de boekdatum, en telt de standaard betalingstermijn van de leverancier voor die ene factuur niet mee.",
          "Een factuurmail waarvan de factuur al in ERPNext staat, krijgt geen voorstel \"inboeken?\" meer. In de maillijst staat \"Al betaald\", \"Deels betaald\", \"Al ingeboekt\" of \"Als concept ingeboekt\", en boven de geopende mail een balk met het documentnummer, het factuurnummer, de datum, het bedrag en een link naar ERPNext. Dat werkt ook voor facturen die met de hand in ERPNext zijn ingeboekt en dus niet aan de mail hangen. Is het toch een andere factuur, dan kan \"Toch inboeken\" nog.",
          "Boek je een inkoopfactuur in vanuit de mail, dan kijkt Y-Next eerst of hij er al is: hetzelfde factuurnummer bij deze leverancier, dezelfde pdf aan een andere inkoopfactuur, of hetzelfde bedrag op dezelfde factuurdatum. Is dat zo, dan staat bovenaan welke factuur het is, met een link en de status, en boekt de knop pas als je \"Toch inboeken\" aanvinkt. Geannuleerde facturen tellen niet mee.",
          "De pdf van de factuur staat nu ook op een smaller scherm naast het formulier, zoals een laptop met 150% schaling. Daar bleef het venster eerder weg. Op een telefoon open je de bijlage met het icoon achter de naam.",
        ],
      },
      {
        title: "Uitnodigingen op de juiste tijd",
        items: [
          "Een uitnodiging uit Y-Next kwam bij ontvangers met Outlook twee uur te laat binnen: 10:00 werd 12:00. Het agendabestand noemde de tijdzone wel, maar legde hem niet uit, en Outlook rekende de tijd dan als wereldtijd. Nieuwe uitnodigingen en afzeggingen dragen de volledige tijdzone nu mee.",
          "Uitnodigingen die al verstuurd waren, staan bij de ontvanger nog op de verkeerde tijd. Verstuur die opnieuw of laat het de ontvanger even weten.",
        ],
      },
      {
        title: "Agenda: de locatie bij een afspraak, en een eigen kleur per agenda",
        items: [
          "Elke agenda heeft een duidelijk eigen kleur. Je eigen agenda is altijd blauw; de collega's die je aanvinkt krijgen op volgorde van aanvinken een tint die goed te onderscheiden is. Eerst kreeg iedereen een kleur op zijn plek in de medewerkerslijst, en dan konden twee agenda's naast elkaar vrijwel dezelfde roze tint hebben, of zelfs precies dezelfde kleur. Rood, oranje, groen en blauw blijven voor verlof, taken, uren en afspraken.",
          "Een afspraak laat zijn locatie weer zien: in het venster als je hem aanklikt, en in het week- en dagrooster onder de tijd. Bij afspraken in de agenda van de mailserver — waar nieuwe afspraken standaard komen — viel de locatie onderweg weg.",
        ],
      },
      {
        title: "Mail: alle open mail in beeld, en de Prullenbak leegmaken",
        items: [
          "Met \"Niet afgehandeld\" aan staan alle open mails van je inbox in één keer in de lijst — tot vijfhonderd — in plaats van alleen de open mails uit de nieuwste vijftig. Een oudere mail die nog iets van je vraagt, verstopt zich dus niet meer achter \"Meer laden\".",
          "In de Prullenbak staat een knop \"Prullenbak leegmaken\". Die haalt alles in één keer weg, ook wat nog niet geladen is, na een bevestiging met het aantal berichten. Dat is definitief.",
        ],
      },
      {
        title: "Mail: ondertekening en antwoorden",
        items: [
          "In de ondertekening staat weer alleen je hoofd, zoals in de oudere mails, als base64 in de mail zelf. De foto kwam uit je profiel in ERPNext; bij een staande foto van het hele lichaam kwam er een bovenlijf in de handtekening. Nu gaat de foto uit de handtekening van je postbus voor, en anders het bovenste deel van je profielfoto.",
          "Terwijl je een antwoord schrijft, staat datzelfde concept niet meer nog een keer in het gesprek eronder, met een knop om te hervatten waar je al in zat.",
          "De ondertekening komt nu één keer als gewone tekst in je bericht: direct onder waar je typt, en boven het doorgestuurde of geciteerde bericht. Je past hem aan of haalt hem weg zoals elke andere tekst; het vaste blok onder het schrijfvenster is weg.",
          "Typ je een adres in \"Aan\", dan blijft de cursor daar staan. Bij de eerste letter sprong hij naar de tekst van de mail.",
        ],
      },
      {
        title: "Mail: afgehandeld geldt voor het hele gesprek",
        items: [
          "Zet je een mail op afgehandeld, dan gaat het hele gesprek mee: ook de eerdere berichten en je eigen antwoorden in Verzonden. Het gesprek verdwijnt daarmee in één keer uit \"Niet afgehandeld\". Dat geldt voor de knop boven de mail, de knop in de lijst, de sneltoets en het beantwoorden van een uitnodiging. Heropenen doe je nog steeds per bericht.",
        ],
      },
      {
        title: "Agenda: een lijn op de huidige tijd",
        items: [
          "In de week- en dagweergave loopt een rode lijn over het rooster op de huidige tijd, met de tijd ernaast. Over vandaag staat hij vol, over de andere dagen van de week dun. Hij schuift elke minuut mee, en na middernacht springt ook \"vandaag\" naar de nieuwe dag.",
        ],
      },
      {
        title: "Agenda: verwijderen, ook bij reeksen en uitnodigingen",
        items: [
          "De agenda herkende herhalende afspraken niet: de mailserver noemt de herhaling anders dan waar de app op lette. Bij verwijderen ging daardoor zonder waarschuwing de hele reeks weg, en een reeks was gewoon te verslepen. Nu zegt de bevestiging dat de hele reeks weggaat; een reeks bewerken of verslepen doe je in je agendaprogramma.",
          "Een uitnodiging die nog in je mail staat — gestippeld in de agenda — had geen verwijderknop. Die is er nu: de uitnodiging verdwijnt uit de agenda en de mail gaat naar Afgehandeld. De organisator krijgt daarbij geen antwoord; wil je afzeggen, kies dan Weigeren.",
          "Afgehandelde uitnodigingen, ook geweigerde, komen niet meer gestippeld terug in de agenda.",
        ],
      },
      {
        title: "Zoeken: inkomend of verzonden",
        items: [
          "Onder de zoekbalk kies je tussen Inkomend, Verzonden en Alles. Standaard zoek je alleen in inkomende post, zodat je eigen antwoorden met hetzelfde onderwerp de lijst niet dubbel zo lang maken. Je keuze wordt onthouden.",
          "Het werkt ook bij zoeken op een soort bijlage, zoals *.ifc.",
        ],
      },
      {
        title: "Adressen als blokjes",
        items: [
          "In Aan, Cc en Bcc staat elk adres nu als blokje, met naam en adres: Jan de Vries <jan@voorbeeld.nl>. Een gekozen contact komt er met naam in.",
          "Het kruisje haalt een adres weg, dubbelklikken maakt het weer tekst om aan te passen, en Backspace in een leeg veld haalt het laatste adres weg.",
          "Een adres dat geen geldig e-mailadres lijkt, kleurt rood. Een tikfout zie je dan vóór het versturen.",
          "Een lijst plakken met komma's of puntkomma's werkt nog steeds: elk adres wordt een blokje.",
        ],
      },
      {
        title: "Gesprekken lezen",
        items: [
          "Klik je een gesprek aan, dan klapt het in de lijst vanzelf open, zodat je ziet welke berichten erbij horen.",
          "Het voorbeeld toont een gesprek standaard als stapel: alle berichten onder elkaar, het gekozen bericht uitgeklapt. Met de knop boven het gesprek zet je dat uit; die keuze wordt onthouden.",
        ],
      },
      {
        title: "Berichten: het invoerveld groeit mee",
        items: [
          "Typ je een langer bericht, dan wordt het invoerveld hoger in plaats van dat de tekst uit beeld schuift — tot een regel of acht, daarna scrolt het veld. Na het versturen is het weer één regel. Ook op de telefoon.",
        ],
      },
      {
        title: "Berichten: emoji, likes en wie er online is",
        items: [
          "Met de smiley naast het invoerveld kies je een emoji. De emoji die je het laatst gebruikte staan vooraan.",
          "Een bericht of foto van een collega kun je liken met het duimpje. Jullie zien het allebei; nog eens klikken trekt de like in.",
          "In de gesprekkenlijst en boven het gesprek staat de foto van je collega, met een groen bolletje als die de afgelopen vijf minuten actief was. Anders zie je wanneer die laatst actief was.",
        ],
      },
    ],
  },
  {
    version: "0.36.0",
    date: "2026-09-14",
    url: "",
    sections: [
      {
        title: "Berichten: je merkt het nu",
        items: [
          "Komt er een bericht van een collega binnen terwijl je in de app bezig bent, dan zie je rechtsonder wie het stuurde en wat er staat, hoor je een korte toon, en loopt de teller bij Berichten op. Klik op de melding en je bent bij het gesprek.",
          "De vensternotificatie van de browser toont zichzelf bewust niet zolang je het tabblad open hebt staan — de gedachte is dat je het dan toch wel ziet. Bij een chatbericht klopt dat niet: je zit in de mail of in de agenda. Daarom deze strook ernaast.",
          "Er wordt nu elke twintig seconden gekeken in plaats van elke minuut; een gesprek moet niet op een teller wachten.",
        ],
      },
      {
        title: "Doorsturen: de mail gaat weer mee",
        items: [
          "Bij doorsturen kwam alleen de kop \"Doorgestuurd bericht van...\" aan, zonder de mail zelf. Mails uit Word, Outlook en de meeste nieuwsbrieven beginnen met een regel die het filter verkeerd las; alles daarna viel weg. Dat raakte ook het citaat bij beantwoorden en plakken uit Word. De doorgestuurde mail staat nu weer onder je handtekening.",
        ],
      },
      {
        title: "Handtekening: je foto komt aan",
        items: [
          "Je pasfoto in de handtekening verwees naar een afgeschermd bestand op de server. Bij jezelf zag hij er goed uit, bij de ontvanger was het een gebroken plaatje. De foto zit nu als base64 in de handtekening zelf, verkleind zodat een mail er niet zwaar van wordt. Het logo en LinkedIn blijven gewone links.",
        ],
      },
      {
        title: "Koppelingen volgen de rechten in ERPNext",
        items: [
          "Bij de koppelingen in de mail zie je alleen de soorten documenten waar je in ERPNext leesrecht op hebt. Wie geen leesrecht heeft op inkoopfacturen, ziet dus niet welke mail bij welke inkoopfactuur hoort; projectmails blijven voor iedereen met leesrecht op projecten zichtbaar. Wie wat mag, stel je in ERPNext in via de rollen.",
        ],
      },
      {
        title: "Agenda: verwijderen werkt",
        items: [
          "Een afspraak verwijderen deed niets. Het venster sloot alsof het gelukt was, maar na het verversen stond de afspraak er gewoon weer. Voor afspraken in de agenda op de mailserver was er geen verwijderpad; sinds nieuwe afspraken standaard daar komen, gold dat voor bijna alles.",
          "Verwijder je een afspraak die jij organiseert, dan verdwijnt hij ook uit de agenda van collega's die uitgenodigd waren. Genodigden van buiten de organisatie krijgen een afzegging per mail, zodat de afspraak niet bij hen blijft staan.",
          "Bij een herhalende afspraak zegt de bevestiging dat de hele reeks weggaat.",
        ],
      },
      {
        title: "Afbeeldingen plakken in een mail",
        items: [
          "Een schermafdruk of gekopieerde afbeelding plak je met Ctrl+V direct in je mail. Eerst gebeurde er dan niets: het plakken las alleen tekst.",
          "Klik op de afbeelding om de grootte aan te passen: kies Klein, Half, Groot of Origineel, of sleep aan de hoek rechtsonder. Backspace haalt een aangeklikte afbeelding weg.",
          "De afbeelding gaat mee als bestand op de server, net als de logo's in de handtekeningen. Zo ziet de ontvanger hem ook; een afbeelding die in de mail zelf zit wordt door Gmail en Outlook weggefilterd.",
        ],
      },
      {
        title: "Taken: startdatum",
        items: [
          "In het detailpaneel van een taak staat nu een startdatum boven de deadline. Het weekdashboard gebruikt die om de begrote uren over de werkdagen tussen start en deadline te verdelen.",
        ],
      },
      {
        title: "Zoeken in de mail",
        items: [
          "Typ *.ifc in het zoekveld en je krijgt de berichten met een IFC-bijlage. Werkt voor elke extensie: *.pdf, *.dwg, *.xlsx. Een gewone bestandsnaam zonder sterretje blijft een gewone zoekterm.",
          "Onder het zoekveld staat een vinkje \"Ook in de berichttekst\". Standaard zoek je op onderwerp, afzender en ontvanger; met het vinkje aan ook in wat er in de mail staat. Dat duurt merkbaar langer, daarom staat het uit tot je het aanzet — en daarna onthoudt de app het.",
          "Een zoekopdracht keek door alle mail heen die je mag lezen. Voor een beheerder is dat de post van iedere collega, terwijl de lijst eronder netjes alleen het gekozen tabblad toonde. Zoeken houdt nu dezelfde grens als bladeren: het tabblad dat openstaat. Wil je in een andere postbus zoeken, open dan eerst dat tabblad.",
        ],
      },
      {
        title: "Afwezigheidsmelding",
        items: [
          "In de mail stel je onder de mappen je afwezigheidsmelding in: aan of uit, vanaf en tot en met welke dag, een onderwerp en het bericht. De mailserver verstuurt het antwoord zelf, dus het werkt ook als ERPNext even geen mail ophaalt.",
          "Met een einddatum gaat hij na die dag vanzelf weer uit. Zolang hij aan staat, zie je dat bovenaan in de mappenkolom, zodat je hem niet vergeet uit te zetten.",
          "Het geldt voor je eigen postbus; je kunt geen melding namens een collega aan- of uitzetten.",
        ],
      },
      {
        title: "IFC-viewer: onderdelen selecteren",
        items: [
          "Klik in een bouwmodel op een onderdeel en het licht blauw op. Rechts in beeld zie je wat het is (bijvoorbeeld een vloer, balk of kolom), de naam en het GlobalId, en de eigenschappen die in het bestand zijn meegegeven, zoals catalogus, norm en brandklasse.",
          "Draaien en zoomen werken zoals voorheen; alleen een klik zonder te slepen selecteert. Klik naast het model of druk op Escape om de selectie op te heffen.",
        ],
      },
      {
        title: "Bouwmodellen bekijken in de mail",
        items: [
          "Klik in een bericht op een IFC-bijlage en het model verschijnt naast de mail — dezelfde plek als de pdf-viewer. Slepen draait het model, scrollen zoomt in en uit. Boven het beeld staat uit hoeveel onderdelen het bestaat.",
          "Downloaden en een ander programma openen hoeft dus niet meer om te zien wat iemand je stuurt. Getest met twee modellen die hier per mail binnenkwamen: een vloerplan van 159 kB en een staalconstructie van 9,6 MB met ruim elfduizend onderdelen, die laatste in kleur en binnen enkele seconden in beeld.",
          "De viewer wordt pas geladen op het moment dat je op een model klikt. Krijg je er nooit een, dan verandert er niets aan de snelheid van de app.",
          "Alleen .ifc-bestanden. Een gezipt model (.ifczip) moet eerst uitgepakt worden en blijft daarom een gewone download, in plaats van een knop die niets doet.",
        ],
      },
    ],
  },
  {
    version: "0.35.0",
    date: "2026-09-14",
    url: "",
    sections: [
      {
        title: "Kilometers — een boeking die je terugziet",
        items: [
          "Boek je een rit op de declaratiepagina, dan ververst de lijst ernaast meteen. Dat deed hij niet: het formulier en de lijst zijn twee aparte onderdelen, en de lijst bleef staan zoals hij stond. Je zag je zojuist geboekte rit dus niet staan en boekte hem nog een keer — 10 september staat daardoor twee keer in de registratie. Er is niets kwijtgeraakt; het scherm liet het alleen niet zien. Hetzelfde is gedaan voor de onkosten.",
          "Staat er al een rit op dezelfde dag met dezelfde route, dan zegt de app dat vóór het boeken. Nog een keer op Boeken drukken voegt hem alsnog toe — twee ritten over dezelfde route op één dag bestaan tenslotte.",
          "De knop \"Boeken\" doet niet langer stilletjes niets als er een veld ontbreekt: er staat nu bij wat er mist. Een knop die niets doet en niets zegt is precies waarom je denkt dat de app je invoer weggooit.",
          "De herinnering \"je hebt op … nog geen kilometers geboekt\" werkte alleen voor wie een standaard medewerker had ingesteld — dat is bijna niemand. Nu volgt hij gewoon de ingelogde gebruiker, dus juist wie het vergeet krijgt het te horen.",
        ],
      },
      {
        title: "Meldingen bij nieuwe post en nieuwe berichten",
        items: [
          "Y-Next meldt het nu zelf wanneer er nieuwe e-mail of een nieuw bericht van een collega binnenkomt, ook als je op een ander tabblad bezig bent. De teller in de zijbalk loopt mee, ook wanneer het mailscherm dicht is — dat werkte voorheen alleen zolang je het scherm openhad.",
          "De post wordt geteld over de postbussen die bij jou horen, niet over alles wat je zou mogen inzien. Anders zou een beheerder een melding krijgen bij elke mail aan wie dan ook in het bedrijf.",
        ],
      },
      {
        title: "Uitnodigingen",
        items: [
          "De knoppen heten wat ze doen, met dezelfde woorden als in Thunderbird: Accepteren, Voorlopig en Weigeren. De mededeling dat het bericht een afspraak bevat staat erboven, de afspraak met de knoppen eronder.",
          "Een uitnodiging van buiten aannemen gaf \"Deze uitnodiging staat niet in je agenda\". Dat is precies het geval waarvoor de tweede weg bestaat — de afspraak met je antwoord erin in je eigen agenda leggen — maar die werd overgeslagen, omdat de mailserver dit als fout meldt en niet als uitslag. Nu wordt hij gewoon ingepland.",
          "Je antwoord gaat nu ook naar de organisator, als \"Geaccepteerd: …\" met het agendabestand eraan — en het staat daarmee ook bij je verzonden post. Dat ging tot nu toe nergens heen: de agendaserver hier heeft geen scheduling-outbox (nagemeten: 404), dus wie in Y-Next accepteerde liet de organisator in het ongewisse, terwijl hetzelfde antwoord vanuit Outlook wél verstuurd werd.",
          "Na een ja of een nee wordt de mail met de uitnodiging meteen op Afgehandeld gezet. Bij \"voorlopig\" niet — dat is juist het antwoord waarop je nog terugkomt.",
          "Een afspraak die je zelf aanmaakt is geen uitnodiging aan jezelf meer. De mailserver maakte van de organisatorregel een deelnemer zonder rol, waardoor je eigen afspraak gestippeld in de agenda kwam te staan met knoppen Accepteren en Weigeren die alleen maar een foutmelding gaven. Nieuwe afspraken zonder genodigden krijgen die regel niet meer, en een afspraak waar jij de enige deelnemer van bent telt niet langer als uitnodiging.",
        ],
      },
    ],
  },
  {
    version: "0.34.0",
    date: "2026-09-14",
    url: "",
    sections: [
      {
        title: "E-mail — je postbussen",
        items: [
          "Wie een gedeelde postbus mocht inzien, zag het tabblad wel maar de berichten niet. Dat zat op drie plekken tegelijk vast: het leesrecht op de mail zelf, het recht om de postbus te mogen opvragen, en het veld waarin staat welke postbussen bij je horen. Alle drie zijn losgemaakt; een toegevoegde postbus laat nu ook echt zijn post zien.",
          "Gedeelde postbussen en de postbussen van collega's staan als extra tabblad naast je eigen mail voor wie ze toegewezen heeft gekregen.",
        ],
      },
      {
        title: "E-mail — uitnodigingen",
        items: [
          "Een uitnodiging is als uitnodiging herkenbaar: bovenaan het bericht staat dat er een afspraak in zit waarop je nog niet hebt gereageerd, met Ja, Misschien en Nee ernaast — zoals je het van Thunderbird kent. Je antwoord gaat naar de agenda op de mailserver; staat de afspraak daar nog niet, dan wordt hij er met je antwoord in neergelegd.",
          "Uitnodigingen van Outlook en Teams komen hier als gewone tekst binnen, omdat ERPNext het agendadeel bij het ophalen laat vallen. Dat deel wordt nu alsnog bij de mailserver opgehaald, zodat ook die uitnodigingen te beantwoorden zijn.",
          "Zolang je nog niet geantwoord hebt, staat de afspraak gestippeld in je agenda. Hij houdt tijd bezet zolang je niet hebt geweigerd, dus je plant er niets meer overheen zonder het te zien. Een afzegging haalt hem weer weg.",
        ],
      },
      {
        title: "E-mail — lezen",
        items: [
          "De conversatie staat op de goede volgorde: het nieuwste bericht bovenaan, net als in de lijst.",
          "Een gesprek is nu ook onder elkaar te lezen en door te scrollen. Alleen het geopende bericht staat open; de rest is één regel die je openklikt. De tekst wordt pas opgehaald als je hem opent.",
          "Een onafgemaakt antwoord staat als extra bericht in het gesprek, met de tekst die je al had. Zo zie je op de plek waar je het gesprek leest dat je nog iets open hebt staan, en niet alleen als merkje in de lijst.",
          "Klik je op een pdf, dan verschijnt hij als voorbeeld naast de mail. Openen in een ander programma hoeft niet meer om te zien wat je is gestuurd.",
          "De groepering van gesprekken werkt zoals in Outlook: doorgestuurde en losgeraakte berichten horen bij hetzelfde gesprek, en de lijst en het leespaneel noemen hetzelfde aantal.",
        ],
      },
      {
        title: "E-mail — schrijven",
        items: [
          "Schrijven in Markdown of HTML: typ je tekst met sterretjes en streepjes en hij komt als opmaak aan.",
          "Plakken met keuze: met opmaak, als platte tekst, of als Markdown. Wat je uit Word of van een website plakt sleept niet langer vreemde lettertypen en kaders mee.",
          "Eén lettertype-instelling voor de hele organisatie. De beheerder zet lettertype, grootte en kleur; iedereen schrijft daarna in dezelfde huisstijl.",
          "Bij doorsturen gaan de bijlagen mee — dat ging stil mis. De cursor staat meteen in het Aan-veld, zodat je kunt beginnen met typen.",
        ],
      },
      {
        title: "E-mail — verwijderen",
        items: [
          "Definitief verwijderen haalt de mail nu ook echt van de mailserver. Het zoeken naar het juiste bericht ging langs een filter die de server niet ondersteunt, waardoor er niets gevonden werd en er dus ook niets verdween. Er wordt alleen verwijderd bij een sluitende overeenkomst op het bericht-ID; wordt die niet gevonden, dan blijft het bericht staan en hoor je dat.",
        ],
      },
      {
        title: "Agenda",
        items: [
          "In de week- en dagweergave kun je verticaal scrollen: de dag loopt van middernacht tot middernacht en opent op de werkdag.",
          "Een nieuwe afspraak komt standaard in je eigen agenda op de mailserver, dus hij staat ook op je telefoon en in Thunderbird.",
        ],
      },
      {
        title: "Dashboard",
        items: [
          "Nieuwe statistiek Werkvoorraad: hoeveel uur werk er openstaat, met onderscheid tussen werk dat opgepakt kan worden en werk dat wacht op een beoordeling of op informatie. Taken zonder begrote uren tellen als taak maar niet als uren, en dat staat erbij — anders geeft het urentotaal een te rooskleurig beeld.",
          "De beschikbare uren volgen de dagen dat iemand er is. Was iemand een dag vrij of ziek, dan zakt zijn beschikbaarheid met die dag mee in plaats van dat zijn contracturen over minder dagen werden uitgesmeerd.",
        ],
      },
    ],
  },
  {
    version: "0.33.0",
    date: "2026-09-09",
    url: "",
    sections: [
      {
        title: "Agenda — verplaatsen en bijwerken",
        items: [
          "Afspraken zijn te verslepen: pak een blok op om hem te verplaatsen, in de weekweergave ook naar een andere dag. Met de greep aan de onderkant maak je hem langer of korter. Tijdens het slepen staat de nieuwe tijd in het blok, dus je ziet waar je uitkomt vóór je loslaat. Alles snapt op kwartieren.",
          "Verslepen werkt nu ook voor afspraken uit de mailserver — dus ook voor afspraken die in Thunderbird of op je telefoon zijn gemaakt. Alleen de tijd gaat er naartoe; herhalingen, herinneringen en alles wat de app niet kent blijven staan zoals ze stonden.",
          "Ben je de organisator, dan schuift een gezamenlijke afspraak ook op in de agenda van de genodigden. Lukt dat bij iemand niet, dan zegt de melding bij wie.",
          "Een afspraak uit de mailserver is nu ook in het detailvenster te wijzigen: titel, tijd, plaats en toelichting.",
          "Een herhalende afspraak blijft met opzet staan waar hij staat — één blok verslepen zou de hele reeks verzetten. De agenda van een collega is om te kijken; die verzet hij zelf.",
        ],
      },
      {
        title: "Uitnodigen",
        items: [
          "Zodra er iemand in het genodigdenveld staat, gaat de afspraak via de mailserver. Dat is de enige weg waarlangs de uitnodiging aankomt; stond de agenda op ERPNext, dan ging er stil niets uit en merkte je het pas als er niemand kwam opdagen.",
          "Een genodigde van buiten de organisatie leverde de waarschuwing op dat het bij hem niet gelukt was, terwijl de uitnodiging gewoon verstuurd was. Buitenstaanders hebben hier geen agenda om in te schrijven — ze krijgen hun uitnodiging per e-mail en tellen niet langer als mislukking.",
        ],
      },
      {
        title: "E-mail",
        items: [
          "Bij een uitnodiging staat je eigen agenda ernaast. De voorgestelde tijd staat als gestreept blok in je dag, en botst hij met iets, dan staat er meteen bij waarmee. Aansluitende afspraken tellen niet als conflict; een vrije dag botst met alles op die dag.",
        ],
      },
      {
        title: "Naam en beeldmerk",
        items: [
          "De app heet overal Y-Next — in de zijbalk, op het tabblad, op het inlogscherm en in de paginatitel stond nog drie keer iets anders.",
          "Nieuw beeldmerk. De Y is getekend in plaats van gezet in een systeemletter, dus hij ziet er op elk apparaat hetzelfde uit en blijft leesbaar tot in het favicon van 16 pixels.",
        ],
      },
    ],
  },
  {
    version: "0.32.0",
    date: "2026-09-08",
    url: "",
    sections: [
      {
        title: "Y-Next draait rechtstreeks op ERPNext",
        items: [
          "De app is een pagina op ERPNext zelf geworden en gebruikt je ERPNext-sessie. Geen aparte server meer die kan uitvallen, geen tweede wachtwoord, en wat je mag zien volgt één-op-één je rechten in ERPNext.",
          "Overgezet naar ERPNext v15. De eigen gegevenssoorten (km-registratie, onkosten, instellingen) worden bij het uitrollen automatisch aangemaakt, inclusief het herstellen van nummerreeksen die achterlopen.",
        ],
      },
      {
        title: "E-mail — postbussen en opstellen",
        items: [
          "Webmail draait op de e-mail die al in ERPNext staat: mappen, zoeken, bulkacties, een prullenbak, en definitief verwijderen dat de mail ook echt van de server haalt.",
          "Meerdere postbussen naast elkaar, elk op een eigen tabblad, met een eigen afzenderadres en een eigen handtekening. Per persoon is in te stellen welke postbussen hij erbij ziet.",
          "Handtekeningen komen uit ERPNext en zijn overal gelijk. Ze staan zichtbaar in het opstelvenster, zodat je vóór verzenden ziet wat eronder komt.",
          "Opstellen: tekstopmaak met uitlijnen en tabellen, een ruimer venster met een greep om de hoogte te zetten, sneltoetsen, Tab die binnen het venster blijft, en adresaanvulling uit alle contactadressen die ERPNext kent.",
          "Gesprekken en concepten: het origineel staat naast je antwoord, een merkje laat zien wat je al beantwoord of doorgestuurd hebt, en je eigen verzonden antwoorden staan in de rij.",
        ],
      },
      {
        title: "E-mail — ordenen en herkennen",
        items: [
          "De inbox is geordend op connecties in plaats van op mappen: een mail hangt aan een project, een klant of een factuur. Koppelen kan aan elk document, en één mail koppelen koppelt het hele gesprek. Op de koppeling staat het projectnummer vóór de naam.",
          "De app herkent inkoopfacturen in de mail en boekt ze in, met de pdf ernaast in beeld zodat je hem naast het formulier kunt lezen.",
          "Leads en offerteaanvragen worden herkend, net als het project waar een mail bij hoort. Een onbekende afzender leg je vanuit de inbox vast als relatie en contactpersoon.",
          "Platte tekst houdt zijn regelovergangen, PDF-bijlagen openen betrouwbaar, alle bijlagen zijn in één keer te downloaden en een bericht is af te drukken.",
        ],
      },
      {
        title: "Agenda",
        items: [
          "De agenda's van collega's komen uit de mailserver, elk met een eigen kleur. Je kiest zelf wie je ziet, of zet iedereen in één klik uit; hun afspraken staan halftoon zodat je eigen dag eruit springt.",
          "Uitnodigingen versturen, zien en beantwoorden.",
          "Nieuwe afspraken staan standaard op privé. Iedereen mag elkaars agenda inzien, maar je afspraken komen niet bij iedereen in de lijst.",
          "Zaterdag en zondag staan weer in de weekweergave en de kolomkoppen staan weer boven hun eigen dag. Het bronnenpaneel staat standaard open en is breder te slepen; slepen in de week- of dagweergave maakt een nieuwe afspraak.",
          "De collegalijst bleef leeg voor gewone medewerkers — die haalde alleen je eigen naam op.",
        ],
      },
      {
        title: "Taken, uren en onkosten",
        items: [
          "Taken zijn in bulk te selecteren en te bewerken. Begrote uren staan op de kaart en zijn in het detail in te vullen, en staat \"Taak aanmaken\" uit, dan zegt de app waarom.",
          "Een jaarurenstaat per medewerker, waarbij bestaande concepten worden opgepakt in plaats van dat er een tweede naast komt.",
          "Km-registratie en onkosten kunnen medewerkers zelf indienen.",
        ],
      },
      {
        title: "Berichten, facturen en cijfers",
        items: [
          "Berichten draait op ERPNext in plaats van op de verdwenen tussenlaag; afbeeldingen zijn te plakken en te slepen.",
          "Vergadernotities, extensies en deze release notes werken zonder aparte server.",
          "Inkoopfactuur inboeken lukt weer: de vervaldatum wordt uit de factuurdatum en de betalingstermijn van de leverancier berekend, niet vanaf de boekdatum.",
          "Concept-verkoopfacturen tellen mee in de statistieken, het standaardbedrijf komt uit ERPNext, en vanuit een mail maak je meteen een offerte.",
          "Het wanddashboard past weer op één pagina: planning per persoon in blokken van vier breed met alleen wie er is, aanwezigheid als vinkje ernaast, en facturabele uren in vier tegels plus een maandoverzicht van het afgelopen jaar.",
          "Niet-actieve bedrijven staan niet meer in de keuzelijsten.",
        ],
      },
    ],
  },
  {
    version: "0.31.0",
    date: "2026-07-06",
    url: "",
    sections: [
      {
        title: "Meldingen",
        items: [
          "Geluidssignaal bij nieuwe e-mail én chatberichten, plus een teller op het app-icoon (Windows-taskbar / geïnstalleerde web-app) met het totaal ongelezen. Werkt op de desktop en het web.",
          "Op de desktop krijg je nu ook een melding bij nieuwe chatberichten wanneer je niet in Berichten zit (voorheen alleen voor e-mail).",
        ],
      },
      {
        title: "E-mail",
        items: [
          "Elke map in de mappenlijst toont nu een ongelezen-teller (ook Ongewenst/Junk). Het navigatiemenu blijft alleen de inbox tellen.",
          "Nieuwe mail en beantwoorden verschijnen nu in het leespaneel zelf, in plaats van een zwevend venster dat je moest verslepen.",
          "Verzonden-/Verwijderde-items-map-instelling werkt nu per account (werd niet altijd toegepast).",
          "Los mailvenster (dubbelklik): opent weer correct (geen 'Missing uid' meer), start sneller, en de mailtekst scrolt nu volledig door.",
        ],
      },
      {
        title: "Desktop-app (Windows)",
        items: [
          "Verzonden mail wordt nu bewaard in de map Verzonden, en verwijderen gaat naar de prullenbak in plaats van definitief weg (geen onbedoeld dataverlies meer).",
          "PDF-bijlagen openen nu als preview, net als op het web (voorheen werden ze stil gedownload).",
          "Bijlagen worden lokaal onthouden zodat ze de tweede keer direct openen.",
        ],
      },
      {
        title: "NAS / projectmappen",
        items: [
          "Medewerkers krijgen nu de door de werkgever ingestelde NAS-mapsjabloon (mapnaam en submap) — voorheen kwam die instelling niet bij ze aan.",
          "Bij het aanmaken van een projectmap toont het volgnummer-veld 'scant…' tijdens het laden, in plaats van een misleidende '1'.",
        ],
      },
    ],
  },
  {
    version: "0.29.0",
    date: "2026-07-03",
    url: "",
    sections: [
      {
        title: "Desktop-app (Windows)",
        items: [
          "Mail verslepen werkt weer: je kunt e-mails nu naar een map slepen. In de Windows-app ving het venster de sleep-actie op, waardoor het naar mappen slepen niet aankwam.",
          "Map verwijderen werkt: via rechtermuisklik op een map → 'Map verwijderen' (gaf voorheen een foutmelding op de desktop).",
          "Notificaties bij nieuwe e-mail: de app controleert op de achtergrond op nieuwe mail en toont een Windows-melding. Voorheen kreeg je op de desktop geen enkele mail-notificatie.",
        ],
      },
      {
        title: "Notificaties (web)",
        items: [
          "Je krijgt nu een browser-notificatie bij nieuwe e-mail wanneer het tabblad niet actief is; erop klikken opent Webmail.",
          "Een berichten-notificatie aanklikken opent voortaan de app op het juiste scherm.",
        ],
      },
      {
        title: "Instellingen",
        items: [
          "Medewerkers kunnen nu zelf hun NAS-map per bedrijf instellen (Instellingen → Algemeen), voor het opslaan van mailbijlages en het aanmaken van projectmappen. Voorheen zat dit achter de werkgever-only tab. Het gedeelde beleid (mapnaam-sjabloon en projectmappen-instellingen) blijft bij de werkgever.",
        ],
      },
    ],
  },
  {
    version: "0.28.10",
    date: "2026-07-01",
    url: "",
    sections: [
      {
        title: "Desktop-app",
        items: [
          "Berichtenlijst laadt weer bij mails met complexe bijlagen: één doorgestuurde e-mail met ingesloten afbeeldingen liet de hele map met 'E-mail kon niet worden geladen' falen. De mappenlijst werkte al; nu de berichten ook.",
          "E-mailaccount bewerken toonde een leeg formulier (geen velden) — de velden verschijnen nu weer, ook voor bestaande accounts.",
          "Mappenlijst laadt veel sneller: de app haalde bij het openen voor élke (sub)map een ongelezen-telling op, wat bij veel projectmappen traag was en het doorklikken blokkeerde. Nu alleen voor INBOX en hoofdmappen.",
          "Offline-cache-instelling toegevoegd in Instellingen → Email accounts: kies hoeveel dagen mail lokaal bewaard wordt (voorheen op de desktop niet te vinden).",
          "Mail openen op de desktop: dubbelklik opent nu in het leespaneel (het losse-tabblad werkte niet in de desktop-app).",
          "Afbeeldingen in e-mails worden nu getoond op de desktop: inline-afbeeldingen (logo's, handtekeningen) worden direct in het bericht ingebed.",
          "Mail opent sneller: de conversatie-weergave boven een bericht werd veel te zwaar opgehaald (~1s, met een volledige mappenlijst-scan + volledige body per thread-lid). Nu een lichte header-scan — een fractie van de tijd.",
          "Wisselen naar e-mail voelt sneller: de mappenlijst wordt kort gecached, zodat 'ie niet bij elke tab-wissel opnieuw volledig wordt opgehaald.",
          "NextCloud Talk opent sneller: een gesprek opent nu direct (de vaste 250ms-vertraging bij aanklikken is weg), de gebruikers-id wordt gecached (scheelt een extra netwerk-call per open), en afbeeldingsvoorbeelden worden parallel én compacter (300px) opgehaald.",
          "Grote e-mailbijlagen openen sneller: de bijlage werd intern twee keer gedownload; nu nog maar één keer.",
          "E-mailhandtekening zelf instellen: bij Instellingen → Email accounts kun je nu per account een HTML-handtekening opgeven (met inline base64-afbeeldingen die meegestuurd worden). Die wordt in je uitgaande mail gebruikt en overschrijft de handtekening uit ERPNext.",
          "Verzonden- en Verwijderde-items-map kies je nu ook bij Instellingen → Email accounts (voorheen alleen via rechtermuisklik op een map in Webmail).",
          "Alle e-mailinstellingen staan nu per account: bij Instellingen → Email accounts klap je een account open voor zijn eigen handtekening, offline-cache-venster en Verzonden-/Verwijderde-map.",
          "Projectmappen-NAS: een 'Bladeren'-knop achter de master- en doelmap om de map met een mapdialoog te kiezen (desktop).",
          "Projectmap openen: zowel de map-knop in de projectenlijst als 'Open in Verkenner' in het projectdetail openen nu dezelfde projectmap rechtstreeks in Windows Verkenner (voorheen werd het pad alleen naar het klembord gekopieerd).",
        ],
      },
      {
        title: "Webmail",
        items: [
          "Sorteer in projectmap (bulk): selecteer meerdere mails en laat de app per mail een bestaande projectmap voorstellen — inbox-mail naar een INBOX-submap, verzonden mail naar een Sent-submap. Bestaat er nog geen map voor het herkende project, dan kun je 'm direct laten aanmaken en de mail erin verplaatsen. (Nieuw in deze versie; nog niet uitgebreid live getest.)",
        ],
      },
    ],
  },
  {
    version: "0.28.9",
    date: "2026-07-01",
    url: "",
    sections: [
      {
        title: "Desktop-app",
        items: [
          "E-mailaccount toevoegen werkt weer: het wachtwoord werd door een fout leeg opgeslagen, waardoor elke account faalde met 'Authentication failed'. Voeg je account opnieuw toe met dezelfde instellingen als in de webversie.",
          "Na het toevoegen kun je met 'Test verbinding' meteen controleren of de account werkt.",
        ],
      },
    ],
  },
  {
    version: "0.28.8",
    date: "2026-06-30",
    url: "",
    sections: [
      {
        title: "Desktop-app",
        items: [
          "Niet meer elke keer inloggen: zet 'Onthoud op dit apparaat' aan bij het ontgrendelen, dan opent de app voortaan vanzelf — geen wachtwoord meer typen.",
          "Projectmappen op de NAS aanmaken: met de knop 'Maak NAS-mappen aan' op een project wordt je standaard mappenstructuur gekopieerd en hernoemd. Stel de master-map, doel-locatie en mapnaam in bij Instellingen → Project-instellingen. Met 'Open in Verkenner' spring je direct naar de projectmap.",
          "NextCloud Talk: gesprekken die je in NextCloud hebt vastgezet staan nu bovenaan (zoals in de webversie).",
          "Je automatisch uit ERPNext geladen e-mailaccount is nu zichtbaar in Instellingen → Email accounts.",
        ],
      },
    ],
  },
  {
    version: "0.28.7",
    date: "2026-06-30",
    url: "",
    sections: [
      {
        title: "Desktop-app",
        items: [
          "NextCloud Talk in de desktop-app: de datum in de gesprekkenlijst klopt nu (geen 'Invalid Date' meer), en afbeeldingen in gesprekken worden weer getoond.",
        ],
      },
    ],
  },
  {
    version: "0.28.6",
    date: "2026-06-29",
    url: "",
    sections: [
      {
        title: "Desktop-app",
        items: [
          "NextCloud Talk in de desktop-app is gelijkgetrokken met de webversie: datum/tijd klopt weer, afbeeldingen tonen een voorbeeld, je eigen berichten staan rechts, en reacties/replies/bewerkt-verwijderd worden correct weergegeven.",
        ],
      },
    ],
  },
  {
    version: "0.28.5",
    date: "2026-06-29",
    url: "",
    sections: [
      {
        title: "Desktop-app",
        items: [
          "E-mailaccounts beheren werkt nu in de desktop-app (toevoegen, bewerken, verwijderen) — voorheen gaf opslaan een fout.",
          "De factuur-verzendinstellingen (sjabloon, standaard CC/BCC) worden nu ook naar de desktop-app gesynchroniseerd.",
        ],
      },
    ],
  },
  {
    version: "0.28.4",
    date: "2026-06-29",
    url: "",
    sections: [
      {
        title: "Desktop-app",
        items: [
          "De werkgever-instellingen (medewerker-, project- en activiteit-instellingen) worden nu correct in de desktop-app getoond — ze werden eerder stil genegeerd.",
          "NextCloud Talk werkt nu in de desktop-app: gesprekken laden, openen en versturen. (Reacties, bewerken/verwijderen en uploads volgen later.)",
        ],
      },
    ],
  },
  {
    version: "0.28.3",
    date: "2026-06-29",
    url: "",
    sections: [
      {
        title: "Desktop-app",
        items: [
          "E-mail werkt nu in de desktop-app: de IMAP/SMTP-instellingen worden automatisch uit ERPNext opgehaald en lokaal in de kluis bewaard — geen handmatige instellingen meer nodig.",
          "De laatste 30 dagen e-mail worden nu ook op de desktop vooraf lokaal opgeslagen, zodat berichten direct en offline te openen zijn (net als in de webversie).",
        ],
      },
      {
        title: "Berichten",
        items: [
          "NextCloud Talk werkt nu ook in een als app geïnstalleerde Y-app (bijv. via Edge), waar voorheen 'Missende credentials' verscheen ondanks juiste instellingen.",
        ],
      },
    ],
  },
  {
    version: "0.28.2",
    date: "2026-06-28",
    url: "",
    sections: [
      {
        title: "Desktop-app",
        items: [
          "Werkgevers zien weer alle modules in de desktop-app (administratieve modules ontbraken doordat de rollen niet werden opgehaald).",
          "Medewerker- en projectinstellingen worden nu van de server geladen en lokaal bewaard, zodat de desktop-app ze toont én offline blijft werken.",
        ],
      },
    ],
  },
  {
    version: "0.28.1",
    date: "2026-06-27",
    url: "",
    sections: [
      {
        title: "Desktop-app",
        items: [
          "Instellingen werken weer in de desktop-app: de tabbladen sprongen terug naar het beginscherm, nu openen ze normaal (en werknemers zien alleen hun eigen instellingen).",
          "Je krijgt voortaan een melding in de app zodra er een nieuwe versie beschikbaar is, met een knop naar de downloadpagina (waar je ook een oudere versie kunt ophalen).",
        ],
      },
    ],
  },
  {
    version: "0.28.0",
    date: "2026-06-27",
    url: "",
    sections: [
      {
        title: "Mail — bijlagen",
        items: [
          "Bijlagen versturen werkt weer met grotere bestanden: de fout 'Maximum call stack size exceeded' bij bestanden groter dan ~60 KB is opgelost.",
          "In een losgekoppeld mailvenster (apart tabblad) kun je bijlagen weer openen en downloaden — eerder gaf dat een rechten-/foutmelding.",
        ],
      },
      {
        title: "Mail — mappen",
        items: [
          "Je kunt nu in de e-mailinstellingen zelf kiezen welke map 'Verzonden' en welke 'Verwijderd' is. Handig bij dubbele mappen (bv. 'Verzonden items' naast 'Sent Items') na een overstap van mailserver. De keuze synct over je apparaten.",
        ],
      },
      {
        title: "NAS — bijlagen opslaan",
        items: [
          "Medewerkers kunnen nu zelf hun NAS-map kiezen, rechtstreeks in het 'Opslaan op NAS'-venster. Voorheen kon dat alleen de werkgever in de instellingen.",
        ],
      },
      {
        title: "Agenda — uitnodigingen",
        items: [
          "Maak je een afspraak met deelnemers, dan ontvangen zij nu een échte agenda-uitnodiging (met accepteren/weigeren) die in hun agenda verschijnt — in plaats van een gewoon mailtje.",
          "Pas je de afspraak later aan, dan wordt de uitnodiging bijgewerkt in de agenda van de deelnemers.",
          "Het uitnodigen-veld heeft nu dezelfde contactsuggesties als bij e-mail.",
        ],
      },
      {
        title: "Desktop-app",
        items: [
          "De desktop-/Android-build is gerepareerd (faalde sinds eind mei), zodat er weer installers gebouwd kunnen worden.",
        ],
      },
    ],
  },
  {
    version: "0.26.0",
    date: "2026-06-18",
    url: "",
    sections: [
      {
        title: "Mail — sneller, offline en stabieler",
        items: [
          "De volledige inhoud van je mail van de laatste 30 dagen wordt lokaal opgeslagen — recente mails (ook in submappen) openen daardoor direct en zelfs offline. Instelbaar per apparaat in de e-mailinstellingen, met een indicator van de opslaggrootte.",
          "Mail laadt weer stabiel: een reeks verbindings- en performance-fixes dempt verzoek-stormen, vangt de IMAP-snelheidslimiet van de mailserver netjes op (backoff) en voorkomt een verbindings-piek bij het opnieuw verbinden (na slaapstand/netwerkwissel). Eerder kon de mailbox daardoor 'vastlopen'.",
          "PDF-bijlagen openen fullscreen in een nieuw tabblad (volledige viewer met zoom/roteren/print). Bijlagen worden bij openen lokaal bewaard, dus de tweede keer openen is instant en werkt offline.",
        ],
      },
      {
        title: "Mail — verzenden en Verzonden-map",
        items: [
          "Verzonden mail belandt nu in je Verzonden-map. Heeft je server meerdere 'Verzonden'-achtige mappen, dan kun je via rechtermuis op een map 'Als Verzonden-map instellen' de juiste kiezen. Lukt het opslaan niet, dan krijg je nu een melding in plaats van stilte.",
          "Versturen werkt weer, ook als je mailhost directe verzending vanaf de server blokkeert: Y-app valt dan automatisch terug op verzenden via ERPNext.",
          "Eigen IMAP-accounts (los van ERPNext/Office 365) worden ondersteund; je e-mailaccounts staan in de beveiligde Y-app-kluis.",
        ],
      },
      {
        title: "Mail — meerdere accounts in één scherm",
        items: [
          "Je kunt nu meerdere mailaccounts (en gedeelde postvakken) naast elkaar gebruiken: lezen, versturen en in een los venster openen — elk met zijn eigen account.",
          "Eén accountbalk met sleepbare tabs (Chrome-stijl); de volgorde bepaalt welk account standaard opent.",
          "Accounts beheer je voortaan in Instellingen → Email accounts (veilig opgeslagen in de Y-app-kluis). De losse e-mailinstelling in de 'Algemeen'-tab is daarmee vervallen.",
        ],
      },
      {
        title: "Mail — opstellen en conversaties",
        items: [
          "Nieuw: een 'Project'-knop naast het onderwerp. Kies een project en het projectnummer + de naam komen vooraan in het onderwerp te staan.",
          "Conversatie-overzicht boven de mail: één chronologische lijst met tijd, richting (in/uit) en de tegenpartij.",
          "Mappen-beheer: verwijderen en favoriet maken via rechtermuis, en mails slepen naar favoriete of gezochte mappen.",
        ],
      },
      {
        title: "Agenda — je eigen agenda's (CalDAV)",
        items: [
          "Voeg geauthenticeerde CalDAV-agenda's toe (bijvoorbeeld je privé-agenda op de mailserver), niet langer alleen publieke iCal-feeds.",
          "Nieuwe afspraken kun je nu in een gekozen agenda aanmaken: kies in de aanmaak-modal het doel (ERPNext of je CalDAV-agenda). Je keuze wordt onthouden als standaard.",
        ],
      },
      {
        title: "Berichten en overige fixes",
        items: [
          "Berichten: dezelfde afbeelding meerdere keren sturen geeft geen foutmelding meer (krijgt automatisch '(2)' in de naam).",
          "Km boeken: duidelijke foutmelding bij problemen in plaats van een vage 403.",
          "Taken: afgeronde projecten selecteerbaar, facturatietype kiesbaar, en velden uit het taaksjabloon worden overgenomen.",
          "Print Format: de urenstaat toont de taaknaam in plaats van de interne taak-code.",
        ],
      },
    ],
  },
  {
    version: "0.25.0",
    date: "2026-05-28",
    url: "",
    sections: [
      {
        title: "Webmail — alles direct binnen op iedere folder",
        items: [
          "Bij eerste open van Webmail worden alle ~70 folders op de achtergrond gecached (5 parallel, ~30 s). Bij elke daaropvolgende klik op een folder verschijnen de mails direct — geen lege wacht-overgang meer, ook niet bij folders die je nog niet eerder opende.",
          "Cache leeft nu in IndexedDB i.p.v. localStorage met LRU-50 limit, dus geen mail-flicker meer bij vakanties of langere periodes zonder browser-restart.",
          "Conversation-threading bovenaan de mail-body (was: helemaal onderaan, vaak buiten beeld bij langere mails). Zone A toont alleen vervolgacties / latere replies; Zone B alle thread-mails klikbaar in chronologische volgorde, huidige gehighlight.",
          "Folder-search bovenaan de mappenlijst — typen toont een platte gefilterde lijst i.p.v. ingeklapte tree.",
          "Favorieten + verborgen folders zijn nu cross-device synchroon (was per browser).",
        ],
      },
      {
        title: "Webmail — bijlages naar NAS",
        items: [
          "NAS-knop verplaatst van toolbar naar attachment-rij (naast 'Alles opslaan' en 'NextCloud') zodat het altijd zichtbaar is bij de bijlages.",
          "Project-picker kiest nu ook Completed/Cancelled projecten (was alleen Open/Working).",
          "Folder-token-match pre-selecteert het project — als je in een `[IN] 3001 …` folder bent, springt de project-keuze daar al op.",
          "Volgnummer wordt live opgehoogd tijdens de preview (003 i.p.v. statische 001).",
          "Forward met >45 MB bijlages geeft nu een duidelijke waarschuwing vóór verzenden — voorheen kreeg je een silent 413-fout.",
          "NAS-template-instellingen (correspondentie-submap + naam-template) zijn nu cross-device synchroon. Per-company folder-handles blijven per device (verschillende werkstations gebruiken eigen drive-letters).",
        ],
      },
      {
        title: "Messenger — bewerken & verwijderen + 👍-fix",
        items: [
          "Eigen berichten kun je nu bewerken en verwijderen via een 3-punten menu naast 👍 en reply (hover-strip). Bewerkte berichten krijgen '(bewerkt)' naast de tijd; verwijderde tonen 'Bericht verwijderd' (grijs cursief) op de oorspronkelijke plek zodat replies-naar-verwijderd-bericht blijven werken.",
          "👍-regressie opgelost: 👍 vanaf de NextCloud Talk desktop app verscheen in Y-app als nieuw bericht in de chat i.p.v. als reactie. Server filtert nu emoji-only quoted replies + 'X verwijderde een bericht' system-noise weg.",
          "Eigen berichten worden weer correct herkend: NC Talk's actorId (`jan.devries`) wordt nu live ge-resolved tegen je user (`jan@voorbeeld.nl`) zodat alle eigen messages weer een 3-dot menu krijgen.",
        ],
      },
      {
        title: "Nieuwe factuur — volledige modal-vernieuwing",
        items: [
          "Project nu inline te kiezen (was 'geen optie zichtbaar'). Standaard gefilterd op de klant van de factuur, met 'Toon alle' toggle en amber waarschuwing als je een project van een andere klant kiest.",
          "Factuurregel-layout omgedraaid: de tekst die op de factuur verschijnt staat prominent bovenaan (groot, met zichtbare border, duidelijk bewerkbaar); de interne artikel-code staat klein-grijs eronder met ↻ wissel-knop om een ander artikel te koppelen.",
          "Tarief en bedrag werken weer: artikelen zonder standard_rate halen nu hun prijs uit het Item Price record (Standard Selling) zodat er niet meer €0,00 staat bij artikelen die wel degelijk een prijs hebben.",
          "Subtotaal en totaal updaten live per toets — niet meer wachten tot na aanmaken om te zien wat de factuur wordt.",
          "Creditnota-toggle bovenin de modal (Factuur / Creditnota). Bij Creditnota wordt het is_return-vlag correct meegestuurd én de PDF-titel wisselt automatisch naar 'CREDIT-FACTUUR' met aangepaste intro en betaal-noot.",
          "BTW-template (default: Netherlands VAT 21%) en Payment Terms Template (default: 21 dagen) automatisch ingevuld op basis van bedrijf. Vervaldatum heet nu 'Betaaldatum' en wordt berekend door ERPNext uit posting_date + termijn.",
          "Bedrijf, contact, project en betaaldatum zijn nu ook bewerkbaar op bestaande draft-facturen. Bij wisselen van bedrijf krijg je een waarschuwing dat het factuurnummer verandert (andere naming-series).",
          "Eén 'Opslaan'-knop voor alle wijzigingen op een draft, in plaats van per-veld auto-save + per-rij save-buttons. Akkoord/Inboeken-knoppen verbergen tot je klaar bent met bewerken en hebt opgeslagen.",
          "PDF-voorbeeld onder de factuur, met live refresh na elke save. Logo's en briefpapier renderen nu correct (zelfde mechanisme als bij e-mail-verzenden — voorheen waren ze in de modal-preview gebroken).",
          "Foutmelding bij opslaan veel leesbaarder: één regel met de echte ERPNext-validatiefout boven aan de modal i.p.v. een Python stack-trace die de hele form verbergt. Volledige stack achter 'Toon details' toggle.",
        ],
      },
      {
        title: "Print Format slimmer — credit-conditionals",
        items: [
          "Het Print Format met de slimme urenstaat herkent nu credit-nota's automatisch. Titel wisselt naar CREDIT-FACTUUR, intro-zin naar 'Bijgaand sturen we u een credit-nota...', en de betaal-instructie naar 'We zullen dit bedrag overmaken op uw rekening ofwel verrekenen met een openstaande post.' — dezelfde bewoording als de bestaande creditnota-template.",
        ],
      },
      {
        title: "Andere fixes",
        items: [
          "Server `hasAttachments` negeert nu inline-handtekening-images — paperclip-icoontje verdwijnt bij sig-only mails (vereist deploy om effectief te worden).",
          "Race-guard bij snel folder-switchen: een laat-aankomend fetch-result kan de UI niet meer overschrijven nadat je al naar een andere folder bent.",
          "NextCloud URL in Settings krijgt automatisch `https://` als je hem zonder protocol invoert (anders timeout server-side).",
          "Cache-invalidatie bij move/delete wist nu alle 3 lagen (in-memory + localStorage + IndexedDB) — verwijderde mail kan niet meer 'terugkomen' bij refresh.",
          "Bulk-move dropdown heeft nu een zoek-input + click-outside werkt weer.",
          "Todo 'Urgent'-optie verwijderd — ERPNext ToDo accepteert alleen High/Medium/Low.",
        ],
      },
      {
        title: "Bekend issue",
        items: [
          "Bewerken & opslaan van een BESTAANDE credit-nota draft faalt met een ERPNext-validatiefout (`Invoice Total Incl VAT must be >= 0.0`). Aanmaken van credit-nota's werkt wél. Oplossing vereist een patch aan de server-zijde; buiten Y-app scope.",
        ],
      },
    ],
  },
  {
    version: "0.24.0",
    date: "2026-05-23",
    url: "",
    sections: [
      {
        title: "Toegevoegd — Bijlages opslaan op NAS",
        items: [
          "Nieuwe knop 'NAS' in de Webmail toolbar (naast Forward). Eén klik → kies project → alle bijlages staan in de juiste projectfolder op de NAS. Geen drag-and-drop meer.",
          "Auto-volgnummer per mail: in /01 Correspondentie/ komt een nieuwe submap zoals '042 23-05-2026 Constructie tekening'. Volgnummer wordt opgehoogd op basis van bestaande mappen.",
          "Subject wordt slim opgeschoond (RE:/FW:/FWD:/[EXT] worden weggehaald) en gesanitized voor Windows-bestandsnamen.",
          "Vereist Chrome of Edge (File System Access API). Op Firefox/Safari is de knop disabled met uitleg.",
        ],
      },
      {
        title: "Instellingen — per device, per company",
        items: [
          "Settings → Project instellingen → 'NAS opslag': voor elk bedrijf eenmalig de base-folder kiezen (bv. C:/Bedrijf/50_projecten/). Configuratie blijft lokaal — verschillende werkstations kunnen andere drive-letters / share-paden gebruiken.",
          "Correspondentie-submap (default '01 Correspondentie') en de naam-template voor de submap per mail zijn aanpasbaar. Placeholders: {nr}, {nr:03d}, {dd-mm-yyyy}, {yyyy-mm-dd}, {subject}, {from}.",
          "Naam-conflict op bestand-niveau: krijgt automatisch suffix ' (1)', ' (2)'. Bestaande bestanden worden nooit overschreven.",
        ],
      },
    ],
  },
  {
    version: "0.23.0",
    date: "2026-05-22",
    url: "",
    sections: [
      {
        title: "Verbeterd — Webmail laadt veel sneller",
        items: [
          "Eerste keer Webmail openen (na server-restart / 's morgens): mappenlijst van 22 s naar ~2 s, berichten van 12 s naar ~5 s. Door warmup uit te stellen totdat jouw eerste klik klaar is en de cred-resolve te delen tussen parallelle requests.",
          "Tab-switch tussen mappen voelt instant: alle mappen die je opent worden in localStorage gecached (LRU 50). Bij browser-refresh staat de map direct op het scherm zonder lege overgang.",
          "Talk-gesprekken openen ook instant uit localStorage (LRU 30). De scroll-naar-onderen positie klopt direct in plaats van halverwege te eindigen.",
          "Sidebar 'Email'-badge en INBOX-folder-badge gebruiken nu hetzelfde getal — geen 7 vs 4 discrepantie meer.",
        ],
      },
      {
        title: "Opgelost — Gelezen mails blijven gelezen",
        items: [
          "Mails die je leest blijven gelezen na tab-switch (Verzonden → INBOX), na page-navigatie (Dashboard → Email) en na F5. Voorheen flipten ze terug op blauw/vetgedrukt zodra je weg navigeerde.",
          "Persistent tracker (60 s window) overbrugt de IMAP \\Seen-STORE-race: server-vlag wint zodra die doorgepropageerd is, lokale optimistic-update wint tot dat moment.",
          "Externe mark-as-unread (Outlook desktop) en nieuwe arrivals worden niet meer onderdrukt door stale localStorage — server is bron-van-waarheid na 60 s.",
        ],
      },
      {
        title: "Opgelost — Mail-acties met feedback",
        items: [
          "Permanent verwijderen vanuit Verwijderde items vraagt nu om bevestiging (Outlook-stijl). Verwijderen vanuit INBOX of submappen blijft soft-delete naar Verwijderde items zonder popup.",
          "Bij delete/move-fail krijg je een toast 'Verwijderen mislukt' / 'Verplaatsen mislukt' in plaats van silent verlies.",
          "Nieuwe Talk-conversatie aanmaken laat een error zien bij failure ipv. silent fail.",
        ],
      },
      {
        title: "Opgelost — Uren-boeken op afgesloten projecten",
        items: [
          "Project 'Completed' of 'Hold' kun je nu wel selecteren in de uren-boeken-widget (was alleen Open). Open projecten blijven bovenaan; afgesloten staan onderaan met (afgesloten) / (on hold) label in grijs.",
        ],
      },
      {
        title: "Verbeterd — Messenger zoeken",
        items: [
          "Typen in het 'Nieuw gesprek'-zoekveld is nu soepel. Voorheen was er een halve seconde lag per toetsaanslag door re-filtering van de hele medewerkerslijst.",
        ],
      },
      {
        title: "Onder de motorkap",
        items: [
          "Identieke parallelle GET-API-calls worden nu intern samengevoegd (deduplicatie) — bv. /api/yapp/me, /api/auth/me en /api/instances/.../mail-accounts werden vroeger 2× gedaan en zijn nu 1×.",
          "IMAP-verbinding sluit pas na 30 min stil (was 10 min) zodat heen-weer tussen pagina's geen herverbinding kost. Tot 24 uur worden de in-memory caches bewaard.",
          "WS push-event triggert nu ook een refresh van de mail-lijst zelf (niet alleen de badge) — nieuwe mails verschijnen direct in INBOX zonder F5.",
        ],
      },
    ],
  },
  {
    version: "0.22.0",
    date: "2026-05-20",
    url: "",
    sections: [
      {
        title: "Toegevoegd — Mail-push werkt nu vanaf elke pagina",
        items: [
          "Real-time IMAP-push start automatisch zodra je Y-app opent — je hoeft niet meer eerst op Webmail te klikken om de pushes te activeren. Werkt vanuit Dashboard, Projecten, Timesheets en elke andere pagina.",
          "Server detecteert je e-mailadres uit de Y-app session zodat push ook werkt voor verse logins waar de Webmail-config nog niet één keer is geopend.",
        ],
      },
      {
        title: "Verbeterd — Webmail voelt instant aan",
        items: [
          "Server pre-laadt automatisch de envelopes (afzender, onderwerp, datum) van INBOX en alle INBOX-submappen bij iedere page-load. Bij het openen van Webmail zit alles klaar in cache — folder-switches gaan van 4 seconden naar onder 200 ms.",
          "Cache-TTL voor folder-listings naar 5 minuten verhoogd. INBOX wordt door IMAP IDLE proactief vers gehouden; submappen accepteren 5 minuten staleness in ruil voor instant openen.",
          "Bodies van mails worden niet meer eager pre-fetched — voorkomt IMAP-lock-contention waardoor Webmail-acties soms 30+ seconden hingen. Een mail openen kost de eerste keer ~400 ms, daarna is hij voor altijd lokaal gecached.",
        ],
      },
      {
        title: "Verbeterd — Messenger sidebar-badge",
        items: [
          "Badge voor onread Talk-berichten in de sidebar update binnen 60 seconden, ook voor conversaties die je niet open hebt staan. Voorheen was dat tot 5 minuten in push-modus.",
        ],
      },
    ],
  },
  {
    version: "0.21.0",
    date: "2026-05-20",
    url: "",
    sections: [
      {
        title: "Toegevoegd — Real-time push voor mail en berichten",
        items: [
          "Mail komt nu binnen via IMAP IDLE: zodra de mailserver een nieuwe mail aankondigt verschijnt die binnen ~2 seconden in je inbox, zonder polling. Werkt op de achtergrond zelfs als je op Webmail/Messenger niet kijkt.",
          "NextCloud Talk-conversaties krijgen long-poll-push wanneer je ze open hebt — server houdt een verbinding open met NC en pushed nieuwe berichten direct door.",
          "Eén WebSocket-kanaal (/ws/events) bundelt alle push-events naar de browser. Idle bandwidth = 0 bytes; alleen bij echte events worden bytes verstuurd.",
          "Sidebar mail-badge en messenger-badge updaten automatisch zonder reload.",
        ],
      },
      {
        title: "Toegevoegd — Sidebar dubbelklik = nieuw tabblad",
        items: [
          "Dubbelklik op een sidebar-item (E-mail, Berichten, Projecten, …) opent die module in een nieuw browser-tabblad zonder de Y-app shell. Ideaal voor multi-monitor workflow.",
          "Dubbelklik op een individuele e-mail of conversatie doet hetzelfde — alleen die ene mail / dat ene gesprek in een focused popout.",
        ],
      },
      {
        title: "Verbeterd — Mail",
        items: [
          "Gelezen mails springen niet meer terug naar ongelezen na navigatie of reload (race-fix tussen optimistische UI-update en IMAP \\Seen-propagatie).",
          "Sidebar mail-badge telt alleen INBOX-tree — Sent, Drafts, Trash, Junk en Archive worden uitgesloten.",
          "Mobiele \"Folder visibility\" toont folders nu hiërarchisch ingesprongen i.p.v. platte lijst.",
          "Office 365 / Exchange IMAP-timeout verhoogd van 10s naar 30s + duidelijkere foutmelding bij firewall- of basic-auth-issues.",
          "Logo's in factuur-preview en signature laden weer correct (auth-whitelist herstel + rewriter ondersteunt nu absolute ERPNext URLs en CSS url() patronen).",
          "Gedeelde mailbox (info@, administratie@) ondersteund via primary-OAuth-token + delegate-user fallback.",
        ],
      },
      {
        title: "Verbeterd — Messenger",
        items: [
          "Klik op een quoted-reply-citaat scrollt naar het originele bericht met korte amber-highlight.",
          "Afbeelding klikken opent fullscreen lightbox met download-knop i.p.v. nieuw tabblad.",
          "Duim-emoji-reactie verschijnt als badge onder het oorspronkelijke bericht in plaats van als losse boodschap (server-side filter op messageType=reaction).",
        ],
      },
      {
        title: "Verbeterd — Facturen",
        items: [
          "\"Inboeken & Versturen\" geeft nu een toast onderaan en houdt de Resultaat-modal up-to-date: verzonden rijen krijgen een groene \"Verzonden ✓\" badge.",
        ],
      },
      {
        title: "Performance",
        items: [
          "Bijlage openen veel sneller via dedicated LRU-cache (100 MB / 10 min TTL) — eerder werd elke download het hele bericht opnieuw geparset.",
          "Server-side performance-logging optioneel via Y_APP_PERF_LOG=1 env var; analyse-script scripts/perf-summary.mjs geeft p50/p95/p99 per endpoint.",
          "Mail- en messenger-pollers downscalen automatisch wanneer push-events actief zijn — gewone polling is alleen nog een sanity-fallback.",
        ],
      },
    ],
  },
  {
    version: "0.20.0",
    date: "2026-05-18",
    url: "",
    sections: [
      {
        title: "Verbeterd — Factuur versturen modal",
        items: [
          "Plaatjes uit ERPNext (logo, briefpapier, signature) laden nu via een server-proxy in plaats van rechtstreeks tegen ERPNext — werkt ook voor private files en deploys waar ERPNext niet publiek bereikbaar is",
          "Duidelijk visueel onderscheid in de modal: teal banner \"E-mail\" (wat de ontvanger in zijn mailbox ziet) vs amber banner \"Bijlage (PDF)\" (het bestand dat wordt meegestuurd)",
          "Grijs vlak rondom de PDF-preview die mee-schaalt met de zoom — direct zichtbaar dat het om een aparte bijlage gaat",
          "ERPNext's eigen Print / Get-PDF knoppen in de embedded preview verborgen — die hoorden alleen in ERPNext zelf",
        ],
      },
      {
        title: "Verbeterd — Factuur versturen (overige iteraties)",
        items: [
          "Print-format dropdown onthoudt keuze; urenbasis-only is default. \"Open in ERPNext\" gaat via volledige HTML-print (logo + briefpapier kloppen)",
          "Per-account signature: bij meerdere outgoing accounts wordt de juiste `email_signature` van de gekozen afzender opgehaald",
          "Rich-text description editor op de Sales Invoice Item; uitklapbare timesheet-rijen tonen exact welke uren op de PDF komen; inline edit van item + klant",
          "From-resolutie kijkt naar Email Account whitelisting + default-outgoing + user-account links voor multi-account instances",
          "Zoom-controls + fit-to-width op de PDF-iframe; \"Bekijken & Versturen\" op draft-rijen in te-factureren-tab",
        ],
      },
      {
        title: "Toegevoegd — Facturatie-prep dashboard",
        items: [
          "Dashboard-widgets tonen facturatie-prep status in één blik: te boeken uren, drafts wachtend op submit, klanten zonder activiteit",
          "Te-factureren-tab: project- en taak-panelen openen inline (in-page deeplink), geen volledig nieuwe pagina",
          "Goedkeuren-style overzicht doorgevoerd — consistent uitklap/inklap patroon",
        ],
      },
      {
        title: "Toegevoegd — Onkosten km-goedkeuren",
        items: [
          "Nieuwe tab km-goedkeuren op /expenses markeert ritten waar geclaimde km afwijken van verwachte (route + factor)",
          "Anomalie-highlighting óók in de bestaande Overzicht-tab — waarschuwingen reizen mee met de data, niet met de tab",
          "?tab= URL-routing op /expenses voor deeplinks vanaf dashboard-cards naar de juiste tab",
        ],
      },
      {
        title: "Verbeterd — Messenger + Webmail",
        items: [
          "Caption + plaatje landen nu in één Talk-message-bubble (NC Talk 19+ `talkMetaData.caption`). Voorheen: aparte bubbles voor tekst en plaatje",
          "Messenger + Webmail: long-poll voor snellere updates, grouping, mobile mailbox-dropdown voor smalle viewports",
          "Webmail: shared mailbox tabs zichtbaar in vault-modus (waren per ongeluk verborgen); primaire credentials uit vault als fallback wanneer session-cache leeg is",
        ],
      },
      {
        title: "Opgelost — Employee-weergave",
        items: [
          "Zijbalk-modules correct gefilterd voor employees op instances met module-restricties",
          "Tasks: company-filter goed toegepast zodat employees alleen taken van hun eigen bedrijf zien",
          "Project create-mode: checklist (geladen uit klant→template-mapping) is direct bewerkbaar (was read-only tot eerste save)",
        ],
      },
    ],
  },
  {
    version: "0.19.0",
    date: "2026-05-17",
    url: "",
    sections: [
      {
        title: "Toegevoegd — Facturen versturen via ERPNext",
        items: [
          "Verstuur-knop op submitted Sales Invoices in tabblad \"Alle\" — opent een preview-modal met PDF-voorbeeld links en e-mailformulier rechts",
          "Op DRAFT-facturen: \"Inboeken & Verstuur\" — submit en verzending in één klik via ERPNext's eigen Communication-mechanisme",
          "In Te-factureren-tab: knop \"Bekijken & Versturen\" naast elke zojuist aangemaakte factuur in de resultaat-lijst",
          "Bulk versturen: checkbox-selectie + drawer die sequentieel elke factuur z'n eigen mail stuurt (geen samengevoegd bericht)",
          "Preview gebruikt het geselecteerde Print Format en briefpapier — exact wat de klant gaat ontvangen",
          "ERPNext Email Template wordt server-side gerenderd met de invoice als Jinja-context — placeholders ({{ doc.customer_name }}, etc.) worden ingevuld",
          "User Signature uit ERPNext wordt als read-only voorbeeld onder body getoond — wordt door ERPNext automatisch aangehangen, geen dubbele signatures",
          "Preflight check: zonder geconfigureerd outgoing Email Account toont de modal een blokkerende foutmelding met link naar ERPNext-setup",
        ],
      },
      {
        title: "Toegevoegd — Settings: Factuur versturen",
        items: [
          "Nieuwe sectie in Settings → Project instellingen (employer-only): kies default Email Template en default Print Format voor Sales Invoices",
          "Inhoud (tekst, briefpapier, handtekening, From-address) blijft in ERPNext beheerd — Y-app slaat alleen de twee defaults op, geen drift",
          "Defaults worden gerespecteerd door de Verstuur-modal én door de bulk-drawer",
        ],
      },
    ],
  },
  {
    version: "0.18.0",
    date: "2026-05-15",
    url: "",
    sections: [
      {
        title: "Opgelost — Tenant-isolatie (Chinese walls)",
        items: [
          "Filters (bedrijf/medewerker/activity type) lekken niet meer tussen instance-tabs — alles per-instance opgeslagen (pref_${id}_*)",
          "Messenger toont niet meer berichten van een andere instance: per-instance NextCloud Talk creds zowel client- als server-side",
          "Server resolveNcTalkCreds/resolveNextcloudCreds: per-request credentials gaan voor env-var fallback (was omgekeerd)",
          "Convo-cache nu per-instance (Map keyed by instanceId) i.p.v. één gedeelde — geen cache-poisoning bij tab-wissel",
          "Eenmalige migratie wist legacy globale erpnext_default_* keys uit localStorage bij startup",
        ],
      },
      {
        title: "Opgelost — Timesheets",
        items: [
          "Billable-vinkje toont nu de werkelijke ERPNext waarde (was: altijd uit) — leest is_billable in alle 3 loaders",
          "Goedkeuren werkt weer (Frappe v15+ frappe.client.submit signature: stuurt nu het volledige doc als JSON i.p.v. {doctype,name})",
          "ERPNext-foutmeldingen worden volledig getoond i.p.v. \"ERPNext API error: 500\" (parsed uit _server_messages/exc)",
        ],
      },
      {
        title: "Toegevoegd — Financieel dashboard",
        items: [
          "Tabblad Klanten: matrix klant × jaar met aantal projecten per klant (instelbaar jaarbereik + zoekveld)",
          "Tabblad Omzet/klant: matrix klant × periode met omzet excl. BTW. Granulariteit per week (ISO 8601) / maand / kwartaal / jaar + datum van/t-m",
          "Beide tabs: sticky linker kolom, totaal-rij/kolom, gesorteerd op totaal",
        ],
      },
      {
        title: "Toegevoegd — Omzet pagina",
        items: [
          "Periode-selector: Volledig jaar / Year-to-date / Laatste 3-6-12 maanden / Aangepast (datum van/t-m)",
          "Horizontale gemiddelde-omzet referentielijn (oranje gestippeld) — zie in één blik welke maanden boven/onder jaargemiddelde scoren",
          "Chart-bars en cumulatief-lijnen schalen mee met variabel aantal maanden in de periode",
        ],
      },
      {
        title: "Toegevoegd — Settings & NextCloud Talk",
        items: [
          "\"Test verbinding\" knop bij NextCloud Talk credentials in Settings — twee-staps diagnose (bereikbaarheid + Talk auth)",
          "Specifieke foutmeldingen: \"Hostnaam niet gevonden\", \"Authenticatie mislukt\", \"Talk app niet geïnstalleerd\", etc.",
          "Bij succes: aantal gesprekken + ongelezen direct zichtbaar",
        ],
      },
      {
        title: "Verbeterd — Per-instance Frappe versie detectie",
        items: [
          "Server detecteert Frappe versie (v15/v16) bij toevoegen instance — hard fail als niet vast te stellen",
          "Version override mogelijk in Settings (per instance) met \"Opnieuw detecteren\" knop",
          "Versie-aware count endpoint (/api/i/:id/count) abstraheert v15 frappe.client.get_count vs v16 REST aggregate",
        ],
      },
    ],
  },
  {
    version: "0.17.0",
    date: "2026-05-14",
    url: "",
    sections: [
      {
        title: "Verbeterd — Berichten",
        items: [
          "Tekst meesturen mét bijgevoegde screenshot werkt nu (bijschrift bij afbeelding)",
          "Reply op een specifiek bericht (NC Talk threading) — knop op elk bericht, citaat-balk boven het invoerveld",
          "Bijlage-knop accepteert nu álle bestandstypen (PDF, DOCX, ZIP — niet alleen afbeeldingen)",
          "Notificaties: korte ding-sound bij inkomend bericht, browser-notificatie als tab niet actief is, (N) Y-app in tab-titel",
          "Scrollpositie blijft op zijn plek bij \"Laad oudere berichten\" (niet meer terug naar laatste bericht)",
        ],
      },
      {
        title: "Verbeterd — Mail",
        items: [
          "Doorsturen behoudt nu de originele bijlages (blauwe \"forwarded\" chips, individueel verwijderbaar)",
          "Reply / Doorsturen citeren nu in HTML met behoud van opmaak (vet/cursief/links/kleuren) i.p.v. plain text met <br>",
          "↻ Handtekening opnieuw laden-knop in compose-toolbar (clear cache + refetch van ERPNext)",
          "Standalone mail-view (mail in nieuw tabblad): volledige knoppenset — Toevoegen aan project, CRM-zoeken, Vervolgactie (Taak/Offerte/Project/Inkoopfactuur), Verwijderen, Alles downloaden",
          "Reply/Doorsturen in standalone view opent compose IN dezelfde tab (geen sprong terug naar volledige Y-app shell)",
        ],
      },
      {
        title: "Verbeterd — Taken",
        items: [
          "\"Mijn taken\" widget op dashboard: limiet verhoogd van 100 naar 500 items",
          "Tasks-pagina: gebruikt nu fetchAll met paginering — alle taken zichtbaar, ook bij grote instances",
        ],
      },
    ],
  },
  {
    version: "0.16.0",
    date: "2026-04-28",
    url: "",
    sections: [
      {
        title: "Verbeterd — Todo",
        items: [
          "Werkgever krijgt standaardfilter; medewerker-scoping nu server-side",
          "Inline veld-bewerking direct vanuit het taakdetail",
          "Sortering op datum (oplopend), prioriteit als fallback bij ontbrekende datum",
        ],
      },
      {
        title: "Verbeterd — Webmail",
        items: [
          "Drijvend mailvenster (compose als pop-out)",
          "Verzonden-map fixes",
          "Lange e-mailteksten worden nu correct afgebroken",
          "Leesvenster-kop herstructureerd",
          "SMTP OAuth2 token refresh hersteld",
          "Vastlopende sleep/resize cursor opgelost",
        ],
      },
    ],
  },
  {
    version: "0.15.0",
    date: "2026-04-21",
    url: "",
    sections: [
      {
        title: "Onderhoud — afhankelijkheden",
        items: [
          "Frontend: i18next 26, react-i18next 17, tailwindcss 4.2.3, vite 8, typescript 6, eslint 10",
          "Desktop (JS): aligned met frontend (i18next, react-i18next, vite, plugin-react, react-router-dom, tailwind)",
          "Desktop (Rust): reqwest 0.13, rusqlite 0.39, async-imap 0.11, mail-parser 0.11",
          "reqwest 0.13: rustls-no-provider + ring CryptoProvider als process default",
          "TypeScript 6: ignoreDeprecations voor baseUrl path-alias compatibiliteit",
        ],
      },
      {
        title: "Verbeterd",
        items: [
          "Extensies: fetchPrivateFile RPC, sidebar-deduplicatie + ongelezen-badges",
          "Messenger: NextCloud Talk bestand/afbeelding bijlagen worden nu getoond",
          "Frontend: tijdzone-veilige datumverwerking voor verlof/uren",
          "Webmail: ontvanger-autocomplete in opstellen",
          "Tasks/Todo: robuuster wanneer ERPNext-config velden mist",
          "Todo: race condition bij allocated_to refetch opgelost",
        ],
      },
    ],
  },
  {
    version: "0.14.0",
    date: "2026-04-20",
    url: "",
    sections: [
      {
        title: "Toegevoegd — runtime extensies",
        items: [
          "Extensies draaien nu in sandboxed iframes vanuit derde partijen (bijv. GitHub Pages)",
          "postMessage RPC bridge — alle ERPNext-aanroepen via Y-app, credentials blijven binnen",
          "Curated catalogus dient als allowlist (releases gaan via Y-app)",
          "Settings → Extensions: catalogus-kaarten met één-klik installeren / verwijderen",
          "Geavanceerd-paneel voor handmatige extensie-URL (power users)",
          "Eerste catalogus-entry: kg-planning",
        ],
      },
      {
        title: "Verwijderd",
        items: [
          "Compile-time extensie-infrastructuur (registry, types, enabled, voorbeeld-planner, kg-planning in-tree)",
          "Bijhorende vertaalsleutels in en/nl/de",
        ],
      },
    ],
  },
  {
    version: "0.13.0",
    date: "2026-04-18",
    url: "",
    sections: [
      {
        title: "Toegevoegd",
        items: [
          "Webmail: gedeelde mailbox tabs",
          "Extensie kg-planning: volledige port met Financieel/Projecten/HR dashboards",
        ],
      },
      {
        title: "Opgelost",
        items: [
          "Sidebar: localStorage sync bij auto-expand, geen stale collapsed-state meer",
          "CostInsight: ongebruikte declaraties opgeruimd",
        ],
      },
      {
        title: "Beveiliging",
        items: [
          "Cargo update — drie Dependabot meldingen gesloten",
        ],
      },
    ],
  },
  {
    version: "0.12.0",
    date: "2026-04-16",
    url: "",
    sections: [
      {
        title: "Mobiel-responsive sweep",
        items: [
          "Webmail: bottom action bar voor leesweergave op mobiel",
          "Webmail: terug naar lijst na verwijderen/verplaatsen op mobiel",
          "Webmail: compose-sluiten en safe-area-inset-top",
          "Webmail: layout flex-col (folder-dropdown + lijst stapelen verticaal)",
          "Messenger: single-pane layout op mobiel",
          "Projects: mobiel-responsive layout",
          "Contacts: terug-knop fix, betere touch-targets",
          "Overige overlays: safe-area-inset-top voor Android-statusbalk",
          "Dropdowns/modals/grids: max-width constraints",
        ],
      },
      {
        title: "Onderhoud",
        items: [
          "Dependencies bijgewerkt (patch/minor)",
          "upload-artifact v7, setup-android v4 (Node 24)",
        ],
      },
    ],
  },
  {
    version: "0.11.6",
    date: "2026-04-14",
    url: "",
    sections: [
      {
        title: "Webmail",
        items: [
          "Handmatig ingevoerde IMAP host/poort/user/wachtwoord wordt nu daadwerkelijk gebruikt (was dode data)",
          "Server prefereert query-creds boven ERPNext Email Account lookup",
          "Auth-fouten geven JSON i.p.v. HTML 500",
        ],
      },
      {
        title: "Browser autofill",
        items: [
          "autoComplete=\"new-password\"/\"off\" op IMAP setup, NextCloud, ERPNext vault dialog — geen Y-app login meer in die velden",
        ],
      },
      {
        title: "CI",
        items: [
          "Deploy + Build & Release nu workflow_dispatch alleen (geen auto-trigger op push of v* tag)",
        ],
      },
    ],
  },
  {
    version: "0.11.5",
    date: "2026-04-14",
    url: "",
    sections: [
      {
        title: "i18n veegslag",
        items: [
          "Hardgecodeerde NL strings vervangen door t() met NL/EN/DE",
          "Settings project-template panel, Expenses (Totaal km, declaraties)",
          "Timesheets row-edit, Projects, Dashboard project-search, QuickKmBooking",
        ],
      },
      {
        title: "Mobiel",
        items: [
          "Settings tab-rij overflow op telefoon opgelost (flex overflow-x-auto, edge-bleed padding)",
        ],
      },
    ],
  },
  {
    version: "0.11.4",
    date: "2026-04-14",
    url: "",
    sections: [
      {
        title: "Toegevoegd",
        items: [
          "Compile-time extensie-systeem (later vervangen in v0.14.0 door iframe-extensies)",
          "Brede i18n sweep",
          "Documentatie split (CLAUDE.md / CHANGELOG.md / STATUS.md)",
        ],
      },
    ],
  },
  {
    version: "0.11.3",
    date: "2026-04-14",
    url: "",
    sections: [
      {
        title: "Mobiel-responsive overhaul",
        items: [
          "Dashboard: padding p-3 sm:p-6, header wrap, kleinere grid-gap",
          "Widgets: alle p-5 → p-3 sm:p-5",
          "UrenBoekenWidget: gestapelde grid op mobiel, dense 7-col vanaf md",
          "Timesheets, Planning, Contacts, Wiki, NextCloudFiles, Outstanding, SalesInvoices: mobiel fixes",
          "25 paginas: root p-6 → p-3 sm:p-6",
        ],
      },
      {
        title: "Dev tooling",
        items: [
          "VITE_API_TARGET env var: lokale frontend kan tegen remote backend werken",
          "Service worker actief uitgeschreven in dev (oplossing voor stale-SW loop op localhost)",
        ],
      },
    ],
  },
  {
    version: "0.11.2",
    date: "2026-04-14",
    url: "",
    sections: [
      {
        title: "Biometrisch",
        items: [
          "Auto-trigger biometrische prompt bij mount (~150 ms)",
          "Eén scherm, nul extra taps voor de gangbare flow",
        ],
      },
      {
        title: "Tekst",
        items: [
          "\"Desktop\"-suffix verwijderd uit titels (zelfde code op Android)",
        ],
      },
    ],
  },
  {
    version: "0.11.1",
    date: "2026-04-14",
    url: "",
    sections: [
      {
        title: "Biometrisch — debug aids",
        items: [
          "30 s timeout race rond authenticate() — geen vastlopen meer op \"Authenticating…\"",
          "Inline foutmelding voor diagnose op echte Android telefoons",
          "User-cancel nu geluidloos",
          "Speculatieve subtitle/manifest aanpassingen teruggedraaid",
        ],
      },
    ],
  },
  {
    version: "0.11.0",
    date: "2026-04-14",
    url: "",
    sections: [
      {
        title: "Toegevoegd",
        items: [
          "Opt-in vingerafdruk-unlock voor Stronghold vault (Android)",
          "Vier nieuwe Rust commando's: write/read/clear/has password",
          "reset_vault + changeVaultPassword wissen biometric.bin",
          "Niet-Android: no-op stub (desktop bouwt ongewijzigd door)",
          "EnableBiometricModal met expliciete caveat-copy na eerste succesvolle unlock",
        ],
      },
      {
        title: "Beveiliging",
        items: [
          "Wachtwoord in ref (niet state) — onzichtbaar voor React DevTools",
          "capabilities/android.json: scope [\"android\"]",
          "Casual physical access protected; rooted device kan vault.hold nog uitlezen (in modal vermeld)",
        ],
      },
    ],
  },
  {
    version: "0.10.0",
    date: "2026-04-14",
    url: "",
    sections: [
      {
        title: "Toegevoegd",
        items: [
          "v0.4.1 samengevoegd vanuit langlopende fix-branch (rebase-only-new-commits, 13 bestanden)",
        ],
      },
      {
        title: "Opgelost",
        items: [
          "Windows Authenticode re-upload: ondertekend bestand vervangt unsigned upload",
          "Android stable keystore (uit secret) — gebruikers kunnen nu in-place updaten",
          "Leave.tsx: Engelse Leave() naam behouden",
          "ProjectSettingsPanel: instanceId type number → string",
          "Ongebruikte ProjectTemplateRecord verwijderd",
        ],
      },
    ],
  },
  {
    version: "0.9.0",
    date: "2026-04-14",
    url: "",
    sections: [
      {
        title: "Opgelost",
        items: [
          "modules.ts: legacy NL page-IDs vertaald naar EN (brieven→letters, grootboeken→ledgers, banktransacties→bank-transactions, omzet→revenue, openstaand→outstanding, kosteninzicht→cost-insight, rendabiliteit→profitability, liquiditeitsplanning→liquidity-planning, boekingsprogramma→booking-program)",
          "APP_VERSION leest uit package.json via Vite define (was hardcoded en dreef weg per release)",
        ],
      },
    ],
  },
  {
    version: "0.8.0",
    date: "2026-04-14",
    url: "",
    sections: [
      {
        title: "Vault UX",
        items: [
          "Forgot-password / reset-vault flow op unlock-scherm (typ \"RESET\")",
          "Vriendelijke Stronghold foutmeldingen (Wrong password / vault mismatch i.p.v. ruwe age-blob)",
          "Lock-vault uit account-dropdown werkt nu echt",
          "Account-dropdown: \"Vault: Local — geen Y-app account\" in localVaultMode",
          "Cred-cache refresh na add/delete instance",
        ],
      },
      {
        title: "ERPNext test-connection",
        items: [
          "normalize_base_url trimt trailing slashes",
          "Stabiele error codes (network_unreachable, tls_error, timeout, invalid_credentials, server_error, no_session)",
          "TestResult als camelCase (lost ook latente data.fullName-bug op)",
        ],
      },
      {
        title: "Auto-lock + change-password",
        items: [
          "useAutoLock hook (visibilitychange + activity tracking, default 5 min)",
          "Change-password orchestratie met automatische rollback",
          "Drie nieuwe Rust commando's: backup_vault, restore_vault_backup, delete_vault_backup",
          "ChangeVaultPasswordModal in account-dropdown",
        ],
      },
      {
        title: "Android",
        items: [
          "Vault backup uit (android:allowBackup=false) — geen D2D-restore zonder salt",
          "Stable keystore voor in-place updates",
        ],
      },
    ],
  },
  {
    version: "0.7.1",
    date: "2026-04-13",
    url: "",
    sections: [
      {
        title: "Opgelost",
        items: [
          "Desktop safe-area: body padding + h-full layout",
        ],
      },
    ],
  },
  {
    version: "0.7.0",
    date: "2026-04-13",
    url: "",
    sections: [
      {
        title: "Desktop — sidecar verwijderd",
        items: [
          "reqwest ERPNext proxy met session cache in Rust",
          "Tauri invoke vervangt HTTP fetch interceptor",
          "Geen sidecar meer, geen credential sync",
          "desktop-server package verwijderd — vervangen door Rust commando's",
          "Client-side stats aggregatie (vervangt server-side /api/stats/uren)",
        ],
      },
      {
        title: "Toegevoegd",
        items: [
          "Messenger commando's (NextCloud Talk + Telegram) in Rust",
          "Safe area insets voor Android/iOS status bar + gesture bar",
        ],
      },
    ],
  },
  {
    version: "0.4.1",
    date: "2026-04-13",
    url: "",
    sections: [
      {
        title: "Toegevoegd",
        items: [
          "Multi-select email (Shift/Ctrl klik, bulk acties)",
          "Email-map op basis van project ([IN] / [OUT] prefix)",
          "Subfolder-zoekfunctie in email",
          "Compacte widget layout (2 rijen)",
          "Boekingsrijen in Timesheets-overzicht (sorteerbaar, maand-koppen)",
          "Rich-text taakomschrijving + sidebar-collapse fix",
          "Settings opruiming voor medewerker-weergave",
          "Kanban tab op Planning-pagina",
          "Todo defaults (medewerker-filter, datum, assigned_to)",
          "Activity type per medewerker (werkgever-instelling)",
          "24 h tijdsinvoer (text input)",
          "Inline edit project/taak in TimesheetDetailsTable",
          "Project-aanmaken in sidebar (klant-dropdown, PM = ingelogde, taken-template, adres met Nominatim/Leaflet)",
          "Settings tab \"Project instellingen\" — klant ↔ taken-template mapping",
        ],
      },
      {
        title: "Opgelost (B02–B11)",
        items: [
          "Sidebar module-zichtbaarheid (B02), Messenger \"Alle\" tab (B03)",
          "Sessie-cache stale-while-revalidate (B04), Talk file/image support (B05)",
          "IMAP serialisatie + retry (B06), Email collapse-state per folder (B07)",
          "Smart dropdown-positionering (B08), Shift hours consolidatie (B09)",
          "Missing-shift warnings (B10), Contracturen uit Shift Type docs (B11)",
        ],
      },
    ],
  },
  {
    version: "0.4.0",
    date: "2026-04-13",
    url: "",
    sections: [
      {
        title: "Verbeterd — Uren widget",
        items: [
          "Taaknaam direct zichtbaar na boeken",
          "Afronding op 2 decimalen, 200 ms delay verwijderd",
          "Activity type verborgen voor medewerkers (werkgever stelt in)",
        ],
      },
      {
        title: "Vakantieplanning",
        items: [
          "2-staps modal: formulier → samenvatting met blokken",
          "Shift-plan-aware: alleen werkdagen kosten verlof",
          "Split aanvragen voor parttime-roosters → meerdere ERPNext-applicaties",
          "Kalender met kleuring (grijs = niet-werkdag, teal = feestdag, oranje = bestaand verlof)",
          "Hover-tooltips per dag, halve dag met datum-keuze",
          "Leave types gefilterd op employee allocations",
          "Openstaande aanvragen zichtbaar in saldo-kaart, \"Vandaag\"-knop",
        ],
      },
      {
        title: "Messenger / Dashboard",
        items: [
          "Messenger: batch loading 20 (was 100), polling merge i.p.v. replace",
          "NextCloud URL auto-prepend https://",
          "Dashboard: missing-hours via time_logs i.p.v. timesheet start_date",
        ],
      },
      {
        title: "i18n",
        items: [
          "40+ nieuwe vertaalsleutels (NL + EN) voor verlofmodal en project detail",
        ],
      },
    ],
  },
  {
    version: "0.3.3",
    date: "2026-03-23",
    url: "",
    sections: [
      {
        title: "Toegevoegd",
        items: [
          "Uitgebreide README — overzicht van 40+ modules, integraties en tech stack",
          "Office 365 Calendar + Teams (OAuth2 Graph API, vereist Azure admin consent)",
          "Multi-platform release: Electron Windows installer + portable, Tauri builds",
        ],
      },
      {
        title: "Verbeterd",
        items: [
          "OAuth2 token refresh: betere foutmeldingen bij ontbrekende Azure consent",
          "dev:all en dev:mini scripts voor parallelle server + frontend dev",
        ],
      },
    ],
  },
  {
    version: "0.3.2",
    date: "2026-03-21",
    url: "",
    sections: [
      {
        title: "Toegevoegd",
        items: [
          "Moderne, dunne en afgeronde scrollbars in Electron (WebKit + Firefox)",
          "Verbeterd Y-mini inlogscherm (animaties + glasmorfisme)",
        ],
      },
      {
        title: "Opgelost",
        items: [
          "Y-mini credentials isolatie: module-init verplaatst naar startServer()",
          "isMiniMode crash in save-session endpoint",
          "Expliciete OAuth2 scopes voor Teams (Chat.Read) en Calendar (Calendars.Read)",
        ],
      },
      {
        title: "Verbeterd",
        items: [
          "Y-mini portable output naar release/ i.p.v. release-mini/",
        ],
      },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-03-21",
    url: "",
    sections: [
      {
        title: "Toegevoegd",
        items: [
          "Y-mini Android voorbereiding (Tauri Mobile)",
          "Session-based authenticatie (naast API tokens)",
          "Y-mini volledig gescheiden config, vault en credentials van Y-app",
          "MiniLogin scherm voor werknemers, \"Mijn taken\"-filter als default",
          "GitHub Actions CI/CD voor Electron + Tauri + Android",
          "Tauri v2 desktop builds voor Windows, macOS en Linux",
        ],
      },
      {
        title: "Beveiliging",
        items: [
          "Hardgecodeerde credentials uit broncode verwijderd",
          "Generieke theming — geen bedrijfsspecifieke kleuren of namen meer",
        ],
      },
      {
        title: "Verbeterd",
        items: [
          "Facturabel veld (is_billable) bij urenregistratie",
          "Email breedte dynamisch berekend i.p.v. hardcoded offset",
          "Instance management zonder hardcoded fallbacks",
        ],
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-03-18",
    url: "",
    sections: [
      {
        title: "Toegevoegd",
        items: [
          "Vergadernotities, Leads, Liquiditeitsplanning, Brieven modules",
          "Rich text email editor met opmaak, afbeeldingen en handtekening uit ERPNext",
          "Vervolgacties vanuit email: Taak, Offerte, Project, Inkoopfactuur aanmaken",
          "Project koppeling bij emails met slimme matching",
          "CRM zoeken vanuit email — contacten zoeken in ERPNext",
          "Contact status bij emails — toevoegen als contact niet bestaat",
          "ERPNext status indicator bij elke email (Communication check)",
          "Bijlage preview panel (PDF, afbeeldingen) naast email",
          "Email gelezen/ongelezen met badges en markeer-actie",
          "Module zoekfilter in navigatiebalk",
          "Sidebar badges voor Email en Berichten",
          "Optionele modules via Instellingen",
          "Versiebeheer en release notes (deze pagina)",
        ],
      },
      {
        title: "Verbeterd",
        items: [
          "Facturabel (billable) fix voor urenregistratie",
          "Vakantieplanning: DST-correctie, contracturen, weeknummers",
          "Cache progressive fallback voor ERPNext compatibiliteit",
          "Email handtekening uit ERPNext (Email Account, User, Employee)",
          "NextCloud: bestanden en mappen als bijlage of deellink",
        ],
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2025-01-01",
    url: "",
    sections: [
      {
        title: "Eerste release",
        items: [
          "Dashboard, Projecten, Taken, Planning",
          "Boekhouding en Financieel overzicht",
          "HR & Personeel, Webmail, Agenda, Bestanden",
          "ERPNext multi-instance met encrypted vault",
        ],
      },
    ],
  },
];

export default function ReleaseNotes() {
  const { t } = useTranslation();

  // Y-next draait zonder eigen server en zonder eigen GitHub-repo met
  // releases. Deze pagina deed voorheen onvoorwaardelijk (niet gegate) een
  // cross-origin fetch naar api.github.com/repos/OpenAEC-Foundation/Y-app —
  // dat is de release-historie van het Y-app-webproduct, niet van Y-next, en
  // het stuurt een third-party request vanaf een ERPNext-pagina die niemand
  // hoeft te maken. Y-next toont daarom uitsluitend de lokale
  // `LOCAL_RELEASES` — geen netwerkaanroep, geen fallback-mechanisme nodig.
  const releases = LOCAL_RELEASES;

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center gap-3 mb-8">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-y-teal to-y-teal-dark flex items-center justify-center shadow-lg shadow-y-teal/20">
          <span className="text-xl font-black text-white tracking-tighter">Y</span>
        </div>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-slate-800">{APP_NAME} Release Notes</h1>
          <p className="text-sm text-slate-500">{t("settings.version")}: v{APP_VERSION}</p>
        </div>
      </div>

      <div className="space-y-6">
        {releases.map((release) => {
          const isCurrent = release.version === APP_VERSION;
          return (
            <div key={release.version}
              className={`bg-white rounded-xl shadow-sm border overflow-hidden ${isCurrent ? "border-y-teal/30 ring-1 ring-y-teal/10" : "border-slate-200"}`}>
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Tag size={14} className="text-slate-400" />
                  <h2 className="text-lg font-semibold text-slate-700">
                    v{release.version}
                  </h2>
                  {isCurrent && (
                    <span className="text-[10px] font-medium text-white bg-y-teal px-2 py-0.5 rounded-full">
                      {t("release_notes.current_version")}
                    </span>
                  )}
                  {"prerelease" in release && !!(release as Record<string, unknown>).prerelease && (
                    <span className="text-[10px] font-medium text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                      {t("release_notes.prerelease")}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-slate-400">{release.date}</span>
                  {release.url && (
                    <a href={release.url} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-1 text-xs text-blue-500 hover:text-blue-700">
                      <ExternalLink size={11} /> GitHub
                    </a>
                  )}
                </div>
              </div>
              <div className="px-6 py-4 space-y-4">
                {release.sections.length > 0 ? (
                  release.sections.map((section) => (
                    <div key={section.title}>
                      <h3 className="text-sm font-semibold text-y-teal mb-2">{section.title}</h3>
                      <ul className="space-y-1.5">
                        {section.items.map((item, i) => (
                          <li key={i} className="flex items-start gap-2 text-sm text-slate-600">
                            <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-slate-300 flex-shrink-0" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-400 italic">{"name" in release ? (release as any).name : t("release_notes.no_details")}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

app_name = "y_next"
app_title = "Y-next"
app_publisher = "OpenAEC Foundation"
app_description = "Web interface for ERPNext"
app_email = "info@openaec.org"
app_license = "mit"

# Het scherm werkt op het model van XYZ (`openaec_bouw`): daar staan sinds de samenvoeging de doctypes die Y-next
# vroeger zelf meebracht (berichten, onkosten, kilometers, vergaderverslagen, flexplekken, instellingen).
required_apps = ["erpnext", "openaec_bouw"]

# Velden, rechten en stamgegevens. Ook na elke migratie, zodat een definitie
# voor een later geïnstalleerde app alsnog wordt toegepast.
after_install = "y_next.setup.install.after_install"
after_migrate = "y_next.setup.install.after_migrate"

# De frontend roept de serverfuncties aan onder een korte naam
# (/api/method/mijn_postbussen). Frappe past deze tabel toe vóórdat het naar
# Server Scripts kijkt, dus de app-code gaat voor op een script met dezelfde
# naam.
override_whitelisted_methods = {
	"mijn_postbussen": "y_next.api.postbussen.mijn_postbussen",
	"mail_bijwerken": "y_next.api.mail.mail_bijwerken",
	"mail_ophalen": "y_next.api.mail.mail_ophalen",
	"agenda_collegas": "y_next.api.agenda.agenda_collegas",
	"berichten_collegas": "y_next.api.berichten.berichten_collegas",
	"berichten_foto": "y_next.api.berichten.berichten_foto",
	"berichten_verwijderen": "y_next.api.berichten.berichten_verwijderen",
	# Berichten via Raven, als de omgeving dat koos (Instelling `berichten-platform`).
	"raven_berichten": "y_next.api.raven.raven_berichten",
	"raven_stuur": "y_next.api.raven.raven_stuur",
	"raven_stuur_afbeelding": "y_next.api.raven.raven_stuur_afbeelding",
	"raven_like": "y_next.api.raven.raven_like",
	"raven_gelezen": "y_next.api.raven.raven_gelezen",
	"raven_verwijderen": "y_next.api.raven.raven_verwijderen",
	"raven_ongelezen": "y_next.api.raven.raven_ongelezen",
	"raven_groep": "y_next.api.raven.raven_groep",
	"berichten_platform_kiezen": "y_next.api.raven.berichten_platform_kiezen",
	"y_next_mogelijkheden": "y_next.api.mogelijkheden.y_next_mogelijkheden",
	# HRMS: meldt zelf of de site kilometers via reisaanvragen boekt.
	"km_rit_boeken": "y_next.api.hr.km_rit_boeken",
	"ondertekening_gegevens": "y_next.api.ondertekening.ondertekening_gegevens",
	# Mailserver: doen hun werk zodra Agenda Koppeling is ingevuld.
	"agenda_ophalen": "y_next.api.mailserver.agenda.agenda_ophalen",
	"agenda_schrijven": "y_next.api.mailserver.agenda.agenda_schrijven",
	"mail_afwezigheid": "y_next.api.mailserver.afwezigheid.mail_afwezigheid",
	"mail_uitnodiging": "y_next.api.mailserver.post.mail_uitnodiging",
	"mail_verwijderen": "y_next.api.mailserver.post.mail_verwijderen",
	# Zonder inlog bereikbaar; werkt alleen met de code van een Agenda Deellink.
	"agenda_ical": "y_next.api.mailserver.ical.agenda_ical",
}

# Berichten: de afzender maakt ook de kopie voor de ontvanger aan (zie berichten_log.py).
override_doctype_class = {
	"Notification Log": "y_next.berichten_log.YNextNotificationLog",
}

# Concepten en geplande mails (Communication) zijn alleen voor de maker. Zie rechten.py. Het berichtenarchief
# (Chatbericht) bewaakt het model zelf.
permission_query_conditions = {"Communication": "y_next.rechten.concepten_query"}
has_permission = {"Communication": "y_next.rechten.concepten_has_permission"}

# Postbussen van een gebruiker worden ook per mail afgedwongen (User Permissions).
doc_events = {
	"User": {
		"on_update": "y_next.api.postbussen.postbusrechten_bijwerken",
	},
	# Concepten en geplande mails komen in geen tijdlijn; zie rechten.py.
	"Communication": {
		"validate": "y_next.rechten.concept_buiten_tijdlijn",
	},
}

add_to_apps_screen = [
	{
		"name": "y_next",
		"logo": "/assets/y_next/app/y-logo.svg",
		"title": "Y-next",
		"route": "/y-next",
	}
]

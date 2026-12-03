"""Y-next heeft sinds de samenvoeging geen eigen doctypes meer: ze staan in het model van XYZ (`openaec_bouw`).

Migreren zonder XYZ zou de doctypes van Y wees maken: Frappe haalt ze dan uit de lijst en het scherm vindt zijn
gegevens niet meer. Deze patch stopt de migratie in dat geval, vóór er iets verandert. Met XYZ erbij zet de patch
`openaec_bouw.patches.y_naar_het_model` de doctypes om, met hun gegevens.
"""

import frappe

OUDE_NAMEN = ("Y Next Setting", "Y Onkosten", "Y Km Registratie", "Y Meeting Note", "Y Bericht", "Y Werkplek")


def execute():
	if "openaec_bouw" in frappe.get_installed_apps():
		return
	if any(frappe.db.exists("DocType", naam) for naam in OUDE_NAMEN):
		frappe.throw("Installeer eerst XYZ (openaec_bouw): de gegevens van Y-next verhuizen daarheen")

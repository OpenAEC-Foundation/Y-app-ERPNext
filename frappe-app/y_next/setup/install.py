"""Wat de app op een site inricht naast de eigen doctypes.

Twee soorten definities, elk in een JSON-bestand in deze map:

- `permissions.json`     rechten op bestaande doctypes die Y-next nodig heeft
                         maar die Frappe standaard niet geeft;
- `master_records.json`  stamgegevens die Y-next verwacht.

Daarnaast zet `sync_postbusrechten` de User Permissions per toegewezen postbus
neer (zie `y_next.api.postbussen.postbusrechten_bijwerken`).

De velden die het scherm op standaarddoctypes nodig heeft, staan niet hier
maar in de laag van XYZ (`openaec_bouw.scherm_y.VELDEN`, met het voorvoegsel
`xyz_`); XYZ zet ze bij elke migratie.

Het provisioneringsscript van de publicatieroute leest dezelfde bestanden, en
de velden uit `data/laag.json` van XYZ. Zo is er één plek waar staat wat een
site nodig heeft.

Alles hier is idempotent en draait bij de installatie en na elke migratie.
Een definitie voor een doctype of rol die op de site niet bestaat, wordt
overgeslagen: dat is een optionele koppeling (bijvoorbeeld HRMS) die niet is
geïnstalleerd. Wordt die app later toegevoegd, dan pakt de eerstvolgende
migratie de definitie alsnog op.
"""

import json
import os

import frappe
from frappe.permissions import add_permission, update_permission_property


def load(naam: str):
	"""Leest een definitiebestand uit deze map."""
	with open(os.path.join(os.path.dirname(__file__), naam), encoding="utf-8") as bestand:
		return json.load(bestand)


def after_install():
	sync_all()


def after_migrate():
	sync_all()


def sync_all():
	sync_permissions()
	sync_master_records()
	sync_postbusrechten()
	sync_concepten()


def sync_permissions(regels: list | None = None):
	regels = load("permissions.json") if regels is None else regels
	for regel in regels:
		doctype, rol, permlevel = regel["doctype"], regel["role"], regel["permlevel"]
		if not frappe.db.exists("DocType", doctype) or not frappe.db.exists("Role", rol):
			continue
		# add_permission maakt de rij aan met alleen leesrecht en doet niets
		# als hij er al is; de gevraagde vlag wordt daarna gezet.
		add_permission(doctype, rol, permlevel)
		update_permission_property(doctype, rol, permlevel, regel["ptype"], regel["value"])


def sync_master_records(records: list | None = None):
	"""Maakt ontbrekende stamrecords aan. Een bestaand record blijft onaangeroerd,
	zodat een waarde die de beheerder heeft aangepast een migratie overleeft."""
	records = load("master_records.json") if records is None else records
	for record in records:
		doctype = record["doctype"]
		if not frappe.db.exists("DocType", doctype) or frappe.db.exists(doctype, record["name"]):
			continue
		frappe.get_doc({"doctype": doctype, **record["payload"]}).insert(ignore_permissions=True)


def sync_postbusrechten():
	"""User Permissions per toegewezen postbus, ook voor wie al vóór de app een postbus had."""
	from y_next.api.postbussen import alle_postbusrechten_bijwerken

	alle_postbusrechten_bijwerken()


def sync_concepten():
	"""Concepten en geplande mails uit elke tijdlijn halen (zie `y_next.rechten`)."""
	from y_next.rechten import concepten_uit_de_tijdlijn

	concepten_uit_de_tijdlijn()

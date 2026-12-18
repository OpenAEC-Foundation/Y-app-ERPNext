"""Berichten via Raven (`y_next.api.raven`): de keuze per omgeving, en versturen, lezen, liken, gelezen,
verwijderen en groepen langs Raven, in de vorm van het scherm.

Draait alleen op een site met Raven; anders worden de tests overgeslagen.
"""

import unittest

import frappe
from frappe.tests import IntegrationTestCase

from y_next.api import raven
from y_next.tests.hulp import maak_medewerker, roep

ANNA = "anna.raven@voorbeeld.test"
BOB = "bob.raven@voorbeeld.test"
CEES = "cees.raven@voorbeeld.test"


def _raven_gebruiker(email: str) -> None:
	from raven.api.raven_users import add_users_to_raven

	# Een Raven User kan al bestaan maar uit staan (dan heeft de gebruiker de rol niet): ook dan toevoegen.
	if not frappe.db.get_value("Raven User", {"user": email}, "enabled") or "Raven User" not in frappe.get_roles(email):
		vorige = frappe.session.user
		frappe.set_user("Administrator")
		try:
			add_users_to_raven([email])
		finally:
			frappe.set_user(vorige)


class TestRaven(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		if not raven.raven_aanwezig():
			raise unittest.SkipTest("Raven staat niet op deze site")

	def setUp(self):
		frappe.set_user("Administrator")
		for email, naam in ((ANNA, "Anna"), (BOB, "Bob"), (CEES, "Cees")):
			maak_medewerker(email, naam, ("Employee", "System Manager") if email == ANNA else ("Employee",))
			_raven_gebruiker(email)
		# Een werkruimte waar iedereen lid van is: daar komen de groepen.
		ruimte = frappe.db.get_value("Raven Workspace", {"workspace_name": "Proefruimte Y"}) or frappe.get_doc(
			{"doctype": "Raven Workspace", "workspace_name": "Proefruimte Y", "type": "Private"}
		).insert(ignore_permissions=True).name
		for email in (ANNA, BOB, CEES):
			if not frappe.db.exists("Raven Workspace Member", {"workspace": ruimte, "user": email}):
				frappe.get_doc({"doctype": "Raven Workspace Member", "workspace": ruimte, "user": email}).insert(ignore_permissions=True)
		roep("berichten_platform_kiezen", platform="raven")

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_keuze_per_omgeving(self):
		self.assertEqual(raven.platform(), "raven")
		roep("berichten_platform_kiezen", platform="y")
		self.assertEqual(raven.platform(), "y")
		self.assertRaises(frappe.ValidationError, roep, "berichten_platform_kiezen", platform="iets")
		from y_next.api.mogelijkheden import mogelijkheden

		self.assertEqual((mogelijkheden()["berichten_platform"], mogelijkheden()["raven"]), ("y", True))
		# Op het eigen platform weigeren de functies van Raven.
		frappe.set_user(ANNA)
		self.assertRaises(frappe.ValidationError, roep, "raven_berichten")
		# Alleen een System Manager kiest.
		frappe.set_user(BOB)
		self.assertRaises(frappe.PermissionError, roep, "berichten_platform_kiezen", platform="raven")

	def test_sturen_lezen_en_gelezen(self):
		frappe.set_user(ANNA)
		naam = roep("raven_stuur", aan=BOB, tekst="Hoi Bob\nTweede regel <b>niet vet</b>")["name"]
		self.assertEqual(frappe.db.get_value("Raven Message", naam, "owner"), ANNA)
		mijn = {b["name"]: b for b in roep("raven_berichten")}
		self.assertEqual(
			(mijn[naam]["counterpart"], mijn[naam]["direction"], mijn[naam]["read"], mijn[naam]["sleutel"]), (BOB, "out", True, naam)
		)
		self.assertIn("Tweede regel", mijn[naam]["body"])
		self.assertIn("<b>niet vet</b>", mijn[naam]["body"])  # de tekst blijft tekst

		frappe.set_user(BOB)
		bij_bob = {b["name"]: b for b in roep("raven_berichten")}
		self.assertEqual((bij_bob[naam]["counterpart"], bij_bob[naam]["direction"], bij_bob[naam]["read"]), (ANNA, "in", False))
		self.assertIn(naam, [r["name"] for r in roep("raven_ongelezen")])
		roep("raven_gelezen", namen=[naam])
		self.assertTrue({b["name"]: b for b in roep("raven_berichten")}[naam]["read"])
		self.assertNotIn(naam, [r["name"] for r in roep("raven_ongelezen")])

		# Cees zit niet in dit gesprek.
		frappe.set_user(CEES)
		self.assertNotIn(naam, [b["name"] for b in roep("raven_berichten")])
		self.assertRaises(frappe.ValidationError, roep, "raven_stuur", aan=BOB, tekst="")

	def test_like_aan_en_uit(self):
		frappe.set_user(ANNA)
		naam = roep("raven_stuur", aan=BOB, tekst="Like dit")["name"]
		frappe.set_user(BOB)
		roep("raven_like", bericht=naam, aan=1)
		roep("raven_like", bericht=naam, aan=1)  # nog eens aan: blijft één like
		likes = [b for b in roep("raven_berichten") if b.get("reactie")]
		self.assertEqual([(b["direction"], b["reactie"]) for b in likes], [("out", {"sleutel": naam, "aan": True})])
		frappe.set_user(ANNA)
		likes = [b for b in roep("raven_berichten") if b.get("reactie")]
		self.assertEqual([(b["counterpart"], b["direction"]) for b in likes], [(BOB, "in")])
		frappe.set_user(BOB)
		roep("raven_like", bericht=naam, aan=0)
		self.assertFalse([b for b in roep("raven_berichten") if b.get("reactie")])

	def test_verwijderen_alleen_eigen(self):
		frappe.set_user(ANNA)
		naam = roep("raven_stuur", aan=BOB, tekst="Weg ermee")["name"]
		frappe.set_user(BOB)
		self.assertRaises(frappe.ValidationError, roep, "raven_verwijderen", namen=[naam])
		frappe.set_user(ANNA)
		self.assertEqual(roep("raven_verwijderen", namen=[naam]), {"verwijderd": 1})
		self.assertFalse(frappe.db.exists("Raven Message", naam))

	def test_groep_wordt_een_kanaal(self):
		frappe.set_user(ANNA)
		groep = {"id": "proefgroep" + frappe.generate_hash(length=6), "naam": "Proef " + frappe.generate_hash(length=4), "leden": [ANNA, BOB]}
		kanaal = roep("raven_groep", groep=groep, gebeurtenis="aangemaakt")["kanaal"]
		self.assertEqual(frappe.db.get_value("Raven Channel", kanaal, "type"), "Private")
		self.assertEqual(set(frappe.get_all("Raven Channel Member", filters={"channel_id": kanaal}, pluck="user_id")), {ANNA, BOB})
		naam = roep("raven_stuur", aan="groep:" + groep["id"], tekst="Aan de groep")["name"]
		frappe.set_user(BOB)
		bericht = {b["name"]: b for b in roep("raven_berichten")}[naam]
		self.assertEqual(bericht["counterpart"], "groep:" + groep["id"])
		# De naam is die van het kanaal; Raven schrijft hem in kleine letters met streepjes.
		self.assertEqual(
			(bericht["groep"]["naam"], set(bericht["groep"]["leden"]), bericht["afzender"]),
			(frappe.db.get_value("Raven Channel", kanaal, "channel_name"), {ANNA, BOB}, ANNA),
		)
		self.assertEqual(bericht["groep"]["naam"].lower().replace("-", " "), groep["naam"].lower())
		# Cees erbij, de naam anders.
		frappe.set_user(ANNA)
		roep("raven_groep", groep={**groep, "naam": groep["naam"] + " nieuw", "leden": [ANNA, BOB, CEES]}, gebeurtenis="gewijzigd")
		self.assertEqual(set(frappe.get_all("Raven Channel Member", filters={"channel_id": kanaal}, pluck="user_id")), {ANNA, BOB, CEES})
		self.assertTrue(frappe.db.get_value("Raven Channel", kanaal, "channel_name").endswith("nieuw"))
		# Bob verlaat de groep en ziet hem daarna niet meer.
		frappe.set_user(BOB)
		roep("raven_groep", groep=groep, gebeurtenis="verlaten")
		self.assertNotIn(naam, [b["name"] for b in roep("raven_berichten")])
		self.assertRaises(frappe.ValidationError, roep, "raven_stuur", aan="groep:" + groep["id"], tekst="Mag niet meer")


import frappe
from frappe.tests import IntegrationTestCase

class TestInrichting(IntegrationTestCase):
	"""Wat de app naast de eigen doctypes op een site inricht."""

	def test_velden_van_het_scherm_staan_in_de_laag_van_xyz(self):
		"""Y zet zelf geen velden meer; ze komen uit XYZ, met het voorvoegsel `xyz_`."""
		from openaec_bouw import scherm_y

		from y_next.setup import install

		self.assertFalse(hasattr(install, "sync_custom_fields"))
		for doctype, velden in scherm_y.VELDEN.items():
			if not frappe.db.exists("DocType", doctype):
				continue
			meta = frappe.get_meta(doctype)
			for veld in velden:
				with self.subTest(veld=f"{doctype}.{veld['fieldname']}"):
					self.assertTrue(veld["fieldname"].startswith("xyz_"))
					self.assertIsNotNone(meta.get_field(veld["fieldname"]))
					self.assertTrue(meta.has_field(veld["insert_after"]))
		self.assertFalse(frappe.db.exists("Custom Field", {"fieldname": ("like", "custom\\_y\\_%")}))

	def test_rechten_op_bestaande_doctypes(self):
		from y_next.setup import install

		toegepast = 0
		for regel in install.load("permissions.json"):
			if not frappe.db.exists("DocType", regel["doctype"]):
				continue
			with self.subTest(regel=regel):
				waarde = frappe.db.get_value(
					"Custom DocPerm",
					{
						"parent": regel["doctype"],
						"role": regel["role"],
						"permlevel": regel["permlevel"],
						"if_owner": 0,
					},
					regel["ptype"],
				)
				self.assertEqual(waarde, regel["value"])
				toegepast += 1
		# Communication en ToDo bestaan altijd; de regels voor HRMS alleen met die app.
		self.assertGreaterEqual(toegepast, 6)

	def test_stamgegevens(self):
		from y_next.setup import install

		for record in install.load("master_records.json"):
			if not frappe.db.exists("DocType", record["doctype"]):
				continue
			with self.subTest(record=record["name"]):
				self.assertTrue(frappe.db.exists(record["doctype"], record["name"]))
		self.assertEqual(frappe.db.get_value("Instelling", "km-tarief", "setting_value"), "0.23")

	def test_aangepast_tarief_overleeft_een_migratie(self):
		from y_next.setup import install

		self.addCleanup(frappe.db.rollback)
		frappe.db.set_value("Instelling", "km-tarief", "setting_value", "0.25")
		install.sync_master_records()
		self.assertEqual(frappe.db.get_value("Instelling", "km-tarief", "setting_value"), "0.25")

	def test_opnieuw_toepassen_verandert_niets(self):
		from y_next.setup import install

		def tel():
			return (
				frappe.db.count("Custom Field"),
				frappe.db.count("Custom DocPerm"),
				frappe.db.count("Onkostensoort"),
				frappe.db.count("Instelling"),
			)

		voor = tel()
		install.sync_all()
		install.sync_all()
		self.assertEqual(tel(), voor)

	def test_onbekend_doctype_of_onbekende_rol_wordt_overgeslagen(self):
		from y_next.setup import install

		install.sync_permissions(
			[
				{"doctype": "Bestaat Niet", "role": "Employee", "permlevel": 0, "ptype": "read", "value": 1},
				{"doctype": "ToDo", "role": "Bestaat Niet", "permlevel": 0, "ptype": "read", "value": 1},
			]
		)
		install.sync_master_records([{"doctype": "Bestaat Niet", "name": "x", "payload": {"name": "x"}}])
		self.assertFalse(frappe.db.exists("Custom Field", {"dt": "Bestaat Niet"}))
		self.assertFalse(frappe.db.exists("Custom DocPerm", {"parent": "ToDo", "role": "Bestaat Niet"}))

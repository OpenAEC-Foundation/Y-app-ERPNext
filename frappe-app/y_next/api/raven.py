"""Berichten via Raven: dezelfde berichten in Y, maar ze lopen door Raven.

Een omgeving kiest het platform van Berichten in `Instelling` `berichten-platform`: leeg of `y` is het eigen
platform (Notification Log, zie `berichten_log.py`), `raven` stuurt alles door Raven. Raven moet dan op de site
staan; anders blijft het eigen platform gelden.

Het scherm van Y blijft hetzelfde. Deze module vertaalt Raven naar de vorm die het scherm al kent
(`ErpMessage` in `lib/messages-erpnext.ts`):

- een gesprek met één collega is een direct-message-kanaal van Raven; `counterpart` is die collega;
- een groep is een kanaal van Raven waar je lid van bent; `counterpart` is `groep:<id>`, met de naam en de leden;
- een like is de reactie 👍 van Raven; voor het scherm wordt elke 👍 een `reactie`-regel;
- gelezen is wat vóór je laatste bezoek aan het kanaal ligt (`Raven Channel Member.last_visit`).

Een groep die in Y wordt gemaakt, wordt een privékanaal in de werkruimte van de omgeving. Het id dat Y aan de
groep gaf, staat in de omschrijving van het kanaal (`Y-groep <id>`), zodat het scherm het gesprek terugvindt.

Raven doet zijn eigen rechten: alles hier gaat als de ingelogde gebruiker via de documenten en functies van Raven,
behalve het lezen van de kanalen en berichten, dat beperkt blijft tot de kanalen waar de gebruiker lid van is.
"""

import json
import re
from html import unescape

import frappe
from frappe import _
from frappe.utils import cint, get_datetime

INSTELLING = "berichten-platform"
PLATFORMS = ("y", "raven")
GROEP_PREFIX = "groep:"
GROEP_KENMERK = "Y-groep "
LIKE = "👍"
MAX_BERICHTEN = 500
AFBEELDINGEN = ("jpg", "jpeg", "png", "gif", "webp")


def raven_aanwezig() -> bool:
	return "raven" in frappe.get_installed_apps()


def platform() -> str:
	"""`raven` als de omgeving dat koos en Raven er is, anders `y`."""
	waarde = (frappe.db.get_value("Instelling", INSTELLING, "setting_value") or "").strip().lower()
	return "raven" if waarde == "raven" and raven_aanwezig() else "y"


def _vereis_raven() -> None:
	if platform() != "raven":
		frappe.throw(_("Berichten lopen op deze omgeving niet via Raven."))
	from raven.utils import get_raven_user

	if not get_raven_user(frappe.session.user):
		frappe.throw(_("Je hebt nog geen toegang tot Raven. Vraag de beheerder je toe te voegen."), frappe.PermissionError)


def _tekst(html: str | None) -> str:
	"""De platte tekst van een bericht van Raven (dat HTML bewaart): regels blijven regels."""
	if not html:
		return ""
	tekst = re.sub(r"<br\s*/?>|</p>\s*<p[^>]*>", "\n", html)
	return unescape(frappe.utils.strip_html(tekst)).strip()


def _html(tekst: str) -> str:
	return "<p>" + "<br>".join(frappe.utils.escape_html(regel) for regel in tekst.split("\n")) + "</p>"


def _tijd(waarde) -> str:
	return str(waarde) if waarde else ""


def _groep_id(kanaal) -> str:
	omschrijving = kanaal.get("channel_description") or ""
	if omschrijving.startswith(GROEP_KENMERK):
		return omschrijving[len(GROEP_KENMERK) :].split()[0]
	return kanaal["name"]


def _mijn_kanalen(ik: str) -> dict:
	"""De kanalen van Raven waar `ik` lid van is: `{kanaal: {soort, tegenpartij, groep, laatst}}`."""
	leden = frappe.get_all("Raven Channel Member", filters={"user_id": ik}, fields=["channel_id", "last_visit"])
	if not leden:
		return {}
	bezoek = {lid.channel_id: lid.last_visit for lid in leden}
	kanalen = frappe.get_all(
		"Raven Channel",
		filters={"name": ("in", list(bezoek)), "is_archived": 0, "is_thread": 0},
		fields=["name", "channel_name", "channel_description", "is_direct_message", "is_self_message", "dm_user_1", "dm_user_2"],
	)
	groepsleden = {}
	groepen = [k.name for k in kanalen if not k.is_direct_message]
	for lid in frappe.get_all("Raven Channel Member", filters={"channel_id": ("in", groepen or [""])}, fields=["channel_id", "user_id"]):
		groepsleden.setdefault(lid.channel_id, []).append(lid.user_id)
	uit = {}
	for k in kanalen:
		if k.is_direct_message:
			if k.is_self_message:
				continue
			ander = k.dm_user_2 if k.dm_user_1 == ik else k.dm_user_1
			uit[k.name] = {"tegenpartij": ander, "groep": None, "laatst": bezoek.get(k.name)}
		else:
			groep = {"id": _groep_id(k), "naam": k.channel_name, "leden": sorted(groepsleden.get(k.name, []))}
			uit[k.name] = {"tegenpartij": GROEP_PREFIX + groep["id"], "groep": groep, "laatst": bezoek.get(k.name)}
	return uit


def _afbeelding(bericht) -> dict | None:
	bestand = bericht.get("file") or ""
	if bericht.get("message_type") not in ("Image", "File") or not bestand.startswith(("/private/files/", "/files/")):
		return None
	if bestand.rsplit(".", 1)[-1].lower() not in AFBEELDINGEN:
		return None
	return {"url": bestand, "name": bestand.rsplit("/", 1)[-1]}


@frappe.whitelist()
def raven_berichten(limiet: int | str = MAX_BERICHTEN) -> list[dict]:
	"""De berichten van de ingelogde gebruiker uit Raven, nieuwste eerst, in de vorm van het scherm."""
	_vereis_raven()
	ik = frappe.session.user
	kanalen = _mijn_kanalen(ik)
	if not kanalen:
		return []
	berichten = frappe.get_all(
		"Raven Message",
		filters={"channel_id": ("in", list(kanalen)), "message_type": ("in", ["Text", "Image", "File"]), "is_bot_message": 0},
		fields=["name", "channel_id", "owner", "text", "content", "message_type", "file", "creation", "message_reactions"],
		order_by="creation desc",
		limit_page_length=min(cint(limiet) or MAX_BERICHTEN, MAX_BERICHTEN),
	)
	uit = []
	for b in berichten:
		kanaal = kanalen[b.channel_id]
		eigen = b.owner == ik
		laatst = kanaal["laatst"]
		bericht = {
			"name": b.name,
			"counterpart": kanaal["tegenpartij"],
			"direction": "out" if eigen else "in",
			"body": _tekst(b.text),
			"createdAt": _tijd(b.creation),
			"read": eigen or bool(laatst and get_datetime(b.creation) <= get_datetime(laatst)),
			"sleutel": b.name,
		}
		afbeelding = _afbeelding(b)
		if afbeelding:
			bericht["image"] = afbeelding
		if kanaal["groep"]:
			bericht["groep"] = kanaal["groep"]
			bericht["afzender"] = b.owner
		uit.append(bericht)
		# Elke 👍 op dit bericht als een like-regel: wie hem gaf, en of dat jij was.
		try:
			reacties = json.loads(b.message_reactions or "{}") or {}
		except ValueError:
			reacties = {}
		for reactie in reacties.values():
			if reactie.get("reaction") != LIKE:
				continue
			for wie in reactie.get("users") or []:
				uit.append(
					{
						"name": f"{b.name}-like-{wie}",
						# Het scherm telt een like per persoon: wie hem gaf, of het gesprek zelf als jij het was.
						"counterpart": kanaal["tegenpartij"] if wie == ik else wie,
						"direction": "out" if wie == ik else "in",
						"body": "",
						"createdAt": _tijd(b.creation),
						"read": True,
						"sleutel": b.name,
						"reactie": {"sleutel": b.name, "aan": True},
					}
				)
	return uit


def _kanaal_met(ander: str) -> str:
	from raven.api.raven_channel import create_direct_message_channel

	return create_direct_message_channel(ander)


def _kanaal_van_groep(groep_id: str) -> str:
	"""Het kanaal van een groep: via het kenmerk in de omschrijving, of het kanaal met die naam."""
	ik = frappe.session.user
	for naam, kanaal in _mijn_kanalen(ik).items():
		if kanaal["groep"] and kanaal["groep"]["id"] == groep_id:
			return naam
	frappe.throw(_("Deze groep bestaat niet (meer) in Raven, of je bent er geen lid van."))


def _doel(aan: str) -> str:
	if not aan:
		frappe.throw(_("Geen ontvanger opgegeven."))
	return _kanaal_van_groep(aan[len(GROEP_PREFIX) :]) if aan.startswith(GROEP_PREFIX) else _kanaal_met(aan)


@frappe.whitelist(methods=["POST"])
def raven_stuur(aan: str, tekst: str | None = None) -> dict:
	"""Een bericht aan een collega (user-id) of een groep (`groep:<id>`). Een afbeelding gaat apart, met
	`raven_stuur_afbeelding`."""
	_vereis_raven()
	tekst = (tekst or "").strip()
	if not tekst:
		frappe.throw(_("Een leeg bericht wordt niet verstuurd."))
	from raven.api.raven_message import send_message

	doc = send_message(_doel(aan), _html(tekst))
	return {"name": doc.name}


@frappe.whitelist(methods=["POST"])
def raven_stuur_afbeelding(aan: str, tekst: str | None = None) -> dict:
	"""Een afbeelding (het bestand in het verzoek, veld `file`) met een eventueel bijschrift."""
	_vereis_raven()
	if "file" not in (frappe.request.files if frappe.request else {}):
		frappe.throw(_("Geen afbeelding meegestuurd."))
	from raven.api.upload_file import upload_file_with_message

	frappe.form_dict.channelID = _doel(aan)
	frappe.form_dict.caption = (tekst or "").strip() or None
	frappe.form_dict.compressImages = "1"
	frappe.form_dict.is_reply = 0
	doc = upload_file_with_message()
	return {"name": getattr(doc, "name", None)}


@frappe.whitelist(methods=["POST"])
def raven_like(bericht: str, aan: int | str = 1) -> dict:
	"""Zet de 👍 van de ingelogde gebruiker op een bericht aan of uit (Raven wisselt bij elke aanroep)."""
	_vereis_raven()
	if not frappe.has_permission("Raven Message", doc=bericht, ptype="read"):
		frappe.throw(_("Je kunt dit bericht niet lezen."), frappe.PermissionError)
	reacties = json.loads(frappe.db.get_value("Raven Message", bericht, "message_reactions") or "{}") or {}
	nu = any(r.get("reaction") == LIKE and frappe.session.user in (r.get("users") or []) for r in reacties.values())
	if nu != bool(cint(aan)):
		from raven.api.reactions import react

		react(bericht, LIKE)
	return {"aan": bool(cint(aan))}


@frappe.whitelist(methods=["POST"])
def raven_gelezen(namen: list | str) -> dict:
	"""Markeer de kanalen van deze berichten als gelezen tot en met het nieuwste ervan."""
	_vereis_raven()
	from raven.utils import track_channel_visit

	namen = json.loads(namen) if isinstance(namen, str) else namen
	tot = {}
	for b in frappe.get_all("Raven Message", filters={"name": ("in", list(namen or []) or [""])}, fields=["channel_id", "creation"]):
		if b.channel_id not in tot or b.creation > tot[b.channel_id]:
			tot[b.channel_id] = b.creation
	mijn = _mijn_kanalen(frappe.session.user)
	for kanaal, tijd in tot.items():
		if kanaal in mijn:
			track_channel_visit(kanaal, user=frappe.session.user, last_visit=tijd)
	return {"kanalen": len(tot)}


@frappe.whitelist(methods=["POST"])
def raven_verwijderen(namen: list | str, voor: str = "iedereen") -> dict:
	"""Verwijder eigen berichten. In Raven is een bericht weg voor iedereen; alleen voor jezelf kan niet."""
	_vereis_raven()
	namen = json.loads(namen) if isinstance(namen, str) else namen
	namen = [n for n in (namen or []) if n]
	eigen = frappe.get_all("Raven Message", filters={"name": ("in", namen or [""]), "owner": frappe.session.user}, pluck="name")
	if len(eigen) != len(set(namen)):
		frappe.throw(_("In Raven kun je alleen je eigen berichten verwijderen, en dan voor iedereen."))
	from raven.api.raven_message import delete_messages

	delete_messages(eigen)
	return {"verwijderd": len(eigen)}


@frappe.whitelist()
def raven_ongelezen() -> list[dict]:
	"""De ongelezen berichten, voor de teller en de melding: in de vorm van de rijen van Notification Log."""
	_vereis_raven()
	ik = frappe.session.user
	uit = []
	for kanaal, gegevens in _mijn_kanalen(ik).items():
		filters = {"channel_id": kanaal, "owner": ("!=", ik), "message_type": ("in", ["Text", "Image", "File"]), "is_bot_message": 0}
		if gegevens["laatst"]:
			filters["creation"] = (">", gegevens["laatst"])
		for b in frappe.get_all("Raven Message", filters=filters, fields=["name", "content", "owner", "creation"], order_by="creation desc", limit_page_length=50):
			uit.append({"name": b.name, "subject": (b.content or "")[:140], "from_user": b.owner, "owner": b.owner, "creation": _tijd(b.creation)})
	return sorted(uit, key=lambda r: r["creation"], reverse=True)[:50]


def _werkruimte() -> str:
	"""De werkruimte waarin een groep uit Y komt: de eerste waar de gebruiker lid van is. Raven laat alleen leden van
	een werkruimte er een kanaal maken; daar gaat Y niet omheen."""
	ruimte = frappe.db.get_value("Raven Workspace Member", {"user": frappe.session.user}, "workspace", order_by="creation asc")
	if not ruimte:
		frappe.throw(_("Je bent nog geen lid van een werkruimte in Raven; een groep maken kan daarom nog niet."))
	return ruimte


@frappe.whitelist(methods=["POST"])
def raven_groep(groep: dict | str, gebeurtenis: str) -> dict:
	"""Een groep uit Y in Raven: `aangemaakt` maakt een privékanaal met de leden, `gewijzigd` zet naam en leden
	gelijk, `verlaten` haalt de gebruiker eruit."""
	_vereis_raven()
	groep = json.loads(groep) if isinstance(groep, str) else groep
	gid, naam = str(groep.get("id") or "").strip(), str(groep.get("naam") or "").strip()
	leden = sorted({str(lid) for lid in groep.get("leden") or [] if lid})
	if not gid:
		frappe.throw(_("De groep heeft geen id."))
	if gebeurtenis == "aangemaakt":
		from raven.api.raven_channel import create_channel
		from raven.api.raven_channel_member import add_channel_members

		basis = naam or _("Groep")
		kanaalnaam, nummer = basis, 2
		ruimte = _werkruimte()
		while frappe.db.exists("Raven Channel", {"channel_name": kanaalnaam, "workspace": ruimte}):
			kanaalnaam, nummer = f"{basis} {nummer}", nummer + 1
		kanaal = create_channel(kanaalnaam, GROEP_KENMERK + gid, "Private", ruimte)["name"]
		erbij = [lid for lid in leden if lid != frappe.session.user and frappe.db.exists("Raven User", {"user": lid})]
		if erbij:
			add_channel_members(kanaal, erbij)
		return {"kanaal": kanaal}
	kanaal = _kanaal_van_groep(gid)
	if gebeurtenis == "verlaten":
		from raven.api.raven_channel import leave_channel

		leave_channel(kanaal)
		return {"kanaal": kanaal}
	if gebeurtenis == "gewijzigd":
		from raven.api.raven_channel_member import add_channel_members

		doc = frappe.get_doc("Raven Channel", kanaal)
		# Raven schrijft de naam in kleine letters met streepjes; vergelijk zoals Raven hem opslaat.
		if naam and doc.channel_name != naam.strip().lower().replace(" ", "-"):
			doc.channel_name = naam
			doc.save()
		nu = set(frappe.get_all("Raven Channel Member", filters={"channel_id": kanaal}, pluck="user_id"))
		erbij = [lid for lid in leden if lid not in nu and frappe.db.exists("Raven User", {"user": lid})]
		if erbij:
			add_channel_members(kanaal, erbij)
		for lid in nu - set(leden) - {frappe.session.user}:
			naam_lid = frappe.db.get_value("Raven Channel Member", {"channel_id": kanaal, "user_id": lid}, "name")
			if naam_lid:
				frappe.delete_doc("Raven Channel Member", naam_lid)
		return {"kanaal": kanaal}
	frappe.throw(_("Onbekende gebeurtenis: {0}").format(gebeurtenis))


@frappe.whitelist(methods=["POST"])
def berichten_platform_kiezen(platform_: str | None = None, **kwargs) -> dict:
	"""De beheerder kiest het platform van Berichten voor de hele omgeving."""
	frappe.only_for("System Manager")
	keuze = (platform_ or kwargs.get("platform") or "").strip().lower()
	if keuze not in PLATFORMS:
		frappe.throw(_("Kies y of raven."))
	if keuze == "raven" and not raven_aanwezig():
		frappe.throw(_("Raven staat niet op deze omgeving."))
	if frappe.db.exists("Instelling", INSTELLING):
		frappe.db.set_value("Instelling", INSTELLING, "setting_value", keuze)
	else:
		frappe.get_doc({"doctype": "Instelling", "setting_key": INSTELLING, "setting_value": keuze}).insert(ignore_permissions=True)
	return {"platform": platform()}

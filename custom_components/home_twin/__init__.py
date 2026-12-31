"""Home Twin — a live 3D twin of your home for Home Assistant.

The integration gives the editor a place in HA: the /home-twin panel (frontend/panel.js — the editor/ build) and plan storage
in .storage/home_twin.plan. The panel is in the sidebar ("Home Twin", like other floor-plan integrations — each user can hide it
with HA's own sidebar editing) and is also the integration's config panel: the “Configure” button on Home Twin in
“Devices & services” opens it too (D-056). The editor talks to HA through the hass object that HA hands to the panel, and
reads and writes the plan with the websocket commands home_twin/plan/get and home_twin/plan/save. The revision number (rev) grows
with every write — that is how the editor sees that the plan was changed in another window.

The plan names its format (plan.version, D-121). An older editor (a tab opened before an update) may not write over a plan of a
newer format: it is refused (newer_plan) and the editor stops saving. When a newer editor first writes the plan in its format, the
plan as it was is kept in .storage/home_twin.plan.format<N>, so a step of the format that went wrong never loses a home.

The plan photo (D-058) is a file, .storage/home_twin.photo, sent and read over HTTP at /api/home_twin/photo. Its id, type and
placement on the plan are kept with the plan (home_twin/photo/get, home_twin/photo/place, home_twin/photo/delete).

The home before the plan was started over or replaced (the editor's “Restore previous plan”) is kept in HA too, with its
photos: home_twin/previous/keep puts the home there, home_twin/previous/swap brings it back (the home it replaces takes its
place), home_twin/previous/get says what is kept. While the plan has no room, the dashboard shows the home kept there.

The dashboard card (D-059): frontend/card.js is a small file HA loads on every page (add_extra_js_url), so “Home Twin” is in the card
picker without setup; the 3D itself (frontend/card-app.js) loads only where a card is shown. The card follows the plan with
home_twin/plan/subscribe: the plan now and after every write.

The AI build (D-131, ai.py) runs in the panel; its requests go to our service through /api/home_twin/ai/<key>/…, with the
account's session kept in .storage/home_twin.ai for the whole home.

The panel and the card are served build by build (serve.py, D-097): a new editor build put into frontend/ (an update) is taken up
without restarting HA — within a minute, or as soon as a page asks for it — and panels and cards already open are told
(home_twin/frontend/subscribe) so they offer a reload; an open editor is never reloaded by itself. A change to this Python code still
needs a restart, as with any integration.
"""

from __future__ import annotations

import asyncio
import copy
from datetime import datetime, timedelta
import hashlib
from http import HTTPStatus
import json
import logging
import os
from pathlib import Path
import re
from typing import Any

from aiohttp import web
from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import KEY_HASS_USER, HomeAssistantView
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.helpers.typing import ConfigType
import voluptuous as vol

from .ai import async_forget_ai, async_setup_ai
from .const import (
    DOMAIN,
    PANEL_ELEMENT,
    PANEL_URL,
    PHOTO_FILE,
    PHOTO_MAX_BYTES,
    PHOTO_URL,
    PLACE_MAX_BYTES,
    PLAN_MAX_BYTES,
    PREVIOUS_KEY,
    PREVIOUS_PHOTO_FILE,
    STATIC_URL,
    STORE_BEFORE_FORMAT_KEY,
    STORE_KEY,
    STORE_VERSION,
)
from .serve import Build, FrontendFiles, FrontendView

_LOGGER = logging.getLogger(__name__)

FRONTEND = Path(__file__).parent / "frontend"
SIGNAL_PLAN = f"{DOMAIN}_plan"  # the plan was written
SIGNAL_FRONTEND = f"{DOMAIN}_frontend"  # a new build of the panel and the card is in frontend/
DATA_FILES = f"{DOMAIN}_files"  # the frontend/ folder (serve.FrontendFiles): lives from HA start to stop, like the view serving it
NO_BUILD = "none"  # the build in the addresses while frontend/ holds none (its address answers “try again” until one is there)
# how often frontend/ is looked at for a new build (only the folder listing; the files are hashed again only when it changes)
FRONTEND_CHECK_INTERVAL = timedelta(seconds=60)
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Once per HA start: serve frontend/, the photo address and the websocket commands (they can't be unregistered — they live until restart)."""
    files = hass.data[DATA_FILES] = FrontendFiles(FRONTEND)

    async def take_up(build: Build) -> None:
        await _async_take_up(hass, build)

    hass.http.register_view(FrontendView(hass, STATIC_URL, files, take_up))
    hass.http.register_view(PhotoView(hass))
    for command in (
        ws_plan_get,
        ws_plan_save,
        ws_plan_subscribe,
        ws_photo_get,
        ws_photo_place,
        ws_photo_delete,
        ws_previous_get,
        ws_previous_keep,
        ws_previous_swap,
        ws_frontend_subscribe,
        ws_frontend_update_panel,
    ):
        websocket_api.async_register_command(hass, command)
    # the AI build through HA (D-131): the account's session is kept here, the panel's requests go on to the service
    await async_setup_ai(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """The integration was added: read the plan and show the panel."""
    store: Store[dict[str, Any]] = Store(hass, STORE_VERSION, STORE_KEY)
    data = await store.async_load() or {}
    # data is what goes to disk: plan, rev and, once a photo has been sent, photo (null — it was removed)
    hass.data[DOMAIN] = d = {"store": store, "data": {**data, "plan": data.get("plan"), "rev": int(data.get("rev", 0))}}
    # the home kept before the plan was started over or replaced: {plan, photo, storey_photos}, or None
    d["photo_lock"] = asyncio.Lock()
    d["previous_store"] = Store(hass, STORE_VERSION, PREVIOUS_KEY)
    d["previous"] = await d["previous_store"].async_load()
    files: FrontendFiles = hass.data[DATA_FILES]
    build = await hass.async_add_executor_job(files.current)
    d["build"] = build.id if build else NO_BUILD
    d["open_panels"] = 0
    _set_card(hass, d, d["build"])
    await _async_register_panel(hass, d, d["build"])

    async def look(now: datetime) -> None:
        await _async_look_at_frontend(hass)

    entry.async_on_unload(async_track_time_interval(hass, look, FRONTEND_CHECK_INTERVAL))
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """The integration is removed or reloaded: remove the panel, write the plan if a save is pending. The plan and photo stay (reinstall — they are still there)."""
    frontend.async_remove_panel(hass, PANEL_URL)
    if (d := hass.data.pop(DOMAIN, None)) is not None:
        frontend.remove_extra_js_url(hass, d["card_url"])
        await d["store"].async_save(d["data"])
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """The integration is removed for good: the AI build's sign-in goes with it. The plan and the photos stay, for a reinstall."""
    await async_forget_ai(hass)


# ---------- the panel and the card, build by build (serve.py) ----------
# d["build"] — the newest complete build in frontend/: card.js in every page HA sends, the build open pages are told about.
# d["panel_build"] — the build in the panel's address. HA rebuilds an open panel whenever its registration changes, so while an
# editor is open (d["open_panels"]: its subscription is open) the panel keeps its address: the editor is never reloaded under the
# user's hands — it offers a reload (home_twin/frontend/update_panel) — and the panel moves on once no editor is open.


async def _async_register_panel(hass: HomeAssistant, d: dict[str, Any], build_id: str) -> None:
    """The panel at the address of this build. Changing it, HA tells every page to read the panel list again (panels_updated)."""
    if d.get("panel_build") is not None:
        frontend.async_remove_panel(hass, PANEL_URL)
    d["panel_build"] = build_id
    await panel_custom.async_register_panel(
        hass,
        webcomponent_name=PANEL_ELEMENT,
        frontend_url_path=PANEL_URL,
        module_url=f"{STATIC_URL}/{build_id}/panel.js",
        sidebar_title="Home Twin",
        sidebar_icon="mdi:floor-plan",
        require_admin=True,
        # also the integration's config panel: the “Configure” button on its page opens it
        config_panel_domain=DOMAIN,
        # in its own iframe: the editor has its own document and styles — like the standalone app
        embed_iframe=True,
        config={},
    )


def _set_card(hass: HomeAssistant, d: dict[str, Any], build_id: str) -> None:
    """card.js of this build in every page HA sends from now on (pages already open keep theirs)."""
    if d.get("card_url") is not None:
        frontend.remove_extra_js_url(hass, d["card_url"])
    d["card_url"] = f"{STATIC_URL}/{build_id}/card.js"
    frontend.add_extra_js_url(hass, d["card_url"])


async def _async_take_up(hass: HomeAssistant, build: Build) -> None:
    """A complete build found in frontend/: a new one gets the card at once and the panel once no editor is open; open panels
    and cards are told."""
    d = hass.data.get(DOMAIN)
    if d is None or d["build"] == build.id:
        return
    _LOGGER.info("Home Twin frontend build %s is now served (was %s)", build.id, d["build"])
    # set before anything that waits: a second look running meanwhile then sees this build as taken up
    d["build"] = build.id
    _set_card(hass, d, build.id)
    if d["open_panels"] == 0:
        await _async_register_panel(hass, d, build.id)
    async_dispatcher_send(hass, SIGNAL_FRONTEND)


async def _async_look_at_frontend(hass: HomeAssistant) -> None:
    """Whether frontend/ holds a new complete build (an update put new files there): take it up."""
    build = await hass.async_add_executor_job(hass.data[DATA_FILES].current)
    if build is not None:
        await _async_take_up(hass, build)


async def _async_panel_to_newest(hass: HomeAssistant) -> None:
    """The panel at the newest build's address, if it is not there yet."""
    d = hass.data.get(DOMAIN)
    if d is not None and d["panel_build"] != d["build"]:
        await _async_register_panel(hass, d, d["build"])


@websocket_api.websocket_command(
    {vol.Required("type"): "home_twin/frontend/subscribe", vol.Optional("panel", default=False): bool}
)
@callback
def ws_frontend_subscribe(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The newest build of the panel and the card, now and whenever it changes (events {build}): an open panel or card running an
    older build offers a reload. Any signed-in user (the card). panel: true — the editor is open (the panel keeps its address
    meanwhile, see above); when its subscription ends (the editor closed, the page reloaded) the panel moves on."""
    if (d := _loaded(hass, connection, msg)) is None:
        return

    @callback
    def forward() -> None:
        if (d := hass.data.get(DOMAIN)) is not None:
            connection.send_message(websocket_api.event_message(msg["id"], {"build": d["build"]}))

    stop_forwarding = async_dispatcher_connect(hass, SIGNAL_FRONTEND, forward)
    is_panel = msg["panel"]
    if is_panel:
        d["open_panels"] += 1

    @callback
    def end() -> None:
        stop_forwarding()
        # counted where it was added: the integration may have been reloaded since (a new count)
        if not is_panel or hass.data.get(DOMAIN) is not d:
            return
        d["open_panels"] -= 1
        if d["open_panels"] == 0:
            hass.async_create_task(_async_panel_to_newest(hass))

    connection.subscriptions[msg["id"]] = end
    connection.send_result(msg["id"])
    forward()
    # a page has just opened: whether the files changed since the last look (no need to wait for the next one)
    hass.async_create_task(_async_look_at_frontend(hass))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "home_twin/frontend/update_panel"})
@websocket_api.async_response
async def ws_frontend_update_panel(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """The editor's “Reload”: the panel moves to the newest build now, even with editors open (HA then rebuilds open panels).
    Answers {build}: the build the panel is at."""
    if (d := _loaded(hass, connection, msg)) is None:
        return
    await _async_panel_to_newest(hass)
    connection.send_result(msg["id"], {"build": d["panel_build"]})


def _format_of(plan: Any) -> int:
    """The format a plan names (plan.version): a whole number from 0; none or a wrong one is 0, as the editor reads it."""
    version = plan.get("version") if isinstance(plan, dict) else None
    if isinstance(version, int) and not isinstance(version, bool) and version >= 0:
        return version
    return 0


def _keep_before_format(hass: HomeAssistant, plan: dict[str, Any], rev: int) -> None:
    """The plan in its older format, kept before the newer one replaces it (one file per format, the latest plan of it)."""
    key = STORE_BEFORE_FORMAT_KEY.format(_format_of(plan))
    store: Store[dict[str, Any]] = Store(hass, STORE_VERSION, key)
    hass.async_create_task(store.async_save({"plan": plan, "rev": rev}))


def _save(d: dict[str, Any]) -> None:
    # to disk with a delay: dragging produces edits in quick succession
    d["store"].async_delay_save(lambda: d["data"], 2)


def _loaded(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> dict[str, Any] | None:
    d = hass.data.get(DOMAIN)
    if d is None:
        connection.send_error(msg["id"], "not_loaded", "Home Twin is not set up")
    return d


@websocket_api.websocket_command({vol.Required("type"): "home_twin/plan/get"})
@callback
def ws_plan_get(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The plan and its revision number; no plan yet — plan: null."""
    if (d := _loaded(hass, connection, msg)) is not None:
        connection.send_result(msg["id"], {"plan": d["data"]["plan"], "rev": d["data"]["rev"]})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {vol.Required("type"): "home_twin/plan/save", vol.Required("plan"): dict, vol.Optional("rev"): int}
)
@callback
def ws_plan_save(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Save the plan. rev — the revision it was edited from: if it differs, the plan was already changed in another window (conflict), not written."""
    if (d := _loaded(hass, connection, msg)) is None:
        return
    data = d["data"]
    if "rev" in msg and msg["rev"] != data["rev"]:
        connection.send_error(msg["id"], "conflict", f"plan changed elsewhere (rev {data['rev']})")
        return
    if len(json.dumps(msg["plan"], separators=(",", ":"))) > PLAN_MAX_BYTES:
        connection.send_error(msg["id"], "too_large", "plan is too large")
        return
    # the formats (D-121): an older editor does not write over a newer plan, even with “Keep mine” (no rev); a newer one first
    # keeps the plan as it was
    stored = data["plan"]
    if isinstance(stored, dict):
        before = _format_of(stored)
        after = _format_of(msg["plan"])
        if after < before:
            connection.send_error(msg["id"], "newer_plan", f"the plan is format {before}; this editor writes format {after}")
            return
        if after > before:
            _keep_before_format(hass, stored, data["rev"])
    # A file contains no photos. Detach all floors together only after the new home passes
    # the revision and format checks. Previous/keep owns an independent copy of the old files.
    if isinstance(stored, dict) and stored.get("id") and stored["id"] != msg["plan"].get("id"):
        if d["photo_lock"].locked():
            connection.send_error(msg["id"], "busy", "photo operation in progress")
            return
        data["photo"] = None
        data["storey_photos"] = {}
    data["plan"], data["rev"] = msg["plan"], data["rev"] + 1
    _save(d)
    connection.send_result(msg["id"], {"rev": data["rev"]})
    async_dispatcher_send(hass, SIGNAL_PLAN)


@websocket_api.websocket_command(
    {vol.Required("type"): "home_twin/plan/subscribe", vol.Optional("dashboard", default=False): bool}
)
@callback
def ws_plan_subscribe(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The plan and its revision now and after every write (events {plan, rev}) — for the dashboard card. Any signed-in user.
    dashboard: true — while the plan has no room (started over, a new one being drawn), the home kept before it is sent
    instead, with previous: true: a dashboard made never goes empty."""
    if _loaded(hass, connection, msg) is None:
        return

    @callback
    def forward() -> None:
        if (d := hass.data.get(DOMAIN)) is not None:
            connection.send_message(websocket_api.event_message(msg["id"], _plan_shown(d, msg["dashboard"])))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL_PLAN, forward)
    connection.send_result(msg["id"])
    forward()


def _rooms_of(plan: Any) -> int:
    """How many rooms a plan has on all its floors (D-145: the floor shown's are the plan's own, every other floor's are in storeys)."""
    if not isinstance(plan, dict):
        return 0
    lists = [plan.get("rooms")]
    storeys = plan.get("storeys")
    if isinstance(storeys, list):
        lists += [storey.get("rooms") for storey in storeys if isinstance(storey, dict)]
    return sum(len(rooms) for rooms in lists if isinstance(rooms, list))


def _plan_shown(d: dict[str, Any], dashboard: bool) -> dict[str, Any]:
    """What a subscription is sent: the plan, or on a dashboard, while the plan has no room, the home kept before it."""
    data = d["data"]
    previous = d.get("previous")
    if dashboard and _rooms_of(data["plan"]) == 0 and previous and _rooms_of(previous.get("plan")) > 0:
        return {"plan": previous["plan"], "rev": data["rev"], "previous": True}
    return {"plan": data["plan"], "rev": data["rev"]}


# ---------- the plan photo ----------


def _photo_path(hass: HomeAssistant, storey: str | None = None) -> Path:
    """The plan photo's file: the home's (its first floor's), or another floor's of a home of several (D-145)."""
    name = PHOTO_FILE if storey is None else f"{PHOTO_FILE}.{storey}"
    return Path(hass.config.path(".storage", name))


# A floor's id as the editor makes them (core/storeys.ts): "s" and a few letters or digits. The home's first floor has none.
STOREY_ID = re.compile(r"s[a-z0-9]{1,12}")
CUSTOM_ID = re.compile(r"[a-zA-Z0-9_-]{1,64}")
PHOTO_SUFFIX = re.compile(r"s[a-z0-9]{1,12}|x(?:[0-9a-f]{2}){1,64}")


def _same_home(data: dict[str, Any], home: str | None) -> bool:
    """Older panels omit home. A delayed write from a different project must fail closed."""
    if home is None:
        return True
    plan = data.get("plan")
    return isinstance(plan, dict) and plan.get("id") in (None, home)


def _storey_of(value: Any) -> str | None:
    """The floor a request names, checked (it goes into a file name); none or "main": the first floor.
    Any other shape raises ValueError: a request for a floor never reaches the first floor's photo by mistake."""
    if value is None or value == "main":
        return None
    if isinstance(value, str) and CUSTOM_ID.fullmatch(value):
        # Preserve existing files. Hex is reversible, case independent on disk and disjoint
        # from native ids, even when the imported id itself looks like an encoded key.
        return value if STOREY_ID.fullmatch(value) else "x" + value.encode("ascii").hex()
    raise ValueError(f"not a floor: {value!r}")


def _storey_or_error(connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> tuple[bool, str | None]:
    """The floor a websocket command names → (True, floor); an id of another shape is answered with an error → (False, None)."""
    try:
        return True, _storey_of(msg.get("storey"))
    except ValueError:
        connection.send_error(msg["id"], "bad_storey", "no such floor")
        return False, None


def _photo_of(data: dict[str, Any], storey: str | None) -> dict[str, Any] | None:
    """The photo kept for that floor, or None."""
    if storey is None:
        return data.get("photo")
    return data.get("storey_photos", {}).get(storey)


def _keep_photo(data: dict[str, Any], storey: str | None, photo: dict[str, Any] | None) -> None:
    """Keeps (or, with None, forgets) the photo of that floor."""
    if storey is None:
        data["photo"] = photo
        return
    # a floor's photo removed is kept as None, as the first floor's is: HA has had one (never: false), so the editor does not
    # bring the one it kept in the browser back
    data.setdefault("storey_photos", {})[storey] = photo


def _write(path: Path, body: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(body)
    os.replace(tmp, path)  # a half-written file never replaces the photo


class PhotoView(HomeAssistantView):
    """The plan photo. GET — the image (any signed-in user, like the plan); POST — a new image as the request body (administrators)."""

    url = PHOTO_URL
    name = "api:home_twin:photo"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request) -> web.Response:
        d = self.hass.data.get(DOMAIN)
        if not d:
            return web.Response(status=HTTPStatus.NOT_FOUND)
        try:
            storey = _storey_of(request.query.get("storey"))
        except ValueError:
            return web.Response(status=HTTPStatus.NOT_FOUND)
        async with d["photo_lock"]:
            if not _same_home(d["data"], request.query.get("home")):
                return web.Response(status=HTTPStatus.NOT_FOUND)
            photo = _photo_of(d["data"], storey)
            path = _photo_path(self.hass, storey)
            if not photo or not await self.hass.async_add_executor_job(path.is_file):
                return web.Response(status=HTTPStatus.NOT_FOUND)
            body = await self.hass.async_add_executor_job(path.read_bytes)
        # the editor asks for ?v=<photo id>: a new photo is a new address, so the browser may keep this one
        return web.Response(
            body=body, content_type=photo["type"], headers={"Cache-Control": "private, max-age=31536000, immutable"}
        )

    async def post(self, request: web.Request) -> web.Response:
        if not request[KEY_HASS_USER].is_admin:
            raise Unauthorized
        if (d := self.hass.data.get(DOMAIN)) is None:
            return self.json_message("Home Twin is not set up", HTTPStatus.NOT_FOUND)
        if not request.content_type.startswith("image/"):
            return self.json_message("not an image", HTTPStatus.UNSUPPORTED_MEDIA_TYPE)
        body = await request.read()
        if not body or len(body) > PHOTO_MAX_BYTES:
            return self.json_message("photo is empty or too large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        try:
            storey = _storey_of(request.query.get("storey"))
        except ValueError:
            return self.json_message("no such floor", HTTPStatus.BAD_REQUEST)
        async with d["photo_lock"]:
            if not _same_home(d["data"], request.query.get("home")):
                return self.json_message("the home changed", HTTPStatus.CONFLICT)
            photo_id = hashlib.sha256(body).hexdigest()[:16]
            await self.hass.async_add_executor_job(_write, _photo_path(self.hass, storey), body)
            # placement comes next, from home_twin/photo/place: until then the photo is not shown
            photo = {"id": photo_id, "type": request.content_type, "size": len(body), "place": None}
            _keep_photo(d["data"], storey, photo)
            _save(d)
            return self.json({"id": photo_id})


@websocket_api.websocket_command(
    {vol.Required("type"): "home_twin/photo/get", vol.Optional("home"): str, vol.Optional("storey"): vol.Any(str, None)}
)
@callback
def ws_photo_get(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The plan photo: id (the image is at /api/home_twin/photo?v=<id>), type, size, placement; no photo — photo: null.
    never — HA has never had a photo: the editor may bring over the one it kept in the browser before (D-058).
    storey — another floor's photo, of a home of several (D-145)."""
    if (d := _loaded(hass, connection, msg)) is None:
        return
    if not _same_home(d["data"], msg.get("home")):
        connection.send_error(msg["id"], "wrong_home", "the home changed")
        return
    ok, storey = _storey_or_error(connection, msg)
    if ok:
        never = "photo" not in d["data"] if storey is None else storey not in d["data"].get("storey_photos", {})
        connection.send_result(msg["id"], {"photo": _photo_of(d["data"], storey), "never": never})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "home_twin/photo/place",
        vol.Required("photo"): str,
        vol.Required("place"): dict,
        vol.Optional("home"): str,
        vol.Optional("storey"): vol.Any(str, None),
    }
)
@callback
def ws_photo_place(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Where the photo (its id) sits on the plan: {a, b, opacity, visible} — the editor's image-to-metres transform. Another photo by now — not written."""
    if (d := _loaded(hass, connection, msg)) is None:
        return
    if not _same_home(d["data"], msg.get("home")):
        connection.send_error(msg["id"], "wrong_home", "the home changed")
        return
    ok, storey = _storey_or_error(connection, msg)
    if not ok:
        return
    photo = _photo_of(d["data"], storey)
    if not photo or photo["id"] != msg["photo"]:
        connection.send_error(msg["id"], "no_photo", "no such plan photo")
        return
    if len(json.dumps(msg["place"], separators=(",", ":"))) > PLACE_MAX_BYTES:
        connection.send_error(msg["id"], "too_large", "placement is too large")
        return
    photo["place"] = msg["place"]
    _save(d)
    connection.send_result(msg["id"], {})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "home_twin/photo/delete",
        vol.Optional("photo"): vol.Any(str, None),
        vol.Optional("home"): str,
        vol.Optional("storey"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_photo_delete(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Remove the plan photo (of a floor, with storey)."""
    if (d := _loaded(hass, connection, msg)) is None:
        return
    async with d["photo_lock"]:
        if not _same_home(d["data"], msg.get("home")):
            connection.send_error(msg["id"], "wrong_home", "the home changed")
            return
        ok, storey = _storey_or_error(connection, msg)
        if not ok:
            return
        current = _photo_of(d["data"], storey)
        if storey and storey.startswith("x") and ("photo" not in msg or "home" not in msg):
            connection.send_error(msg["id"], "bad_storey", "unscoped floor deletion")
            return
        if "photo" in msg and msg["photo"] != (current and current["id"]):
            connection.send_error(msg["id"], "no_photo", "the photo changed")
            return
        if current:
            await hass.async_add_executor_job(lambda: _photo_path(hass, storey).unlink(missing_ok=True))
        _keep_photo(d["data"], storey, None)
        _save(d)
        connection.send_result(msg["id"], {})


# ---------- the home before (the editor's “Restore previous plan”) ----------
# One home is kept aside: the plan as it was before the editor started over, opened an example or a file, or took a home from
# the AI build, with its photos (their ids and placements, and copies of their files). It is in HA, not in one browser: any
# browser can bring it back, and the dashboard shows it while the new plan has no room.


def _photo_files(hass: HomeAssistant, base: str) -> dict[str | None, Path]:
    """The photo files under that name: the first floor's (None) and each other floor's."""
    folder = Path(hass.config.path(".storage"))
    found: dict[str | None, Path] = {}
    for path in folder.glob(base + "*"):
        rest = path.name[len(base) :]
        if rest == "":
            found[None] = path
        elif rest.startswith(".") and PHOTO_SUFFIX.fullmatch(rest[1:]):
            found[rest[1:]] = path
    return found


def _photo_file(hass: HomeAssistant, base: str, storey: str | None) -> Path:
    name = base if storey is None else f"{base}.{storey}"
    return Path(hass.config.path(".storage", name))


def _remove_photos(hass: HomeAssistant, base: str) -> None:
    for path in _photo_files(hass, base).values():
        path.unlink(missing_ok=True)


def _copy_photos(hass: HomeAssistant, source: str, target: str, home: dict[str, Any]) -> None:
    """The photo files under the source name copied to the target name; the target's others removed."""
    _remove_photos(hass, target)
    for storey, path in _photo_files(hass, source).items():
        if _photo_of(home, storey):
            _write(_photo_file(hass, target, storey), path.read_bytes())


def _swap_photos(hass: HomeAssistant) -> None:
    """The plan's photo files and the home kept before's change places."""
    current = _photo_files(hass, PHOTO_FILE)
    previous = _photo_files(hass, PREVIOUS_PHOTO_FILE)
    aside = {storey: path.with_name(path.name + ".swap") for storey, path in current.items()}
    for storey, path in current.items():
        os.replace(path, aside[storey])
    for storey, path in previous.items():
        os.replace(path, _photo_file(hass, PHOTO_FILE, storey))
    for storey, path in aside.items():
        os.replace(path, _photo_file(hass, PREVIOUS_PHOTO_FILE, storey))


def _home_of(data: dict[str, Any]) -> dict[str, Any]:
    """The plan with its photos, as the home kept before holds it (a copy: a photo's placement is changed in place)."""
    return copy.deepcopy(
        {"plan": data["plan"], "photo": data.get("photo"), "storey_photos": data.get("storey_photos", {})}
    )


async def _async_keep_previous(hass: HomeAssistant, d: dict[str, Any], home: dict[str, Any] | None) -> None:
    d["previous"] = home
    if home is None:
        await d["previous_store"].async_remove()
    else:
        await d["previous_store"].async_save(home)


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "home_twin/previous/get"})
@callback
def ws_previous_get(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The home kept before: {previous: {name, rooms}} (its name, if it has one, and how many rooms), or previous: null."""
    if (d := _loaded(hass, connection, msg)) is None:
        return
    previous = d.get("previous")
    plan = previous.get("plan") if previous else None
    if not isinstance(plan, dict):
        connection.send_result(msg["id"], {"previous": None})
        return
    connection.send_result(msg["id"], {"previous": {"name": plan.get("name"), "rooms": _rooms_of(plan)}})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "home_twin/previous/keep"})
@websocket_api.async_response
async def ws_previous_keep(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The plan as it is now, with its photos, kept as the home before (the editor is about to start over or replace it).
    Answers {kept}: false — there is no plan to keep. A plan with no room (a photo alone) does not take the place of a home
    with rooms: the home stays kept."""
    if (d := _loaded(hass, connection, msg)) is None:
        return
    data = d["data"]
    if not isinstance(data["plan"], dict):
        connection.send_result(msg["id"], {"kept": False})
        return
    previous = d.get("previous")
    if _rooms_of(data["plan"]) == 0 and previous and _rooms_of(previous.get("plan")) > 0:
        connection.send_result(msg["id"], {"kept": True})
        return
    async with d["photo_lock"]:
        home = _home_of(data)
        await hass.async_add_executor_job(_copy_photos, hass, PHOTO_FILE, PREVIOUS_PHOTO_FILE, home)
        await _async_keep_previous(hass, d, home)
    connection.send_result(msg["id"], {"kept": True})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {vol.Required("type"): "home_twin/previous/swap", vol.Optional("keep_current", default=True): bool}
)
@websocket_api.async_response
async def ws_previous_swap(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The home kept before becomes the plan, with its photos; the plan it replaces is kept in its place (keep_current: false —
    an empty plan or an example: nothing is kept). Answers {rev}: the plan's new revision."""
    if (d := _loaded(hass, connection, msg)) is None:
        return
    async with d["photo_lock"]:
        previous = d.get("previous")
        if not previous or not isinstance(previous.get("plan"), dict):
            connection.send_error(msg["id"], "no_previous", "no home is kept before this one")
            return
        data = d["data"]
        current = _home_of(data)
        await hass.async_add_executor_job(_swap_photos, hass)
        data["plan"] = previous["plan"]
        # photo kept as None rather than left out: HA has had one, so an editor does not bring one kept in the browser (D-058)
        data["photo"] = previous.get("photo")
        data["storey_photos"] = previous.get("storey_photos") or {}
        data["rev"] += 1
        _save(d)
        if msg["keep_current"] and isinstance(current["plan"], dict):
            await _async_keep_previous(hass, d, current)
        else:
            await hass.async_add_executor_job(_remove_photos, hass, PREVIOUS_PHOTO_FILE)
            await _async_keep_previous(hass, d, None)
    connection.send_result(msg["id"], {"rev": data["rev"]})
    async_dispatcher_send(hass, SIGNAL_PLAN)

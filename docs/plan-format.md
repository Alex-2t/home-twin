# The plan format and how it changes

A home is one JSON plan (D-005): its rooms, openings, furniture, lights, sensors, devices and settings. Its shape is declared in
`editor/src/core/types.ts` (the sections "the plan file"). Plans are kept in many places, and each of them outlives a release:

| Where                                               | Written by                 | Read by                         |
| --------------------------------------------------- | -------------------------- | ------------------------------- |
| Home Assistant, `.storage/home_twin.plan`           | the editor in the HA panel | the panel, the dashboard card   |
| The browser (the plan, undo steps, version history) | the editor                 | the editor                      |
| A plan file the user downloaded                     | the editor                 | any later editor                |
| The AI build service (`home.json` of a build)       | the service                | the editor in HA or on the site |
| The gallery's published homes                       | the service                | the editor in HA or on the site |

So a plan written today must open in every later editor, and an older editor must never spoil a plan a newer one wrote (D-121).

## Versions

Every plan names its format: `plan.version` (a file without one is version 0). The editor writes `PLAN_VERSION`
(`editor/src/core/plan-format.ts`).

- **An older plan** is brought up when it is read (`migrate`), one step per version (`FORMAT_STEPS`). A step is written once and
  never changed, so a plan from years ago goes through every step since.
- **A newer plan** (an editor tab older than the plan, an integration rolled back) is never brought down:
  - a file, a published home or an AI build of a newer format is refused with "This home was made in a newer version of Home
    Twin. Update Home Twin to open it." (`NewerPlanError`);
  - a newer plan already open (from HA or the browser) is shown as far as it can be, but never saved: in this browser or in HA.
    The editor shows "Home Twin was updated · Reload" and "Not saved" (`boot.ts`);
  - HA itself refuses a plan of an older format than the one it has (`newer_plan`), even with "Keep mine": an editor without
    this check (a tab opened before an update) cannot write over it either.
- **Before the format goes up**, the plan as it was is kept: HA keeps the last plan of each older format in
  `.storage/home_twin.plan.format<N>` (all devices see it); to bring one back, its `plan` goes into `home_twin.plan` while HA is
  stopped. The browser's version history keeps what it had, and a version restored later goes through the steps again.
- **The AI build service** is told which format the editor reads (`?format=<N>` on `/home` and `/plan`). It ignores it while
  there is one format; once there are two, it answers in the asked format when it can, or the editor tells the user to update.
- **The HA integration's own file** has its own version (`STORE_VERSION`, the shape of `{plan, rev, photo}`); HA migrates it the
  usual way. It is not the plan's format.

## Changing the plan

First decide which kind of change it is.

1. **Additive: an older plan reads right in the new shape.** A new optional field with a default, a new value of a list the
   code degrades when unknown (a furniture model, a finish, a light form). No step, no new version: older plans lack the field.
   The code must still read a plan without it. Most changes are this kind; prefer it.
2. **Breaking: an older plan would read wrong.** A field renamed, moved or split; a meaning or unit changed; an index that
   now counts differently (room edges, `opening.at.edge`); a default that changes how an existing plan looks. Then:
   1. add a step to `FORMAT_STEPS` that brings a plan of the previous version to the new one, in place; it must cope with
      plans that lack fields (any version may have been hand-edited or damaged);
   2. `PLAN_VERSION` goes up by itself (it is the number of steps);
   3. run `node tools/plan-archive.ts` in `editor/` to archive the new format's plans;
   4. add the version to the list below and set the fingerprint in `plan-format.test.ts`;
   5. the AI build service writes `PLAN_VERSION` from the editor it runs with; before deploying it, make sure it can still answer
      editors of the previous format (`?format=`), or users who have not updated cannot open their builds.

Never change a released step or a released archive file. A mistake in a step is fixed by a new step.

## What holds this

- `plan-format.test.ts`: the steps follow each other; a file from before versions comes up; a newer plan keeps its version and
  the fields this editor does not know; a newer file is refused. And a guard: a fingerprint of the plan file's types in
  `types.ts` (comments left out). Any change there fails the test until someone decides which kind of change it is and
  follows the list above.
- `plan-archive.test.ts`: every plan of `editor/demo/plan-archive/v<N>/` opens with today's code, with nothing lost, valid rooms
  and buildable walls; a plan of the current format comes out of `migrate` exactly as it went in. The archive holds the
  reference homes of each format, one plan with every field of the format (`full.json`: wall and floor pieces, an item from
  parts, a rug's own pattern, built-in runs, sensors, devices, scenes, seen lamps, the guided steps' marks), and a hand-made file
  from before versions (`v0/`).
- `ha-live.test.ts`: when HA refuses a plan as older, the editor stops writing.

## Old shapes the drawing code still reads

Before versions, a few old shapes were handled where they are drawn, not in `migrate`. They stay there and are covered by the
archive: an opening without heights (taken as a usual door or window), a wide door without a leaf (drawn as an opening), a light
without a form (guessed from its kind and height), a strip in pieces (rebuilt once as a line round the room, `light.loop`), a
built-in run stored as a rectangle (its ends found from its back side), the first furniture models (`kenney`, hidden in the
catalog). New old shapes go into `FORMAT_STEPS` instead.

## Versions of the format

| Version | What changed                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------- |
| 0       | Files from before versions: no `version`, openings may be given by their ends only.                     |
| 1       | Readings live in `plan.sensors`, not on the room (`room.sens`, D-033). The format of the first release. |

Additions within version 1, no step needed (an older plan reads as it did):

- **Display units (2027-01-02).** Lengths remain in metres and areas in square metres. The editor defaults to the units
  of Home Assistant or the browser. It keeps the user's choice outside the plan. Older files may have `units: "m"` and a development
  build also wrote `"ft"`. Both used metric coordinates. Reading either drops the hint without rescaling. The field
  was optional on import in earlier releases, so plans work in both directions without a format step.

- **Fence sides (2026-12-28).** Optional `yard.sideHeights` (metres) and `yard.sideStonePosts` (booleans)
  each follow the boundary, one value per side in the same order as `fences`. When absent, `height` and
  `stonePosts` apply all round, as in earlier plans. Each property can vary independently.

- **Car bodies (2026-12-28).** A car in `yard.plants` can store its catalog variant in `v` (`sedan`, `suv` or
  `pickup`) and its paint key in `color`. Both are optional strings. Missing or unknown values use the sedan
  and navy defaults respectively. Plot dimensions come from the variant and the existing `scale`. Older readers
  ignore both plot fields. Indoor cars use the existing furniture fields and retain their saved dimensions.

- **Electric cars (2026-12-27).** A car in `furniture` or `yard.plants` can have a `vehicle` object. Each of its
  fields is an optional entity id. `home` takes a tracker or binary sensor, `charging` a binary sensor, sensor or
  switch, and `control` a switch. The numeric sensors are `battery`, `power`, `remaining` and `range`. No readings
  or tracker coordinates are stored. The car's existing optional `name` is its display name on the dashboard.
  A car without links remains parked as before. Older readers show the car
  as static furniture or skip the unfamiliar plot model.

- **Climate appliances.** A device can name a heated room by `floorRoom` (its room id on this floor) instead of
  an item or opening. Without it the device controls no floor. A missing room leaves the device unplaced.
  Heating, fan and humidifier entities use the existing `furn` and `made` fields for appliances. An older
  reader may leave a heated floor out and show the appliances as ordinary furniture.

- **Floors (D-145, 2026-12-09).** `storey` names the floor the plan's own lists are (`id`, `name`, `level`: 0 the entrance
  floor, 1 the one above, −1 a basement; `haFloor`: its Home Assistant floor), and `storeys` holds every other floor with lists
  of its own (`wall`: its wall thickness and ceiling height, `view`: its home view in 3D, `rooms`, `openings`, `furniture`,
  `lights`, `sensors`, `sensorSkip`, `devices`, `onboarding`, `docArea`, `docBalcony`, `scaleBy`). Without them the plan is a
  home of one floor. A floor whose first outline took the size and place of the floor next to it has `scaleBy: 'floor'`
  (2026-12-10): its area no longer resizes it. Each floor has its own `source` too (2026-12-11): the AI build it was built by,
  and `source.shift` and `source.turn`, how far in metres it stands from where that build put it and how much it is turned (radians, counterclockwise round the build's origin, before the shift): lined up over the floor next to it. Scenes and the panel stay one for the whole home. An editor from before floors shows the floor whose
  lists are the plan's own and keeps the others as they are.
  File import checks that floor IDs are unique across `storey` and `storeys`. IDs are case-sensitive
  and match `[A-Za-z0-9_-]{1,64}` in full. An absent `storey` implies `main`. For example, `ground`
  and `basement` are preserved as written, including in references. Photos are stored separately.
- **Fronts in a style (2026-12-15).** A kitchen unit's, a built-in wardrobe's or a bathroom cabinet's (a vanity unit's, a
  tall bathroom cabinet's) `fronts` is the style of its fronts: `fluted`, `panel` (framed, with brass knobs) or `push`
  (handleless); a built-in wardrobe also `mirror`. A vanity unit's top, basin and tap go with its style. The editor sets it
  on all the kitchen units in a room at once, on all the built-in wardrobes in a room, and on all the bathroom cabinets in a
  room. Without it, or with a style the editor does not know, the fronts are plain, as before.
- **A sofa bed's style (2026-12-15).** A sofa bed's `style` is `scandi` (on oak legs), `low` (on a shadow plinth) or
  `chesterfield` (tufted leather on bun feet); its `v` still says whether it is folded or unfolded. Without it, or with a
  style the editor does not know, the sofa bed is the modern one, as before.
- **A plant's pot and three more plants (2026-12-16).** A potted plant's `style` is its pot: `fluted`, `basket` (coiled
  rope), `stand` (on an oak stand), `urn` (a classical footed urn) or `concrete` (a square planter); without it, or with one
  the editor does not know, the plant stands in its own ceramic pot, as before. Its `v` may also be `olive`, `peaceLily` or
  `spider`.
- **Detached buildings (2026-12-27).** Optional `buildings` holds settings for connected footprints across floors.
  Each record identifies a room by `floor` and `room` ids. Optional `main` keeps the main house selected as the source
  of defaults even after an extension. `name` overrides the label, `facade` is a six-digit hex colour with a leading
  hash and `height` sets the top floor wall height in metres (2.1–4.5). On a secondary building an absent `roof`
  follows the plan roof, `null` leaves it uncovered, and an object holds its own roof settings as below, excluding
  `solar`. The main roof stays in `plan.roof`. With no settings the shared roof, original wall finish and ceiling
  heights remain unchanged. This is additive in version 1.
- **A roof (2026-12-17).** `roof` is the home's roof, set in the "Outside" step: `form` (`gable`, `hip`,
  `shed` or `flat`), and optionally `pitch` (degrees; the form's usual one without it), `overhang` (the eaves, metres),
  `covering` (`shingles`, `tiles` for clay tiles, `concrete` tiles, `metalTiles` for steel pressed as tiles, `profiled` for
  a box-profile sheet, `metal` for standing seam, `corrugated` for a wavy sheet, or `slate`; clay tiles without it), `color`
  (the covering's colour, `#rrggbb`; the covering's usual one without it), on a flat roof `deck` (`bitumen`, `membrane`,
  `gravel` or `green`; bitumen without it), on a gable or hip roof `broken` (`true`: each slope steep up to a break and
  gentle above it, a gambrel or mansard roof, `pitch` being the gentle one), `ends` (a wing's end of its own shape: `at`, a
  point on that end's wall, and `kind`: `gable`, `hip`, `halfHip` for a gable cut off at the top by a small hip, or `dutch`
  for a hip with a small gable at the top; a broken roof reads `halfHip` as `gable` and `dutch` as `hip`), also on a gable
  or hip roof `gables` (since 2026-12-22: points, each on a side of the home the ridge is turned to, against its usual way
  along the longer side; that side stands upright, a gable. Without it, or in an editor that does not know it, the ridges
  run their usual way), on a shed roof
  `low` (a point on the wall it slopes down to), and `rooms`: an outdoor room the roof covers (`true`) or leaves open
  (`false`) against the usual (one with walls all round covered, one with a railing at some edge or a garden open), keyed
  by `"<floor id>/<room id>"`, and `own` (since 2026-12-23): the outdoor rooms with a roof of their own on posts, keyed the
  same way, each `form` (`shed` or `flat`) and on a shed one optionally `pitch` (degrees) and `low` (a point on the side it
  slopes down to; away from the house without it). An editor that does not know `own` covers such a room or leaves it open as
  usual. `solar` (since 2026-12-23) is the solar panels and the collectors that heat water on it: `blocks`, each `at` (its
  middle, `[x, y]`, metres: it lies on
  the slope under this point, moved so that as many of its panels as can have room), `rows` (1 to 8), `perRow` (the panels in
  a row, 1 to 16) and optionally `turn` (quarters: an odd number on a slope lays the panels on their long side; on a flat
  roof the rows face another side of the house than the one nearest to the south) and `kind` (since 2026-12-24: `black`, all
  black panels; the collectors that heat water `plate`, flat ones, `tubes`, vacuum tubes, `plateTank` and `tubesTank`, either
  with its tank over it, and `pool`, mats for a pool; without it, or with one the editor does not know, the usual blue
  panels), and optionally `power` and `energy`, the
  Home Assistant sensors of what the panels make (its Energy dashboard's solar sources without them), `water` (since
  2026-12-24: the temperature sensor of the water the collectors heat, or its `water_heater`) and `collector` (the
  temperature sensor of the collectors). An editor that does not know
  `solar` shows the roof without panels. The roof's shape is not kept: it is built from the walls each time. Without it the home has no
  roof, as before.
- **A flat or a house (2026-12-17).** `dwelling` is `flat` (a flat in a building) or `house` (a house of its own, which
  has the "Outside" step and a roof). It is asked with the floors when a home is started and changed in the settings.
  Without it, or with a value the editor does not know, a home with a `roof` or more than one floor is a house and any
  other a flat.
- **Switches (D-147, 2026-12-17).** `switches` keeps what the owner told of Home Assistant's switches, one entry per
  switch (`entity`): `kind`, what it powers (`light`, `media`, `vent`, `heat`, `laundry`, `boiler`, `kitchen`, `air`,
  `cold`, `network`, `water`, `aquarium` or `other`); `ask`, whether it asks before it is turned off (none: by its kind, a
  fridge's, the network's or an aquarium's do); `furn`, the item on the plan it powers, and `made` (true) when that item
  was put there for the switch (its kettle), so it goes when the switch is taken away; `at`, the spot (`[x, y]`, metres) of
  a switch of nothing on the plan (a pump), where its icon stands. A floor of a home of several has its own list. Without
  it, or for a switch not in it, the kind is guessed from the switch's icon and name each time; a kind the editor does not
  know is taken as `other`. An item a switch powers shows it in 3D, on or off; an editor that does not know `made` or `at`
  keeps the item as an item and the switch unplaced.
- **Garage doors (D-148, 2026-12-19).** A door's `garage` (true) makes it a sectional garage door: it lifts up under the
  ceiling as it opens, into the side its `swing` opens to (`out`: beyond its wall); its hinge side means nothing to it.
  Without it, a door is drawn as before; an editor that does not know it draws the door as a usual door or, wide and
  with no swing, as an opening.
- **Dashboard views (2026-12-20).** The main dashboard's optional `environment` is `standard` (the default) or `island`.
  The editor and card also accept the older `island-stars` value as an alias for `island` on all dashboards.
  All islands show creatures at night. On an island, `islandWeather` defaults to true and `islandSleigh` to false.
  The optional `dashboards` list holds additional views. Each has a unique, stable `id` (1–64 lowercase ASCII
  letters, digits or hyphens), a nonblank `name`, an `environment` and its own optional weather and sleigh flags. The
  card's `dashboard` setting selects a view by id. A missing view falls back to the main dashboard. All views share
  the same home, roof, scenes and panel layout. The editor still preserves `dwelling` for older readers.
  Optional `north` gives the clockwise angle from the top of the plan to north in degrees, from 0 inclusive to 360
  exclusive. It defaults to 0. Home coordinates stay out of the file. Older readers
  display the ordinary home and keep the extra fields.
- **Live places of an item from parts (2026-12-24).** `parts.live` (up to 6) marks where the item shows the entity it is
  linked to: a furniture item's `displayEntity`, a plant's `entity`. Each place has a `kind` and `at`, its middle on the
  item's surface in the item's own metres. `digits`, `bar` and `light` have a `size` [w, h], a `color` and an optional
  `tilt` in degrees (none: it faces the front). `digits` and `bar` may name the `value` they show, `state` or an
  attribute (`current_humidity`); without it, or when the entity has no such value, they show its state or first number.
  `digits` may have a `sample` for the catalog's picture, `bar` its own `min` and `max`, `light` `round` and its `off`
  colour. `turn` names the entries of `parts` that turn round an `axis` through `at` while the entity is on. A place that
  is wrong or of an unknown kind is left out, and the item draws without it. Older readers ignore `live`.
- **Wall art and device indicators (2026-12-20).** A picture's optional `printRGB` stores a 128 by 128 crop in
  row-major order, top first, as unprefixed base64 of 49,152 RGB bytes. Absent or unreadable prints use the catalog
  image. A smart model's optional `displayEntity` is a Home Assistant entity ID (domain and object ID). The model
  reads the state only, except for a garden light (`lampPost`, `treeSpot`, `wallLantern`, `festoon`) linked to
  an individual `light.*` entity. These fixtures can also switch the light and set supported brightness, colour
  and white temperature from the dashboard (2026-12-24). Their light sources follow the furniture geometry and
  stay warm and on without a binding. Older readers show the indicator only. Neither field contains a URL or a service command.
  Radiators, convectors, towel warmers and boilers accept `displayEntity` for a valve or heating output.
  An explicit reading overrides the thermostat or heating switch for the indicator. The signal can be a valve or cover, a switch,
  binary sensor or input boolean (on means open or heating), or a sensor, number or input number in percent.
  Missing or unavailable readings show an unknown state. With the field absent, the ordinary heating
  binding still applies. Older readers ignore this field on those heaters.
  A bed uses the existing `style` key for its bedding. Missing and unknown styles use the original arrangement.
  Older readers ignore the new fields and use a box for unrecognised furniture models.
- **Island time and weather (2026-12-20).** The main plan and each named dashboard can set an optional
  `islandTime` to `day`, `night` or an integer minute on the home's current date (0–1440, including the next
  midnight). Without it the island follows the sun. Optional `islandCondition` is `sunny`, `cloudy`, `rainy`,
  `snowy` or `fog`. Without it the island uses live weather. `islandWeather: false` hides both live and fixed
  weather. Neither field changes the forecast. Older readers ignore the two settings.
- **New Year mode (2026-12-20).** Optional `islandHolidays` on the plan or a named dashboard stores
  `enabled` (boolean), `from` and `to` (valid `MM-DD` dates, including `02-29`). Both endpoints count.
  The range repeats annually in the home's time zone, crossing January 1 when the start is later than the end.
  Without this field decorations are off and the legacy `islandSleigh` flag still controls year-round flights.
  Setting a schedule replaces the old flag. Older readers ignore the schedule.
- **Room buttons (2026-12-21).** A room's optional `buttonOrder` is its position among the whole home's dashboard
  buttons, a non-negative integer starting at zero. Rooms without a position follow in plan order, which also breaks
  ties. The room lists in the overview follow the buttons. Older readers ignore the field and keep plan order.
- **A climate device's line or dial (2026-12-22).** A dashboard layout (`panel`, of the plan or of a room) has an optional
  `views`: `row` (one line) or `dial` (the whole remote) by the entity id of a thermostat or an air conditioner. One that
  is not there follows its card: a line on a custom card and among several devices, the dial for one alone in a room's
  "Heating & air". A value that is neither counts as none. Older readers ignore the field.
- **How a door looks (D-150, 2026-12-22).** A door's optional `look` is the form and the colour of its leaf and its
  casing: `form` is `panel` (the default), `flat`, `strip` (flat, with a narrow strip of glass), `insert` (frosted glass
  over a panel), `frosted` (a sheet of frosted glass in a frame), `loft` (glass in a thin frame) or `window` (a front
  door with a low window at its top); `color` (`#rrggbb`) is the paint, or the tint of the wood; `tex` is the wood (`oak`, `walnut` and the other
  surfaces). Without them a door is white and panelled (`loft`: black), as every door was before. A form, colour or wood
  that is not known counts as none. Windows, doors with `glass` and garage doors do not read it. Older readers draw white
  doors and frames.
- **One's own view for a press (D-162, 2026-12-25).** A room's optional `press` is what the 3D does when the room is pressed
  on the dashboard, and its optional `devicePress` the same for devices, by the entity id (a lamp with none: its `id`); a
  device is in one room's list only. `view` is a view as in the plan's `view`, with its target `t` counted from the centre of
  mass of the room's outline: metres along the plan's x, up, and against the plan's y. Optional
  `turn` (`left` or `right`) is the way the home turns there, the shortest without it; optional `pace` is `slow`, `fast` or
  `cut` (at once), the usual one without it. Turning or scaling the plan changes the views with it. Without them a room is
  shown at an angle picked for it and a device leaves the 3D alone, as before. Older readers ignore the fields.
- **Facade lighting (2026-12-24).** Optional `plan.facadeLights` is the whole home's list of wall-mounted lights.
  Absent means none. Each has its own `id`, a `kind` (`cylinder`, `cube`, `blade`, `coach`, `spot`, `flood`, `pir`,
  `twin`, `wash`, `eaves`), `floor` (storey id, `main` for a single floor without an id), `room` (room id), `edge`
  (zero-based), `at` (fraction along the edge) and `height` (mounting centre above that floor in metres). The outer
  wall face supplies the position and direction. A light with no suitable wall or an unknown kind is left undrawn.
  Optional `span` and `range` are metres. `yaw`, `tilt` and a second head's `yaw2`, `tilt2` are degrees right of the
  outward normal and above horizontal. `spread` is the full beam angle in degrees. Defaults follow the model.
  Optional `intensity` and `brightness` default to 100 percent, `body` and `tint` are #rrggbb. A dark housing and
  warm white (`kelvin`, default 3000) are used without colours. Optional `entity` names one light or switch, `motion`
  a read-only binary sensor. Reported brightness and colour take precedence. Older readers ignore the list.
- **Plot (2026-12-24).** Optional `plan.yard` belongs to the whole home. Its absence means no plot.
  Existing plans need no conversion and older readers ignore it. The boundary is a simple polygon of 3–128
  points in plan metres without a repeated closing point. Its perimeter is at most 1200 m. `surface` names
  the ground finish (grass, paving, gravel, bark, sand, concrete or deck). `fences` gives one style per side
  starting at the matching vertex (none, slats, picket, wood, brick or mesh). `height` is in metres (0.4–3).
  `stonePosts` selects masonry posts. The following three lists may be empty.
  - `gates` (up to 64) holds `edge` (zero-based), `at` (metres along it to the centre), `width` in metres
    (0.6–10) and `kind` (slide, swing, wicket or boom). Openings leave at least 0.36 m to corners and each
    other. Optional `reverse` defaults to false; a sliding gate with no room for its leaf that way opens the other way.
    Optional `open` defaults to 0 percent. An optional `entity`
    (cover or binary sensor) takes precedence over this preview value.
  - `beds` (up to 64) each have a `polygon` inside the plot and a `surface`, in drawing order. Optional
    `ramp` makes the patch slope down: `edge` (zero-based) is its low side and `drop` (0.2–6 m) is how far
    below the yard it falls; the ground is cut under it and the sides close the trench. Older readers ignore it.
  - `plants` (up to 300) includes vegetation, outdoor furniture, pools and structures placed on the plot.
    Entries have a unique `id`, catalog `model`, centre `point` in plan metres, `scale` as
    a factor (0.3–3), `rotation` in degrees and an optional `entity` (switch for a fountain). Unknown models
    are retained and skipped when drawing. The user's own model has `model: "parts"`, with the thing itself in
    `parts` (the same as a furniture item's) and optionally its `name`; its `entity` is any entity its live places show.
    Furniture placed through the catalog stays in its floor's furniture.

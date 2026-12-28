# Devices

The **Devices** step puts Home Assistant's climate devices, curtains and blinds on your plan, so that the 3D shows them
as they are: the air from a running air conditioner, curtains opening and closing. The same step places door and window
sensors, garage door openers and switches; they have their own pages:
[Doors, windows and garage doors](doors-and-windows.md) and [Switches and smart plugs](switches.md). **Devices** is in
the row of steps at the top of the editor. The setup (**Run setup**) asks about devices after the lights.

<!-- picture: the Devices step, the list by area with an air conditioner and two blinds, their round icons on the plan -->

## What the list shows

On a plot with [separate buildings](roof.md#detached-buildings), choose the garage to list
its devices and models. The editor uses the position of a placed item and the Home Assistant area of an
unplaced device. Tap the highlighted building name again to find devices without an area.

The list on the left has a section for each Home Assistant area: first the areas of your rooms, in the plan's order,
then **No area**, then areas that no room is linked to. A section's count includes placed devices and models
with at least one link. A switch you can place separately is optional and stays out of the section count.

Each row has the device's icon, its name and what it is doing now, for example “Cool · 22°”, “40% open” or **Closed**
(**No connection** when Home Assistant has no state for it). A placed device has a tick. Curtains, blinds and door or
window sensors not placed say **not in the model**, or **no window** for curtains whose room has no window or glass door;
the other devices only have no tick.

| Home Assistant entity                                               | In Devices                                                    |
| ------------------------------------------------------------------- | ------------------------------------------------------------- |
| `climate` with a mode that cools (`cool`, `dry` or `fan_only`)      | a wall unit or a thermostat |
| `climate` that only heats (a thermostat, a boiler)                  | a thermostat, heater or heated floor |
| `fan` | a fan, extractor, ventilation grille, range hood or air purifier |
| `humidifier` | a humidifier or dehumidifier, according to its device class |
| `cover` of class `curtain`                                          | curtains: go on a window or a glass door                      |
| `cover` of class `blind`, `shade` or `shutter`                      | a roller blind: goes on a window or a glass door              |
| `binary_sensor` of class `door`, `window`, `opening`, `garage_door` | see [Doors, windows and garage doors](doors-and-windows.md)   |
| `cover` of class `garage`, or named for a garage                    | a garage door opener: see the same page                       |
| `switch`                                                            | see [Switches and smart plugs](switches.md)                   |

A `cover` with no class becomes curtains or a roller blind by its name (see
[With Home Assistant](#with-home-assistant)).

## Link a model already on the plan

On the current floor, **Devices** also lists models you can link in **Furniture**. These include cars,
chargers, home batteries, heating equipment and custom models with a live display. Look in the room
where the item stands. A room without a Home Assistant area has its own heading. For an item outside all rooms,
look in its source's area or under **No area**.

1. Click the row or its round icon on the plan. The item's outline lights up and its settings open.
   A model with no link says **Not linked** and offers **Set up**.
2. Choose the source. For example, pick **Status entity** for an **EV charger**, or link the
   [readings of an electric car](furniture.md#link-an-electric-car). The car takes one row even when it shows
   its battery, charging status and power together. A heater already on a thermostat's row keeps its valve
   setting there too.
3. The row follows Home Assistant. A warning marks a missing or unavailable source. Select the row to see
   which source needs attention. Other readings stay visible.

Choose **None** to clear a link. The same change appears in **Furniture**, where you can also move or remove
the item. A switch used by a model, even one shared by a car and its charger, is no longer offered for separate
placement. Clearing the last link makes it available again. Existing switch placements stay editable.

## Put heating, humidity and ventilation on the plan

1. In **Devices**, find the device in its area. The chip below the name shows the suggested model.
   Tap it to open **Choose a model**. For example, a fan may be an **Air purifier** or an **Extractor fan**.
2. Choose the model, or tap the row to use its suggestion. Matching free items in **Furniture** are outlined.
3. Tap an outlined item to link it. To make a new one, tap where it goes. Wall models such as a **Radiator**
   and a **Ventilation grille** snap to the nearest wall. A **Humidifier** can stand on the floor or on the
   table or counter you tap. You can also drag the row onto the plan.
4. For **Underfloor heating**, tap inside the room. One thermostat can heat the room's floor. Its icon is
   inside the room and follows the room as you edit its walls. Drag the icon into another room to move it.

To replace a model, tap its chip and choose the new one, then tap its place. Until you do, the old link stays.
Press Esc or tap **Cancel** to keep it. A model made for the device goes when you replace or remove it.
A piece you placed yourself stays. A model already linked to another device or switch is unavailable.

In **Preview** or on the dashboard, tap a linked climate appliance in the current floor's 3D view to
open its room and bring its controls into view. A thermostat opens its full remote. This requires the
room's climate controls to be visible. The tap sends no command.

Zoom in to see the moving parts of linked heating, humidity and ventilation appliances.
In the overview, compact models show their state with steady colour. As you zoom in, displays
such as the thermostat dial show readings. Once an appliance is over 100 pixels across or tall and takes at least an
eighth of the view's shorter side, the full model appears with motion where supported. The overview can stay still between Home Assistant updates.
Underfloor heating keeps its steady tint at every scale.

In 3D, a working heater glows warm and a heated floor takes on an amber tint. A fan or extractor spins at the reported speed,
a grille blows air into the room and a dehumidifier draws air into its grille while drying.
Heating follows `hvac_action` when available. Without it, only the `heat` mode shows heat.

### Thermostats in 3D

If a thermostat also cools and appears as an air conditioner, tap its model chip in **Devices**,
choose **Thermostat** and tap the wall. The other way round, a thermostat that cools can be shown as an air conditioner:
choose **Air conditioner** there.

The big number is the target. A white tick marks the room reading. The smaller line shows the room
temperature and humidity when available. An arrow leads from measured to target humidity. With two
temperature limits, the orange dot marks the lower limit and the blue dot marks the upper one.
In dry mode a humidity target takes the centre and the scale switches to percent.

A flame means heat, a snowflake means cooling, a drop means drying and a fan means ventilation.
The moving light follows reported activity. A pause means the equipment is idle. If Home Assistant
only reports the selected mode, its symbol stays still. The lower label shows the mode or preset.
Sleep dims the glass. Bars show low, medium or high fan speed and arrows show active swing axes.
A power symbol means off. A crossed-out signal means the readings are unavailable.

### Air purifiers in 3D

The large percentage on the curved glass and the dial on top show fan speed. The mint arc fills as
speed increases. The rotor and the rising air move faster too. At 0% the display stays on in amber,
with the rotor stopped. Switching off darkens the glass. A crossed-out fan means **Unavailable**.
With just a power state the glass shows a power symbol and no invented percentage.

The lower line shows the preset reported by Home Assistant. A sleep, night, silent or quiet preset dims
the display and floor glow. **Mode**, **Oscillation** and **Rotation** appear in **Heating & air** when
the running device offers them. Oscillation sweeps the air from side to side. Reverse rotation turns the
blades the other way. A manual speed change can clear the preset.

If the purifier has one visible PM2.5 sensor on the same Home Assistant device, the glass also shows
its reading in µg/m³. The strip beneath the display follows the reading while running, using the room
sensor colours (mint up to 15, amber above 15, coral above 35). With no usable reading, the number
disappears and the strip shows operating state alone. A room sensor on another device is never substituted.

### Extractor fans and range hoods in 3D

Three moving trails show where the air goes. They converge on the wall fan or rise from the cooktop into the hood.
The fan spins up and coasts to a stop. The hood lights its work surface.

When Home Assistant reports a speed, the fan's green ring fills around the blades. Both styles of range hood
show the percentage and a matching light strip along the front. Changing speed changes the pace of the air
and blades. A simple [switch](switches.md) lights the whole ring or strip without a percentage.

At zero speed or when the device is unavailable, the indicators and trails go dark. With reduced motion
enabled, the lights and stationary trails still show which appliances are running.

### Reading a humidifier in 3D

The green ring on the lid stays lit while the humidifier is on. The higher the humidity target within the
device's range, the brighter the ring. The target percentage wraps around the tank, with the action symbol
on the base. The label turns around the tank as you orbit the room. From directly above, tilt the view to
read the side. Zoom out and a simpler model takes its place: it keeps the target percentage, and from further away only
a band in the colour of its state. Tap the appliance to find its
controls and the measured humidity under its name.

| What you see | What the device reports |
| --- | --- |
| Filled drop and rising mist | **Humidifying** |
| Pause bars and a softer glow, with the ring still lit | **Idle**, including when the action says off while power is on |
| Hollow drop | **On**, with no recognized action |
| Airflow symbol | **Drying** |
| Dark ring, no label | **Off** |
| Crossed-out drop, no glow | **Unavailable**, including an unknown or missing state |

A missing target leaves just the symbol. A humidifier connected through a simple [switch or smart plug](switches.md)
shows mist whenever the switch is on.

### Reading a dehumidifier in 3D

The large percentage on the glass is the target. Looking down, you can also read it on the lid. The smaller
percentage beside the drop is the measured humidity. Each value appears only when reported. The device's
mode appears beside the action symbol. In **Heating & air**, **Mode** lists the choices the device offers
while on. A read-only mode appears in the status instead.

- Mint light and air entering the grille mean **Drying**. With reduced motion the trails stay still.
- Amber light and pause bars mean **Idle**. For instance, at 56% humidity a device set to 65% can wait.
- A blue power symbol means the device is on without an action. A smart plug alone cannot confirm drying.
- The glass goes dark when off. An orange crossed drop means **Unavailable**. Neither shows old readings.

The `sleep` mode dims the light. While drying, `sleep` and `eco` slow the trails and `boost` speeds them up.
This illustrates the selected mode. The motion does not measure fan speed.

## Show which heaters are running

The indicator glows red when the linked thermostat reports heating or preheating and goes dark while
it is idle. If the thermostat only reports a mode, **Heat** lights the line. A linked heating switch can
also turn it on and off. A temperature setting alone does not tell you how much power the heater uses.

For a separate reading, select the heater in [Furniture](furniture.md). Choose **Radiator valve** on
a radiator or **Heating level** on a convector, towel warmer or boiler. You can use a water valve,
a valve reported as a cover, an on/off signal or a percentage reading. At 50% half the line lights up.
A missing reading shows a short violet mark.

The separate reading takes priority even when the thermostat requests heat. The link reads the state
only and leaves the thermostat controls available. Changing the target temperature changes the glow
once the linked entity reports a new value.

On a **Boiler**, three white waves mean heating. The red line fills in proportion to the percentage shown on
the glass panel. With only an on/off signal the line lights in full and the percentage
stays blank. A white dot means the thermostat reports idle. The panel goes dark when switched off.
A violet dash means the signal is missing. Zoom out to see just the line on the panel.

## Place devices automatically

1. Link each room to its Home Assistant area (see [Rooms and areas](areas.md)).
2. Open **Devices**.
3. Click **Place automatically** at the top.

A note says how many went on the plan, for example **Placed 3 devices. Move any that are off.** Each device goes into
the room linked to its area:

- A named heated floor goes to its area's room when the choice is unique. Other heaters, fans and humidity
  devices use matching free furniture already there. Two possible matches wait for you to choose. A generic
  thermostat can use a single radiator or convector when there is no thermostat model.
- **An air conditioner** takes an **Air conditioner** that already stands in the room (put there in **Furniture** or by
  an AI build). With none there, a new one hangs high in the middle of the longest free stretch of wall: at least 90 cm
  long, clear of windows, doors, tall furniture and other air conditioners.
- **Curtains and blinds** go on the room's windows, one per window, from the left as seen from the room. A room with one
  window and several covers shares it between them, in the order of their names (see below). A room with no window uses
  its glass doors. Curtains or a roller blind already hanging at a window are taken before a new one is made. A cover
  named for a door or a balcony ("Balcony door blind") takes the one already hanging on a glass door.

The button shows only while it has something to place. It skips a device with no area, a device whose area no room is
linked to, and curtains whose room has no window or glass door. Before it changes anything, **Version history** keeps a
copy named **Before auto-placing devices**.

## Place a device by hand

1. Open **Devices**.
2. Tap the device's row. The top bar says what to tap: **Click a wall to place the air conditioner** or **Click a
   window**, and the spots that fit are highlighted on the plan.
3. Tap the spot:
   - an air conditioner: a wall. Inside a room, its nearest wall; outside, the nearest wall within 1.2 m. A new 80 cm
     air conditioner hangs high on that wall, facing into the room.
   - curtains or a blind: a window or a glass door.

With a mouse you can also drag the row onto the plan. A tap that misses keeps the device waiting. To stop, tap
**Cancel** in the top bar or press Esc.

Curtains you place are 30 cm wider than the window and reach from the floor to just under the ceiling. A roller blind is
as wide as the window and hangs from just above it to the sill. Placing by hand always brings a new model; to use
curtains or an air conditioner already on the plan, use **Place automatically**.

## Move a device

Drag its round icon on the plan.

- An air conditioner slides along the walls as you drag, into any room. It keeps its size and colour.
- Curtains or a blind jump to the window or glass door under the pointer and take its width.
- Dropped anywhere else, the device stays where it was.

## Several covers on one window

Two or more covers of one kind on the same window or glass door share it: equal sections side by side, from left to
right as seen from the room. One you add or move there goes on the right. Take one away, or move it to another window,
and the others widen again. Curtains and a roller blind are not sections of each other: the curtains hang in front of
the blind.

## Remove a device

1. Tap its icon on the plan, or its row in the list. A bar shows its name, what it is doing and a bin.
2. Tap the bin (**Remove from model (Delete)**), or press Delete or Backspace.

The air conditioner or curtains that the step made for the device go with it. A model that was on the plan before (from
**Furniture** or an AI build) stays as furniture. ⌘Z / Ctrl+Z brings it all back. The device keeps its tiles on the
dashboard: they come from its area.

## The setup's Devices step

After **Lights**, when Home Assistant has devices or switches in the areas of your rooms, the setup asks, for example:
**Home Assistant has 2 air conditioners, 3 curtains. Show them in the model?**

- **Skip** leaves devices for later and goes on to the sensors. **Devices** in the top bar works at any time.
- **Show** places everything it can, as **Place automatically** does, and opens **Devices** with **Check where the
  devices are, and what each switch powers.** Drag any that are off into place, then click **Done**.

When an AI build in Home Assistant has already placed devices, the setup opens the step for you to check instead of
asking.

## Robot vacuums

A robot vacuum (a `vacuum` entity) is not placed in **Devices**: its dock is a piece of furniture.

1. Open **Furniture**.
2. Add a **Robot vacuum** (under **Laundry & cleaning**) where its dock stands. See [Furniture](furniture.md).

One robot and one dock need nothing more. With several, each robot takes the dock in the room linked to its area, and
any left over pair with the free docks. A dock with no robot stays still.

## In 3D and on the dashboard

The 3D (the editor's 3D view, **Preview** and the dashboard) shows the devices placed on the plan:

- **Air conditioner:** while it is on, ribbons of air and specks of dust flow forward and down from under it, in the
  mode's colour: light blue for cooling, warm orange for heating, lilac for drying, turquoise for fan only, green for
  auto. A higher fan speed makes them faster. Off, no air.
- **Curtains and blinds:** curtains draw to the sides and gather at the edges; a blind rolls up into its cassette. They
  move at a motor's usual pace (curtains about 10 seconds from open to closed, a blind about 20) and glide on between
  Home Assistant's reports. With reduced motion set on your device, they jump. A cover with no state in Home Assistant
  is drawn closed.
- **A robot vacuum** leaves its dock while Home Assistant says `cleaning` and sweeps the rooms in lanes around the
  furniture, at about 30 cm a second. `returning` or `docked` takes it home; `paused`, `idle` or `error` leaves it where
  it is. With reduced motion it stays on the dock.

<!-- picture: a bedroom in 3D, the air conditioner's blue airflow, the curtains half open -->

On the dashboard (the Home Twin panel and card, and **Preview**), every device of a room's area has its controls, placed
or not:

- **Now** has a chip **Air conditioner** while one runs (**Air conditioners** and a count for several) and **Curtains
  open** while any curtain or blind is open.
- In **Lights & climate**, a room's tile has a round button for each curtain, or one for all of them when the row is
  full: it opens them all when all are closed, else closes them. The air conditioner's power button is at the right.
  While it runs, a line under the tile shows the target temperature and what it is doing, with − and + to change it by
  its step.
- On the room's page, tap a thermostat or air conditioner's name to expand its remote.
  Drag the dial or use − and + for a single target. With a range, move **Lower target** and **Upper target**
  separately. The limits cannot cross. The remote sends both together when you release a slider.
  Depending on the device, the remote also offers **Turn on**, **Turn off**, **Mode**, **Preset**,
  **Target humidity**, **Fan** and **Swing**. Some devices have separate vertical and horizontal controls.
- Fans and humidity devices show power and, when supported, − and + for speed or target humidity in percent.
  Current humidity appears under the name beside the reported action. The controls use the reported humidity step when available. A device already on the room's own custom card
  stays there. For an unavailable device the buttons are disabled.
- Each curtain or blind has a tile with its state (**Open**, **Closed**, **Opening…**, **Closing…** or how far open; a
  blind: **Raised**, **Lowered**, **Raising…**, **Lowering…**), buttons to open, stop and close (raise, stop and lower
  for a blind) and a slider for its position, sent when you let go. With no state it shows **Device unavailable**.
- **Cleaning** lists each robot vacuum with what it is doing and one button: **Start cleaning**, **Pause** or
  **Continue**. Tap its name for **Return to dock**. A robot Home Assistant has no state for shows in **Security**
  instead.

The gear in the panel of a device you picked sets [what the 3D shows when the device is
pressed](dashboard.md#choose-what-the-3d-shows-on-a-press).

## With Home Assistant

- Fans use `fan.turn_on`, `fan.turn_off` and the controls supported by each entity, including
  `fan.set_percentage`, `fan.set_preset_mode`, `fan.oscillate` and `fan.set_direction`. Humidity devices
  use `humidifier.turn_on`, `humidifier.turn_off`, `humidifier.set_humidity` within the reported limits and
  `humidifier.set_mode` when modes are supported.
- Devices takes its air conditioners and covers from the `climate` and `cover` entities. Hidden entities and those with
  an entity category are left out. A device's area is its own or its Home Assistant device's.
- A `climate` entity cools when its `hvac_modes` include `cool`, `dry` or `fan_only`. Without modes, the name decides:
  "thermostat", "boiler", "radiator", "heating" and the like make it a heater.
- A `cover` with no class is read by its name, in the editor's eleven languages: blind, roller, shade, shutter or venetian
  make a roller blind; garage, gate, awning, damper, valve or tap make it no window cover; any other name makes
  curtains. Classes `gate`, `door`, `damper`, `window` and `awning` are not window covers. To change what a cover is,
  set its class in Home Assistant (in the entity's settings, "Show as"), then place it again.
- The remote uses `supported_features`, the choices the device lists and its current readings.
  It reads `temperature` or `target_temp_low` and `target_temp_high`, `current_temperature`,
  `humidity`, `current_humidity` and `hvac_action`. It uses the temperature unit, limits and step
  reported by Home Assistant. Without temperature limits or step it uses 7–35 °C in half degrees
  or 45–95 °F in whole degrees. Humidity uses `min_humidity`, `max_humidity` and `target_humidity_step`.
  The `climate` actions are `turn_on`, `turn_off`, `set_temperature`, `set_hvac_mode`, `set_humidity`,
  `set_fan_mode`, `set_preset_mode`, `set_swing_mode` and `set_swing_horizontal_mode`.
- A cover's position is its `current_position`; without one, `open` and `opening` count as open. Its tile calls
  `cover.open_cover`, `cover.close_cover`, `cover.stop_cover` and `cover.set_cover_position`.
- A robot calls `vacuum.start`, `vacuum.pause` and `vacuum.return_to_base`.

In the plan file, placed devices are in `devices`, each with its `entity` and the item it is (`furn`); `made: true`
marks an item made with the device, which goes when the device is removed. See the [plan format](../plan-format.md).

## Good to know

- A whole-home thermostat named "thermostat", "ecobee" or "Nest" is not hung as a wall unit by **Place automatically**,
  though it cools. You can place it by hand.
- Each floor of a home of several floors keeps its own devices. A device placed on one floor is not offered on another.
- A device with no area can be placed by hand and shows in 3D, but its tile is on no room's page. Add it to a room's
  **Custom card** (see [The dashboard](dashboard.md)).
- After an [AI build](ai-build.md) in Home Assistant links the rooms, each device goes onto the air conditioner or
  curtains the video showed in its room. Nothing new is hung: **Devices** places the rest.
- In **Link rooms**, when you give a linked room another area or swap two rooms' areas, a device on curtains or an air
  conditioner that was on the plan before it moves to the one in its own area's room, where there is one.
- If you delete the device's curtains or air conditioner in **Furniture**, the device is no longer in the model: place
  it again.
- A device gone from Home Assistant no longer moves in 3D. Its curtains or air conditioner stay as furniture.
- Cameras, water valves and leak sensors are not placed on the plan: they show in the dashboard's **Security**.

## Questions

**How do I show a radiator instead of a thermostat?** Tap the model chip under the device name, choose
**Radiator**, then tap the radiator already in the room or the wall where it belongs.

**Place automatically does nothing for my curtains.** Check that the curtains' area is linked to a room and that the
room has a window or a glass door in its walls. The button shows only while it has something to place.

**My blinds show as curtains.** The cover has no class and its name does not say blind. Set its class to `blind`,
`shade` or `shutter` in Home Assistant, remove it in **Devices** and place it again.

**How do I put two blinds on one window?** Place both on the same window. They share it side by side, the second on the
right.

**The curtains do not move in 3D.** Check that they are placed (a tick on their row) and that Home Assistant has a state
for them: one with none is drawn closed.

**My robot vacuum stays on its dock.** It moves only while Home Assistant says `cleaning`, and only with a **Robot
vacuum** dock on the plan. With reduced motion set on your device, it stays on the dock.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

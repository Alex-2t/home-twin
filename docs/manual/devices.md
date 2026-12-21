# Devices

The **Devices** step puts Home Assistant's air conditioners, curtains and blinds on your plan, so that the 3D shows them
as they are: the air from a running air conditioner, curtains opening and closing. The same step places door and window
sensors, garage door openers and switches; they have their own pages:
[Doors, windows and garage doors](doors-and-windows.md) and [Switches and smart plugs](switches.md). **Devices** is in
the row of steps at the top of the editor. The setup (**Run setup**) asks about devices after the lights.

<!-- picture: the Devices step, the list by area with an air conditioner and two blinds, their round icons on the plan -->

## What the list shows

The list on the left has a section for each Home Assistant area: first the areas of your rooms, in the plan's order,
then **No area**, then areas that no room is linked to. A section's count says how many of its devices are on the plan.

Each row has the device's icon, its name and what it is doing now, for example “Cool · 22°”, “40% open” or **Closed**
(**No connection** when Home Assistant has no state for it). A placed device has a tick. One not placed says **not in
the model**, or **no window** for curtains whose room has no window or glass door.

| Home Assistant entity                                               | In Devices                                                    |
| ------------------------------------------------------------------- | ------------------------------------------------------------- |
| `climate` with a mode that cools (`cool`, `dry` or `fan_only`)      | an air conditioner: goes on a wall                            |
| `climate` that only heats (a thermostat, a boiler)                  | not listed: it has no model; its remote is on the room's page |
| `cover` of class `curtain`                                          | curtains: go on a window or a glass door                      |
| `cover` of class `blind`, `shade` or `shutter`                      | a roller blind: goes on a window or a glass door              |
| `binary_sensor` of class `door`, `window`, `opening`, `garage_door` | see [Doors, windows and garage doors](doors-and-windows.md)   |
| `cover` of class `garage`, or named for a garage                    | a garage door opener: see the same page                       |
| `switch`                                                            | see [Switches and smart plugs](switches.md)                   |

A `cover` with no class becomes curtains or a roller blind by its name (see
[With Home Assistant](#with-home-assistant)).

## Place devices automatically

1. Link each room to its Home Assistant area (see [Rooms and areas](areas.md)).
2. Open **Devices**.
3. Click **Place automatically** at the top.

A note says how many went on the plan, for example **Placed 3 devices. Move any that are off.** Each device goes into
the room linked to its area:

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
- On the room's page, each air conditioner and thermostat has a remote: a dial (drag its knob), − and +, **Turn on** or
  **Turn off**, **Mode** and, when it has fan speeds, **Fan**. The top of the dial says what it is doing (**Cooling**,
  **Heating**, **Target reached**…); under the number, the temperature it measures.
- Each curtain or blind has a tile with its state (**Open**, **Closed**, **Opening…**, **Closing…** or how far open; a
  blind: **Raised**, **Lowered**, **Raising…**, **Lowering…**), buttons to open, stop and close (raise, stop and lower
  for a blind) and a slider for its position, sent when you let go. With no state it shows **Device unavailable**.
- **Cleaning** lists each robot vacuum with what it is doing and one button: **Start cleaning**, **Pause** or
  **Continue**. Tap its name for **Return to dock**. A robot Home Assistant has no state for shows in **Security**
  instead.

## With Home Assistant

- Devices takes its air conditioners and covers from the `climate` and `cover` entities. Hidden entities and those with
  an entity category are left out. A device's area is its own or its Home Assistant device's.
- A `climate` entity cools when its `hvac_modes` include `cool`, `dry` or `fan_only`. Without modes, the name decides:
  "thermostat", "boiler", "radiator", "heating" and the like make it a heater.
- A `cover` with no class is read by its name, in the editor's eleven languages: blind, roller, shade, shutter or venetian
  make a roller blind; garage, gate, awning, damper, valve or tap make it no window cover; any other name makes
  curtains. Classes `gate`, `door`, `damper`, `window` and `awning` are not window covers. To change what a cover is,
  set its class in Home Assistant (in the entity's settings, "Show as"), then place it again.
- The remote reads `temperature`, `current_temperature`, `min_temp` and `max_temp` (7 and 35 when not given),
  `target_temp_step` (0.5 when not given), `hvac_action`, `fan_mode` and `fan_modes`. It calls `climate.turn_on`,
  `climate.turn_off`, `climate.set_temperature`, `climate.set_hvac_mode` and `climate.set_fan_mode`.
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
  **Favorites** (see [The dashboard](dashboard.md)).
- After an [AI build](ai-build.md) in Home Assistant links the rooms, each device goes onto the air conditioner or
  curtains the video showed in its room. Nothing new is hung: **Devices** places the rest.
- In **Link rooms**, when you give a linked room another area or swap two rooms' areas, a device on curtains or an air
  conditioner that was on the plan before it moves to the one in its own area's room, where there is one.
- If you delete the device's curtains or air conditioner in **Furniture**, the device is no longer in the model: place
  it again.
- A device gone from Home Assistant no longer moves in 3D. Its curtains or air conditioner stay as furniture.
- Cameras, water valves and leak sensors are not placed on the plan: they show in the dashboard's **Security**.

## Questions

**My heating thermostat is not in Devices.** A `climate` entity that only heats has no model to place. Its remote is on
its room's page of the dashboard, with a flame on its button in **Lights & climate**.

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

# Switches and smart plugs

A Home Assistant switch (a relay, a smart plug, a wall switch) is only on or off. What matters is what it powers, so
Home Twin gives every switch a kind: a light, a TV, heating, a kitchen appliance, the network… A switch that powers a
light is set up in the **Lights** step, like your other lights. Any other switch is set up in the **Devices** step,
where you can put it on the thing it powers so that the 3D shows that thing on or off. Every switch that is not a light
also gets a tile on its room's page of the dashboard, placed or not. **Lights** and **Devices** are in the row of steps
at the top of the editor; the setup (**Run setup**) asks about devices after the lights.

<!-- picture: the Devices step, a list of switches with their kind chips, a kettle and a towel rail outlined on the plan -->

If a switch already supplies a [model's status or control](devices.md#link-a-model-already-on-the-plan),
select the model in **Devices** to see that link. The switch is skipped by **Place automatically** and is
not offered as a spare switch while any model uses it. This leaves its dashboard tile unchanged.

## Tell Home Twin what a switch powers

Home Twin guesses the kind from the switch's icon and name (see [With Home Assistant](#with-home-assistant)). To set it
yourself:

1. Open **Devices**.
2. Find the switch in the list, under its Home Assistant area. The chip on its row shows the kind, or **Choose** when
   Home Twin does not know it.
3. Tap the chip. The list **What does it power?** opens.
4. Tap one: **Light**, **TV or computer**, **Ventilation**, **Heating**, **Laundry or dishes**, **Water heater**,
   **Kitchen appliance**, **Air purifier**, **Fridge or freezer**, **Network**, **Pump or watering**, **Aquarium** or
   **Something else**.

The row's icon, the tile on the dashboard and the model the switch puts on the plan follow the kind. A switch already
placed on the plan has the same chip in the bar above it when you tap its icon.

If you pick **Light**, the switch becomes a light: it leaves Devices, a note says **“Name” is a light now: it’s in
Lights.**, and **Open Lights** takes you there to place it like any other light (see [Lights](lights.md)).

## Move a switch between Lights and Devices

A switch Home Twin takes for a light, or one it cannot tell, is offered in **Lights** with the word _switch_ and an
**It's a light** button. A switch whose kind is not known is listed in **Devices** too, until you say what it is.

1. Open **Lights**.
2. Find the switch's row. Switches whose names look like something else are folded under **Other switches · N**; the
   search box (**Find a light or switch**) finds them too.
3. Point at the row: a ✕ shows at its end. On a touch screen it is always there.
4. Click ✕ (**Not a light**). The switch moves to **Devices** as **Something else**.
5. In **Devices**, tap its chip and pick what it powers.

To go the other way, pick **Light** in the switch's chip in Devices, or tap **It's a light** on its row in Lights.
Either way, its icon or the item it put on the plan comes off the model.

A switch made a light by mistake goes back to the switches:

- not placed yet: point at its row in **Lights** and click ↶ (**Not a light: back to the switches**); on a touch screen
  ↶ is always there;
- placed: select the light and tap the bin (**Delete**).

Its kind is then guessed again from its icon and name.

## Put a switch on the thing it powers

A switch needs no place: its tile is on its room's page anyway. Placing it lets the 3D show the thing on or off.

1. Open **Devices**.
2. Tap the switch's row. A note under the row says what to tap, and the items of its kind on the plan are outlined (a
   towel rail for a towel rail's switch).
3. Tap the spot on the plan:
   - on an outlined item: the switch powers that item;
   - anywhere else: the switch's own model appears there, for example **Click where it stands: its model (Kettle)
     appears there and shows when it’s on.**;
   - a switch with no model (a pump, **Something else**, one whose kind is not known) puts its icon on that spot.

With a mouse you can also drag the row onto the plan. To stop, tap the row again, tap **Cancel** or press Esc.

<!-- picture: placing a kitchen switch, the kettle's dashed outline standing on a kitchen counter -->

The model comes from the kind, or from the switch's name (or its Home Assistant device's name) when it names one:

| Kind              | Model put on the plan | Picked by the name instead                                                   |
| ----------------- | --------------------- | ---------------------------------------------------------------------------- |
| TV or computer    | TV                    | Monitor, PC tower, printer, soundbar, floor speaker                          |
| Ventilation       | none: its icon        | Range hood, standing fan, extractor fan in a bathroom or toilet |
| Heating           | none: its icon        | Towel warmer, radiator, convector heater, electric fireplace                 |
| Laundry or dishes | Washing machine       | Dishwasher, dryer                                                            |
| Water heater      | Water heater          | Boiler (a gas boiler)                                                        |
| Kitchen appliance | Kettle                | Coffee machine, microwave, stove                                             |
| Air purifier      | Air purifier          | Humidifier, dehumidifier                                                                   |
| Fridge or freezer | Refrigerator          | Chest freezer                                                                |
| Network           | none: its icon        | Network cabinet (a server, a NAS, a rack)                                    |
| Aquarium          | Aquarium              | —                                                                            |

A kettle, coffee machine, microwave, TV, monitor, printer, speaker, soundbar or humidifier stands on top of the
furniture you tap (a counter, a TV stand). Any other model, or a small one tapped on a bare spot, takes its usual height
(a washing machine on the floor, a water heater on the wall), its back to the nearest wall when one is close. The model
is a piece of furniture like the others in the plan.

One item takes one switch: an item another switch powers, or one with a device on it (a curtain, an air conditioner), is
not offered.

## Place switches automatically

**Place automatically** at the top of **Devices** puts each switch of a known kind on the one item of its kind in the
room linked to its area (the bathroom's towel rail for the towel rail's switch). With two such items in the room, or
none, the switch waits for you: this never adds a model. The button shows only while it has something to place, and it
places air conditioners, curtains and sensors at the same time (see [Devices](devices.md)). The setup's Devices step
does the same when it starts.

## Move or take off a switch

- **Move**: drag its icon on the plan to another spot or onto another item of its kind. A model put there for it moves
  with it; dropped on another item of its kind, the switch powers that item and its own model goes.
- **Take off**: tap its icon, then the bin (**Remove from model (Delete)**), or press Delete. A model that was put there
  for the switch goes too; an item that was on the plan before stays. The switch keeps its kind and its tile on the
  room's page.

Changing the kind of a placed switch does not change the item it is on. Take it off and place it again.

## Ask before turning off

Under the kinds in the **What does it power?** list is a check box, **Ask before turning off**. It is on by default for
**Fridge or freezer**, **Network** and **Aquarium**: things that should stay on. You can turn it off for those and on
for any other switch.

## In 3D and on the dashboard

**On the room's page.** The section **Devices** (in **Customize panel** it is described as "Switches and smart plugs")
has a tile for each switch of the room's Home Assistant area that is not a light:

- the kind's icon (a plug for an `outlet` switch whose kind is not known), the name and the state: **On**, **Off**,
  **Unavailable** or **Sending command…**; when its device has a power meter, what it draws: **On · 35 W**;
- tap to switch it on or off;
- a switch that asks: the first tap on it while it is on turns the tile red with **Tap again to turn off**; a second tap
  within 4 seconds turns it off.

<!-- picture: a bathroom's page, the Devices section with a towel rail tile On · 48 W and a red fridge tile asking -->

**In 3D** (the editor's 3D view, Preview and the dashboard), an item a switch powers looks on or off:

- a kettle: a blue ring on its base, its water lit, steam over it;
- a TV: a picture on the screen; a monitor: a desktop; a PC tower: lit inside, behind its glass;
- a washing machine or dryer: the drum turning behind a lit door; a dishwasher: a red dot on the floor in front of it;
- a fan spins. An extractor also lights its ring and draws air in. A range hood lights its front strip and
  the worktop. Moving trails show air rising into it. A switch reports power only. For speed, see [Devices](devices.md).
- a towel rail, radiator or convector: a warm glow; an electric fireplace: flickering flames;
- a microwave: lit inside, a bowl going round; a stove: two cooking zones glow (blue flames on a gas hob);
- an aquarium: its water lit, bubbles rising; a humidifier: a green ring and mist; an air purifier: a lit ring on top;
- a fridge, a water heater, a router and the like: their own lights and display light up;
- the model's own small lights (LEDs, displays) go dark while it is off.

A switch placed as an icon shows it in a round chip over its spot: pale with a grey icon when off, green with a white
icon and a glow when on, faded when Home Assistant does not answer. The chip keeps its size as you zoom. A switch that
is unavailable shows its item as off. Items no switch powers look as they always do.

A tap on the thing in 3D does not switch it: switch it from its tile. A switch made a light is a lamp like the others:
in a room opened on the dashboard, a tap on the lamp in 3D switches it.

## With Home Assistant

- Home Twin lists the entities of the `switch` domain that have an area (their own or their device's). Hidden switches
  and those with an entity category (`config`, `diagnostic`) are left out.
- A switch of a device that also has a `climate`, `cover`, `fan`, `vacuum`, `camera`, `media_player`, `water_heater`,
  `humidifier`, `lock`, `lawn_mower`, `alarm_control_panel` or `valve` entity is that device's option (an air
  conditioner's "Sleep", a camera's "Privacy"). Devices and the room's page leave it out.
- Smart plugs are `switch` entities. The `outlet` device class only gives a plug icon while the kind is not known. The
  words plug, socket and outlet in a name keep a switch out of Lights, unless its icon is a light's.
- The watts come from a `sensor` with the `power` device class (W or kW) on the same device, when that device has this
  one switch and one such sensor.
- A tap calls `switch.turn_on` or `switch.turn_off`.

The kind is guessed in this order, and the first that answers wins:

1. the switch's icon, as set in Home Assistant by you or by its integration (a socket's or a plain toggle's icon says
   nothing);
2. light words in its name: light, lamp, LED, strip, spot, bulb (unless the name also says something else: "Hood light"
   goes with the hood, a "Light sensor" is no light);
3. other words in its name;
4. season lights: garland, fairy, Christmas;
5. the words of its device's name ("Plug 3" on a device named "Coffee machine" is a kitchen appliance).

Words are read in the eleven languages of the editor. Some examples:

| Kind              | Icons (`mdi:`)                                                      | Words                                           |
| ----------------- | ------------------------------------------------------------------- | ----------------------------------------------- |
| Light             | lightbulb, lamp, ceiling-light, led-strip, string-lights, pine-tree | light, lamp, LED, chandelier, sconce            |
| TV or computer    | television, monitor, desktop, speaker, printer, gamepad             | TV, projector, speaker, console, PC, printer    |
| Ventilation       | fan, ceiling-fan, hvac, range-hood, air-conditioner                 | hood, extractor, fan, ventilation, air con, AC  |
| Heating           | radiator, heat-wave, heating-coil, fireplace, heat-pump, towel      | heater, radiator, towel, underfloor, heat pump  |
| Laundry or dishes | washing-machine, tumble-dryer, dishwasher                           | washer, dryer, dishwasher, laundry              |
| Water heater      | water-boiler, water-heater, water-thermometer                       | boiler, water heater, hot water, immersion      |
| Kitchen appliance | kettle, coffee, toaster, microwave, stove                           | kettle, coffee, oven, hob, air fryer            |
| Air purifier      | air-purifier, air-humidifier, air-filter                            | purifier, humidifier, dehumidifier, diffuser    |
| Fridge or freezer | fridge, freezer                                                     | fridge, refrigerator, freezer, wine cooler      |
| Network           | router, wifi, access-point, server, nas, network                    | router, modem, Wi-Fi, server, NAS, Fritz, UniFi |
| Pump or watering  | water-pump, pump, sprinkler, pool, fountain                         | pump, irrigation, sprinkler, pool, pond         |
| Aquarium          | fishbowl, fish, aquarium                                            | aquarium, terrarium                             |

A switch nothing matches ("Relay 2", "Balcony") is not known: it is offered in both Lights and Devices until you say
what it is. One whose name says it is no light (a socket, a plug, a sensor, a thermostat, a valve) goes to Devices only.

## Good to know

- Each floor of a home of several floors keeps its own switches. A switch placed on one floor is not offered on another,
  even when its area is on both (a hall with the stairs).
- After an [AI build](ai-build.md) in Home Assistant links the rooms, each switch goes onto the one item of its kind in
  its room, as **Place automatically** does.
- A switch in a room's own custom card shows there and not again in Devices. A custom card's tile switches without asking.
- `input_boolean` helpers and switches with no area are not in Lights or Devices; you can add them to a room's custom card
  (see [The dashboard](dashboard.md)).
- A plan from before Home Twin 0.7.0 has nothing told of its switches: every kind is guessed, and switches you had made
  lights with **It's a light** stay lights. An editor older than 0.7.0 that opens a newer plan keeps a switch's model as
  plain furniture and the switch unplaced.
- A switch gone from Home Assistant no longer shows in 3D; a model put there for it stays as furniture.
- What you tell is saved in the plan's `switches` list (see the [plan file format](../plan-format.md)).

## Questions

**My smart plug shows up as a light.** Its icon or name looks like a light's, or Home Twin cannot tell. In **Lights**,
point at its row and click ✕ (**Not a light**), then pick its kind in **Devices**. If you already tapped **It's a
light**, click ↶ on the light's row (or select it and tap **Delete** if placed).

**Why does it ask before turning off my fridge?** A fridge, a freezer, the network and an aquarium should stay on, so
their tiles turn off only on a second tap. Untick **Ask before turning off** in the switch's chip in **Devices**.

**My switch is not in Devices.** Check that it has an area in Home Assistant and is not hidden. Look in **Lights**: a
switch taken for a light is there (Devices says how many: **3 switches are lights: they’re in Lights.**). A switch of an
air conditioner, a fan or a camera is that device's option and is not listed in Devices.

**The kettle is not on my counter.** Drag its icon onto the counter. A small appliance stands on top of the furniture
under it; on a bare spot it takes its usual height.

**Can I pick the icon?** The icon follows the kind: pick another kind in the switch's chip.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

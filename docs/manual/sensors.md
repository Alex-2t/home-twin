# Sensors

The **Sensors** step shows Home Assistant's readings as large numbers painted on the walls of your rooms: temperature,
humidity, CO₂, and any other sensor that gives a number. **Sensors** is in the row of steps at the top of the editor.
The setup (**Run setup**) calls it **Sensors on walls** and asks about it last, after devices. Motion and presence
sensors need no step: a room where someone is glows softly (see [Motion and presence](#motion-and-presence)). Door and
window sensors go on their doors and windows: see [Doors, windows and garage doors](doors-and-windows.md).

With [separate buildings](roof.md#detached-buildings), the list follows the building and floor you select.
A reading already on a wall belongs to its room. Other readings follow their Home Assistant areas.
Tap the highlighted building name again to see sensors without an area.

<!-- picture: the Sensors step, the list by area, a living room with TEMP. and HUM. readings on its wall in 3D -->

## Place readings automatically

1. Link each room to its Home Assistant area (see [Rooms and areas](areas.md)).
2. Open **Sensors**.
3. Click **Place automatically** at the top.

Each room linked to an area gets its temperature, humidity and CO₂, where the area has such a sensor. A note says how
many, for example **Placed 4 readings. Move any that are off.** The sensor for each is picked as Home Assistant's area
card picks it:

- the area's own temperature or humidity sensor, when one is set in the area's settings in Home Assistant;
- else one of the area's sensors that is not hidden, not diagnostic (battery, chip or device temperature) and not about
  something other than the room's air (a fridge, a boiler, water, outdoors, the soil, a radiator, underfloor heating, a
  pipe);
- of several, one whose device measures more than one of these, with a believable value.

A room that already shows a temperature is not given a second one. The button shows only while some room lacks a reading
it could have. Before it changes anything, **Version history** keeps a copy named **Before recommended sensors**.

## Show or take off one sensor

The list on the left has a section for each area: the areas of your rooms first, then **No area**, then areas no room is
linked to. It lists temperature, humidity, CO₂ and PM2.5 sensors. **All sensors · N more** adds every other sensor with
a number (power, light, noise, pressure, battery…); **Climate only** goes back. Each row has an icon for what the sensor
measures, its name, its value now, and a plus, or a tick when the reading is on a wall. An area with one temperature
sensor calls it just “Temperature”; its whole name is in the tooltip. Pointing at a climate sensor's row also says why it
is not placed automatically: **diagnostic** or **not room air**.

1. Open **Sensors**.
2. Drag the sensor's row to a wall, of any room, on the plan or in the 3D. The reading shows on the wall as you go, on a
   violet plate; let go where you want it. On a phone or a tablet, drag the row sideways, or hold it for a moment and then
   drag.
3. Or click the row. When its area is on the plan, the reading goes on a wall of that room, beside the room's other
   readings. When it is not, or the sensor has no area, the list says **Now click a wall, on the plan or in 3D.** Click the
   wall; Esc, **Cancel** or a second click on the row calls it off.

To take a reading off, click the tick in its row (**Remove from wall**), or select it and click the bin (**Remove from
wall (Delete)**), or press Delete or Backspace. A click on the row of a reading that is on a wall selects it.

The selected reading's panel may offer two more things:

- **Same device:** the device's other temperature, humidity, CO₂ or PM2.5 readings that are on no wall. Click one and it
  hangs below this reading.
- **No area in Home Assistant:** the sensor has no area there. The button beside it, such as **Set to “Bedroom”**, gives
  it the area of the room it stands in. Nothing changes in Home Assistant until you click it.

## Find a reading in 3D

Select a reading (click its row in the list, or its badge on the plan) and the 3D turns to its wall and comes close,
with a frame around the number. When you let the reading go (Escape, or a click on an empty spot), the 3D goes back to
the view it had. If you turned the 3D by hand meanwhile, it stays where you left it. **Save view** saves your own view,
not this close look.

## Move a reading

On the plan, a reading is a short line on the wall where it is in 3D, with a badge beside it that shows its number.

- **Drag** the badge or the line along any wall, in any room, or drag its row from the list to another wall, on the plan
  or in the 3D. A dashed line on the plan's wall shows where it lands. It stays where you drop it; the room's other
  readings stay where they were, at their size.
- **Stack:** drag it onto another reading's badge on the plan. It hangs below that one, in a column, and moves with it. Drag it on,
  away from that badge, to free it.
- **Nudge:** select it; each arrow key moves it 1 cm along its room's walls and round the corners, Shift+arrow 10 cm (1 inch and 1
  foot on a plan in feet). A
  reading in a column moves its whole column.
- **Back to automatic:** select a reading you moved and click ↶ (**Auto position, next to the room's other sensors**).
  It goes back beside the other readings of the room linked to its area.

## Change how a reading looks

Select the reading on the plan. Its panel has:

- **Number size:** − (**Smaller**) and + (**Larger**), from 75% to 200%.
- **Label:** your own caption over the number, up to 22 characters, in capitals. Left empty, the caption is the default:
  TEMP., HUM., CO₂, PPM, PM2.5; by the sensor's class POWER, ENERGY, LIGHT, NOISE, PRESSURE, VOC, VOLTAGE, CURRENT,
  MOISTURE, BATTERY and a few more; else the sensor's name.
- **The number's colour:** **Match the wall** (the default: dark on a light wall, light on a dark one), off-white,
  graphite, blue, teal, violet, or **Custom color**.
- **Backing:** **No backing** (the default: the digits right on the wall), graphite, white, navy, sage, or **Custom
  color**. A backing helps where a wall in shade, a patterned paper or a lamp's glow makes the digits hard to read.
  **Same for all** gives every reading of the home, on every floor, the backing chosen here, or takes them all off.

A value that needs attention turns yellow, a bad one red, whatever colour you chose:

| Reading     | Yellow                   | Red            |
| ----------- | ------------------------ | -------------- |
| Humidity    | below 30 % or above 60 % | —              |
| CO₂         | from 1000 ppm            | from 2000 ppm  |
| PM2.5       | above 15 µg/m³           | above 35 µg/m³ |
| Temperature | —                        | —              |

## The home view and where readings stand

A reading placed automatically stands on the wall best seen from the home view: the way your home opens and the card
shows it. Of each room's walls, it takes the widest free stretch, at least 60 cm long, with no window, door, tall
furniture, wall lamp or light strip at the reading's height, and of these the wall that faces the camera. A reading you
moved stays where you put it. Readings do not move when you turn the 3D.

So save the home view first:

1. Open **Sensors**. A **Save view** button sits on the 3D window and pulses while there is a view to save.
2. Turn the 3D the way you want your home on the dashboard.
3. Click **Save view**. It shows **View saved** until you turn the 3D again.

The readings that stand automatically move to the walls seen from the new view. Outside the setup, while some
reading stands automatically and no home view is saved, **Sensors** asks once, with **Later** and **Save view**.

## The setup's Sensors on walls step

After devices, when Home Assistant has readings to show, the setup asks **Show sensor readings on the walls —
temperature, humidity, CO₂?**

- **Skip** leaves the step for later and goes on to the summary.
- **Show** puts the recommended readings on the walls, when the walls have none yet, as **Place automatically** does.
  With no home view saved yet, it first asks: **Rotate the model with the mouse the way you want it on your Home
  Assistant dashboard, and click “Save view”.** Click **Save view**, or **For later** to skip it.
- Then: **Readings on walls: remove extras, add what you need, drag numbers along walls.** Click **Done** when the walls
  show what you want.

## Motion and presence

A `binary_sensor` of class `motion`, `occupancy` or `presence` needs no placing: it counts for the room linked to its
area (or the room part linked to it). While one of a room's sensors sees someone (its state is `on`):

- in 3D (the editor's 3D view, **Preview** and the dashboard), the room's floor glows a faint violet. In the editor, the
  blue glow of the room you selected comes first;
- in the dashboard's room list, the room's row shows a person badge;
- at the top of the room's **More in the room**, each sensor has a line: **Motion** while it sees someone, else when it
  last did (“12 min ago”, “at 14:05”, “yesterday at 21:40”), **No motion** when Home Assistant does not say when,
  **Device unavailable** when it has no state.

## In 3D and on the dashboard

In 3D, a reading is painted on the wall with no backing unless you gave it one: a small caption, the number large under
it. It is centred 1.85 m above the floor, its top no higher than 2.45 m (or 15 cm under a lower ceiling of your own).
The paint follows the wall, and turns light in a room left dark at night. A room's readings stand side by side in a row,
columns hanging below. A reading on an outside wall goes with the wall when the 3D cuts that wall away. A sensor with no
number shows a dash; a sensor gone from Home Assistant shows nothing.

On the dashboard (the Home Twin panel and card, and **Preview**):

- On a room's page, **Climate** has cards for temperature, humidity and CO₂, each with a graph of its history; humidity
  and CO₂ are coloured by their level. Each comes from the reading on that room's wall, else from the area's best
  sensor, as **Place automatically** picks it, even with nothing on the walls.
- When the dashboard card opens a room and shows it from a side where the wall of its readings is hard to see, the
  readings placed automatically move to a wall seen from there. Readings you moved stay.
- **More in the room** lists the area's other sensors with their values. Current, voltage, power, energy, frequency and
  signal strength fold under **Technical readings · N**.
- In the overview, each room's row shows its temperature with a small graph, and its humidity and CO₂ (CO₂ coloured from
  1000 ppm). The heading gives the home's range, “home 21–23°”, leaving out balconies, terraces and saunas. A room at
  1000 ppm of CO₂ or more gets a **Now** chip such as **Air out the bedroom**.

## With Home Assistant

- **Sensors** lists `sensor` entities that give a number or have a unit, not the `timestamp` class. Hidden sensors and
  those with an entity category (`config`, `diagnostic`) are left out.
- Temperature, humidity, CO₂ and PM2.5 are the device classes `temperature`, `humidity`, `carbon_dioxide` and `pm25`. A
  sensor's area is its own or its device's.
- The graphs come from Home Assistant's history of the sensor.
- In the plan file, readings are in `sensors`: each with its `entity`, its `room`, and when set: the point you placed it
  at (`at`), the reading it hangs below (`under`), how much it was narrowed when it was pinned (`sc`), its size (`k`),
  `label`, number colour (`c`) and backing (`bg`). `sensorSkip` is of older versions: sensors that were told not to show
  when their room was asked for. See the [plan format](../plan-format.md).

## Good to know

- PM2.5 is listed with the climate sensors but not placed automatically: add it by hand.
- Each floor of a home of several floors keeps its own readings: a floor lists the sensors of its areas.
- After an [AI build](ai-build.md) in Home Assistant links the rooms, temperature, humidity and CO₂ go on the walls of
  each linked room, when the plan has no readings yet.
- The dashboard's humidity and CO₂ cards blend their colour on a scale of their own: humidity is green at 40 %, yellow
  at 30 and 60 %, red from 70 %; CO₂ is yellow at 800 ppm, red at 1000 ppm and darker red from 1500 ppm.

## Questions

**How do I show a room's temperature on its wall?** Open **Sensors** and drag the temperature sensor's row to the wall.
Or link the rooms to their areas and click **Place automatically** for every room.

**The reading is on a wall I can't see.** Save the home view in **Sensors** (**Save view** on the 3D window): readings
placed automatically move to the walls seen from it. Or drag the reading where you want it.

**Why is my humidity yellow?** It is below 30 % or above 60 %. Temperature is never coloured.

**My sensor is not in the list.** Only sensors with a number are listed, and climate ones first: click **All sensors · N
more**. Hidden sensors and diagnostic ones are left out. In a home of several floors, look on the floor of its area.

**How do I make the numbers readable on a patterned wall?** Select a reading, pick a **Backing**, and click **Same for
all** to give every reading the same.

**Can a motion sensor show on the wall?** No. A room where someone is glows violet in 3D, and its page says when it last
saw anyone.

_Checked against Home Twin 0.9.4 and later changes (24 December 2026)._

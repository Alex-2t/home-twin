# The dashboard and the card

The dashboard is where your home lives every day: the 3D model with a panel beside it that tells what is on and open,
runs scenes and opens each room's page with its lights, climate, curtains and devices. It is the same view in three
places: the Home Twin dashboard in Home Assistant's sidebar, the Home Twin card on any dashboard of yours, and
**Preview** in the editor (at the end of the row of steps at the top), which shows how the dashboard will look.

<!-- picture: the Home Twin dashboard on a wide screen, the 3D on the left, the panel on the right with Now, Scenes and Rooms -->

The loading indicator stays up until the home is drawn. If the plan is empty, administrators can open
the editor from the card. If loading fails or takes longer than 15 seconds, **Reload** refreshes the page. Right after
Home Assistant restarts, a card that is open waits up to three minutes for Home Twin to start, then draws the home by
itself.

## Choose a view for each dashboard

1. Open **Environment** after **Sensors**. Select **Main dashboard** or click **New dashboard**, enter a name and click
   **Save**. A name up to 64 characters, not empty and not one already used (**Main dashboard** included, in any letter
   case); otherwise it says **Choose a different dashboard name.**
2. Expand **Display mode** and choose **Standard view** or **Sky island**. Birds fly over the island by day.
   At night, creatures walk behind it under a ringed planet.
3. Click **Preview** to check the selected dashboard. In Home Assistant, click **Add to dashboard** to give it its own
   sidebar entry.

Hover over a display mode or setting to see what it does. On a touch screen, tap **?** next to a setting
to read its explanation without changing it.

For example, keep the main dashboard in **Standard view** and put **Sky island** on a hall tablet. Both show the same
rooms, [roof](roof.md), devices, scenes and panel layout. Each keeps its own view, time and weather. The **Dashboards**
list shows each name and display mode. Select a row to edit its view. Click **⋯** beside any name to open
its menu. The current preview stays in place. Choose **Duplicate** to copy that dashboard's settings under a new name. A
copy starts as a draft. You can **Rename** or **Delete** a draft from the same menu. A dashboard already in the sidebar
has **Open dashboard** there instead, which opens it in Home Assistant. The main dashboard always stays in the list. To
rename or remove a published sidebar entry, use Home Assistant.

Turn on **New Year mode** for string lights on the house, trees, deck and bridge and a sleigh that flies over
the island about every two minutes. Set **From** and **Through** to choose the first and last day. The dates repeat
every year in the home's time zone, even when you set a fixed time for the sky. The default is December 1 through
January 7, including January 7. Choose January 1 through December 31 for the whole year. Turning the mode off
keeps your dates. Reduced motion keeps the lights steady and hides the sleigh.

**New dashboard** inherits the selected dashboard's settings. **New Year mode** starts off on a new plan.
If an older dashboard already has **Santa’s sleigh** on, its year-round flights continue until you turn
them off or enable **New Year mode**. The schedule then controls both decorations.

On **Sky island**, selecting a floor opens the house from above. Selecting a room moves the camera closer.
The house stays on the island throughout. Select **Outside** to see the whole house again. The island's wall
finishes and trim only affect this view. Switch to **Standard view** to see your original finishes.

Open **Time and weather** to set the sky for the selected dashboard. Time and weather each have their own
**Auto** button. With both on, the sun moves with the time at home and weather follows Home Assistant.
When weather data is unavailable the island keeps its usual day and night sky.

- Choose **Day** or **Night** for constant lighting, or drag the slider to set a time at home.
- Choose **Clear**, **Cloudy**, **Rain**, **Snow** or **Fog** to keep that weather. For snow all day and all
  night, choose **Snow** and leave the time on **Auto**. The forecast still shows the real weather.
- Select **Auto** in either row to follow live conditions again. Turn **Weather effects** off to hide
  the weather without losing your selection.

Your choices stay with this dashboard in **Environment**, **Preview** and on the card, even after you close
the section or reopen the home.

In **Sky island**, the panel follows the light in the scene. Its translucent cards turn pale blue by day and deep blue
at night. Clouds soften the daytime colors. **Standard view** keeps the colors of your theme by
day; at night the panel is dark with any theme.

Across the bridge, a stone fire pit lights up at dusk. Rain weakens the flames and a downpour puts them
out. In **Economy**, the fire burns without flying sparks.

The grove changes colour with the season at home. In winter, smoke rises from a chimney on a pitched roof.
Snow lightens the trees, ground and roof. Rain darkens the ground and makes the roofing glossier. With weather on
**Auto**, wet surfaces dry over about 15 minutes and
snow fades over about 90 minutes after precipitation stops. Reloading the view resets this effect.
Manual weather changes take effect immediately and leave no trace when you return to **Auto**.

The island animates while visible and respects reduced motion. Hidden tabs and offscreen cards pause. Configure screen
sleep and wake on the device or dashboard.

## Put your home on its own dashboard

The "Home Twin" item in Home Assistant's sidebar is the editor; only administrators see it ("Configure" on Home Twin
under Devices & services opens it too). To give everyone the home:

1. Open the editor ("Home Twin" in the sidebar).
2. Open the menu behind the house button at the top left and click **Add to dashboard**. Until the dashboard exists,
   **Preview** also has an **Add to dashboard** button at the top.

The editor makes a Home Assistant dashboard named after your home or the selected dashboard, with a house icon, in every
user's sidebar, one view filled by the card. A note says **Your home is on the dashboard “My home” in the sidebar.**
(with your home's name), and the menu item then reads **Open dashboard**. A browser the setup's summary did not ask for
a star gets **A star on GitHub helps others find Home Twin.** in that note, with **Star on GitHub**. It is an ordinary
dashboard: rename or hide it in Home Assistant's settings.

## Add the card to any dashboard

1. Open a dashboard in Home Assistant and start editing it.
2. Add a card and pick "Home Twin", or add a manual card with `type: custom:home-twin-card`.

The integration loads the card itself: there is no resource to add. In the card's code you can add four options, for
example `floor: Upstairs` or `height: 70vh`:

| Option      | What it does                                                                                                                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dashboard` | The ID after `home-twin-3d-` in a published dashboard’s address. Omit it for the main dashboard. An ID that matches no dashboard takes the main dashboard's view, without a message.   |
| `floor`     | Floor name, Home Assistant floor or ID, in any letter case. By default, **Sky island** opens **Outside** and **Standard view** opens on the saved floor or the nearest entrance floor. |
| `height`    | A number is pixels. Without it: 600 px, a compact card 360 px. In a panel view and in a sections view the card fills the space Home Assistant gives it instead.                        |
| `compact`   | `false` keeps the card whole on any dashboard.                                                                                                                                         |

**The compact card.** Once the Home Twin dashboard exists, the card on any other dashboard (not in a panel view) is
compact: the 3D as a live picture that does not turn (the page scrolls over it), **Now** over its top and the room chips
along its bottom. A tap on the 3D, or on the ⤢ button (**Open**), opens the Home Twin dashboard; a tap on a room or its
chip opens that room's page there.

## The home's overview

The panel opens on the overview. At its top are **Whole home** (in a home of several floors, the floor's name), the
date, the range of the rooms' temperatures (balconies, terraces and saunas left out), the weather and a forecast strip:
**Now**, then every 2 hours, with sunrise or sunset between. Under them come the sections, each only when it has
something:

- **Now**: a chip for each thing on or open: a leak and water shut off first, then **Open:** with a door or window
  sensor's name, **Air out the bedroom** (CO₂ at 1000 ppm or more), **Lights**, **Air conditioner** (**Climate** when
  a thermostat is among them), **Curtains open**, **Cleaning**, with a count when there are several. A tap on a chip
  opens its room or makes its rooms glow in 3D. While the [solar panels](roof.md#put-solar-panels-on-the-roof)
  produce power, their chip shows how much. Tap it to see the house from outside.
  **Turn lights off** turns off every light that is on, and **Walk round**
  [leads you to them](#walk-round-the-home-before-the-night). Nothing on: **Everything is off**.
- **Scenes**: **Home**, **Away** and **Night** (see below).
- **Rooms**: a row per room with its temperature and a small line of its last hours, humidity and CO₂ (or **Lights on**
  / **Lights off**), and badges for someone in the room, lights on and running climate. A tap opens the room. A room is
  listed when it is linked to a Home Assistant area or has a light, a reading or a device.
- **Lights & climate**: a tile per room with a round button for each light, curtain and air conditioner. When they do
  not fit, the lights become one button (off turns off what is on, on turns on the main lights), then the curtains one,
  and **+N** opens the room. A running air conditioner adds its target temperature, with − and +.
- **Security**: a camera's picture (renewed every 10 seconds), the water valve and **Leaks**. The valve asks first:
  **Tap again to shut off** or **Tap again to open**; a second tap within 4 seconds sends it.
- **Cleaning**: robot vacuums, with a start button and **Return to dock** (see [Devices](devices.md)).
- **Statistics**: what Home Assistant records, by **Climate**, **Energy** and **Connectivity**, over a **Week**,
  **Month** or **Year**. **Energy** counts the grid and the devices set up in Home Assistant's own Energy dashboard; with
  none there, it is not shown.

**Notifications.** When the dashboard is at least 600 px wide and 500 px high, the home's events stack at the top right
of the 3D; point at them or tap to open the list. Their gear turns **By hand**, **Automations**, **Hints** and
**Connection** on or off for this browser (Automations and Connection start off). **Alerts** (a leak, the water valve,
smoke, a vacuum's error) always show.

## Compare room climate on the 3D map

Use **Layers** to find a cold room, high humidity or a high CO₂ reading at a glance.

1. In **Preview** or the dashboard, open the overview for one floor. On a compact card, open the full view first.
   Choose **Layers** (the stacked sheets beside the model). On a phone the panel opens below the model.
2. Click the panel title to choose **Temperature**, **Humidity** or CO₂. Read the scale under the floor average.
   Grey includes both limits. Blue means cold or humid. Orange means hot, dry or high CO₂. Up and down arrows show
   which limit a room crosses. The colour comes from [room sensors](sensors.md), not the temperature of the floor.
   The temperature map follows the Home Assistant temperature unit on every floor. For example, a sensor
   reporting 68 °F appears as 20 °C in a Celsius home. Room labels, details, differences and the average use
   that same unit. In a demo without a home setting, the map uses the common unit of the home's temperature
   sensors, or °C if they differ. Look for the **Demo** label beside the metric name. For example,
   **Demo · °F** means all demo temperature sensors use Fahrenheit.
3. Turn on **Only deviations**. For example, with a 20–24 °C range the example house shows the study at 24.7 °C,
   the hallway at 19.8 °C and the laundry at 19.3 °C. The average stays 21.3 °C across all seven reporting rooms.
   When every reading is in range you see all values in grey rooms until a reading crosses a limit again.
4. Turn the model or switch floors. A label that cannot fit points back into its room. Select a label or row to dim
   other rooms and see the room's readings. Use **Close** to return to the map.
5. To change the scale, open **Comfort ranges** (sliders), enter the limits and choose **Apply**. The lower value
   must be smaller than the upper value. CO₂ has only an upper limit. **Reset** then **Apply** restores the defaults.
   Check the source and unit above the fields. Even before you add a temperature sensor, the editor and
   dashboard card use the home's unit. For example, in a Fahrenheit home with only a humidity sensor,
   **Temperature** shows a dash for the average and **Comfort ranges** starts at 68–75.2 °F. You can set
   limits now. When readings arrive, the map compares them with your saved limits in the same unit.
   Press Esc to cancel edits and return to the settings button.
   Changing only humidity keeps the exact temperature limits. For example, set 19.8–22.8 °C (67.64–73.04 °F)
   and change the lower humidity limit to 41%. A kitchen at 22.8 °C stays in range after you reload.
   These settings and the filter stay in this browser for this plan. They never change thermostat targets.
6. Use **Close** in the panel to return to the dashboard. The map cuts walls at one metre for visibility.
   Closing it restores the full model, ordinary lighting and markers. Your saved view and wall heights stay intact.

Missing readings do not count towards the average. For example, 1240 and 720 ppm give 980 ppm even when the other
rooms have no CO₂ sensors. With no readings for the selected metric the average is a dash and the filter is disabled.

## Open a room

1. Tap the room in the 3D, its row in **Rooms**, its name in **Lights & climate**, or its chip in the strip under the
   3D. With a mouse, pointing at a row or a chip makes the room's floor glow.
2. The camera flies to the room, its floor is outlined, and the panel shows the room's page. To choose the angle yourself, see
   [Choose what the 3D shows on a press](#choose-what-the-3d-shows-on-a-press).
3. To go back, tap the arrow (**Back**) at the top of the panel: the camera returns to where it was. The house button
   (**Whole home**) at the bottom left of the 3D goes back to the overview from anywhere.

**Switch a lamp in 3D.** In a room you opened, tap a lamp in the 3D (within about 22 px of it) to switch it, as its tile
does. With a mouse the pointer turns into a hand over a lamp, with its name and state beside it; after a tap they show
for a moment. A drag that starts on a lamp turns the view. In the overview, a tap opens the room instead. Lamps take no
tap in the whole home of several floors (its floors are drawn stacked), and a lamp on a wall hidden to show the room is
not drawn, so it takes none either.

**Read a device in 3D.** Point at a device in the 3D and its reading shows large over it, with its name: the humidity of
your own dehumidifier, the temperature of an air conditioner. With a finger, tap it: the reading stays for about four
seconds, also while the view flies to the room. It works from across the home, where the device's own small digits cannot
be made out, and it follows the reading as it changes. A device that is off shows **Off**, one that does not answer
**No response**. Two kinds of devices have it:

- [your own models](furniture.md#show-live-readings-on-your-model) with a sensor or a switch linked;
- air conditioners, thermostats, fans, purifiers and humidifiers placed on the plan, when Home Assistant gives a number
  for them.

The device itself gets a bright outline while you point at it, or after a tap. So does a lamp of the room you opened, and an
appliance linked only to a switch, which has no reading to show.

None of this shows on a compact card, in the whole home of several floors, or for a device behind a wall.

Choose **Outside** to see the [plot](roof.md#draw-the-plot), including on a home with no roof.
Gates follow their Home Assistant cover or contact. Tap a linked gate or fountain to open the entity in
Home Assistant. The tap itself does not operate the motor or pump.

**Garden lights** also includes [facade lights](roof.md#light-the-facade). Select **Outside** to see these
fittings and tap one to switch it, including on a lower floor. A linked relay switches on or off. A motion sensor
shows **Motion** while active and receives no commands.

On a single floor, tap a linked garden fixture itself in the overview or a room to switch it.
This also works outside a room. A drag still turns the view. Open **Garden lights** under **Lights & climate**
in the overview or under **Lighting** in its room to control it without tapping the model. The light offers
**Brightness**, **Color** and **Color temperature** (in kelvins) according to its capabilities. Changing a setting
turns the light on. All models linked to that light follow Home Assistant together. An unavailable light stays
dark and its controls are disabled. See [Furniture](furniture.md#furnish-the-garden) for linking.

<!-- picture: a bedroom opened, the tip "Ceiling light / On" over the lamp that was tapped -->

## See a room from inside

The little man among the 3D's buttons (**Step inside**) takes you into the home, to the height of your eyes, with the
ceiling over you. In the windows is a garden round a house (a home with a roof or more than one floor) or a city under a
flat. The **Light** and **Economy** pictures have a plain sky there, and **Sky island** its own land.

- **Tap him**: you come down into the room you opened; with none open, into the living room, or the largest room of a floor
  without one.
- **Drag him onto the 3D**: a ring on the floor marks where you would stand and that room glows. Let go, and you stand
  there. Brought back to his button, or Esc: he stays where he was. Over the house seen from outside, or its floors side
  by side, letting go does what a tap does.

His button then reads **View from above** and takes you back up; so do the panel's arrow (**Back**) and Esc. Until you
have walked once in this browser, a room you opened has the button in words too, and a line under your feet tells how to
walk. A room with no free floor to stand on cannot be stepped into.

| What you want                 | Mouse or trackpad                                    | Touchscreen              | Keys                   |
| ----------------------------- | ---------------------------------------------------- | ------------------------ | ---------------------- |
| Look around                   | drag, or swipe with two fingers                      | drag with one finger     | Q E turn               |
| Walk to a place               | click the floor there                                | tap the floor there      | —                      |
| Walk up to a thing or a wall  | click it                                             | tap it                   | —                      |
| Walk ahead, back and sideways | mouse wheel or pinch: ahead and back                 | drag the joystick        | W A S D, or the arrows |
| Go up or down the stairs      | click the staircase, or the opening it comes through | tap the same             | walk on into it        |
| Go to another room            | click its floor through the doorway                  | tap it, or a room's chip | walk there             |

- On a touchscreen, drag the joystick at the lower left of the 3D view in the direction you want to walk. Up takes you
  where you are looking. The farther you drag from the centre, the faster you walk. Let go to stop. You can drag the
  view with another finger to look around as you walk. A pinch on the view still takes you forward or back.
- Two keys at once walk at 45°, and Shift with them walks faster ([all the keys](keyboard.md#preview-and-the-dashboard)).
- You walk round furniture and never through walls; you get to other rooms through their doorways. The panel shows the
  room you have come into.
- A room's chip in the strip walks you to that room. When there is no way there, you are in it at once.
- In a home of several floors a staircase takes you to the floor over or under it, and the floor switch follows. A floor
  tapped in the switch is shown from above.
- What a tap on a thing does is under [Control things from inside](#control-things-from-inside). The room's readings are
  on the wall you came in looking at.
- In the **Realistic** picture the light is worked out for the home as it is: the lamps throw shadows, light goes through
  open doors, comes back from the walls and shines in the floor, and mirrors show the room. It takes a second or two after
  you come in, and again after a thing is moved. As in life, a light turned off leaves the room dark, and you get used to it. In [**Light** and **Economy**](3d-view.md#choose-the-picture-quality) the light is plainer.
- A front door with no sensor is shown shut while you are inside; one with a sensor is as it really is.

A compact card opens the whole home, and there the little man is.

### See where you are on the plan

At the right, over the room buttons, a small plan shows the floor you are on, and on it a little man: his blue arrow
points where you look, and the light before him is what you see from there, up to the walls and through the doorways. He
goes and turns as you do, and up a staircase the plan becomes that floor's. Rooms with a light on are yellow.

- **Tap the plan**, and you walk to that spot of that room; where there is no way, you are there at once.
- The button at its corner (**Hide the plan**) folds it into a round one (**Show the plan**). It stays so in this browser.

<!-- picture: a living room seen from inside at night, its lamps on, a lamp's card beside it -->

### Control things from inside

Tap a thing, and its controls from the panel show beside it. Over such a thing the mouse is a hand,
and a device gets the same bright outline as from above.

| Tap                                                           | What happens                                                        |
| ------------------------------------------------------------- | ------------------------------------------------------------------- |
| A lamp, one seen in the next room too                         | it is switched; drag its card sideways to dim it                    |
| A curtain or a blind with a device                            | it opens or closes; a tap while it moves stops it                   |
| An air conditioner, a thermostat, a fan, a purifier           | its card: on and off, the temperature                               |
| A thing on a switch (a TV, a kettle, a towel rail), the robot | its card: tap it to turn the thing on or off, or to start the robot |
| A garage door with an opener                                  | its card, which asks before it opens the door                       |

A lamp's card goes by itself after a few seconds, the others when you tap elsewhere, look away or press Esc.

### Walk round the home before the night

**Walk round**, beside **Now** in the overview, is there while a light is on or a window or a door is open on the floor
shown (on any floor, with the whole home shown). It leads you at eye level from room to room, only through those with
something to see to, the bedrooms last; in a home of several floors, floor by floor.

- A bar tells what is on or open in the room. On a touchscreen it sits below the room name in the panel.
  **Turn off** turns off its lights, and after a moment you go on; with a
  window open too, you stay until **Next**. **Next** leaves everything as it is.
- You can walk about, and tap things, on the way. **Next** leads on from wherever you are; in the last room it reads
  **Done**.
- At the end it says how many lights you turned off with **Turn off** and what is still open. **View from above** shows
  the home as you leave it.
- The cross (**Stop the round**) or Esc ends it where you are.

## A room's page

At the top: **Back**, the room's name and a gear (**Customize panel**). The sections, in this order unless you change
it, each only when the room has something for it:

1. **Lighting**: a tile per lamp; tap to switch it. A lamp with a dimmer glows as far as its brightness and shows its
   percent: drag sideways, or use ← →, to set it. With two lamps or more, a switch in the heading turns off all that are
   on, or turns on the main lights. A slow lamp shows **Turning on…**; one that does not answer in 8 seconds shows **No
   response**. See [Lights](lights.md).
2. **Climate**: temperature, humidity and CO₂, each with a graph of the last hours (see [Sensors](sensors.md)).
3. **Heating & air** groups air conditioners, thermostats, fans and humidity controls. One air conditioner or thermostat
   alone shows its dial. Several devices take a line each: the state, the target with − and + and the power button. Tap a
   thermostat or air conditioner's name to see its dial or the two limits of its target range. The line has the colour of
   what the device does: orange heats, blue cools, violet dries, teal moves the air, grey waits. To choose the line or the dial for a device yourself, see
   [Customize the panel](#customize-the-panel).
   A thermostat shows its target on the glass. A white tick marks the room reading.
   The remote also offers presets, humidity, fan speed and swing when the device supports them.
   A humidifier shows its target humidity
   around the tank and its action on the base. A dehumidifier shows its target on the glass and the measured
   humidity beside a drop. Tap a linked appliance in 3D to find its controls, including **Mode** when
   available. A fan or air purifier can also offer **Oscillation** and **Rotation**. See [Devices](devices.md).
4. **Curtains**: open, stop, close and a slider for each curtain or blind.
5. **Devices**: a garage door opener's tile (see [Doors, windows and garage doors](doors-and-windows.md)) and a tile for
   each switch that is not a light (see [Switches and smart plugs](switches.md)).
6. **More in the room**: presence sensors, door and window sensors (**Open** or **Closed**) and the area's other
   readings. Current, voltage, power, signal strength and the like are folded under **Technical readings · N**.

Then any **Custom card** you added. A room with none of these says **No lights or devices in this room**.

**Someone in the room.** A motion, occupancy or presence sensor that sees someone gives the room a person badge in
**Rooms**, a faint violet floor in 3D, and a line under **More in the room**: **Motion**, or when it last saw anyone.
See [Sensors](sensors.md).

## Run a scene

Tap **Home**, **Away** or **Night** under **Scenes**; pointing at one tells what it does. Out of the box:

| Scene     | Lights                                                                         | Curtains and blinds | Air conditioners |
| --------- | ------------------------------------------------------------------------------ | ------------------- | ---------------- |
| **Home**  | the hallway's and the kitchen's main lights on (all their lights without them) | open                | no change        |
| **Away**  | all off                                                                        | no change           | off              |
| **Night** | all off, except the hallway's other lights (strips, wall lights, lamps)        | closed              | no change        |

The main lights are ceiling lights, pendants, spots and coves. The hallway and the kitchen are found by the room's name
(a hallway, corridor, entrance, kitchen or kitchen-living room) in any of the editor's languages. Only what is not
already as wanted gets a command; what Home Assistant cannot reach is skipped. The line under the buttons tells how it
went, for example **Completed** · Commands sent: 3 · Already set: 2. In a home of several floors a scene acts on every
floor, whichever one the panel shows.

## Change what a scene does

1. Under **Scenes**, tap **Customize**, then the scene's tab: **Home**, **Away** or **Night**.
2. For each device, listed by room, pick **Turn on** or **Turn off** (an air conditioner: **Turn on (last mode)**),
   **Open** or **Close**, or **No change**.
3. Tap **Save**. **Cancel** drops the changes; **Restore default actions** puts the defaults back in the lists. The
   scene's button then says **Custom scene · actions: N** when you point at it.

## Customize the panel

1. In the overview, tap the gear beside **Whole home**. For a room, open it and tap the gear at the top of its page.
2. The panel turns into a list of its cards, and **Add to panel** slides out beside it.
3. Reorder: drag a card up or down; with a finger, hold it a moment first. From the keyboard: its handle and ↑ ↓.
4. Remove: tap × on a card, or drag it onto **Add to panel**. A card with nothing in it now says **Empty now — hidden in
   the panel**.
5. Add: drag a card from **Cards**, or tap its +. **Custom card** can be added as often as you like, each with a name of
   its own (Climate, Kitchen…): its name is selected as it comes, so just type. Then drag into it any devices, scenes
   and scripts from **Devices and scenes** (by room, the rooms of every floor; **Search: name or room** finds one). A
   device's + puts it into the last custom card. A card you added before this was called Favorites keeps its name.
6. Choose how an air conditioner or a thermostat looks: under **Heating & air**, or under a custom card that holds it, each
   has two buttons, **One line** and **Dial**. Fans and humidity controls are always one line.
7. Tap **Done**, or **Cancel**. **Restore default** puts back the usual cards in their usual order, and the usual look of
   the climate devices.

The overview's cards are **Now**, **Scenes**, **Rooms**, **Lights & climate**, **Security**, **Cleaning** and
**Statistics**; a room's are **Lighting**, **Climate**, **Heating & air**, **Curtains**, **Devices** and **More in
the room**. A custom card's tile switches a light, switch, siren or toggle helper, runs a scene or script,
presses a button, and opens or closes a cover. An air conditioner, thermostat, fan or humidity control takes the card's
whole width there, with the same line as in **Heating & air**; a device on a room's custom card leaves the room's
**Heating & air**, so it is not shown twice. The opener of a garage door on the plan keeps its own tile there,
whichever floor is shown: closed, it asks **Tap again to open** first, and a tap while the door runs stops it. Anything
else (a lock, a valve, a sensor, a camera…) opens its window in
Home Assistant, so a stray tap never unlocks a door.

## Choose what the 3D shows on a press

A press on a room turns the 3D to it at an angle Home Twin picks; a press on a lamp or a curtain leaves the 3D as it is. You
can set your own view for either: the kitchen from the window side, or the TV wall when you press its light.

1. Press a gear, wherever you are:
   - in **Customize panel**, on a card, beside its ×: everything that is pressed on the card;
   - in **Customize panel**, on a device or a scene of **Add to panel**, beside its +: a door, a lock, a sensor too;
   - in the editor's steps, in the bar of what you picked on the plan, left of the bin (**What a press on the dashboard
     does**): a room in **Plan**, a lamp in **Lights**, any device in **Devices**, a piece linked to a device in
     **Furniture**.

   One window opens from all of them, with your home in it, live; the home on the page behind it stands still meanwhile.

2. Choose what is pressed in the list on the left (on a phone, in the row above the home). The gear of a single thing opens on
   it, with its room and the room's other devices in the list.
3. Turn, move and zoom the home until it looks right. From a room you can zoom out until the whole home is seen.
4. Press **Save**. The window stays open: choose the next one, or close it with ×. A press beside the window closes it too,
   unless a view you turned is not saved yet. In a step the same thing is still picked then.

**Turns to it** is which way the home turns there (**Shortest**, **Left** or **Right**), **Speed** is how fast:
**Slow**, **Usual**, **Fast** or **At once**. Changing either and pressing **Save** keeps the view shown too. **Try it**
plays the press. **Reset** takes your view away at once: a room is shown at the picked angle again, a lamp leaves the 3D
as it is. In the editor's steps, with the window closed, ⌘Z (Ctrl+Z) takes a saved view or a reset back.

**Whole home**, first in the list of **Rooms**, is how the overview shows your home: the same
[home view](3d-view.md#set-the-home-view) that **Save view** in **Sensors** sets. In a home of several floors each floor has its
own, **Whole floor**. It is always free, does not count towards the three views below, and has no turn or speed to choose.

What has a view of its own carries a green dot in the list, and its gear is green (in the editor's steps, violet). A room's own cards (its page's gear)
have the same gears for its lamps, climate, curtains and switches, and so does a custom card for the devices on it. A card with
nothing to turn to (**Now**, **Scenes**, **Security**, **Statistics**) has no gear.

The view comes with a tap on a device's tile, on its name or its power button, or in the 3D on the lamp itself, an air
conditioner, a thermostat, a fan, a humidifier or curtains. Any other thing, such as a TV on a switch, has it from its
tile only. − and +, sliders and a curtain's stop leave the 3D alone. If the device is on another floor, a tap in the
overview shows that floor. The view belongs to its room: it moves and turns with it on the plan, and goes when the room
is deleted.

The first three views are free for the whole home. Rooms and devices on all floors share those three views.
You can change any saved view as often as you like. When you try to add a fourth, the window lists the three rooms
or devices with saved views. To make room for a new view, press one of those names, then **Reset**.

To keep all three and add more, press **Get a package** in the editor and sign in. Buying an [AI build package](ai-build.md#packages)
once unlocks views for every room and device and all other pro features for good, even after the package ends.
If your account has already had a package, the editor opens the fourth view right away. Saved views work for everyone
in the home without an account.

<!-- picture: the window of the Rooms card's gear, the kitchen chosen, the home turned to the window side -->

## Change the order of rooms

Drag a room where you see it: a button of the strip under the model along the strip, or a row of **Rooms** up and down
the list (on a phone, where the strip is hidden, the list is the way). A handle shows on it when the pointer is over it.
With a finger, hold the room a moment first; a short swipe still scrolls and a tap still opens the room. The other rooms
make way, and the new order is saved when you let go. From the keyboard, focus a room and press Alt with ← or → on the
strip, Alt with ↑ or ↓ in the list. Only an administrator of Home Assistant can reorder the rooms.

The order is one: the buttons, **Rooms** and **Lights & climate** follow it. In a house, each floor shows just its rooms in
that order, and the whole home all of them. New rooms follow the ones you arranged.

To go back to the plan's order, open **Customize panel** (the gear) on the overview and choose
**Room order as on the plan**: the strip shows it at once, **Done** keeps it and **Cancel** brings your order back. It is
there only while the rooms have an order of their own.

## Check devices on the model

Open a single floor in the full dashboard or in **Preview**. Device and car markers are hidden on a compact
card, inside a room, on the statistics page and when floors are shown side by side.

On a floor, [smart models with a status link](furniture.md#show-a-devices-status) and custom models with a linked
display can share a marker with an electric car. When a wall hides several devices in one room or their labels
would overlap, the room marker shows a count. Tap it, then choose a device by its icon, name and current reading.
Its card opens over the same view. A single marker opens its card directly, even behind a wall.

For a status link, the card shows the room and current reading. Use **Open in Home Assistant** when available
for the entity's own controls.

## Check an electric car

Open the floor where you parked the [car](furniture.md#link-an-electric-car), or **Outside** for a car on the plot.
The car icon shows the battery percentage when available. A lightning bolt means the car is charging.
A short line ends on the car. When a wall blocks the view, the marker shows the room name.

If several cars are linked on this floor or on the plot, the markers show their names. A group of cars shows
the car count. A group that includes other models, such as a home battery, shows the device count.
Choosing a car opens its card without moving the camera or switching the charger. A charger in the same room
that shares the parked car's charging switch, status or power reading has no duplicate marker.

The cable appears while the car is charging. Its moving lights stop with reduced motion. For a cable to the wall, place an
**EV charger** beside the car in the same room, within two metres of its rear charging port. Set **Status entity**
to the same switch or charging signal as the car. Otherwise the cable runs to a small socket on the ground.

Tap the car or its own marker for the charging power, time to full, driving range and other linked readings. Tap **Start charging** or **Stop charging**
to operate the linked switch. Without a switch the card only shows readings. A switch with no known state cannot be
operated. To try it with simulated devices, open the **Detached house** example. In **Preview**, choose the
ground floor and tap the car marker in the garage.

## Cameras and the doorbell

**All cameras.** The camera in **Security** is the one at the entrance (in a hallway, or named for a door, an entrance
or a porch), else the first. With more than one, its tile says how many, and a tap opens **Cameras**: every camera of
Home Assistant on one screen, each a still picture renewed every 2 seconds. Tap a camera to open Home Assistant's window
for it, with its live stream; × or a tap outside closes the screen. With one camera, a tap opens its window at once.

**The doorbell.** When a doorbell rings while the dashboard is open, a window **Someone is at the door** opens over it
with the doorbell's name, the time and a camera's picture renewed every second: the doorbell's own camera (of the same
Home Assistant device), else one in its room, else the entrance camera. **Open camera** opens the live stream; **Close**
closes. The window closes by itself after 3 minutes; another ring keeps it open and sets the time anew.

<!-- picture: the doorbell window over the dashboard, the porch camera's picture, Open camera and Close -->

## Who can change what

- **Everyone** who can open the dashboard sees the home and uses its controls; Home Assistant's own permissions decide
  what a command may do.
- **Administrators** also see **Customize panel** and the scenes' **Customize**. What they change is saved in the plan
  in Home Assistant, so every dashboard and card shows it.
- A card with no home yet says **Your home is not drawn yet**, with **Open the editor** for an administrator.

## With Home Assistant

| Entity                                                                                                                                           | On the dashboard                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `weather`                                                                                                                                        | the weather: `weather.home`, one named after the home's location, one from Met.no, else the first |
| `camera`                                                                                                                                         | **Security**, **Cameras**, the doorbell window                                                    |
| `event`, device class `doorbell`; a `binary_sensor` named for a doorbell ("doorbell", "ding", "visitor", and the word in the editor's languages) | the doorbell window                                                                               |
| `binary_sensor`, device class `motion`, `occupancy` or `presence`                                                                                | someone in the room                                                                               |
| `binary_sensor`, device class `moisture`                                                                                                         | **Leaks**, with the battery of its device                                                         |
| `valve` of device class `water` or none                                                                                                          | the water valve in **Security**                                                                   |

Hidden entities and those with an entity category are left out. The controls call Home Assistant's usual services, such
as `light.turn_on`, `cover.set_cover_position` or `climate.set_temperature`.

A view set for a press is in its room: `press` for the room, `devicePress` for a device by its entity.

In the plan file, the overview's cards are in `panel` and a room's in the room's `panel`: `cards` in order (a built-in
card by its `id`; a Favorites card with `type: 'entities'`, `title` and `entities`) and `removed`, and
`views` for the climate devices whose line or dial was chosen. A room's `buttonOrder`
stores its place among the buttons. Changed scenes are in `scenes`, an `action` for each device. See the
[plan format](../plan-format.md).

## Good to know

- The card follows the plan: a save in the editor shows on every card at once.
- On a phone or an upright tablet the 3D sits on top, the panel under it, and the room strip is hidden. Picture quality,
  day and night and slow tablets: see [The 3D view](3d-view.md).
- While the plan has no room (you started a new one), the dashboard shows the home kept before, and changes to its panel
  are not saved.
- A layout the same as the usual one is not stored; a card a later version of Home Twin adds takes its usual place even
  in a layout you changed.
- A device added after you changed a scene is in it only once you pick an action for it. A `climate` entity that only
  heats (a boiler, a radiator thermostat) is in no scene.
- A doorbell ring from before the dashboard opened, or one older than a minute when it hears of it (a tablet that
  slept), opens no window. The examples at twin.sync.md have no doorbell.
- After an update of Home Twin, an open card says **Home Twin was updated** with **Reload**.

## Questions

**How do I get the 3D home on my wall tablet?** In the editor, click **Add to dashboard**, then open that dashboard on
the tablet. Or add the Home Twin card to the tablet's own dashboard.

**Can my family change the panel or the scenes?** Only Home Assistant administrators can. Everyone uses the controls.

**Can the 3D show the TV when I press its light?** Yes: set [a view for that press](#choose-what-the-3d-shows-on-a-press).

**The Home scene does nothing.** It finds the hallway and the kitchen by their names. Tap **Customize** under **Scenes**
and pick the lights it turns on.

**How do I make the card show the upper floor?** Add `floor: Upstairs` (the floor's name) to the card.

**Tapping a lamp in 3D opens the room instead.** Lamps take taps only in a room you opened: tap once to open the room,
then tap the lamp.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

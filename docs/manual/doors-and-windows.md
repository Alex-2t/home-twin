# Doors, windows and garage doors

Doors and windows sit in the walls of your plan. You add them in **Plan**, the first step in the row at the top, by
clicking a wall. The guided setup (**Run setup** in the menu behind the house button at the top left) has a step for
them, **Windows & doors**, right after **Rooms**. Outside the setup you add and change them in **Plan** at any time. A
door can also be an opening with no door, a glass door, or a garage door that lifts in 3D when Home Assistant opens it.

<!-- picture: Plan with a wall selected, its panel showing + Window, + Door and + Garage door -->

## Add a door or window

1. Open **Plan**.
2. With **Select** (the arrow, V) on, click or tap the wall where the door or window goes. The wall's panel opens.
3. Click **Door** or **Window** (the buttons with a +).

The new opening is centred on the spot you clicked, as far as the wall allows, and it is selected. Its size:

| What                    | Width  | Height                                                       |
| ----------------------- | ------ | ------------------------------------------------------------ |
| Door between rooms      | 80 cm  | from the floor to 210 cm                                     |
| Door in an outside wall | 90 cm  | from the floor to 210 cm                                     |
| Window                  | 140 cm | sill at 85 cm, top at 240 cm, or 10 cm under a lower ceiling |

Where less wall is free, the opening takes the free width. It needs at least 40 cm. Where it does not fit, its button is
greyed and says **Doesn't fit here**. Where nothing fits, the panel shows a greyed + that says **No room for a window or
door: the wall is too short or taken.**

In the setup step **Windows & doors**:

- With a mouse, a band runs along the nearest wall under the pointer and shows where the opening will land.
- A click inside a room picks that room's nearest wall.
- When all are added, click **Done**. With nothing added yet, the button is **For later**.
- With doors but no windows, **Done** asks **You haven’t added any windows. Continue anyway?** Click **Continue** or
  **Add windows**.

## Move and resize

- **Move:** drag a door or window along its wall. It moves in 5 cm steps (1 inch on a plan in feet); hold Shift while
  dragging for no steps.
- **Resize:** select it, then drag one of the white dots at its ends.
- **Type the width:** select it, click its width in the panel (for example **80 cm**), type the width in centimetres
  (on a plan in feet, as `2 ft 8 in` or `32 in`) and press Enter. The opening keeps its middle where it is.
- **Nudge:** with it selected, an arrow key moves it 1 cm along its wall, Shift+arrow 10 cm (1 inch and 1 foot on a plan in
  feet).

A door or window never leaves its wall and never overlaps another one. It stays between the wall's corners and stops
where another wall joins this one. The selected opening shows its width next to it. While you drag, the plan also shows
the distance from each end to the end of its stretch of wall.

## Choose which way a door opens

A new door has its hinges at the end nearer to where you clicked and opens into the room whose wall you clicked.

1. Select the door.
2. Click **Rotate** (its tooltip: **Change door swing**).

Each click moves the leaf to the next of four positions: hinges at one end, then the other, opening into the room; then
the same two opening out of it. The leaf and its swing are drawn on the plan.

## More door options (⋯)

Select a door and click **⋯** (**More**). It has three switches:

- **No door:** an opening with no door in it, such as an archway. The panel then calls it **Opening**, and **Rotate**
  goes away. With a door sensor on it, it still gets a door in 3D, one that opens to the side with more room; to choose
  the side yourself, turn **No door** off and click **Rotate**.
- **Glass:** a balcony or terrace door, with glass in 3D. The panel calls it **Glass door**. Curtains and blinds can
  hang on it, as on a window. With **No door** on as well, it is a sliding glass door on the plan and in 3D.
- **Garage door:** a sectional garage door that lifts up under the ceiling when it opens. See below.

Turning on **Garage door** turns off **No door** and **Glass**; turning on either of those turns off **Garage door**.
Windows have no ⋯.

## Choose how a door looks

A door starts white and panelled. In **Plan**, each door can have another form and colour.

1. Select the door. In the setup's **Windows & doors** step, click **Look of the door** to open these settings.
2. Click one of the small pictures of a door for its form:
   - **Panelled** or **Flat**.
   - **With a strip of glass:** flat, with a narrow strip of frosted glass up its middle.
   - **Half glass:** frosted glass over a panel.
   - **Frosted glass:** a sheet of frosted glass in a frame.
   - **Glass in a thin frame:** clear glass between thin bars.
   - **With a window at the top:** a front door with a low window over two tall panels.
3. Click a colour: **White**, **Oak**, **Walnut**, **Graphite** or **Black**, or the last one, **Custom color**, for any
   other. Oak and walnut are real wood in 3D, with its grain.

The colour is the door's and its frame's. An opening with **No door** on has only a frame, so it has the colours alone;
with a door sensor on it, it gets a door in 3D, and the small doors to choose from too.
**Glass in a thin frame** is black until you click a colour; the other forms are white.

Only the frame shows in 3D while a door has no door sensor on it. While such a door is selected in **Plan**, 3D draws it
whole and shut, so you see what you choose; a door with a sensor stays as the sensor says. 3D also comes close to the
selected door, from the side that shows it best. When you select nothing or
something else, 3D goes back to the view it had; if you turned it by hand at the door, it stays where you left it, and
**Home view** brings the whole home back. Windows, doors with **Glass** on and garage doors have no such settings: their
frames stay white.

## See how a door or window opens

You need no sensor for this.

1. In **Plan**, click a window, a door or a garage door. The 3D comes close to it, and a window gets its frame and sashes.
2. In its panel, click **See it open**. It opens in the 3D. Click **See it closed** to shut it.

This is only a look: nothing changes in the plan or in Home Assistant, and it is over when you select something else. A
window with no sensor then goes back to a plain pane of glass, and a door to an open doorway. To have them open and shut
with the real ones, put their sensors on them in **Devices**: see [With Home Assistant](#with-home-assistant). There, the
panel of a sensor you placed has the same button.

## Set a window's sill and height

Select a window. Its panel has two kinds and two numbers:

- **Standard:** a sill at 85 cm and a top at 240 cm; under a ceiling lower than 250 cm, the top is 10 cm under the
  ceiling. A new window starts this way.
- **Floor-to-ceiling:** from the floor up to 10 cm under the ceiling.
- **Sill:** the sill's height above the floor, in cm or in feet and inches. The top stays where it is.
- **Height:** the window's own height, in cm or in feet and inches. The sill stays where it is.

A window is at least 30 cm tall, and its top never goes above the ceiling. A window whose sill is 10 cm or lower counts
as **Floor-to-ceiling**.

## Add a garage door

There are three ways.

**On a garage's outside wall.** A room counts as a garage when its name, or the Home Assistant area it is linked to,
says garage.

1. In **Plan**, click or tap the garage's outside wall where the door goes.
2. Click **Garage door**.

The door is 2.5 m wide, a one-car door, or narrower where the wall has less room. The button shows only where at least
1.8 m of the wall around the spot you clicked is free.

**From any door.** Select the door, click **⋯** and turn on **Garage door**. Its width stays as it was: drag its ends or
type a new width.

**By its opener.** In **Devices**, place a garage door opener or a garage door sensor from Home Assistant on a door at
least 1.8 m wide. That door becomes a garage door by itself. A narrower door, such as the one from the house into the
garage, stays a door.

A new garage door lifts into the garage (when no room beside it is a garage, into the room whose wall it is on). To make
it lift into the other side of its wall, select it and click **Rotate**. The plan draws it as a thick line across the
opening on the side it lifts into, with a dashed outline where it lies when open.

## Remove a door or window

1. Select it.
2. Click the bin (**Remove (Delete)**), or press Delete or Backspace.

To bring it back, click **Undo** or press ⌘Z / Ctrl+Z.

## In 3D and on the dashboard

On the plan, a window is two or three thin lines along the opening, and a door is its leaf with a dashed arc where it
swings. An opening with no door shows the wall's two faces dashed across it.

In 3D:

- Windows and glass doors have glass. Doors and openings are open doorways with their frames, so you can see from room
  to room.
- A door with a door sensor on it has a door in its frame, in the colour and form you chose. While the sensor says closed, the door is shut; when it
  says open, the door swings open, the way it opens on the plan, in about a second. A sensor tells open from closed, not
  how far, so an open door always stands almost at a right angle to its wall.
  - A door with **Glass** on is a glazed door. With **Glass** and **No door** both on it is a sliding one, two panes on the
    plan, and slides its pane aside. The wide glass doors of the example homes slide too, until you turn them with
    **Rotate**.
  - A doorway wider than 115 cm has two doors that meet in the middle.
  - Furniture or a wall in the way stops the door earlier; where there is no room at all, it only stands ajar.
  - When the sensor is `unavailable` or `unknown`, the door is drawn shut.
- A garage door is a white sectional door with its tracks and an opener on a rail under the ceiling. When Home Assistant
  opens it, its sections run up the tracks, round the bend and lie under the ceiling; closing, they come back down. It
  follows the position the opener reports, or moves at a usual opener's pace, about 14 seconds from shut to open. With
  no opener or sensor on it, it stays shut.
- A window with a window sensor on it has a white frame with sashes, each with its glass and handle. While the sensor
  says closed, the window is shut; when it says open, its sashes swing into the room in about a second, as doors do.
  - A window up to 1 m wide has one sash. A wider one has two that open, one at each end; wider than 2 m, it has
    fixed parts between them.
  - Where something stands too close to swing a sash, such as a monitor on a desk or a tall plant, that sash tilts
    instead: its top leans into the room.
  - A window between a room and its balcony opens into the room.
  - The sashes hide together with their wall, when you look at the home from that side.
  - When the sensor is `unavailable` or `unknown`, the window is drawn shut.
- A window with no sensor on it is a plain pane of glass. While you have it selected in **Plan**, it has its frame and
  sashes.
- A door or window with an open sensor on it gets a label on the wall above it: **DOOR** or **WINDOW** over **Open**.
  The label goes when it closes.

On the dashboard (the Home Twin panel and card) and in the editor's **Preview**:

- **Now** shows a chip **Open: …** with the name of each open door or window sensor, and of an open garage door opener.
- A room's page lists its door and window sensors under **More in the room**, each **Open** or **Closed** (**Device
  unavailable** when Home Assistant has no state for it).
- A garage door opener has its own tile under **Devices** on its room's page, beside the room's switches. The tile shows
  **Closed**, **Opening…**, **Open**, **Closing…** or **Unavailable**.
  - Closed: the first tap shows **Tap again to open**. A second tap within 4 seconds opens the door. Without it, the
    tile goes back to **Closed**.
  - Open, fully or partly: a tap closes it.
  - Opening or closing: a tap stops it.
  - While the command goes out, the tile shows **Sending command…** and takes no taps.

<!-- picture: the garage's page on the dashboard, the opener tile showing Tap again to open, the 3D garage door half open -->

## With Home Assistant

These entities belong to doors and windows:

| Entity                                                                                   | In Home Twin                                                                        |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `binary_sensor`, device class `door`                                                     | goes on a door; opens and shuts it in 3D                                            |
| `binary_sensor`, device class `window`                                                   | goes on a window; opens and shuts it in 3D                                          |
| `binary_sensor`, device class `opening`                                                  | goes on a door or a window; opens and shuts it in 3D                                |
| `binary_sensor`, device class `garage_door`                                              | goes on a door; opens the garage door in 3D                                         |
| `cover`, device class `garage`                                                           | a garage door opener: goes on a door, lifts the garage door in 3D, has its own tile |
| `cover` with no device class or class `door`, named for a garage (such as "Garage door") | the same as class `garage`                                                          |

A sensor is open while its state is `on`. An opener counts as open while it is `open`, `opening` or `closing`. How far
the garage door is drawn open comes from the opener's `current_position` when it reports one; without it, `opening`
lifts the door and `closing` lowers it. When an opener and a sensor are both on one garage door, the opener decides. A
device that is `unavailable` or `unknown` leaves the garage door shut. The tile calls `cover.open_cover`,
`cover.close_cover` and `cover.stop_cover`.

Curtains, blinds and shutters (other `cover` entities) hang on windows and glass doors: see [Devices](devices.md).

To put a sensor or opener on its door or window:

1. Link each room to its Home Assistant area (see [Rooms and areas](areas.md)).
2. Open **Devices**. The setup's **Devices** step places what it can when it starts; at other times, click **Place
   automatically**.
3. Check each one. To place one by hand, drag it from the list onto a door or window, or click it in the list and then
   click the door or window. To move one, drag its icon on the plan onto another opening.

Placing automatically uses the room of the device's area and the doors and windows in that room's walls. With one
opening of the right kind there, the device goes on it. With several, the name decides: a name like "Front door" or
"Entrance" takes the room's only outside door; a garage door opener or sensor (or a name with "garage") takes a garage
door (the widest), else the widest outside door; a name with "balcony", "terrace" or "patio" takes the door out to it.
Otherwise the device waits for you.

An opener with no area in Home Assistant is listed under **No area** in **Devices** and is not placed automatically.
Place it on its door by hand; its tile then shows on the page of the room that door belongs to.

In the plan file, doors and windows are in `openings` (`kind`, `bottom`, `top`, `swing`, `leaf: false` for no door,
`glass`, `garage`, `look` for a door's form and colour), and a device on one is in `devices` with its `entity` and
`opening`. See the [plan format](../plan-format.md).

## Good to know

- A door you add is 210 cm high, a garage door too. The editor has no height setting for a door.
- If you shorten or move a wall so that a door or window no longer fits on it, Plan says so, for example **Door of
  “Kitchen” no longer fits its wall** or **Openings that don't fit the wall: 2**. Click the message to remove them; ⌘Z /
  Ctrl+Z brings them back.
- In **Furniture**, a piece that stands where a door's leaf swings, or within 30 cm of the doorway on the other side, is
  marked **blocks a door**. An opening and a garage door keep only 30 cm clear on each side. Rotating a door moves its
  clear area with it. See [Furniture](furniture.md).
- If your device is set to reduce motion, doors, windows and garage doors in 3D jump to their new position instead of
  moving.
- A robot vacuum on the 3D does not mind doors: it may be drawn driving through a shut one.
- In a home of several floors seen all at once (**Outside** or **Side by side**), the windows and doors with a sensor and
  the garage doors open and shut on every floor. With one floor selected, the floors under it are plain blocks; in
  **Environment** they show whole.
- From **Outside** a front door with no sensor is shown shut.
- The **Bungalow** and **Detached house** examples have a garage door with an opener to try.
- An [AI build](ai-build.md) adds doors and windows for you, with the way each door opens. You change them the same way
  as your own.

## Questions

**How do I make a door open the other way?** Select it in **Plan** and click **Rotate**. Each click moves it to the next
of four positions.

**Why is my door an empty doorway in 3D?** It has no door sensor on it, so Home Twin does not know whether it is open or
shut. Place the sensor on the door in **Devices** and the door appears. A front door with no sensor is shown shut from
**Outside** and [inside the home](dashboard.md#see-a-room-from-inside).

**Why does my window not open in 3D?** Put its sensor on it in **Devices**: a window with no sensor stays a pane of
glass. If the sensor is on it, turn the home: a window hides with its wall when you look from outside it. To only see how
it opens, select it in **Plan** and click **See it open**.

**The door opens the wrong way in 3D.** Select it in **Plan** and click **Rotate** until the leaf on the plan opens as
yours does. If there is no **Rotate**, turn off **No door** under **⋯** first.

**My balcony door is solid white in 3D.** Select it in **Plan**, click **⋯** and turn on **Glass**.

**How do I change a door's colour?** Select it in **Plan** and click a colour. Each door has its own.

**I chose a form for my door and 3D shows only its frame.** A door shows in 3D once a door sensor is on it, because only
then does Home Twin know whether it is open or shut. The colour shows on the frame without a sensor.

**How do I add a glass balcony door?** Add a **Door** on the balcony wall, click **⋯** and turn on **Glass**.

**My garage door does not move in 3D.** Check that the door is a garage door (**⋯**, **Garage door** on), that the
opener or garage door sensor is placed on it in **Devices**, and that Home Assistant has a state for the opener. An
opener placed on a door narrower than 1.8 m leaves it a plain door: turn on **Garage door** under **⋯**.

**Why does the garage tile ask me to tap twice?** So that a stray touch does not open your garage. Tap again within 4
seconds to open it. Closing and stopping take one tap.

**Can I change a door's height?** Not in the editor: a door you add is 210 cm high. A window's sill and height can be
changed.

_Checked against Home Twin 0.9.4 and later changes (24 December 2026)._

# Lights

The lamps on your plan are your Home Assistant lights (a `light` entity, or a switch you mark as a light). You say what
kind of fitting each is and where, in **Lights**, the third step at the top of the editor, or in the setup's
room-by-room **Lights** step (**Run setup**). A placed lamp glows in 3D while it is on and has a tile on the dashboard.

<!-- picture: the Lights step, the list of lights by area on the left, a living room with a pendant over the table selected, its panel with the seven types -->

## The list of lights

With [separate buildings](roof.md#detached-buildings), select a building to see its lights on the current floor.
**Auto-place** works on that selection. Tap the highlighted building name again to see the full list,
including lights waiting for a room.

Link garden fixtures directly in [Furniture](furniture.md#furnish-the-garden). A light linked there needs no
second placement. It stays out of this list and **Auto-place** until unlinked. A fitting already placed here
keeps its position and shares control with the garden model.

The panel on the left lists the remaining lights from Home Assistant, grouped by area (**No area** for lights without one). Each
group counts its lights placed or skipped; **Lights** in the top row counts them all. A row shows the light's type (for
example "Spots · 6"), **not on the plan**, **no room** (its area is linked to no room yet), **skipped** or **part of
“…”**. Rows still to place or to check are orange.

- **Find a light or switch** filters the list by a light's or an area's name.
- The bulb at the start of a row (**Turn on / off**) switches the lamp in the editor's 3D only, not at home.
- Switches that may power a light are listed in their area with the word _switch_ and **It's a light**: see
  [Switches and smart plugs](switches.md#move-a-switch-between-lights-and-devices).
- **Missing a light? Add it in Home Assistant first.** is under the list, with **Open HA**.

## Place a light

1. Open **Lights**.
2. Click or tap the light's row. Its panel shows seven types; the one Home Twin guesses from the name is outlined.
3. Click the type. The lamp appears in its room, where that type usually is (see the table).
4. Drag it to where it really is.

With a mouse you can also drag a row onto the plan: the lamp lands where you let go, in any room, with the type it had
or the guessed one. The lightning button by the name (**Flash this light at home to see which one it is**) makes the
real lamp flash in Home Assistant and the lamp shine in the editor's 3D.

A light whose area is on no room asks **In Home Assistant: “…”, not on the plan yet. Which room is it?** The room you
pick (one not linked yet, or linked to an empty area) is linked to that area. For one light that is elsewhere, click
**Only this light is elsewhere** and pick under **Where is this light?**, which a light with no area asks at once. See
[Rooms and areas](areas.md).

## Types of light

| Type              | For                                   | Where it goes first                                                                                                                          | Height                                                              |
| ----------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **Ceiling light** | a chandelier, ceiling lamp or panel   | over the dining table or kitchen island, else the middle of the room                                                                         | 5 cm under the ceiling                                              |
| **Pendant**       | a light over a table, island or bed   | over the table, else the middle of the room                                                                                                  | 2 m above the floor under a 2.6 m ceiling, 2.3 m under 3.2 m        |
| **Spots**         | several spotlights on one light       | a grid over the room, about 1.6 m apart (2 to 24 spots)                                                                                      | 2 cm under the ceiling                                              |
| **Linear**        | a linear light or track               | along the room's long side                                                                                                                   | 2 cm under the ceiling                                              |
| **Strip**         | an LED strip                          | along the longest wall; named for curtains or a window, along the walls with windows                                                         | 10 cm under the ceiling, or 10 cm above the floor                   |
| **Wall lamp**     | a sconce, mirror or picture light     | a mirror light over the mirror or washbasin; by a bed, at its head; else mid-wall, on the longest wall with no window                        | 1.6 m; a mirror light just above a hung mirror, 1.95 m over a basin |
| **Lamp**          | a floor lamp, table lamp, night light | a floor lamp beside a sofa or armchair, else in a corner away from doors; a table lamp on a nightstand, desk, side table, dresser or console | a floor lamp 1.5 m; a table lamp's bulb 42 cm above its stand       |

Ceiling lights, pendants, spots and linear lights keep away from wardrobes and other tall furniture. Lamps placed by
guess stand at least 50 cm apart. A bedside lamp in a room with no nightstand becomes a floor lamp beside the bed.

The type is guessed from words in the light's name and entity id, in the editor's eleven languages: "track" or "rail" make
**Linear**; "spot", "downlight", "GU10" or "recessed" **Spots**; "pendant" **Pendant**; "sconce", "wall", "mirror" or
"picture" **Wall lamp** (with "bed", "pair" or "double": two); "floor lamp" a floor lamp; "table lamp", "desk",
"bedside" or "night light" a table lamp; "strip", "cove", "niche", "curtain" or "under-cabinet" **Strip**. Anything else
is a **Ceiling light**. Whether a **Lamp** is a **Floor lamp** or a **Table lamp** comes from the name only.

## Move and change a placed light

Select the lamp: click or tap it on the plan, or click its row. Its panel has **Light color**, the bin, the types and
the options of its type.

- **Move:** drag it. It snaps to the middle of the room, into line with its other points, or to a 5 cm grid (1 inch on a
  plan in feet); Shift while dragging: no snapping. A wall lamp slides along the nearest wall, 15 cm or more from its ends. The plan shows how far
  the lamp is from the walls. Drag a lamp into another room to move it there.
- **Nudge:** an arrow key moves it 1 cm, Shift+arrow 10 cm, or 1 inch and 1 foot on a plan in feet (not a strip). After a click on one of its points, only that
  point moves.
- **Type:** click another type. The lamp moves to where that type usually is.
- **Count:** − and + set how many fittings this one light has and lay them out again: a **Ceiling light** 1 to 6, a
  **Pendant** 1 to 8 (in a row 70 cm apart, or along the table), **Spots** 1 to 40, a **Wall lamp** 1 to 6.
- **Spots:** **Grid**, **Row** or **Perimeter** (50 cm from the walls). After you drag one spot, none of them is lit.
- **Wall lamp:** **Height** above the floor, in cm or in feet and inches, from 10 cm to 10 cm under the ceiling. The others take the table's.

## Strips and linear lights

Select a strip: the ends of its sections show as white dots.

- Drag an end along the walls. It goes round corners and snaps to corners and door edges (Shift: no snapping).
- Click the strip to cut a 50 cm gap. Click a dashed gap to close it.
- Click a section and press Delete to remove it. With one section left, the strip leaves the plan.

A **Floor** strip stops at each door; a **Ceiling** strip runs above the doors. **Toe kick**, **Under cabinets** and
**Under bed** show when the room has kitchen units, wall cabinets or a bed: the strip runs along that furniture and
follows it when it moves, and goes back to the wall without it. A new strip named for a worktop or the cabinets goes
under the wall cabinets, one named for a toe kick, plinth or bed along it. A strip stays in its room: to move it to
another, take it off the plan and drag its row there with a mouse.

A **Linear** light is straight pieces. Drag an end anywhere in the room (it snaps to a 5 cm grid and into line with the
other end), or the middle to move the piece; a piece stays in one room. **Along**, **Across** and **Frame** (60 cm from
the walls) lay it out again.

## Colour and look

- **Light color:** the colour of its light in 3D and of its glow on the plan, warm white at first. The 3D does not take
  the light's colour from Home Assistant.
- **Pendant** shades: **Opal dome**, **Black metal**, **Glass globe**, **Rattan**, **Chandelier**, **Edison cage**,
  **Brass cone**, **Paper lantern**. Words in the name pick one (rattan, globe, black…), else the opal dome.
- **Lamp** looks: **Fabric drum** (the usual), **Pleated shade**, **Wooden tripod**, **Mushroom**, **Glass globe**,
  **Black metal**.
- **Linear** body: **White** or **Black** (black when the name says black or metal), or any colour.
- **Body color** (not for strips, not in the setup): **Default color**, white, black or **Custom color**, for what does
  not glow: the cord and canopy, a metal or rattan shade, a lamp's stand, a wall plate, a spot's ring.

## Several lights in one fixture

One light can be several fittings (six spots on one relay): set its **Count**. For a fixture with several lights (three
smart bulbs in a chandelier):

1. Place the first one.
2. Click the row of the next one and click **It's part of another fixture**. It shows when the room has a lamp placed.
3. Under **Part of which fixture?**, pick the lamp it belongs to.

It shines from that fixture in 3D, and its row says **part of “…”**. To make it a lamp of its own, click its row, then
**Detach**.

## Skip a light or take it off the plan

- **Skip**, in the panel of a light not placed, is for one that is not on the plan or is not a light. It counts as done,
  and placing automatically leaves it alone. To place it after all, click its row and pick a type.
- The bin (**Remove from plan**) takes the lamp off the plan; it waits in the list. In the setup's step it skips it.
  **Undo** or ⌘Z / Ctrl+Z brings it back.
- Delete or Backspace removes the point or piece you clicked; with the last one the lamp leaves the plan.
- A lamp that is not one of your Home Assistant lights (one the AI build saw, a switch or backlight you marked **It's a
  light**) has **Delete** on its bin and leaves the list; a switch goes back to the switches.

## Place lights automatically

**Auto-place**, at the top of **Lights** while some lights are not placed, puts each light that is not placed or skipped
into the room of its area, with the guessed type, where that type usually is. A message says **Placed 5 lights. Move any
that are off.** or **No rooms match these lights' areas.** A light with no area waits for you. The version history keeps
**Before auto-placing lights** (see [Versions and backups](versions.md)). A lamp placed automatically and not touched
since leaves the plan when you link its room to another area; once you move or change it, it stays.

## The setup's Lights step

The step goes room by room, top to bottom and left to right, the main light of each room first.

1. When it reaches a room, it places the room's lights by their guessed types and selects the first. The 3D flies close
   to the room and lights only that lamp. In Home Assistant the real lamp flashes once.
2. Check its type and place. Opening a lamp's panel confirms it: its row gets a green check (**Confirmed**).
3. Click the next light in the list, or another room on the plan. **Skip** and **It's part of another fixture** go on by
   themselves.
4. When every light is checked or skipped, click **Finish placing lights** (before that it reads **Finish later**).

The card counts, for example "Placed 6 of 9 · skipped 1." A room with no light shows **No lights here yet. Pick one to
put here:** with the lights that have no room. A lamp's panel ends with **Missing a light? Add it in Home Assistant to
the “…” area.**

Lamps the step placed and you did not open stay orange. They are not on the dashboard yet, and the editor says **Draft
saved** instead of **Saved**. **Run setup** comes back to this step while they are left, once the steps before it are
done.

## In 3D and on the dashboard

On the plan a lamp is an icon of its type with a soft glow in its light colour, grey while off. In **Lights**,
**Devices** and **Sensors** the editor's 3D shows the home at night. A lamp you change shines gold for a moment. In 3D a
lamp that is on lights its fitting and the room around it; a ceiling strip lights down the walls, a floor strip the
floor. A dimmed lamp is darker in the same measure. By day lamps are a little weaker, as the sun lights the room too.
See [The 3D view](3d-view.md) for day and night.

On the dashboard (the Home Twin panel and card) and in the editor's **Preview**:

- A room's page has **Lighting** with a tile for each lamp, its type's icon and name. A lamp that is on glows; tap the
  tile to switch it.
- A lamp with a dimmer glows as far as its brightness, the percent under its name. Drag sideways to set it
  (**Brightness: drag sideways or ← →**); the arrow keys step 10 %.
- With two lamps or more, a switch beside **Lighting** turns off all that are on. In a dark room it turns on the ceiling
  lights, pendants, spots and linear lights, or all lamps when there are none.
- A slow lamp shows **Turning on…** or **Turning off…**, then **No response**. One that is `unavailable` or `unknown` is
  greyed: **Unavailable**.
- In a room you opened, a tap on a lamp in 3D switches it. A mouse over a lamp shows a hand and its name and state; a
  finger sees them for a moment after the tap. A drag that starts on a lamp turns the view. In the whole home's view a
  tap opens the room.

The gear in the panel of a lamp you picked sets [what the 3D shows when the lamp is
pressed](dashboard.md#choose-what-the-3d-shows-on-a-press).

Skipped lamps and lamps not checked in the setup have no tile. See [The dashboard](dashboard.md) for room tiles, **Turn
lights off** and scenes.

<!-- picture: a bedroom opened on the dashboard, the Lighting tiles with a dimmed bedside lamp at 40 %, its name and state beside the lamp in 3D -->

## With Home Assistant

- Home Twin lists the `light` entities, each in its own area or its device's. Hidden ones and those with an entity
  category (`config`, `diagnostic`) are left out. Names and areas always come from Home Assistant.
- A light group (a light with member lights) is left out when its members are listed: place the members.
- A wall switch's own glow (a `light` on a `switch`'s device, only on and off, with effects) is folded under **Other
  switches · N** as _backlight_. **It's a light** makes a lamp of it.
- A light with no area put in a linked room gets that area in Home Assistant when you pick its type (in the setup, when
  you open it): **We'll save its area to Home Assistant too.** Home Assistant allows this to administrators.
- The flash is `light.turn_on` with `flash: short`; a light that cannot flash is switched over for a second and back. A
  tap calls `light.turn_on` or `light.turn_off` (`switch.…` for a switch made a light), the dimmer `light.turn_on` with
  `brightness_pct`. A light has a dimmer when its `supported_color_modes` holds a mode other than `onoff`.

In the plan file, lamps are in `lights`: `entity`, `name`, `area`, `form` (the type), `kind` (`point` or `strip`), `opt`
(the layout or place), `shade`, `body`, `color`, `h` (metres), `count`, `points`, `segments`, `room`, `placed`, `auto`,
`draft`, `skip`, `with`, `members`, `backlight` and `model` (more words the type is guessed from). See the
[plan format](../plan-format.md).

## Good to know

- A light Home Assistant stops listing (removed, hidden, disabled) leaves the list unless it was placed.
- Each floor of a home of several lists the lights of its own areas and those with no area; a light placed on one floor
  is not offered on another. See [Floors and stairs](floors-and-stairs.md).
- A new ceiling height moves ceiling lights, spots, linear lights and ceiling strips with it, pendants by half.
- After an [AI build](ai-build.md), a light you place takes the place of the nearest lamp of its type the video showed
  in that room, or pick one under **Which of your lights is it?** on such a lamp. The seen lamp comes back if yours
  leaves.
- With reduced motion on your device, lamps do not shine when you change them.

## Questions

**My light is not in the list.** It has to be a `light` entity that is not hidden. A light on a relay is a `switch`:
click **It's a light** on its row (see [Switches and smart plugs](switches.md)). In a home of several floors, look on
its floor.

**My chandelier has three smart bulbs.** Place one as a **Ceiling light**, or a **Pendant** with the **Chandelier**
shade. For the other two, click **It's part of another fixture** and pick the first.

**How do I make a lamp a table lamp?** Put "table lamp", "desk", "bedside" or "night light" in its name in Home
Assistant, take it off the plan with the bin and pick **Lamp** again.

**Can I switch a lamp from the 3D?** Yes: open the room on the dashboard and tap the lamp.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

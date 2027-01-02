# Walls and rooms

The **Plan** step is where you draw your home: its outline, the walls that split it into rooms, and each room's name,
size and finishes. Open it with **Plan**, the first button in the top bar. A new home takes you through it in two setup
steps, **Outline** and **Rooms**; everything on this page also works later, outside the setup. Starting a new home is in
[Start a home](start.md); doors and windows come next, in [Doors and windows](doors-and-windows.md).

<!-- picture: the Plan mode with a flat split into rooms, one room selected, its panel and side lengths showing -->

## The tools

The bottom bar has **Select** (the arrow, V or Esc) to select, drag and edit; **Outline** or **Room** (R) to draw a
rectangle (it reads **Outline** while the plan is empty); **Wall** (S) to split a room with a wall; and **No wall** (N)
to split it with no wall. It shows one drawing tool at a time; the small arrow beside it (**More**) lists them all.

## Draw the outline

1. Pick **Outline**. On the setup's **Outline** step it is on already.
2. Press on one outer corner of your home.
3. Drag to the opposite corner and let go. Or click one corner, then click the opposite one.

- The size shows beside the pointer while you draw, for example `1040 × 720 cm`, or `34 ft 1 in × 23 ft 7 in` on a plan in
  feet ([Metres or feet](start.md#metres-or-feet)).
- Over a plan photo, mark the outer corners of the outer walls: the walls are placed inside the rectangle.
- If you gave the floor area when you started, the rectangle is sized from it. A scale set from a wall (below) takes
  over from the area.
- From the keyboard: press R, then Enter. Type the width in **Width, cm**, press Enter, then the depth in **Depth, cm**.
  On the setup step, Tab also reaches a **Type the size** button.

## Trace over a plan photo

The photo lies under the plan; its paper is left out, so only its lines show. Add one with **Plan photo as background**
at the bottom of the left panel. Once it is there, that row reads **Background** and has:

- the opacity in %: drag it left or right, or scroll over it;
- the eye: **Show or hide**;
- **Rotate and move photo**: drag inside the frame to move it, outside to turn it (it stops at right angles), a corner
  to resize it; click to finish;
- **⋯**: **Set scale from a wall**, **Replace…** and **Remove**.

After a photo is added or replaced from this row, Home Twin asks you to set its scale from a wall.
On a phone the prompt stays above the bottom toolbar. For example, if you add a basement photo
and do not know the wall length yet, tap **Cancel** once. The photo stays on that floor. Use
**Background** → **⋯** → **Set scale from a wall** when you know the length.

On the **Outline** and **Rooms** steps, until the first split, a round **Rotate photo** handle sits above the
photo. Drag it to turn the photo. It stops where the plan's lines are straight; hold Shift to turn it freely.

Set the scale from a wall, so the plan has real sizes:

1. Click **Set scale from a wall** (on the step card, or in the **Background** row's **⋯**).
2. Click one inner corner of a wall whose length you know.
3. Click the other inner corner of the same wall. The photo turns so that this wall lies straight.
4. Type the wall's length in **Length, cm** and press Enter.
5. If rooms are drawn already and the photo grew or shrank, choose **Rescale** to scale the rooms with it, or **No
   thanks**.

If the rooms then add up to more than 8% off the floor area you gave, a note says so. **Rotate plan with photo** in the
bottom bar turns the photo and everything drawn together: drag, then click to finish, or press Esc to cancel.

## Split into rooms

1. Pick **Wall** (S). On the setup's **Rooms** step it is on already.
2. Move the pointer into a room. A dashed line across the whole room shows where the wall will go, with the area of both
   parts.
3. Set the line's direction: moving the pointer up or down gives a horizontal line, left or right a vertical one. Close
   to a wall the line runs parallel to it. Tab turns it and holds it.
4. Click. The room is now two rooms, with an interior wall between them.

- The line snaps to the corners of other rooms and to the 5 cm grid. Hold Shift to place it freely.
- A line that would end in a window or a door moves beside it, up to 2 m. In the middle of a window wider than about 4 m
  it stays where you put it.
- A red line means one part would be thinner than 10 cm: a click there adds nothing.
- The larger part keeps the room's name and Home Assistant area. The other part is a new room ("Room 4") with the same
  floor and wall finishes. Doors, windows and lamps go with the part they are in.
- Split into large parts first, then split each part. Each wall runs across the whole room under the pointer.
- On a touchscreen there is no pointer to follow: a tap adds the wall at once. Tap close to a wall for a new wall
  parallel to it; elsewhere it runs left to right. Then drag the new wall to where it belongs.
- Near a slanted wall, that wall is highlighted while the line runs parallel to it. It is not selected.
- While you split, the room under the pointer shows its panel (name, finishes, delete). Esc hides it until you pick the
  tool again.

On the setup step the card's button reads **One room** until the first split, then **Done**. **Back** returns to the
outline and removes the walls, doors and windows added since (it asks first).

<!-- picture: the Wall tool in a room, the dashed split line with the two areas -->

## Rooms with no wall between them

For a kitchen open to the living room, a hall that runs into both, or a studio with a bed corner. Each part is a room of
its own, with its own name, Home Assistant area, lights, devices and readings, and nothing stands between them.

1. Pick **No wall** (N): on the setup's **Rooms** step, beside **Wall** on the card; later, under the small arrow beside
   the drawing tool (**More**).
2. Click where one room ends and the next begins. The line works as for a wall.
3. Click again in a part to split it further: there is no limit on the rooms in one space.

- The plan draws the border dashed. The 3D shows one space: no wall, one floor where both rooms have the same finish, and
  a lamp lights across the border.
- Drag the border or its corners as you would a wall. Furniture may stand across it; a door or a window cannot: one that
  the border has grown over goes. One it covers by less than half moves back into the wall, if there is room for it.
- When the wall is there already: click it, click **Remove wall**, then **Two rooms**.
- Click the border for its panel, **No wall**: **Add a wall** puts a wall there; **Merge rooms** (or Delete) makes the
  two one room. The wall is as thick as **Interior walls** in Settings; if you never set that, as most walls between rooms
  in the plan.
- While you link rooms to Home Assistant, **Several rooms here** draws such a border too: see
  [Rooms and areas](areas.md#several-areas-in-one-open-space).

<!-- picture: a kitchen, a living room and a hall in one space, dashed borders between them, and the same in 3D -->

## Delete a room or an extra part

1. Select the room with **Select**, or click it in the **Rooms** list on the left.
2. Press Delete or Backspace, or click the bin in its panel.

Use this for the parts of the outline that are not your home (an empty corner of an L-shaped flat). A room with other
rooms on almost all its sides is not left as a walled hole: the neighbour it shares the longest wall with takes its
area and keeps its own name, even when it is the smaller one, and a note says "“Room 5” merged into “Hall”. ⌘Z to
undo."

## Draw a separate room

- **Room** (R) with rooms already there: draw a rectangle as for the outline. The tool stays on for the next one.
- A new room's side that touches a neighbour, or overlaps it by up to 12 cm, is set against it with the interior wall
  between them. A side almost in line with a neighbour's (up to 30 cm off) is lined up with it: "Aligned to the adjacent
  room: shifted 12 cm." with **Undo**.
- Corner by corner (keyboard only): press P, click each corner, then click the first corner again or press Enter. Esc
  cancels.
- From the keyboard: R, then Enter, types a room's width and depth (300 × 300 cm offered).

## Move walls, corners and rooms

With **Select**:

- **A wall**: drag it. The neighbours' sides on the same wall move with it, so the room on the other side grows or
  shrinks. An outer wall drags the whole straight run of the outside. Doors and windows on it go along; those on other
  walls stay.
- **A corner**: drag it. The corners of the other rooms that meet there move with it, so the walls stay joined.
- **A whole room**: drag it from inside. It moves in 5 cm steps; its furniture and lamps stay where they are.
- **Remove a corner**: click it (it turns solid), then press Delete. A room keeps at least three corners: on a room of
  three, Delete says **A room needs at least three corners.** and removes nothing.

The **Wall** tool drags walls and corners too. Hovering over a wall shows its length.

## Set exact lengths

1. Select the room. Each side's length shows along it, in cm or in feet and inches.
2. Click the number of a side.
3. Type the length in **Length, cm** and press Enter. On a plan in feet the field asks for feet: type `12.5` or `12 ft 6 in`.

You can also double-click a wall, or click it and choose **Length: 420 cm** (its length now) under **⋯**. One end of the
side moves; the wall that meets it there moves along, so right angles stay right.

## Remove a wall between two rooms

1. Click the wall between the rooms.
2. Click **Remove wall** and choose what is left:
   - **Two rooms**: the wall goes and each room stays as it was, with its own lights, sensors and Home Assistant area
     ([Rooms with no wall between them](#rooms-with-no-wall-between-them)).
   - **One room**: the two become one. The larger one keeps its name and Home Assistant area. Delete does this at once.

A door in that wall is removed; lamps and furniture stay. When the two cannot become one outline, the note "This wall
borders several rooms — remove it section by section." shows and nothing changes.

## Wall thickness

Open Settings (**⋯** at the top right):

- **Exterior walls**: 25, 30 (the default), 38, 40, 51 or 64 cm, for every outer wall without a thickness of its own.
- **Interior walls**: 10 (the default), 12 or 15 cm, for the walls of rooms you split or draw from then on.
- **Ceiling height**: from 2.3 to 4 m (2.6 m by default). This sets the default for the current floor.
  On a plan in feet the three lists offer usual US sizes ([Metres or feet](start.md#metres-or-feet)). A size of your plan that
  is not one of the usual ones is in the list too.
  If a building has its own **Top floor wall height**, that top floor and its fittings keep their height.
  Change it in [**Environment** under **Walls and floors**](roof.md#detached-buildings).
- **Per-wall thickness**: a wall's own thickness. Then a selected wall shows its thickness and a round handle: drag the
  handle (it stops at common thicknesses, else at whole cm; Shift for none), or choose **This wall's thickness** under
  **⋯** and type it. An interior wall grows both ways and both rooms get smaller; an outer wall grows outward.

## Balconies, shafts and columns

- **An open balcony or terrace**: click its outer wall, then **⋯** › **Railing instead of the wall**. A 1.1 m railing
  replaces the wall. With the railing selected, **Glass** puts panes on a low kerb, for all the room's railings, and
  **Restore wall** brings the wall back.
- **A shaft, column or boxed-in pipe**: draw it as a small room, then turn on **Shaft or column** under **⋯** in its
  panel. It has no floor and stands as solid wall to the ceiling. A part under 1 m², split off or drawn, asks **Shaft or
  column?** by itself (the first three times per home).

## Rename a room

Type the name in the selected room's panel, or double-click the room on the plan. In the **Rooms** list, hover over a
row and click the pencil. A room linked to a Home Assistant area takes the area's name ([Rooms and areas](areas.md)).

## Floor and wall finishes

The selected room's panel has a **Floor** row and a **Walls** row. Until you pick one, the finish is guessed from the
room's name (tiles in a bathroom). The palette button (**All options and custom color**) opens all finishes, a **Custom
color** and, for tiles, boards and the like, their sizes and joints. In metric, enter sizes in centimetres and
joints in millimetres. In feet, enter both in decimal inches. For example, enter `0.125` for a one-eighth-inch joint.
Click a wall to give one side its own finish:
**Finish on the “Kitchen” side**; **Same as the other walls** takes it back.

## Snapping and undo

- Corners and walls snap to the lines of other rooms' corners (a dashed guide shows) within 8 pixels, otherwise to a 5
  cm grid. Hold Shift while dragging to place freely. **Snap to 5 cm grid** in Settings turns the grid off. On a
  plan in feet the grid is 1 inch: **Snap to 1 in grid**.
- Undo: ⌘Z / Ctrl+Z, or the arrow at the top right. Redo: ⇧⌘Z / Ctrl+Shift+Z (or Ctrl+Y). Up to 200 steps are kept, also
  after a reload.
- Before a room is deleted or two are merged, the plan is kept in [Version history](versions.md).

## In 3D

The walls are built from the rooms' outlines: outer walls stand mostly outside the outline, interior walls fill the
space between two rooms, all as high as the ceiling. Railings, shafts, columns and the finishes show as set. The small
3D window appears with the first room; Tab on the plan swaps the plan and the 3D (with **Wall** on, Tab turns the split
line instead). When a room has a problem, the 3D stops updating and a note at the bottom of the plan says which room,
for example "“Hall” overlaps “Kitchen” — 3D on hold". Click it to select that room.

The gear in the selected room's panel sets [the angle the 3D shows the room at](dashboard.md#choose-what-the-3d-shows-on-a-press)
when it is pressed on the dashboard.

## Good to know

- A room's side lengths and area are those of its outline. The walls' inner faces stand 5 cm inside the outline, so
  between the faces a rectangular room is 10 cm shorter each way than its numbers.
- Two rooms less than 45 cm apart share one wall; its thickness is the gap plus 10 cm. **Interior walls** in Settings
  does not change walls that are already there.
- There is no tool to add a corner in the middle of a wall. For a step in a wall, split the room and delete or join
  parts, or draw the room corner by corner (P).
- Removing a corner needs a keyboard (Delete).
- The arrow keys move a selected door or window, not rooms, walls or corners.
- While **Outline**, **Room** or **Wall** is on, a one-finger drag draws. Move the plan with two fingers, or hold Space
  (or press H) with a mouse.
- A touchscreen has no Shift: turn off **Snap to 5 cm grid** to place things off the grid.
- **Snap to 5 cm grid** is on again after a reload. **Per-wall thickness** is kept in this browser, not in the plan.
- The plan photo is kept in this browser on twin.sync.md, and in Home Assistant in the Home Twin panel.
- In a home of several floors the floor below shows dashed, and walls snap onto it: see
  [Floors and stairs](floors-and-stairs.md).

## Questions

**How do I draw an L-shaped flat?** Draw one rectangle around the whole flat, split off the empty corner with **Wall**,
then select that part and press Delete.

**How do I give a room its exact size?** Select the room, click the number on a side and type the length in cm.

**How do I join the kitchen and the living room into one room?** Click the wall between them, click **Remove wall**, then
**One room**. The larger room keeps its name.

**My kitchen and living room have no wall between them, but are two areas in Home Assistant. How do I draw that?** Split
them with **No wall** (N), or click the wall between them, **Remove wall**, then **Two rooms**.

**The plan says "3D on hold". What is wrong?** A room overlaps another, its outline crosses itself, or it has a side
under 5 cm or an area under 0.25 m². Click the note to select it, then fix it or undo.

**My plan photo has the wrong size. How do I fix it?** Use **Set scale from a wall** and type the length of one wall,
measured between its inner corners.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

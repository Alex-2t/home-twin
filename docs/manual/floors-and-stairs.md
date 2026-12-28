# Floors and stairs

A home can have up to six floors, a basement among them. Each floor has its own rooms, doors and windows, furniture,
lights, devices, sensors and plan photo, its own wall thicknesses and ceiling height, and its own place in the guided
setup. You edit one floor at a time; the floor below shows faintly under it. A staircase joins a floor to the one over
it. In 3D and on the dashboard a floor switch shows each floor, or all floors side by side.

On a plot with [separate buildings](roof.md#detached-buildings), choose a name at the top right.
On a phone, open **Buildings** or tap the selected name at the top. The floor switch appears only for
two or more levels in the selected building, or across the site when no building is selected.
A basement counts as a level. Each building remembers its last floor while you edit.
Tap the highlighted name again to manage a level shared by several buildings.
To add a floor over the garage alone, choose the garage, then open
**Environment** and **Walls and floors**.

<!-- picture: Plan of an upper floor, the floor stack at the right, the floor below dashed under it, a stairwell crossed -->

## Start a home with several floors

When you start a new home, over a plan photo or from scratch, the first dialog asks about the floors with the area:

1. Under **How many floors?**, pick 1, 2, 3 or 4.
2. Tick **Basement** for a floor under the ground.
3. Type the area of the ground floor alone (the title reads **Floor area: Downstairs**, with the floor's name) and click
   **Next**.

The ground floor is set up first. Its setup ends with a button such as **Next: Upstairs**: click it to start the next
floor. The rest of the first steps are in [Start a home](start.md).

Floors are named for where they stand: a ground floor with one floor over it, **Downstairs** and **Upstairs**; otherwise
**Ground floor**, **Floor 2**, **Floor 3** and so on, and **Basement**. With floors in Home Assistant, their names come
from there (see below).

## Switch floors

The floor buttons on the right show the top floor first. Each button shows a small drawing of the home
with that floor filled in. On a phone, a single home shows only the drawings. With several buildings,
tap the building name at the top to see the floor names too. Choose a floor to change the plan, its
photo and the 3D window. The guided setup continues where you left off on that floor. To open the
floor menu, clear any building selection by tapping its highlighted name, then tap the current floor.

If the home has a roof, the plot has several buildings or the dashboard uses **Sky island**, choose **Outside** to open
**Environment** and see the whole home. Choosing a floor from **Outside** returns to the last editing step
you used, or **Plan** if you opened **Environment** first. Selecting any floor, including the top one,
reveals its rooms.

## Add a floor

For a [detached building](roof.md#detached-buildings), choose it in **Environment** and use **Add a floor** in
**Walls and floors**. This adds a room above that building and leaves the neighbouring house as it was.

1. Choose **Add a floor** in the menu behind the house button at the top left. With several floors, you can also
   click the dashed **+** above the floors in a single home. With several buildings, **Add a floor** appears
   below the floors when no building is selected.
2. Pick the place: **Above** the top floor, or **Basement** under the lowest one. The drawing shows the home with the
   new floor.
3. Check the name in **Name**. It is filled in for that place.
4. Click **Add**.

The new floor is shown, and Home Twin asks **How do you start Upstairs?** (with the floor's name):

- **Upload a plan**: a photo of this floor's plan, traced as the first floor was. When the floor next to it was traced
  from a photo, it asks **Is it on the same picture as Downstairs?**: **The same picture** takes that photo again,
  placed as it was; **Another file** opens a new one.
- **Build with AI**, where the AI build is offered: this floor alone is built from its plan and a walk through it. See
  [The AI build](ai-build.md).
- **Draw it**: draw the floor's outline as for the first floor (**Mark two opposite outer corners of this floor.**).
- **Outline of Downstairs**: the outline of the floor next to it becomes this floor's first room, and the setup goes on
  to **Rooms**.

With six floors the **+** goes away.

## Line a floor up with the one below

A new floor's plan photo is put with its middle over the middle of the floor under it. While the floor next to it is
drawn, its size is not asked: draw the floor's outline rectangle over the photo.

- When the rectangle has the proportions of the floor next to it (within 10%), the floor and its photo take that floor's
  size and place. A note says **Lined up with Downstairs.** Click **It has another shape** to undo the fit, or **Got
  it**.
- When the proportions differ, the floor has a shape of its own: its area is asked, then you drag it into place.
- On **The same picture** the scale is known: only a rectangle within 5% of the floor next to it in size is taken as
  that floor's outline; any other is this floor's own shape, to drag into place.
- With no floor drawn next to it yet, its area is asked, as the first floor's was.

To move a floor into place:

1. Click the floor shown in the stack, then **Move this floor**.
2. Drag. The floor moves with its plan photo, furniture and lamps. Its corners, and the inside and outside of its outer
   walls, catch the floor next to it, drawn dashed, from 14 pixels. Hold Shift to move it freely.
3. Press Enter or click **Done**. Esc puts it back. Right after the floor's outline is drawn, **Redraw** lets you draw
   it again.

**Rotate plan with photo** in the bottom bar turns the floor shown with its photo. A floor built by AI is lined up over
the floor next to it when it first comes in: moved, and turned a quarter or a half turn when its drawing was turned.
Home Twin keeps that move and turn, and adds yours to it, so the AI build's later rounds land where the floor stands.

## The floor below on the plan

- The floor right under the one shown is drawn faintly under it: its rooms a shade lighter, its outside dashed, its
  inner walls fainter, and its name in capitals at a corner. A basement shows the floor over it instead.
- Corners and walls you draw or drag catch that floor's corners from 14 pixels (the floor's own from 8), so walls stand
  over walls. Hold Shift to place them freely.
- Each floor has its own plan photo. **Plan photo as background** and the **Background** row work on the floor shown:
  see [Trace over a plan photo](walls-and-rooms.md#trace-over-a-plan-photo).

## Rename, link or remove a floor

Click the floor shown in the stack (its tooltip: **Rename, move or remove this floor**). Its menu has:

- **Name**: type the new name and press Enter. Up to 40 characters.
- **Home Assistant floor**: the floor of Home Assistant it is, or **None**. Shown when Home Assistant has floors.
- **Build this floor with AI**, where the AI build is offered, and **Move this floor**, once the floor has rooms.
- **Remove this floor**. A floor with rooms or furniture asks **Remove Upstairs with everything on it?**: click
  **Delete** or **Cancel**. Its plan photo goes too. With one floor left, the home is a home of one floor again.

A floor's place in the stack is set when it is added, over the top floor or under the lowest. The menu has no way to
move a floor up or down.

## Add a staircase

A staircase belongs to the floor it starts from. The floor over it shows its opening, a dashed box crossed corner to
corner (a dashed circle for a spiral one), and in 3D its floor is open there.

1. Show the lower floor and open **Plan**.
2. Click **Staircase** in the bottom bar (tooltip: **The staircase between this floor and the next**). It is there on a
   floor with rooms and a floor over or under it.
3. A straight staircase stands against a wall of the hall (or of the room most doors open from), nearest a corner, where
   it blocks no door. **Furniture** opens with it selected.
4. Drag it to where it starts. The arrow on it points up. It keeps its turn and slides flush against the walls it comes
   near, into a corner too.
5. Click **Done**.

The setup's **Windows & doors** step asks for it too, with a **Staircase** button: "The staircase up to Upstairs: add it
here too."

On the top floor, **Staircase** marks the staircase coming up from below: drag it over the stairs on this floor's plan
photo. **Done** (or showing another floor) puts it on the floor below, where it starts: **The staircase is kept on
Downstairs, where it starts; here it shows as the opening in the floor.** When the floor below has a staircase already,
**Staircase** brings it up to be set the same way.

On a floor with a staircase, **Staircase** opens it; so does a click on its steps in **Plan**. Before a staircase is
added, the plan is kept in [Version history](versions.md) (**Before adding a staircase**).

## Shape and size of a staircase

Select the staircase. Its panel has:

- **Shape**: **Straight**, **L-shaped** (a quarter turn with a landing), **U-shaped** (a half turn) or **Spiral** (round
  a post in the middle, up to a landing). Another shape takes that shape's usual size, about where the staircase
  stood, and moves out of the walls it would cut into. Its first step may not be where it was: drag the staircase to
  where it should start.
- **Type**: **Solid steps** or **Open steps**. **Color** and the material.
- **Mirror: left or right**: the side an L or U turns to, and the way round a spiral goes.
- **Rotate 90° (R)**, and **Exact size** (⋯): the width (W) and the length (D) in cm. A spiral staircase stays round: its
  width and its length change together.

| Shape    | Usual size   | Width      | Length     |
| -------- | ------------ | ---------- | ---------- |
| Straight | 90 × 320 cm  | 60–160 cm  | 120–600 cm |
| L-shaped | 200 × 260 cm | 140–320 cm | 140–500 cm |
| U-shaped | 190 × 240 cm | 140–320 cm | 160–500 cm |
| Spiral   | 160 × 160 cm | 120–300 cm | as wide    |

A staircase rises to the floor over it: its floor's ceiling height plus the 22 cm slab, and it follows the ceiling when
you change it. Its steps are about 18 cm high (at least four): 16 steps under the usual 2.6 m ceiling. A spiral
staircase's are about 21 cm high: 13 steps.

## In 3D and on the dashboard

The selected floor is open from above. The floors under it stand as plain blocks with their windows.
Terraces and open balconies keep their floors and railings. A staircase rises through an opening in the floor over it.

On a plot with [separate buildings](roof.md#detached-buildings), a single-storey building stays open
at its own height when you go upstairs. For example, you can see into the garage on both **Downstairs**
and **Upstairs**. This works in the editor's 3D window, **Preview** and the dashboard card. To work on
the garage or use its device controls, select its floor. Choose **Outside** to see the roofs again.

In **Preview** and on the dashboard (the Home Twin panel and the card), the floor switch has:

- a tab for each floor, with the home drawn small and its floor filled in. A floor where a light is on carries a dot
  (its tooltip ends in **Lights on**);
- **Side by side** (**All floors side by side**): every floor on the ground, 2.5 m apart, each open from above with its
  name on the ground in front of it. Tap it again to go back to one floor;
- **Outside** shows the home with its [roof](roof.md) or on its [sky island](dashboard.md).

The overview's heading is the floor's name, or **Whole home** while the floors are side by side; its rooms are that
floor's, or every floor's. A room opened from side by side opens on its own floor. On a wide screen the switch is a
column at the right edge of the 3D, the top floor on top; on a phone or a small card, a row in the panel under the
heading, from the ground floor up.

[Inside a room](dashboard.md#see-a-room-from-inside) (**Step inside**) you can walk to another floor: tap the staircase to
go up it, or the opening it comes through to go down.

The card opens on the floor its `floor` option names, by the floor's name or its Home Assistant floor, letter case
aside:

```yaml
type: custom:home-twin-card
floor: Upstairs
```

Without `floor`, **Sky island** opens **Outside**. In **Standard view**, the card opens on the floor whose view was
saved with **Save view**. If there is no saved view, it opens on the ground floor or the nearest floor with rooms.
A floor picked in the switch stays while the card is open. See
[The dashboard and the card](dashboard.md).

<!-- picture: Preview of a two-storey house with Side by side on, the floor column at the right -->

## With Home Assistant

Home Assistant has floors of its own, each with a level, and each area can be on one. Home Twin uses them:

- A new home's **How many floors?** starts from them: as many as Home Assistant has from the ground up (four at most;
  floors without a level count too), and **Basement** ticked when it has one under the ground (the box then reads
  **Basement:** and its name).
- Each floor takes the name of Home Assistant's floor in its place and is linked to it, a floor added with **Add a
  floor** too.
- Home Assistant's levels only put its floors in order: its lowest floor at level 0 or above is the ground floor,
  whether it counts that floor as 0 or 1. Levels under 0 are basements, the nearest first.
- A floor with no level in Home Assistant has no place: link it by hand in the floor's menu, **Home Assistant floor**.

What the link does:

- In **Link rooms**, a linked floor offers only the areas of its Home Assistant floor and the areas on no floor. Every
  floor leaves out the areas linked to a room on another floor. See [Rooms and areas](areas.md).
- **Lights**, **Devices** and **Sensors** list, on each floor, what is in the areas of that floor's rooms, and what has
  no area. An area no room has yet goes to the floor of its Home Assistant floor; where Home Assistant does not say, it
  is listed on a floor only once every other floor has rooms. A light placed on one floor is not offered on another.

In the plan file, the floor shown is `storey` (`id`, `name`, `level`: 0 the ground floor, 1 the one over it, −1 a
basement; `haFloor`: its Home Assistant floor), and every other floor is in `storeys` with its own lists. A floor built
by AI keeps in `source.shift` and `source.turn` how far it was moved and turned. See the
[plan format](../plan-format.md).

## Good to know

- Up to six floors. The first dialog offers four floors and a basement; **Add a floor** adds the rest.
- **Ceiling height**, **Exterior walls** and **Interior walls** in Settings (**⋯** at the top right) are the floor
  shown's. A new floor starts with those of the floor shown when it was added. In 3D the floors stack by their own
  ceiling heights, with a 22 cm slab between them. A building with a separate **Top floor wall height**
  keeps its top floor and fittings at that height when you change **Ceiling height**. Use
  [**Walls and floors** in **Environment**](roof.md#detached-buildings) to change it.
- Showing another floor is a step of undo. ⌘Z / Ctrl+Z across a floor change shows that floor and says **Switched to
  Upstairs: that step was there.**
- A small room drawn under a staircase, a cupboard under the stairs, has its walls cut to the underside of the steps in
  3D. A staircase lower than a door over the door's way through is marked **blocks a door**.
- A thing can stand under a staircase where the steps are higher than it: a robot vacuum's station, a washing machine, a
  cabinet. Where it goes through the steps, both are marked **overlaps “…”**. Under solid steps, 3D leaves room for it. A
  picture can hang on the wall over the steps.
- The Furniture catalog's **Stairs** card has the **Staircase** and a **Stair railing**: a see-through railing round a
  stairwell or along a gallery.
- The **Detached house**, **Modern family house**, **Scandinavian townhouse** and **Country house** examples have two
  floors to try.

## Questions

**How do I add a second floor?** Choose **Add a floor** in the menu behind the house button. Pick **Above**, check the name, click **Add**, then choose how to start it.

**My upstairs plan photo is at another scale. How do I line it up?** Draw the floor's outline over the photo. With the
proportions of the floor below, it takes that floor's size and place. Otherwise type its area and drag it into place.

**Where is the staircase on the upper floor?** It belongs to the floor it starts from. The upper floor shows its
opening, dashed and crossed.

**How do I show the upper floor on a dashboard card?** Add `floor: Upstairs` (the floor's name) to the card's YAML.

**My floors do not match my Home Assistant floors.** Click the floor shown in the stack, pick its **Home Assistant
floor**, and rename it under **Name** if you like.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

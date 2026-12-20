# A house and its roof

A home in Home Twin is either a flat in a building or a house of its own. A house gets one more step in the editor,
**Outside**, where you put a roof on it: its form, slope, eaves, covering and colour. The roof is built from your walls
each time, so it follows them when you move a wall. A flat has no Outside step and no roof. Preview and the dashboard
card can then show the house from outside.

<!-- picture: the Outside step, a two-storey house in 3D with a gable roof, the roof panel at the side -->

## Tell Home Twin it is a house

When you start a new home (from a photo of the plan or from scratch), the dialog that asks for the floor area also asks
**Flat or house?** and **How many floors?**.

1. Tap **House** (or **Flat**).
2. Pick the number of floors, enter the floor area and press **Next**.

Until you tap one, the answer follows the floors: two or more floors, or a basement, picks **House**; one floor picks
**Flat**.

To change it later:

1. Open **Settings** (the **⋯** button at the top right).
2. In **Home type**, tap **House** or **Flat**.

A home switched to **Flat** loses the Outside step, but its roof is kept: switch back to **House** and it is there
again. A plan from before this question was asked counts as a house when it has a roof or more than one floor.

An [AI build](ai-build.md) of one floor asks **Flat or house?** when it finishes. Press Esc to keep it a flat. A build
of several floors is a house without asking.

## Put a roof on

1. Open the **Outside** step in the row of steps at the top, after **Sensors**. On a narrow screen the steps show only
   their icons: Outside has trees.
2. In the side panel, under **Roof**, pick a form: **Gable roof**, **Hip roof**, **Shed roof** or **Flat roof**.

The roof appears at once, over the top floor and every lower part that no floor covers. The plan shows it from above:
the slopes in the roof's colour, ridges and hips as solid lines, valleys dashed. The step opens on the top floor.

To try another form, tap it. The slope and eaves go back to the new form's usual values.

<!-- picture: the roof panel with the four forms, Mansard (attic), Slope, Eaves, Covering and Color -->

## Set the slope and the eaves

Sloped roofs only (not **Flat roof**).

1. Under **Slope**, tap **15°**, **25°**, **35°** or **45°**, or drag the slider for any value from 5° to 60°.
2. Under **Eaves**, tap **None**, **30 cm**, **50 cm** or **80 cm**. This is how far the roof reaches past the walls.

## Make it a gambrel or mansard roof

A gable or hip roof can be "broken": steep below and gentle above, with room for an attic.

1. Pick **Gable roof** or **Hip roof**.
2. Tap **Mansard (attic)** under the forms.

A gable roof becomes a **Gambrel roof**, a hip roof a **Mansard roof** (the name shows next to **Roof**). The lower part
is 60° steep; **Slope** now sets the gentle upper part (25° to start). The break sits 1.8 m above the top of the walls,
lower on a narrow house. Eaves start at 20 cm. Tap **Mansard (attic)** again to turn it off.

## Change a wing's end

On a gable or hip roof, each end of a wing (where a ridge runs into a wall) can have its own shape.

1. Click (or tap) the end's wall on the plan. With a mouse, a wall you can change shows **Choose the end** as you point
   at it.
2. In the pictures that open beside it, pick **Gable end**, **Hip end**, **Half-hip** or **Dutch gable**.

At first every end follows the form: gables on a gable roof, hips on a hip roof. Ends that are not plain hips are drawn
bold with their name. An end you gave another shape than the form's keeps it when you switch between gable and hip. On a
gambrel or mansard roof only **Gable end** and **Hip end** are offered.

<!-- picture: the plan in the Outside step, an L-shaped house, one end marked "Gable end", the end popup open -->

## Choose where a shed roof slopes down

A shed roof is one slope. At first it slopes down to the longest wall.

1. Pick **Shed roof**.
2. Click (or tap) the wall the roof should slope down to. It is marked **Low side**.

The other walls rise to meet the slope.

## Pick the covering and its colour

1. Under **Covering**, tap one. Each is shown in small, in its colour.
2. Under **Color**, tap one of the colours it is sold in, or the last swatch (**Custom color**) for any colour.

When you change the covering, the colour stays if the new covering comes in it too; otherwise it takes the new
covering's usual colour. A custom colour very close to a swatch is taken as that swatch.

A **Flat roof** has a deck instead: under **Covering**, tap **Bitumen**, **Membrane**, **Gravel** or **Green roof**. It
has no colour choice.

## Cover a terrace or leave it open

Outdoor rooms with no floor over them can be under the roof or open to the sky. An outdoor room is one with a railing on
some side (a wall's **Railing** button in the Plan step) or one named as outdoors: a balcony, terrace, patio, porch,
loggia, veranda or garden.

At first, an outdoor room with walls all round (a covered patio, a porch, a loggia) is under the roof. One with a
railing on some side, or a garden, is open. Open ones are outlined with a dashed line and marked **No roof**.

1. Click (or tap) the outdoor room on the plan. With a mouse it shows **Leave it open** or **Put under the roof** first.

Tap it again to turn it back.

## Remove the roof

1. In the Outside step, tap **Remove the roof** at the bottom of the panel.

The home stays a house; pick a form to put a roof on again. Every roof change can be undone. Putting a roof on and
removing it also keep a copy of the plan in the version history, named **Before changing the roof** (see
[Versions](versions.md)).

## The options at a glance

| Form                                | What it is                                                                      | Usual slope | Usual eaves |
| ----------------------------------- | ------------------------------------------------------------------------------- | ----------- | ----------- |
| **Gable roof**                      | Two slopes, an upright triangle of wall at each end                             | 35°         | 50 cm       |
| **Hip roof**                        | Slopes on every side. Over a square house it comes to a point: **Pyramid roof** | 30°         | 50 cm       |
| **Shed roof**                       | One slope, down to one wall                                                     | 12°         | 40 cm       |
| **Flat roof**                       | A level deck with a 45 cm parapet round its edge                                | none        | none        |
| **Gambrel roof** / **Mansard roof** | A gable / hip roof with **Mansard (attic)** on: 60° below, gentle above         | 25° (upper) | 20 cm       |

| End             | What it looks like                                          |
| --------------- | ----------------------------------------------------------- |
| **Gable end**   | An upright triangle of wall up to the ridge                 |
| **Hip end**     | The end slopes like the sides                               |
| **Half-hip**    | A gable with its top cut off by a small slope               |
| **Dutch gable** | A hip slope part of the way up, with a small gable above it |

| Covering                     | Colours (the usual one first)                                     |
| ---------------------------- | ----------------------------------------------------------------- |
| **Shingles**                 | Gray brown, Black, Gray, Brown, Red, Green                        |
| **Clay tiles** (the default) | Terracotta, Red brown, Chocolate, Anthracite, Black               |
| **Concrete tiles**           | Anthracite, Gray, Red brown, Brown, Terracotta                    |
| **Metal tiles**              | Chocolate, Wine red, Moss green, Graphite, Black                  |
| **Box profile**              | Graphite, Chocolate, Wine red, Moss green, Light gray, Galvanized |
| **Standing seam**            | Anthracite, Black, Zinc, Copper, Chocolate                        |
| **Corrugated sheet**         | Gray, Galvanized, Red, Brown, Green, Black                        |
| **Slate**                    | Blue gray, Black, Gray                                            |

A flat roof's deck: **Bitumen** (the default), **Membrane**, **Gravel** or **Green roof**.

## In 3D and on the dashboard

- **In the Outside step** the 3D turns to the whole house seen from outside: every facade and the roof. The roof stays
  on when you zoom in, so you can look at the covering up close. Leaving the step puts the 3D back as it was.
- **In the other steps** the 3D shows the home open from above, without the roof.
- **Preview** opens inside. A house with a roof has an **Outside** tab in the floor switch: beside **Inside** for a
  one-floor house, beside the floor names for a house of several floors. Outside shows the house from outside, its
  floors stacked as built, under its roof.
- **Zoom in** (mouse wheel, or pinch) to 1.5 times the view that fits the whole house, and the roof lifts off like a
  dollhouse lid to show the top floor's rooms. Zoom back out below 1.3 times and it comes back.
- Opening a room from the panel leaves the outside view and flies to the room.
- **The dashboard card** does the same as Preview: the same **Outside** tab and the same lifting roof (see
  [Dashboard](dashboard.md)).

In 3D the roof has its covering's pattern in the chosen colour, a board under every edge, a gutter under each eave and
caps on the ridges and hips. Gable walls and a flat roof's parapet are in the walls' light outside finish.

<!-- picture: Preview's Outside tab on a one-floor house, the roof on; then zoomed in with the roof lifted off -->

## Good to know

- There is one roof for the whole house: one form, slope, eaves, covering and colour. A lower part that sticks out past
  the floor above (a garage beside a two-storey house) gets its own piece of roof at its own wall height. What lies
  under an upper floor's terrace has no roof: the terrace is its top.
- The roof is never saved as a shape, only as settings. Move a wall or add a room and the roof follows.
- A sloped roof runs straight over small steps in a wall (under 60 cm). Very small or thin parts (under 2 m²) get no
  roof.
- Where an end cannot take a **Half-hip** or **Dutch gable**, it is drawn as a gable.
- The roof is worked out in the background. After you change a wall, the old roof stays until the new one is ready,
  usually at once, on a slow tablet within a second. A part that takes more than 5 seconds is left without a roof; no
  message is shown.
- A gable or hip roof needs a small extra file the first time it is shown; a flat or shed roof does not. If the file
  cannot be loaded (for example offline), the roof's panel says **Could not load the roof: check the connection and try
  again**, with **Try again**.
- An AI build does not make the roof. Later rounds of the same build keep your flat-or-house answer and your roof.
- Not there yet: chimneys, dormers and roof windows, a choice of facade colour, and the garden or plot around the house.
- In the plan file the roof is `roof` and the flat-or-house answer is `dwelling` (see
  [the plan format](../plan-format.md)).

## Questions

**I don't see the Outside step.** Your home is set as a flat. Open **Settings** (**⋯**), and in **Home type** tap
**House**.

**My house has no Outside tab in Preview.** It has no roof yet. Open the **Outside** step and pick a form. Preview opens
inside; tap **Outside** to see the roof.

**I moved a wall. Do I have to redo the roof?** No. The roof is built from the walls each time and follows them.

**Can the garage have a different roof from the house?** Not a different form: the whole house shares one roof. The
garage gets its own piece at its own height, and you can change its ends on the plan.

**How do I see the rooms upstairs from outside?** Zoom in past 1.5 times: the roof lifts off. Or tap a room, or a floor
in the floor switch, to go inside.

**Does the AI build my roof?** No. It asks **Flat or house?** at the end. Then pick the roof in the **Outside** step.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

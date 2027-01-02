# A house and its roof

Every home has an **Environment** step after **Sensors**. Open it to choose a
[dashboard view](dashboard.md#choose-a-view-for-each-dashboard) and an optional roof. The roof follows your walls as you
move them. All dashboards for the same home share it.

<!-- picture: Environment, a two-storey house in 3D with a gable roof, the roof panel at the side -->

For a single house, open **Environment** and expand **Walls and floors**. Pick a **Facade color** from
the swatches or choose **Custom color**. Set **Top floor wall height** here, or choose **Add a floor**
to build above the house if there is room for another level. With [several buildings](#detached-buildings),
select a building first to see **Walls and floors** and **Roof**.

## Draw the plot

Open **Environment** and choose **Create plot**. A rectangle starts around the house. Each grid square is
one metre across. The side lengths are in metres and the total area is in square metres. On a plan in feet they are in
feet and square feet, and a grid square is 5 ft across ([Metres or feet](start.md#metres-or-feet)). The plot is shared
by every floor and dashboard. Use **Edit plot** to come back to it.

In **Standard view**, the grid meets the edge of the plot at ground level. In **Outside**, you can see
the garage door at the foot of a ramp, even though the plot hides the rest of the basement. Select the
basement floor to see its rooms.

On a wide screen, **Side by side** shows the plan and the house in 3D together. Drag the divider to give
either view more room or double-click it to split the space evenly. Choose 2D or 3D to use the full width.
On a phone, switch between these two views. The settings and your selection stay in place.

Draw on the plan and watch the changes in 3D. Whatever you see on the plan, you can drag: the house, a side or
a corner of the plot, a gate, a ground patch, a garden object. The house, the gates, the patches and the objects move
from any tab. What meets the fence stops there and slides along it. Garden objects stand inside the fence whole, plants
may lean over it, and the fence never cuts through the house. Esc puts back what is in your hand, then leaves a drawing
or a chosen model. With changes to keep, choose **Apply** to close the plot. **Cancel** restores the plot as it was when you opened it.
Finish a new outline with **Done** to see it in 3D. Drag the model to turn it, scroll or pinch to zoom,
and use the house button to fit the whole plot again. On a touch screen, two fingers zoom the plan and move it too.
The moon button toggles **Night preview** without changing the dashboard settings or switching any devices.

1. In **Plot**, drag the house to its place. While it moves, the plan shows how far it is from each side of the plot.
   In 3D, rest on the house for a moment first: a press that moves at once turns the view. The fence, the gates, the
   ground patches and the garden objects stay where they are. Pieces placed from
   [Furniture](furniture.md#furnish-the-garden) go with the house.
   Set **Width** across the plan and **Length** from bottom to top, in metres or feet. Use the same value for a square. The whole
   fence line can be up to 1200 m long. You can also drag a side or a corner of a rectangle. The opposite one stays in
   place and all four angles stay square. The size fields show the changing dimensions in your [chosen units](start.md#metres-or-feet)
   as you drag. Typed dimensions keep the centre in place. The house stays put. The ground
   patches, garden objects and gate positions adjust to fit. Gate widths and garden object sizes stay the same. Pick the
   **Main surface** from the samples, or drag a sample onto the plot.
2. For an irregular plot, choose **Edit outline**. Drag individual corners and sides, select a side and use
   **Add corner** to split it in the middle, or select a corner and choose **Remove corner**.
   Before adding gates, you can also use **Redraw**. Tap out the corners and press **Done**.
   Redrawing gives every new side the fence style, height and stone post setting of the selected side.
   To choose which settings to copy, tap the side just before you press **Redraw**. Tapping or dragging a
   corner selects the side that starts there. **Edit outline** keeps the current selection. To keep different
   settings on each side, move the existing corners or use **Add corner** instead of redrawing.
   For a custom outline the two sizes measure its full span. Changing them keeps the extra corners.
   For a four-sided outline, **Make rectangular** straightens the sides to the full width and length.
3. In **Fence**, choose **All sides** to set one style around the plot, or tap one side on the plan
   or select it from the list. Pick a picture. Or drag a picture onto a side, on the plan or in 3D: that side
   alone changes. **None** leaves the side open. **Height** (0.4–3 m) and **Stone posts** also follow **Apply to**.
   With **All sides** selected, a dash means the values differ. Setting one value for all sides leaves the other
   settings alone. Sliding, swing and wicket gates follow the height of their side. A barrier arm keeps its own
   height. Where two fences meet, the post reaches the higher fence and is stone if either fence uses stone
   posts. **Add corner** gives both new sides the original settings.
4. **Gates** selects the first gate on the plot. Pick another by number on the plan or in the list.
   Choose **Sliding gate**, **Swing gate**, **Wicket gate** or **Barrier arm** to change the selected
   gate in place. Its width, position and Home Assistant link stay the same. The plan shows how it opens.
   With motion enabled, the 3D view briefly shows unlinked gates moving when you choose a type.
   For the first gate, choose a type to place it automatically. For another, press **Add gate** first.
   Or drag a type onto any side of the plot, on the plan or in 3D: that adds one more gate there.
   Drag the gate, in 3D too, or its number to any side of the plot. The nearest side lights up and the gate snaps
   to the closest free space. If the side is too short or full, the gate returns to its original position.
   You can also tap the fence to move the gate or set **Position** to the distance, in metres or feet, from the start
   of its side to its centre. Set **Width** from 0.6 to 10 m.
   Leave at least 36 cm between openings and at corners.
   Use **Reverse direction** to change which way it moves. A sliding gate opens where its leaf has room: by a corner
   or by another gate it goes the other way on its own, and the switch is off. Short of room on both sides, the leaf
   folds as a telescopic one does, and never passes the corner.
   Choose **Delete** to remove the selected gate.
5. In **Ground cover**, drag a sample onto the plot, on the plan or in 3D: it becomes a patch of 3 by 3 m, or
   smaller where there is less room. Dropped on a patch, it changes that patch. For any other shape, choose a sample
   and **Draw patch**. Tap out a path, a patio or a planting bed and press **Done**. Drag a patch to move it, in 3D
   too. Select it to see its area, change its finish, drag a corner or delete it.
   Later patches cover earlier ones.
   A patch can also be a ramp (plan field `ramp`: its low `edge` and its `drop` in metres, 0.2–6): it slopes
   from the yard down to that edge, the ground is cut under it and the sides of the cut close the trench.
   Use it for a garage driveway going down to a basement; the floor below stands at its foot.
6. In **Garden**, choose a category and drag a model onto the plot, on the plan or in 3D. Or tap the model,
   then its place. With a finger, drag the model sideways, or hold it a moment and then drag it any way.
   **Leisure** includes pools, benches, swings and loungers. **Planting** includes trees, hedges and
   garden ornaments. **Kitchen** includes the grill and picnic table. **Structures** includes shelters,
   a garage, a **Car** and a path. To park under a **Carport**, put both on the same spot. Select the car on
   the plan to reach it through the roof. Choose **Sedan**, **SUV** or **Pickup** under **Type** and pick its
   **Color**. Under **Electric car**, [link the car to Home Assistant](furniture.md#link-an-electric-car).
   Use **Item name** to tell cars apart. The car keeps its own `vehicle` links and shows its
   [marker](dashboard.md#check-an-electric-car) in **Outside**.
   In **Planting**, tap once for each copy and press **Done**.
   Drag a model to move it, on the plan or in 3D. There, hold a finger on it for a moment first: a
   finger that moves at once turns the view. Select it to set **Scale** (30–300 percent) or **Rotation** in degrees,
   add another with **Add** or delete it. For a car, **Add** starts a new blue sedan with no links.
   Choose its **Type** and **Color** separately. Use **Back** to return to the models.
   A plant keeps its individual shape when moved or reopened.
   You can link the **Garden fountain** to a Home Assistant switch to show the jets while the pump runs.
   The first tile, **Add custom model from photos**, makes a model of your own garden thing. Your models stand after it,
   in the category you made them in; those made in **Furniture** are in **Leisure**. One made to show a reading has
   **Sensor or switch (optional)** in its panel. See
   [Add a model of your own from photos](furniture.md#add-a-model-of-your-own-from-photos).

The editor saves each completed change automatically, including in Home Assistant when connected.
Look beside **Undo** and **Redo** for **Saved** or **Not saved**. Saved changes survive a reload even before
you press **Apply**. A drag in progress or an unfinished outline stays out of the saved plan. A rejected change
leaves the previous layout in place. The message on the plan tells you what to check, such as which gate needs
space or which garden item lies outside the boundary. If the plan has been replaced, close the plot and reopen
it to work on the new plan.

While the plot is open, **Undo**, **Redo** and their [keyboard shortcuts](keyboard.md) affect only the plot.
When typing in a field, the shortcuts undo and redo the text. Press Enter to finish editing the field.
After **Apply**, one **Undo** on the house plan takes back that session’s changes. **Cancel** restores the
original plot, reversing even the changes saved during this session, including in Home Assistant.
**Delete plot** asks before removing the boundary, gates, ground cover and garden objects. Pieces placed from [Furniture](furniture.md#furnish-the-garden) stay where they are.

### Link a gate

Select the gate. With no link, **Open** sets its position as a percentage. In Home Assistant,
choose a cover for its opening percentage or a binary sensor for open and closed. An unavailable signal holds
the last displayed position, initially closed. The picture illustrates the reported state. To check the
actual position use the device. In [the dashboard](dashboard.md), tap a linked gate to open its Home
Assistant controls. Editing a gate sends no commands.

## Light the facade

1. Open **Environment** and expand **Facade lighting**. All the walls are visible even before you add a roof.
2. Drag a fitting onto the outside of a wall in 3D. Or pick it, then tap a free spot there. Avoid windows, doors, railings and corners.
   The light faces out and follows that wall when it moves. On a house with several floors, tap the wall at the
   intended level. You can place and aim lights on the ground floor even with an upper floor selected.
   **Night preview** shows the spill on the wall. Enable **Lamps light the rooms** in the picture settings
   to see the light on nearby surfaces.
3. Select a fitting by tapping it or choosing its entry below the pictures. Drag it on the wall, or choose **Move**
   and tap another wall. **Height above floor** measures to the centre of its wall plate. If a wall goes away,
   select the entry to place the light again or **Delete** it.

**Cylinder up/down light** and **Square wall light** spread light in both directions. **Vertical light bar**
and **Classic wall lantern** cast a softer glow. **Wall uplight** starts at the foot of the wall.
**Under-eave LED strip** starts near the top. Set its **Length** to cover more of the wall.

For **Directional wall spot**, **LED floodlight**, **Motion floodlight** and **Twin floodlight**, use **Aim in 3D**
and tap the target on a surface or the ground in front. The twin has a separate control for each head.
Adjust **Horizontal angle**, **Vertical angle** and **Beam angle**. The first two adjustable heads cast shadows.
**Light range**, **Light intensity** and **Body color** change the 3D view. **Brightness**, **Color temperature**
and **Light color** are available for settings the lamp does not report.

Choose **Light or relay** to link a Home Assistant light or switch. The light shines by default until linked.
On a **Motion floodlight**, **Motion** links a separate binary sensor. Its indicator turns red when it senses
movement. Set any automation that switches the light in Home Assistant. The editor sends no commands as you
aim or adjust a fitting. Open [the dashboard](dashboard.md) or **Preview** to switch it.

## Detached buildings

Draw the garage as a room with a gap between its outside walls and the house. Rooms with shared walls
belong together. Rooms above one another belong to the same building. A garage placed as a garden object
has no editable rooms.

Older plans saved as a flat (`dwelling: "flat"`) without building settings keep disconnected rooms
together. Drawing a separate garage in such a plan does not bring up building names or separate settings.

The building names appear at the top right. If they do not fit beside the steps, look above the floors
on the right. The largest footprint starts as **Main house**. Tap a name to focus on one building.
Tap the highlighted name again to see all buildings. In this view no name is highlighted.

The floor buttons appear only when there are two or more levels in view. In 3D a detached single-storey
garage stays open when you switch between the house's floors. **Outside** shows each building with its roof.
To edit the garage, select it and open **Plan**, **Furniture** or another editing step.

On a phone, tap **Buildings** or the selected name at the top to open the panel. For a building with
several levels, the line below the name shows the floor or **Outside**. The phone starts with the
settings folded so the plot stays visible. Tap the **Environment** heading to open them.

- Open **Environment** with no building selected for dashboards, the plot and facade lighting.
- Choose the garage in the panel or tap it on the plan or in 3D. The other roofs fade on the plan. The
  garage starts with the house’s roof and facade colour. Every dashboard shares these settings.
- Switch to **Plan**, **Furniture**, **Lights**, **Devices** or **Sensors**. The editor keeps the building
  selected, shows its floors and remembers the last floor you used there. The catalogue stays the same.
  Other buildings on the floor appear dimmer on the plan. Tap one to centre it and switch buildings.
  Tap again to select a room or an object. Dragging across a dimmed building pans the plan.
  Tap the highlighted name again to see all rooms and devices without a room. **Preview** shows the dashboard.
- In **Roof**, choose **Flat roof** to give just the garage a flat deck. A change gives it its own roof settings.
  Clear **Same as main house** to keep the current look when the house changes. Check it again to follow the house.
  **Remove the roof** leaves the selected building open. Buildings following the main roof also follow its removal.
- Open **Walls and floors**. Tap the name to rename the building. Pick a **Facade color** for the walls, gables and
  parapet. The small colour sample beside the height shows the current finish. Choose **Same as main house** beside
  the colours to restore the shared finish.
- **Top floor wall height** sets the ceiling of the highest floor in this building. For a single-storey garage this
  is its ground floor. Lower floors keep the level’s ceiling height so they meet the slab above. Choose **Reset** on
  the main house to return to the floor setting, or **Same as main house** on the garage to follow the house again.
- **Add a floor** here adds a room over the selected building. It uses the next level if there is one, or adds a new
  level. Pick that floor to divide the room or add windows. Undo removes the last addition. To rename or remove an
  entire level, clear the building selection first. The floor menu on the right affects every building on that level.

## Put a roof on

1. Open **Environment** in the row of steps at the top, after **Sensors**. On a narrow screen the steps show only their
   icons. Look for the trees.
2. Expand **Roof** in the side panel and pick a form. The options are **Gable roof**, **Hip roof**, **Shed roof** or
   **Flat roof**.

The roof appears at once, over the top floor and every lower part that no floor covers. The plan shows it from above:
the slopes in the roof's colour, ridges and hips as solid lines, valleys dashed. The step opens on the top floor.

To try another form, tap it. The slope and eaves go back to the new form's usual values, and a ridge you turned (below)
goes back with **Hip roof**.

<!-- picture: the roof panel with the four forms, Mansard (attic), Slope, Eaves, Covering and Color -->

## Set the slope and the eaves

Sloped roofs only (not **Flat roof**).

1. Under **Slope**, tap **15°**, **25°**, **35°** or **45°**, or drag the slider for any value from 5° to 60°.
2. Under **Eaves**, tap **None**, **30 cm**, **50 cm** or **80 cm** (1 ft, 1 ft 6 in or 2 ft on a
   plan in feet). This is how far the roof reaches past the walls.

## Turn the ridge the other way

A ridge runs along the longer side of the house, with the gables on the short sides. To turn it across:

1. Pick **Gable roof**.
2. Tap **Rotate 90°** under the forms.

The gables move to the long sides. Tap **Rotate 90°** again to turn the ridge back. The slope stays as it was, so a roof
turned across a long house is taller: lower **Slope** if it is too tall.

The button is there when the whole roof can be turned: over a rectangular house, or one with shallow steps, bays or an
entrance set back (up to 2 m). On a house with large wings it is not shown. There, make a gable on one wall instead, as
below. The button turns the largest part of the roof: a smaller one with a roof of its own, a garage, keeps its ridge.

<!-- picture: a rectangular house before and after **Rotate 90°**, from outside -->

## Make a gable on a wall

On a gable or hip roof, a wall the roof slopes down to can be made a gable. The ridge then runs to it.

1. Click (or tap) the wall on the plan. The walls you can change have a thin dashed line along them. With a mouse, such a
   wall shows **Choose the end** as you point at it.
2. In the pictures that open beside it, pick **Gable end**.

The walls beside it become slopes. With **Gable roof** on a rectangular house the wall opposite becomes a gable too, as
with **Rotate 90°**; with **Hip roof** only the wall you clicked does.
To make the wall a slope again, click it and pick **Hip end**.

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

<!-- picture: the plan in **Environment**, an L-shaped house, one end marked "Gable end", the end popup open -->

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

## Roofs over terraces and balconies

Outdoor rooms with no floor over them can be open to the sky, under the house's roof, or have a roof of their own. An
outdoor room is one with a railing on some side (click its outer wall, then **⋯** › **Railing instead of the wall**; see
[Walls and rooms](walls-and-rooms.md)) or one named as outdoors: a balcony, terrace, patio, porch, loggia, veranda or
garden.

At first, an outdoor room with walls all round (a covered patio, a porch, a loggia) is under the house's roof. One with
a railing on some side, or a garden, is open. On the plan, open ones are outlined with a dashed line.

1. Once the house has a roof, an open terrace or balcony carries a button with a plus and the word **Roof**, on the house
   in 3D and on the plan. Press it. One behind the house shows its button in 3D when you turn the house. A garden has no
   button, nor has a room with walls all round that you opened with **No roof**.
2. In the pictures that open, pick **No roof**, **The house’s roof**, **Shed roof** or **Flat roof**.

To change the roof later, click (or tap) the terrace or the balcony itself, in 3D or on the plan. Every outdoor room with no
floor over it, a garden too, is also listed in the side panel: expand **Roof** and look under **Terraces and balconies**.

**Shed roof** and **Flat roof** are the room's own roof, apart from the house's:

- A shed roof slopes down away from the house. It starts at 12°, or gentler over a deep terrace, so none of the steps may
  be lit at first. Set its **Slope** under the pictures: 5° to 30°. **Rotate 90°** turns the way it falls; an arrow on the
  plan shows it.
- To cover only part of a terrace, split it with **No wall** and put a separate roof on one part.
  The roof ends at the split. The outer edges keep their eaves.
- Posts stand at its open corners, and between them where they are more than 3.6 m apart. Walls up to the ceiling need none.
- A shed roof has the covering and colour of the house's roof. Beside a flat house roof it is standing seam, or the covering
  you picked while the house's roof was sloped.
- A flat roof has the deck of a flat house roof. Beside a sloped house roof it is bitumen, or the deck you picked while the
  house's roof was flat.
- Under an upper floor's wall it rises to that wall. Beside the house's roof it goes on from it, and the house's eaves end
  there. Its low side stays at least 2.1 m over the floor, so a steep one, or one over walls up to the ceiling, rises over
  the eaves to the house's slope.

The house's walls beside an open terrace stay under the roof.

<!-- picture: a house with a balcony, the popup open on Shed roof, the balcony's roof on posts in 3D -->

## Put solar panels on the roof

The home needs a roof first.

1. In **Environment**, expand **Roof** in the side panel. **Solar panels** is at its end: tap **Add solar panels**. Up to
   12 panels appear on the slope that would get the most sun with north at the top of the plan, and their settings open
   beside them.
2. Set how many there are with **Rows** (up to 8) and **In a row** (up to 16), as many as fit on the slope.
3. To move them, tap them, then drag: along the slope, to another slope or to another part of the roof. On the plan they
   can be dragged at once; in 3D a drag turns the house until the panels are tapped.

Tap **Add solar panels** again for panels on another slope. Each group is listed in the panel by its number of panels.
When no slope has a place left, the panel says **No room for more on this roof**.

- **Blue** and **All black** choose how the panels look.
- **Rotate 90°** lays the panels on their long side. On a flat roof it turns the rows to another side of the house.
- **Remove** takes the group away, and so does the Delete key.

For a precise move, tap a group of panels or water collectors in **Environment**, then press an arrow key.
With **Settings** → **Units** set to **ft**, each press moves the group 1 inch. Hold Shift for 1 foot.
For example, with room to move, pressing → twelve times puts the group in the same place as pressing Shift+→ once.
With **m**, the steps are 1 cm and 10 cm. The roof still limits where the group can fit.

The panels lie whole on their slope, 20 cm from its edges (40 cm from a flat roof's parapet), and never over each other. A
group with no room where you let it go moves to the nearest place that has it. On a small or a triangular slope the panels
that do not fit are left out. When you move a wall or change the roof, the panels stay on it; a group the new roof has no
place for is listed with **No room on this roof**.

On a slope the panels lie close to the covering. On a flat roof they stand tilted on low racks, their rows facing the bottom
of the plan at first (its top south of the equator).

### What the panels make

In 3D, look for the sun on the glass. The large number shows the power the panels make now. The smaller one shows
the energy since midnight, below the power or beside it across a thin line on a long row. Both come from Home Assistant.
The sun turns gold while the panels produce power. At zero power the sun and the numbers dim.

As you turn the house the numbers turn by quarter turns to stay upright. If the panels are on several slopes,
the reading moves to the group that is easiest to see. From a distance only the main number shows. If the panel is
too small or nearly edge-on, the reading disappears. Zoom in or turn the house to see both numbers.

If your solar panels are in Home Assistant's own Energy dashboard, there is nothing to set: **Power now** and **Energy
today** say **From the Energy dashboard**, and all its solar sources are added up. Otherwise, or to show other sensors, pick
them there. The energy sensor may count from zero each day or for its whole life; both are shown as today's.

- With no power sensor the panels show the energy alone, its sun and numbers dim, and with no energy sensor the power
  alone. With neither they show nothing.
- The Energy dashboard may not name a power sensor. Then the one on the same device as the energy meter is taken, if that
  device has just one. For several inverters, the power is shown only when it is known for each of them.
- The energy is read every five minutes, as Home Assistant records it.

The panels and their numbers are part of the roof: they are seen where the roof is, and lift off with it when you zoom in. On the
[dashboard](dashboard.md), a tap on them opens their sensor in Home Assistant, and **Now** has a chip with the power while
they make any.

## Put solar water heating on the roof

Collectors that heat water are at the end of **Roof** too, under **Solar water heating**. Tap **Add water heating**: two flat
collectors appear on the sunny slope. They are moved, dragged, added to and removed as the panels are. In their settings pick
what is on your roof:

| Kind                  | What it is                                                                           |
| --------------------- | ------------------------------------------------------------------------------------ |
| **Flat collectors**   | Dark sheets under glass, the tank somewhere in the house                             |
| **Vacuum tubes**      | Rows of glass tubes, the tank somewhere in the house                                 |
| **Flat with a tank**  | Two flat collectors with their water tank over them on the roof                      |
| **Tubes with a tank** | Vacuum tubes plugged into a water tank on the roof                                   |
| **Pool mats**         | Black mats of thin pipes that warm the water of a pool; on a flat roof they lie flat |

Another kind starts with its own usual number of collectors, so pick the kind first, then the number.

Tubes and the kinds with a tank work one way up only, so on a slope they have no **Rotate 90°**; pool mats have none on
a flat roof. On a flat roof the collectors stand on frames, steeper than panels do.

A drop marks the temperature on the collectors in 3D. Pick either sensor or both in the side panel.

- For **Water temperature**, choose a tank sensor or a water heater. Its reading is the large number.
- For **Collector temperature**, choose the sensor on the collectors. With both readings available, look for the
  smaller text, for example “Collector 71°”. Zoom in if only the water temperature shows.

With both sensors, the drop is blue when the collectors are warmer than the water and grey otherwise. With one sensor
the drop stays blue and the large number shows that sensor's reading. With neither, the collectors are plain.
On the [dashboard](dashboard.md) a tap on the collectors opens the water's sensor.

<!-- picture: a house from outside with 12 panels on the slope, the power and today's energy lit on them -->

## Remove the roof

1. In **Environment**, tap **Remove the roof** at the bottom of the panel.

The solar panels and the water heating go with it. Pick a form to put a roof on again. Every roof change can be undone. Putting a roof on and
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

- **In Environment** the 3D turns to the whole house seen from outside: every facade and the roof. The roof stays on
  when you zoom in, so you can look at the covering up close. Leaving the step puts the 3D back as it was.
- **In the other steps** the 3D shows the home open from above, without the roof.
- **Preview** opens inside in **Standard view**. **Sky island** opens on the island. A house with a roof has an
  **Outside** tab in the floor switch: beside **Inside** for a one-floor house, beside the floor names for a house of
  several floors. Outside shows the house from outside, its floors stacked as built, under its roof.
- **Zoom in** (mouse wheel, or pinch) to 1.5 times the view that fits the whole house, and the roof lifts off like a
  dollhouse lid to show the top floor's rooms. Zoom back out below 1.3 times and it comes back. With a plot around the
  house it is still the house that counts: come close to it, not to the plot.
- Opening a room from the panel leaves the outside view and flies to the room.
- **The dashboard card** does the same as Preview: the same **Outside** tab and the same lifting roof (see
  [Dashboard](dashboard.md)).

In 3D the roof has its covering's pattern in the chosen colour, a board under every edge, a gutter under each eave and
caps on the ridges and hips. Gable walls and a flat roof's parapet use the building's facade colour.

<!-- picture: Preview's Outside tab on a one-floor house, the roof on; then zoomed in with the roof lifted off -->

## Good to know

- Each building has its own roof form, slope, eaves, covering and colour. A terrace or balcony can have a separate roof. A lower part that sticks out past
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
  again**, with **Try again**, which asks for the file again at once.
- An AI build does not make the roof. Later rounds of the same build keep your roof.
- The editor does not yet draw chimneys, dormers, roof windows or ground-mounted solar panels.
- The plan file stores the main roof in `roof` and individual building settings in `buildings`
  (see [the plan format](../plan-format.md)).

## Questions

**My house has no Outside tab in Preview.** In **Standard view**, **Outside** appears once the home has a roof, a plot
or a light on an outside wall. Open **Environment** and add one of them. **Sky island** also offers **Outside** for
homes without a roof.

**I moved a wall. Do I have to redo the roof?** No. The roof is built from the walls each time and follows them.

**How do I put a roof over the balcony?** Give the house a roof first. Then, in **Environment**, press the button with a plus
and the word **Roof** on the balcony, and pick **Shed roof** or **Flat roof**.

**Can the garage have a different roof from the house?** Yes. Select a [detached garage](#detached-buildings)
and pick its roof. An attached garage shares the house’s form. You can change its ends on the plan.

**My roof's ridge runs the wrong way.** Tap **Rotate 90°** under the forms, or click the wall where the gable should be.

**How do I see the rooms upstairs from outside?** Zoom in past 1.5 times: the roof lifts off. Or tap a room, or a floor
in the floor switch, to go inside.

**My panels show no numbers.** Add your solar panels to Home Assistant's Energy dashboard, or pick their sensors under
**Solar panels**, at the end of **Roof** in **Environment**.

**Do the numbers depend on how many panels I put on the roof?** No. They are what your inverter tells Home Assistant. The
panels on the roof are there to look like yours.

**Does the AI build my roof?** No. Open **Environment** after the build and pick a roof form.

_Checked against Home Twin 0.9.4 and later changes (24 December 2026)._

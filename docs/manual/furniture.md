# Furniture

Furniture makes the 3D look like your home: sofas, beds, kitchen units, built-in wardrobes, rugs, plants and the rest of
a catalog of about 300 pieces. You place it in **Furniture**, the second step in the row at the top of the editor. The
guided setup (**Run setup**) has a **Furniture** step after **Link rooms**. It needs nothing from Home Assistant.

<!-- picture: Furniture with the catalog on the left, a sofa selected on the plan, its panel with Color and Material, dashed distances to the walls -->

## Choose bedding, decor and pictures

For a single bed, select the bed in **Furniture** and choose **Bedding**. The headboard and linen can change
independently. For the kitchen, look for **Tea tray**, **Spice jars**, **Kitchen utensils**, **Herbs**,
**Place setting** and **Bread board** under **Decor**.

Select a **Picture** for a landscape or graphic print. **Diptych** and **Triptych** split a panorama across
two or three frames that move together. **Use photo** crops an image to the frame and saves a
small copy in the plan. Anyone who can view the home or receive the plan can see the picture. **Reset** removes
the copy from that frame and shows its catalog print again. Older saved versions can still contain the picture.

## Heating and ventilation

Find **Ventilation grille**, **Extractor fan** and **Dehumidifier** under **Heating & air**. A thermostat
is in **Utilities**. To show a device working, open **Devices**, choose the same model and tap the outlined
item. See [Devices](devices.md) for heating, fans, humidifiers and heated floors.

## Show valve position or heating output

In **Furniture**, select a **Column** or **Panel** radiator and choose **Radiator valve**. On a
**Convector heater**, **Towel warmer** or **Boiler**, choose **Heating level**. Pick the Home Assistant
entity that reports the valve opening or heating output. Check the room and entity ID when several
have similar names. Choose **None** to return to the linked thermostat or heating switch.

Zoom in to see the thin red line. It follows the top edge of a radiator or convector. On a **Ladder**
towel warmer it rises along the right post. On a **Serpentine** it follows the pipe from the bottom
through each bend. On a wall-mounted or floor-standing **Boiler**, the line runs along the bottom of
the glass panel. Choose a burner modulation sensor in percent to see the reading beside the heat symbol.
A switch lights the whole line when on and leaves it dark when off. A short violet mark means the reading
is missing. Zoom out to see a simplified indicator. If the signal comes from a valve,
the water may still be cold even when the valve is open. See [Devices](devices.md) for thermostat behavior.

## Show a device's status

You can also [edit a model's links in **Devices**](devices.md#link-a-model-already-on-the-plan).
Both steps use the same settings, including the readings of an electric car.
For a camera, video doorbell or smart lock, set the status in **Furniture**. These models have no dashboard marker.

Under **Smart home**, place a model and choose its **Status entity**. For example, link a battery percentage
to **Home battery**, a charging switch to **EV charger**, or an operating signal to **Heat pump**. The indicator
fills to a percentage. A positive number or an active state lights the full strip. Off, unknown and unavailable
states leave it dark. An unlocked lock lights the strip. A thermostat or heat pump's `climate` entity counts as
active while it says it is heating, cooling, drying or running its fan (its `hvac_action`), not merely while it is set
to a mode; one that does not say what it is doing counts as active in any mode but off. The fans on the
outdoor unit and heat pump turn while active. A **Robot mower** reporting `mowing` makes a short pass in the
direction it faces on a **Lawn** with room ahead; parked by the lawn's edge or by a piece of furniture, it drives
away from it if it faces the lawn. The animation illustrates activity. Its position on the plan stays fixed and is independent
of GPS. These indicators are read-only and show on the current floor. A camera or tablet model does not stream
video or mirror a dashboard. Use the dashboard's own controls for that.

In **Preview** or on the [dashboard](dashboard.md#check-devices-on-the-model), tap a linked model's marker
to read its status. If the room marker shows a count, choose the model from the list. A status marker appears
only when the model is inside a room on the floor shown. An outdoor unit placed beyond the room walls
can still show activity on the model itself.

## Link an electric car

In **Furniture**, open **Garage & outdoor** and place a **Sedan**, **SUV** or **Pickup**. Select the car to
choose its **Color**. Changing **Type** gives the car the new body's standard dimensions and keeps its links.
When you open an older plan, the sedan and SUV use the new designs. Each car keeps its position, rotation,
dimensions and paint. A car without a body type uses the sedan. It stays parked until you link a tracker.

Open **Electric car** in the same panel.
Use **Item name** to give it a short, distinct name. With several cars the [dashboard](dashboard.md#check-an-electric-car)
uses these names, then the trackers’ names, then numbered labels. The numbers stay with the cars when the view turns
or one drives away.
For a driveway or a carport on the plot, use [the garden](roof.md#draw-the-plot) instead. Each car has its own
links. Start with just the battery if you like. Choose **None** to clear a link.

| Field | What to choose in Home Assistant |
| --- | --- |
| **Car at home** | A `device_tracker` (`home` or away, including another zone) or a `binary_sensor` that is on while the car is parked at home. |
| **Battery level** | A sensor reporting 0–100 percent. |
| **Charging status** | A binary sensor or switch that is on during charging, or a sensor reporting `charging`. |
| **Charging power** | A power sensor in W or kW. Without a status link, positive power means charging. |
| **Time to full** | A duration sensor in seconds, minutes or hours. |
| **Driving range** | A distance sensor in km, mi or m. |
| **Charging switch** | The `switch` that starts and stops charging. This is the only link that enables commands. |

A sensor without a unit is read as percent, watts, minutes or kilometres respectively. Choose the car's own
charging power. A charger enabled by a switch may still be idle. Link **Charging status** separately if the
charger draws power while idle.

In **Preview** and on the [dashboard](dashboard.md#check-an-electric-car), a car away from home disappears.
An unavailable tracker leaves it parked. You can always select the parking spot in the editor. The links are saved
as `vehicle` on the car. Removing every link leaves a parked car with no readings.

## Furnish the garden

Open **Furniture** and choose **Garden** under **All** or **Garage & outdoor**.

- Line the path with a **Lamp post** or point a **Tree spotlight** towards the canopy. **Outdoor wall light**
  starts 1.75 m above the floor. **String lights** includes both posts. Set its width to change the span.
  These four models cast warm light until linked. Choose a **Home Assistant light** (a `light.*` entity)
  to follow its power, brightness and colour. Off or unavailable leaves the bulbs dark. The post lights the path,
  the spotlight shines up and forward, the wall light shines up and down and the string lights cover the span.
  Turn the spotlight to aim it. With **Lamps light the rooms** off, only the bulbs glow.
  Several models can share one light. Switch them from the [dashboard](dashboard.md) or **Preview**.
  A sensor linked in an older plan still indicates its state and receives no commands.
- Place a **Maple tree**, **Spruce tree** or **Flowering cherry**. Changing the ceiling height leaves these
  trees at the height you chose. Stretch a **Hedge** along the boundary or add a **Raised flower bed**.
  **Color** tints the leaves of the maple and hedge, the needles of the spruce, the cherry’s bark or the
  boards of the flower bed. The cherry blossoms stay pink.
- Arrange a **Charcoal brazier**, **Outdoor sink**, **Firewood rack** and **Pizza oven** separately to fit
  the cooking area. Add a **Garden bench**, **Backless bench**, **Picnic table with benches** or
  **Garden swing** for seating.
- Choose a rectangular **Swimming pool** or a **Round frame pool**. Both show ripples on the water.

The [plot editor](roof.md#draw-the-plot) and **Garden** also share these plants and ornaments. For trees, choose
**Emerald arborvitae**, **Scots pine**, **Silver birch**, **Oak tree**, **Weeping willow**, **Apple tree**,
**Magnolia**, **Olive tree**, **Palm tree** or **Japanese red maple**. Smaller plantings include
**Boxwood ball**, **Juniper**, **Hydrangea**, **Rose bush**, **Lavender** and **Ornamental grass**.
Complete the garden with **Stone flower bed**, **Boulders**, **Garden planter** or **Garden fountain**.
Pieces placed as furniture belong to the current floor. Those placed on the plot appear in the outside view.

**Garden** also includes a pool, hot tub, path, gazebo, pergola, carport, detached garage, lights, a fire pit
and a complete fireside seating area. Look under **Pets** for the sleeping cat and **Heating & air** for the
wood stove. Place them on the plan like other furniture. They keep their position across dashboards.

## Find a piece in the catalog

The tabs at the top of the catalog are rooms: **All**, **Bedroom**, **Living room**, **Kitchen**, **Storage**,
**Office**, **Hallway**, **Bathroom**, **Kids' room**, **Climate**, **Decor** and **Garage & outdoor**.

- **All** starts with two rows of **Popular** (the bed, the nightstand, the wardrobes, the sofa, the corner sofa).
  **25 more** under them shows the rest of it (the coffee table, kitchen units, the toilet, curtains, a rug…), and
  **Show fewer** hides them again.
- Under **Categories** each group of things is a tile: **Sofas**, **Beds**, **Wardrobes**, **Kitchen units**,
  **Appliances**, **Baths & showers**, **Plants & vases**, **Heating & air** and more. A tile shows up to four of the
  group's pieces, its name and how many cards it has.
- A click on a tile opens the group: its cards alone, and above them, under the tabs, the way back (**All**, with an
  arrow), the group's name and its count. The group stays open while you place its pieces; the way back returns to the
  tiles where you left them, and another tab closes the group.
- Last: **Not in the catalog**, with the **Custom item**.
- A room's tab shows that room's groups only, each with its cards under its heading; groups of one card go under
  **Other**.
- A click on a heading (**Popular**, **Categories**, **Not in the catalog**, a group's in a room's tab) folds it, and
  the catalog remembers that in this browser.
- Each card shows the piece, its name and the size it comes in (width × depth, in cm, or in feet and inches on a plan
  in feet).

Many pieces come in several looks, each a card of its own. Sofas, corner and U-shaped sofas and armchairs come in
Modern, Scandinavian and Low styles, and also Chesterfield, Cloud, Curved, Channel-tufted and more; beds with six kinds
of headboard, as a platform bed or a canopy bed; plants as a monstera, a fiddle-leaf fig, an olive tree and others. Once
placed, the look is the piece's **Type** and can be changed there.

To search, type in **Search furniture**. It searches the whole catalog, whatever tab is open, in the language the editor
is shown in: "couch" finds the sofas, "oven" the cooktop, the tall cabinet, the stove and the microwave. Words that find
nothing together are tried one by one: "single bed" finds the beds. When nothing is found, it says **Not found — add a
custom item; the name is filled in.** and offers a **Custom item** named with what you typed. Where
[models from photos](#add-a-model-of-your-own-from-photos) are available, it says **Not found — make a model from photos
or add a custom item; the name is filled in.** and offers both.

## Add a model of your own from photos

Where [Build with AI](ai-build.md) is available, the first card of the catalog is **Add custom model from photos**. It
makes a 3D model of a thing you photograph and keeps it in your catalog. Your first model for the rooms and your first
for the garden are free: a gift in the card's corner shows that yours is still there. The next ones are paid from the
same package as the AI build. Hover the card to see how it works and what the next model costs.

<!-- picture: the Add custom model from photos window with three photos of a hanging chair, its name and size filled in, the price beside Make the model -->

1. Click **Add custom model from photos**. It comes first in **All**, in a room's tab and in an open group. The plot's
   [Garden](roof.md#draw-the-plot) has it too.
2. Add 1 to 6 photos of one thing, from a few sides. Drop them on the window or click to choose them.
3. In **What is it?** write its name. **Size, cm (optional)** (**Size, feet and inches (optional)** on a plan in
   feet) makes it the right size: without it the size is judged from
   the photos. **Anything to add? (optional)** is for the rest: how the back looks, or how its digits should look.
4. If the thing is in Home Assistant, pick its sensor or switch under **Sensor or switch (optional)**: the model will
   [show it live](#show-live-readings-on-your-model).
5. Click **Make the model**. Signed out, the button says **Sign in**. The line above it says **This one is free**, or
   about what share of your package the model takes and what is left.

The card in the catalog says **Being made…** until the model is ready. You can close the window or the page meanwhile.
If the package runs out midway, the card says **Waits for a package**: top up and it goes on.

### What is free and what is paid

- **Free:** one model for the rooms (made from **Furniture**) and one for the garden (made from the plot) per account. No
  card is needed. A try that comes to nothing does not count; only after three tries with photos that show no clear thing
  is the free one used.
- **From a package:** every next model, and every change with **Redraw**, the free models' too. With no package the window
  says that the free one is used, about what share of a package a model takes, and offers to buy one. See
  [Packages](ai-build.md#packages).
- When the day's free models are all taken, the window says so: come back the next day, or buy a package.

### Show live readings on your model

A model of your own can show what Home Assistant tells of the thing: a dehumidifier its humidity, a washing machine its
power, a fan that it is on.

- Pick the entity under **Sensor or switch (optional)** when you ask for the model. Search by name or room; each one shows
  what it reads now. The line under it says what the model will show.
- A sensor with a number gets digits, a bar, or both. A switch gets a light, or its moving part turns while it is
  on. A device that gives both, such as a dehumidifier or an air conditioner, gets both.
- The display is drawn larger than the real one, so that you can read it in the 3D of a whole room. A thing too small for
  such digits, a sensor of a few centimetres, gets a bar as well.
- Say how it should look in **Anything to add? (optional)**, for example "green digits on the front" or "keep the display
  at its real size".
- The piece you place shows the reading at once, in the editor and on the dashboard. The digits of a switched device are
  dark while it is off. "– –" means that Home Assistant does not answer.
- From too far to make the digits out they are not drawn, and a moving part stands still. This
  keeps the 3D light on a wall tablet. The light's glow is seen from across the home.
- To read it from afar on the dashboard, point at the piece or tap it: the reading shows
  [large over it](dashboard.md#open-a-room).
- To show another entity on a placed piece, select it and change **Sensor or switch (optional)** in its panel. Only what
  the model has a place for is listed. On the plot it is in the thing's panel too.
- To link a model you already have, click the pen on its card and pick the entity there. If the window says **This model
  has no place to show it yet. Press Redraw to add one.**, click **Redraw**: it takes a share of a package.

The model only shows; it does not switch the device. Text, dates and buttons cannot be shown. The entity you pick stays in
your browser and your plan: we are told only what kind of reading it is, such as "humidity, %", never its name or value.

### Use and change your models

Your models stand under **Your models** at the top of **All**, and the search finds them. Place one as any other piece.
Move, turn and resize it, and set how high it is **Above floor**. Its colours are its own: it has no **Color**,
**Material** or **Type**.

To see a model in 3D, click the pen on its card. There you can:

- **Rename it:** change **Name**.
- **Change it:** under **Not quite right?** write what to change, for example "the ropes are black, the seat is lower",
  and click **Redraw**. Your instructions take priority over the photos. A later request can change an earlier one.
  A redraw takes a share of a package, even for a model made free. If the service cannot verify the change,
  the editor tells you and keeps your saved model as it was. The editor clears the text after you send it.
  To try again, describe the change again under **Not quite right?** and click **Redraw**.
  Photos are kept for 30 days after you last worked on the model. After that it cannot be redrawn.
- **Restore previous version** switches between the last two saved drawings, even after the photos expire.
  The button appears once the service has saved a previous drawing. Restoring one uses no AI and takes nothing
  from your package. If the model has changed in another window, the editor refreshes it and asks you to
  check it before trying again.
- **Delete it:** click **Delete**, then **Delete for good**.

What already stands in a plan stays as it is when you change or delete the model. To have the new look there, place the
model again.

A card that says **Not made** tells why when you click it. If the thing could not be made out in the photos, click
**Choose other photos** and take clearer ones: the thing whole, in good light, one thing in the picture.

The models belong to your account: they are in the catalog of every home you sign in to.

## Move or copy a piece the AI build made

When the [AI build](ai-build.md) made pieces of its own for your home, **All** starts with **Your furniture**: a card for
each such piece on the floor you see, with its picture and its room. Search finds them too.

- A click on a card selects that piece on the plan. Drag the card onto the plan or into the 3D view to move the piece
  there.
- To have one more, select the piece and click **Place a copy**, then click where it goes.

## Place a piece

1. Open **Furniture**.
2. Find the piece in the catalog.
3. Drag its card onto the plan, or into the 3D view, and let go. The piece shows in both as it goes. Or click the card,
   then click the place. With a finger, drag the card sideways, or hold it a moment and then drag it any way; up or down
   scrolls the catalog. On a phone the catalog leaves the plan while a card is in your hand.

The new piece is selected and its panel opens over it. Escape puts back a card you clicked or are dragging; for a clicked
card there is also **Cancel** in the bottom bar. With the keyboard, focus a card and press Enter or Space: the piece goes
to the middle of the plan in view.

The 3D shows the room you are furnishing: it comes close to the room of the piece you place or select, and moves to
another room when you work on a piece there. Turned by hand, it stays as you left it until then. The house button shows
the whole home, and leaving **Furniture** brings back the view there was before.

Where you drop it:

- Near a wall (its back within about 50 cm), a piece turns its back to the wall and stands against it. Chairs, stools,
  tables, the kitchen island, poufs, rugs and garden furniture do so only when dropped almost touching the wall.
- Along the wall it snaps to a corner, the middle of the wall, the middle of a window, or the edge of a piece beside it.
  A line on the plan shows what it snapped to.
- Curtains dropped at a window centre on it and take its width plus 40 cm; a roller blind, plus 10 cm.
- Hold Shift for no snapping. Away from walls the piece goes on a 5 cm grid.

## Move, turn and mirror

- **Move:** drag the piece. It snaps as when you place it; hold Shift for no snapping.
- **Move in 3D:** make the 3D view the large one (Tab) or put it beside the plan, and drag the piece there. A click
  selects it. To turn the view, drag the floor, a wall or an empty spot. A finger turns the view everywhere: hold it on
  the piece for a moment, then drag. In the small 3D window pieces do not move.
- **Nudge:** with it selected, an arrow key moves it 1 cm, Shift+arrow 10 cm (1 inch and 1 foot on a plan in feet).
- **Exact distance:** the selected piece shows dashed lines from its sides to the walls, in cm or in feet and inches. Click a number, type the
  distance (**Distance to wall, cm**) and press Enter. The piece never goes past the opposite wall.
- **Turn:** press R (90°) or Shift+R (15°), or click **Rotate 90°** in the panel. After you turn a piece by hand,
  dragging it keeps its turn and slides it along the walls, until the editor is opened again.
- **Mirror:** corner pieces (a corner sofa, a chaise longue, a corner desk, the kitchen's corner cabinet, a shower, a
  staircase) have **Mirror: left or right** in the panel.

## Resize a piece

- **Drag:** select it. Drag the white dot at its end for the width, the one in the middle of its front for the depth (a
  corner sofa has them at the ends of its arms). The opposite side stays put. Steps of 5 cm; hold Shift for none.
- **Type:** click **⋯** (**Exact size**) and type **W**, **D** and **H** in centimetres, or in feet and inches on a
  plan in feet ([Metres or feet](start.md#metres-or-feet)).

The selected piece shows its width × depth under it. Each piece has its own limits, and a size past one stops there: a
sofa is 130–400 cm wide and 80–150 cm deep, a bed 80–220 cm wide and 190–230 cm long, a rug 50–500 cm each way, a
built-in wardrobe 160–270 cm high. With a ceiling height of your own (see
[Walls and rooms](walls-and-rooms.md#wall-thickness)), pieces made to go floor to ceiling (wardrobes, tall units,
shelves, curtains) can reach that ceiling, and nothing goes above it.

## Set the height off the floor

Pieces that can hang on a wall or stand on other furniture have **Above floor** under **⋯** (**Exact size**): the height
of their bottom edge, in cm. They come at their usual height: wall cabinets at 145 cm, a picture at 120 cm, a TV at 80
cm, a microwave, coffee machine or kettle at 90 cm (on a kitchen counter), a monitor, a printer or tabletop decor at 75
cm (on a desk or table), an air conditioner at 215 cm. A piece does not rise onto what you put it on: set **Above
floor** to the top of the piece under it. The highest it goes is the ceiling less its own height. On the plan, a piece
off the floor is drawn dashed and paler.

## Choose colour, material and look

Select a piece. Its panel has a line for each choice it has:

- **Color:** the piece's swatches (most wooden pieces: oak, walnut, white, graphite; sofas: linen, sand, grey and more),
  and **Custom color** for any colour. A custom colour very close to a swatch becomes that swatch.
  For kitchen fronts, **Olive** and **Terracotta** follow **Navy**. Choosing a colour leaves the worktop and the
  neighbouring units unchanged. Kitchen material swatches fill each row before wrapping. **Auto** sits next
  to the label for the fronts or the worktop, above the swatches on narrow screens. If the kitchen panel is
  too tall to fit, use the mouse wheel over it to scroll through the choices. Move the pointer back over
  the plan to zoom.
- **Material:** what the colour is drawn in; **Auto** picks it from the kind of piece and its colour. Pieces in fabric
  colours (sofas, armchairs, beds, curtains, rugs) offer fabrics (linen, bouclé, velvet, knit, teddy…) and leathers;
  others offer woods (oak, walnut, teak, rattan…), brushed metal, leathers and stones (marbles, granites, travertine,
  terrazzo, concrete). A wood or a stone sets its own colour; a colour picked after it tints it.
- A second colour: a bed's **Bedding**, a chair's or bar stool's **Upholstery**, garden seats' **Cushions**, a rug's
  **Border** (with a pattern, **Second color**). Its first swatch, split in two, leaves it to the piece: a rug's border
  a shade darker than the rug, the others their usual fabric.
- **Pattern** (rugs): **Plain**, **Squares**, **Stripes**, **Mottled**, **Oriental**, **Lattice**, **Chevron**,
  **Dots**, **Rings** or **Plaid**, in the rug's two colours.
- **Type:** the looks of the piece's cards, or how it is (a sofa bed **Folded** or **Extended**, curtains **Open** or
  **Closed**, a dresser's fronts). A type with a size of its own changes the size; the back stays where it was.
- **Style:** a sofa bed's style (**Modern**, **Scandinavian**, **Low**, **Chesterfield**); for a plant, **Pot**
  (**Ceramic**, **Fluted**, **Basket**, **On a stand**, **Urn**, **Concrete**).
- **Fronts:** **Plain**, **Fluted**, **Panelled** or **Handleless**; a built-in wardrobe also **Mirrored**. One style
  goes to all the kitchen units, all the built-in wardrobes, or all the sink cabinets and tall bathroom cabinets in the
  room, and to a unit added there later.
- **Worktop** and **Worktop material** (kitchen units with a worktop): grey stone, white quartz, oak, walnut, black
  stone or any colour, and a stone or wood. One worktop goes to every unit with a worktop in the room.

## Kitchens and built-in wardrobes

**Base cabinets**, **Wall cabinets** and the **Built-in wardrobe** run along the walls and round corners.

1. Drag or click the card onto the plan within 1.2 m of a wall.
2. The run fills the free stretch of that wall: up to a corner, a door, a window at its height, or a piece standing at
   the wall such as a fridge or a tall cabinet. Dropped on a door or window, it takes the longer free stretch beside it.
   Where less than 60 cm is free, it comes 240 cm long.

Select it to change it. It has a dot at each end and one in the middle of its front:

- Drag an end: the run follows the walls round corners and snaps to corners and to the edges of doors and windows
  (Shift: no snapping). It is at least 40 cm long. **W** under **⋯** is its length along the walls.
- Drag the front dot for its depth. Drag the run itself to slide it along the walls, or into another room.

A run does not turn and the arrow keys do not move it. It keeps its room and where its two ends are; its shape comes
from the walls, so it follows them when you move a wall in **Plan**. The sink, cooktop, dishwasher and tall cabinet
units are 60 cm wide, with the plinth and worktop of **Base cabinets**: side by side they read as one kitchen.

## Add something not in the catalog

For a thing that should look like yours, make a [model from photos](#add-a-model-of-your-own-from-photos). For a plain box
or cylinder of its size:

1. Place the **Custom item** from **Not in the catalog**, or the one a search offers.
2. Type its name in the field at the start of its panel (**Name it**) and press Enter. The name shows on the plan.
3. Pick **Box** or **Cylinder** under **Type**, then its size, colour and **Above floor**.

## Pieces on one another

A click selects the piece on top, such as a fridge over the rug under it. Click it again without moving it for the one
under it. Or right-click, or hold a finger still for half a second: a menu lists every piece there (a mouse over such a
spot shows **Also here: … · right-click**). Pieces one above another (wall cabinets over base cabinets, a TV over its
bench) show their names at the start of the panel: tap one to edit it.

## Remove a piece

1. Select it.
2. Click the bin (**Remove**), or press Delete or Backspace.

The list **Placed** at the foot of the catalog (folded at first) has every piece, its size and a ✕ (**Delete**); a piece
with a warning is red there. Click a row to select its piece. To bring a piece back, press ⌘Z / Ctrl+Z.

## Warnings: blocks a door, overlaps

In **Furniture**, a piece drawn red has one of these:

- **goes into a wall:** part of it is outside its room. A garden piece that stands wholly beside the house, on the
  ground, is not one of these.
- **blocks a door:** it stands where a door's leaf swings (as deep as the door is wide, up to 1 m, plus 5 cm), or within
  30 cm of the doorway on the other side. An opening with no door and a garage door keep 30 cm clear on each side. A
  piece hung above the top of the door does not block it.
- **overlaps “…”:** it stands in another piece at the same height. Under a staircase it may stand where the steps are
  higher than it.

Rugs, curtains, blinds and a parasol overlap nothing. Pieces one above the other do not overlap. A chair, a stool or an
office chair may stand partly under a table or desk, as a real one does, and a **Shower set** may stand in a shower or
over a bath.

The bar at the bottom of the plan names the first, for example “Sofa” blocks a door · 2 more: click it to select the
piece or list them all. The selected piece's panel says what is wrong, and a door it blocks has its swing area drawn
red. The warnings stop nothing: the plan is saved and drawn as it is.

## In the setup

In the guided setup, **Furniture** comes after **Link rooms** and before **Lights**. Its card says **Place furniture
from the catalog.** Place what you like, then click **Done** (with nothing placed, **For later**).

## In 3D and on the dashboard

Every piece shows in the editor's 3D view, in **Preview** and on the dashboard (the Home Twin panel and the card), in
its size, colour, type and pattern. On the plan, pieces are bright in **Furniture** and paler in other steps.

- Materials (wood grain, a fabric's weave, marble) show when the 3D picture is **Realistic**, or with **Real materials
  and shade** on. **Light** and **Economy** draw flat colours. See [The 3D view](3d-view.md).
- A piece whose top is higher than 150 cm hides while its back is to the camera, as the wall behind it does, so a
  wardrobe does not block the room. A built-in wardrobe or wall cabinets hide wall by wall. A staircase and a car do
  not.
- A piece linked to a device has a gear in its panel: it sets [what the 3D shows when the device is
  pressed](dashboard.md#choose-what-the-3d-shows-on-a-press).

## With Home Assistant

Furniture is not linked to any entity by itself. Through other steps:

- A switch or smart plug can be put on the piece it powers (a towel rail, a TV, a kettle): the 3D shows it on or off.
  See [Switches and smart plugs](switches.md).
- **Devices** can link curtains and blinds you placed here to a Home Assistant `cover`, and link a climate appliance
  to its thermostat, humidity control or fan. See [Devices](devices.md).

## Good to know

- Each floor of a home has its own furniture. A staircase is placed from the **Stairs** group; see
  [Floors and stairs](floors-and-stairs.md).
- An [AI build](ai-build.md) places furniture from your video. Where nothing in the catalog matched, it makes a named
  piece of its own from parts: you can rename, move, turn, resize or remove it, but it has no colours, materials or
  types (each part has its own). A rug it
  made may have a pattern of its own, **Custom** under **Pattern**; another drops it (⌘Z / Ctrl+Z brings it back).
- **Unknown model “…”: drawn as a box** usually means the plan was made in a newer version of Home Twin: update Home
  Twin. You can still move, turn and remove that piece.
- If you change the ceiling height, pieces that reach the ceiling follow it, and anything above it comes under it.
- In the plan file, furniture is the `furniture` list: each piece has its `model`, `x`, `y`, `w`, `d`, `h`, `rot`, and
  as set `z`, `color`, `color2`, `tex`, `v`, `style`, `fronts`, `top`, `topTex`, `pat`, `patSpec`, `mx`, `name`; a
  built-in run also its `room` and ends `a`, `b`. See the [plan format](../plan-format.md).

## Questions

**Why is my wardrobe red?** It goes into a wall, blocks a door or overlaps another piece. Select it: its panel says
which, and a door it blocks shows red. It is only a warning.

**How do I hang the TV higher?** Select it, click **⋯** and type the height of its bottom edge in **Above floor**.

**My kitchen cabinets do not appear.** Base and wall cabinets need a wall: drop them within 1.2 m of one.

**Can I copy a piece?** Only one the AI build made: see [above](#move-or-copy-a-piece-the-ai-build-made). For any other,
place another from the catalog and set it the same way.

**The search finds nothing.** It reads the names in the editor's language. Try another word, make a
[model from photos](#add-a-model-of-your-own-from-photos), or place the **Custom item** it offers, already named.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

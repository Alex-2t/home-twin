# Rooms and areas

Each room of your plan can be linked to a Home Assistant area. The link tells Home Twin which lights, devices and
sensors belong in that room, and the room takes the area's name. You link rooms in **Link rooms**, the fourth step of
the guided setup, right after **Windows & doors**, or at any time from a room's panel in **Plan**. One room can also
hold two areas, such as a kitchen-living room with no wall between the kitchen and the living room.

<!-- picture: the Link rooms step, one room highlighted, its panel "Which room is this in Home Assistant?" with area chips -->

## What the link does

- **Lights** lists Home Assistant's lights by area, and a light goes into the room of its area.
- **Devices** places air conditioners, curtains and blinds, and door and window sensors in the room of their area.
- A room's temperature, humidity and CO₂ come from its area: first the sensors set in the area's own settings in Home
  Assistant, else a `sensor` of device class `temperature`, `humidity` or `carbon_dioxide` in that area.
- On the dashboard, a room's page shows its area's climate devices, curtains and blinds, door and window sensors and
  switches. A `binary_sensor` of class `motion`, `occupancy` or `presence` in its area shows when someone is in it.
- The room's name is its area's name, here and on the dashboard.

## Link rooms in the setup

**Run setup**, in the menu behind the house button at the top left, comes to this step after **Windows & doors**. To
come back to it later, click step 4 in the row of steps on the setup's card. The card says **Choose a room from Home
Assistant so we can find its lights and sensors.**

1. As the step begins, each room named just like an area that no room has yet (letter case aside) is linked to it.
2. The step highlights the first room not linked, going top to bottom, then left to right, and asks **Which room is this
   in Home Assistant?** with the room's name and size.
3. Click or tap the area's chip. The step goes on to the next room.
4. A room that is not in Home Assistant yet: click **This room later**. The step does not ask about it again.
5. To answer for another room, click or tap it on the plan.
6. When every room is answered, click **Done**. With rooms left for later the button is **Continue**; with rooms still
   waiting, **Finish later**.

The card counts as you go, for example **Linked 4 of 6.**, or **Linked 4 of 6 · skipped 1.** On a home of one floor it
also names the areas no room has yet: **Not on the plan: Garage, Attic.**

- The chips are Home Assistant's areas in the order of their names. The step does not ask about shafts and columns, or
  about rooms under 1 m²; click one to link it all the same.
- An area missing from the list: add it in Home Assistant. **Open HA** opens Home Assistant's areas page (outside Home
  Assistant, through My Home Assistant). The new area's chip appears in the list.
- The room's panel in the step also has the room's floor finish, under **Floor and room divisions**.

## Swap or move an area

One area is on one room at a time. A chip whose area another room has is marked, and its tooltip says what a click does:

- **Used by “Kitchen”. Click to move it here.** The area moves to this room, and the other room has none. A note says
  **“Kitchen” moved here: the other room has no area now.**, with **Undo**.
- **Used by “Kitchen”. Click to swap the two.** (this room has an area already): the two rooms swap their areas.
- **Already used by “Hall”. Click to join the two into one room.** On a room whose name names no kind of room (such as
  "Room 3") right beside the room with that area: the wall between them goes and they become one room, with that area.

When areas move between rooms by hand, a device placed on an air conditioner or curtains in those rooms that belongs to
the other area moves to its own area's room, when that room has one for it.

## Link, change or unlink a room later

1. Open **Plan** and, with **Select**, click or tap the room. Its panel opens.
2. Click the house button: **Link to Home Assistant** on a room with no area, **Home Assistant area** on a linked one.
3. Click an area's chip, or **Unlink**.

A room unlinked keeps the area's name as its own; you can then rename it. A shaft or column has no house button.

## A linked room's name

- A linked room's name is its area's. Its panel shows the name as text, not a field (tooltip: **Name from Home
  Assistant**).
- To rename a linked room, rename its area in Home Assistant. The room follows.
- An area deleted in Home Assistant leaves its room unlinked, with its name.
- When a room's area changes, the lamps placed automatically for the old area and not touched since go back to the list
  in **Lights**.

## Two areas in one room

For a kitchen-living room, or a hall with a nook, where Home Assistant has two areas and the plan has no wall between
them. You divide the room in the **Link rooms** step; when that step is done already, open **Run setup** and click step
4 on the card's row of steps.

1. In the step, the highlighted room has a circle in the middle of each side longer than 60 cm.
2. Drag the circle on the side of the second part into the room. A dashed border runs parallel to that side, in 5 cm
   steps (hold Shift for none).
3. Let go. The strip between that side and the border is the room's second part.
4. The step asks about the rest of the room, **Which part of the room is this?** Click its area.
5. Click or tap the second part and click its area.

The room's panel in the step says it too: **Two areas here? Drag the circle on a side.** under **Floor and room
divisions**.

- Each part is at least 30 cm wide. A circle dragged less than 30 cm into the room makes no division.
- To move the border, drag the circle in its middle (in the step, or with the room selected). Dragged back to under 30
  cm from its side, the division goes.
- **Remove split** in the room's panel (tooltip: **One area for the whole room again**) makes it one area again.
- The plan draws the border dashed. Each part has its own name: its area's, or **Part of room** while it has none.
- The room's panel (the house button) then has two rows of chips: the first part's, and **Second part**.
- In the step, a click on one part asks about that part.
- When the second part belongs to the room beside it (the plan drew a hall's nook into the bathroom), its chip for that
  room's area reads **Already used by “Hall”. Click to join the two into one room.** A wall goes up where the border
  was, the part joins the hall, and a door goes through the new wall.
- A wall or corner moved so that the border no longer crosses the room takes the division away, with its part's link.

The border is not a wall: the 3D shows one room. On the dashboard it is one room with the lights, devices and readings
of both areas. A light of the second part's area goes into that part.

<!-- picture: a kitchen-living room divided, the dashed border with its circle, labels Kitchen and Living room -->

## An area with no room

- On a home of one floor, the **Link rooms** card lists it: **Not on the plan: …**
- In **Lights**, a light of an area no room has asks **In Home Assistant: “Garage”, not on the plan yet. Which room is
  it?** with rooms as chips: a click links that room to the area. **Only this light is elsewhere** lets you put just
  that light in a room. See [Lights](lights.md).
- In **Devices** and **Sensors**, such an area says it is not on the plan: place its devices and sensors by hand. See
  [Devices](devices.md) and [Sensors](sensors.md).
- The dashboard has no page for it.

## A room with no area

- It keeps the name you give it: see [Rename a room](walls-and-rooms.md#rename-a-room).
- In **Lights**, it is offered for lights after the linked rooms, with its size (tooltip: **Room has no HA area — saved
  here only**).
- On the dashboard it is listed only when it has lights, readings or devices.

## On a home of several floors

Each floor has its own **Link rooms** step. An area linked to a room on another floor is not offered. A floor linked to
a Home Assistant floor offers only that floor's areas and the areas on no floor. See
[Floors and stairs](floors-and-stairs.md#with-home-assistant).

## With Home Assistant

Linking a room changes nothing in Home Assistant: Home Twin reads the areas, their names and their floors. A room keeps
the area's `area_id`. A light, device or sensor is in an area when Home Assistant puts the entity there, or its device.
When an area is renamed or deleted in Home Assistant, the editor renames or unlinks its room as it opens the plan, or at
once while it is open.

In the plan file, a room's area is `area` and a room left for later has `noArea`. A room of two areas has `zone`: the
border's ends `a` and `b`, `left` (which side of the border the second part is on), the second part's `area`, and its
own `noArea`. See the [plan format](../plan-format.md).

## Without Home Assistant

In the browser editor at [twin.sync.md](https://twin.sync.md) there is no Home Assistant.

- The examples come with made-up areas, already linked.
- A home you draw there gets, in **Link rooms**, the made-up areas of the example opened last (or of one of the
  examples), to try the step.
- Opened later in Home Assistant, links to areas that Home Assistant does not have are dropped, and the rooms keep their
  names. As **Link rooms** begins, a room named just like an area is linked to it.

The [AI build](ai-build.md) links the rooms to your areas as it thinks fits and asks you to check them (**Rooms and
areas**). In Home Assistant, when every room has an area after the build, **Link rooms** counts as done. Outside Home
Assistant its room check offers room names, such as Bedroom or Kitchen, in place of areas.

## Good to know

- Splitting a room with a wall: the larger part keeps the area. Removing the wall between two rooms: the larger room
  keeps its area. See [Walls and rooms](walls-and-rooms.md#remove-a-wall-between-two-rooms).
- **This room later** is undone by linking the room: click it in the step, or use its house button.
- A room left for later is not linked by its name when the step begins again.
- A light or a sensor that has no area in Home Assistant, put in a linked room in **Lights** or **Sensors**, gets that
  room's area in Home Assistant too; its panel says so. See [Lights](lights.md) and [Sensors](sensors.md).

## Questions

**How do I link a room to a Home Assistant area?** Select the room in **Plan**, click the house button and click the
area's chip. Or go through the **Link rooms** step of **Run setup**.

**My area is not in the list.** Add it in Home Assistant (**Open HA**); it appears in the list. On a home of several
floors, check the floor's **Home Assistant floor**: a linked floor offers only its own areas and those on no floor.

**Two rooms have each other's areas. How do I swap them?** Open one room's chips and click the other room's area: "Click
to swap the two."

**How do I keep my kitchen-living room one room with two areas?** In **Link rooms**, drag the circle on the kitchen's
side into the room, then pick an area for each part.

**How do I rename a linked room?** Rename its area in Home Assistant. The room follows.

**Why is a room missing from my dashboard?** A room with no area is listed only when it has lights, readings or devices.
Link it to its area.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

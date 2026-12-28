# The 3D view

Home Twin builds your home in 3D while you draw it. In the editor the 3D is a small window at the bottom right of the
plan; you can swap the two so that the 3D fills the screen. **Preview**, near the right end of the top bar, shows the 3D
the way the Home Assistant dashboard does. This page tells how to move around in 3D, how to set the view your home opens
with, how to choose the picture quality, and how day and night work.

As you zoom out, detailed objects such as plants, sofas and cars use simpler geometry. Zoom in for full detail.
This changes only the rendering and keeps every item's saved size and position.

<!-- picture: the editor with the plan large and the 3D in its small window at the bottom right, the window's buttons showing -->

## Swap the plan and the 3D

The small 3D window appears with the first room you draw. Its buttons are at its top right:

- **Swap** (⇆): the 3D becomes the main view and the plan goes into the small window.
- **Side by side, half screen**: the plan and the 3D share the screen. Drag the line between them to change the share
  (the 3D takes 20 % to 75 % of the width), or double-click the line to split evenly. This needs a window at least 1100
  pixels wide; in a narrower one the 3D stays a small window. Side by side, the button reads **Small window in the
  corner** and takes you back.
- **Hide**: hides the small window. A button with "3D" on it appears at the bottom right; it brings the window back.

To make the small window larger or smaller, drag its top left corner (**Drag to resize**).

With the 3D as the main view, the plan is the small window. Click or tap it to swap back. The plan in the small window
is shown whole; when it is the main view again, it has the zoom and place you left it at.

Tab also swaps the two, as long as the plan was the last thing you clicked. With **Wall** on in **Plan**, Tab turns the
split line instead.

## Move around in 3D

| To                    | Mouse                         | Trackpad                       | Touch                 |
| --------------------- | ----------------------------- | ------------------------------ | --------------------- |
| Turn and tilt         | drag (left or middle button)  | swipe with two fingers         | drag with one finger  |
| Move the view         | right-drag, or Shift+drag     | Shift + swipe with two fingers | drag with two fingers |
| Zoom in and out       | mouse wheel                   | pinch                          | pinch                 |
| Back to the home view | the house button, or Home key | the house button, or Home key  | the house button      |

- A trackpad swipe left or right turns the home round; up or down tilts it.
- As the home turns, the outer walls between you and the rooms slide into the floor, and so does tall furniture with its
  back to you. They come back when you look from another side.
- Zooming goes towards the pointer. From a room you can zoom out until the whole home is seen.
- The view can tilt from straight above down to nearly level, never below the floor.
- After you let go, the view glides a little before it stops.
- The house button (**Home view — as on the card**) is among the small window's buttons and, with the 3D as the main
  view, in the bottom bar. It flies back to the home view (below). Home or Shift+1 does the same while the 3D is the
  main view.
- The arrow keys never move the 3D. They move the selected thing; with the 3D as the main view they move it the way the
  screen points: → to the right as you see it, ↑ away from you. See [Keyboard shortcuts](keyboard.md).

In the editor, you select and change things on the plan, and dragging in the 3D moves the view. Some things are chosen
and moved in the 3D too: a piece in **Furniture** with the 3D large or beside the plan
([Move in 3D](furniture.md#move-turn-and-mirror)) and the solar panels on the roof, once tapped. In **Environment**,
once the house has a roof, a click on a terrace or a balcony, or on the button with a plus on an open one, opens the
choice of its roof (see [Roofs over terraces and balconies](roof.md#roofs-over-terraces-and-balconies)). Selecting a
door in **Plan** brings the 3D close to it; when you let it go, the 3D goes back: see
[Choose how a door looks](doors-and-windows.md#choose-how-a-door-looks). The 3D comes close to a reading selected in
**Sensors** the same way ([Find a reading in 3D](sensors.md#find-a-reading-in-3d)), and in **Furniture** to the room you
are furnishing ([Place a piece](furniture.md#place-a-piece)). In **Preview** and on the dashboard a tap on a room opens
it, in an open room a tap on a lamp switches it, and the little man (**Step inside**) takes you into the home at eye
level: see [The dashboard and the card](dashboard.md#see-a-room-from-inside).

## Set the home view

The home view is how the 3D first shows your home: when **Preview** opens, on the dashboard card, and when you press the
house button. Until you save one, it is the whole home seen at a slant from above. **Save view** is in the **Sensors**
step, because the readings go on the walls you see from that view. The same view can be set from the dashboard's panel:
[**Whole home** in the window of the **Rooms** card's gear](dashboard.md#choose-what-the-3d-shows-on-a-press), which also takes
it away with **Reset**.

Turning, panning or zooming in **Preview** leaves the saved view unchanged. Each floor remembers its own view.
To set it in the editor, follow these steps.

1. Open **Sensors**.
2. Turn, move and zoom the 3D until the home looks the way you want it on the dashboard.
3. Click **Save view**: among the small window's buttons, or in the bottom bar when the 3D is the main view.

A note says **Home view saved — your home opens like this, and the card shows it.** The button then reads **View saved**
and stays greyed until you turn the model again (**Rotate the model to save a new view**). While there is a view to
save, the button pulses.

In the guided setup (**Run setup**) the **Sensors** step begins with the view: turn the model and click **Save view**,
or **For later** to go straight to the readings. Outside the setup, **Sensors** asks once per plan, while some reading
stands automatically and no home view is saved: **Save view** or **Later**.

A home of several floors shown whole, and a house seen from outside, are fitted whole by the house button instead of
taken to the home view. On **Sky island** a floor you enter opens at its home view.

## Choose the picture quality

The 3D picture can be rich or light. A slow tablet draws faster with a lighter one.

1. In the editor, make the 3D the main view (**Swap**). In **Preview** or on the dashboard card, skip this step.
2. Click the picture button: in the editor's bottom bar it carries the name of the picture drawn now, such as
   **Realistic**; in **Preview** and on the card it is the sliders button under the sun or moon. Its tooltip is **3D
   picture: quality and speed**.
3. Pick **Auto**, **Realistic**, **Light** or **Economy**.

| Detail (under **More**)      | **Realistic** | **Light** | **Economy** |
| ---------------------------- | ------------- | --------- | ----------- |
| **Real materials and shade** | on            | off       | off         |
| **Lamps light the rooms**    | on            | on        | off         |
| **Smooth edges**             | on            | on        | off         |
| **Sharp picture**            | on            | on        | off         |

- **Real materials and shade:** photo-scanned surfaces, a soft shade in corners and the sun through the windows;
  [inside a room](dashboard.md#see-a-room-from-inside) also the lamps' shadows, light that comes back from the walls,
  mirrors and the view from the windows. Off: flat colours.
- **Lamps light the rooms:** off, lamps only glow. Lamps lighting rooms are the heaviest part for a weak device.
- **Smooth edges:** smoothed edges. A change shows after a reload: the popover says **Smooth edges change after a
  reload** and has **Reload**.
- **Sharp picture:** the screen's own sharpness, up to a limit. Off: one pixel per screen point, softer on a phone or
  tablet and faster.

Changing a detail by hand makes the choice **Custom**.

**Auto**, the default, starts at Realistic and makes the picture lighter by itself on a slow device:

- While you turn the view, when half the frames or more come slower than 20 a second (judged over 90 frames or 4
  seconds), it steps down one level: Realistic, then Light, then Economy. A note says **The 3D was slow here: the
  picture is now lighter.**
- A browser that draws without a graphics card starts at Economy: **No graphics card in this browser: the 3D picture is
  simplified.** The popover adds **No graphics card in this browser: turn on hardware acceleration in its settings.**
- When the graphics card gives up the 3D, Auto goes to Economy: **The 3D stopped: reload the page, the picture will be
  lighter.**
- Each note has **Undo**: the level from before becomes your own choice, and Auto leaves it alone. On the dashboard card
  the note shows for 12 seconds.
- Under **Auto** the popover shows where it has stepped down to, for example **Now: Light**.

Auto remembers its step on this device and does not step back up by itself: pick **Realistic** to try the full picture
again. A level you pick by hand is never changed by Auto.

## Day and night

**Plan**, **Furniture** and the standard view in **Environment** show the home by day. **Lights**, **Devices** and
**Sensors** show it at night so you can see the lamps. In **Environment**, choose **Sky island**. Home Assistant
supplies your home's location and time zone automatically. If coordinates are unavailable, the island uses sunrise and
sunset times. The standalone editor uses the device clock and the example's schedule. North is at the top of the plan
unless the project already has a saved orientation.

Expand **Time and weather** (**Time of day** if weather effects are off) and drag the slider from midnight to
midnight to keep a particular time on this dashboard. The sun, shadows, birds and night sky change as you drag.
The selected time follows the home's time zone and the sun's position on the current date. Choose **Day** or
**Night** for constant lighting in every season. At night, a herd of creatures automatically appears behind the island.
Choose **Auto** to follow the clock again. You can set [weather](dashboard.md) independently.

In **Preview** and on the dashboard card, the sun or moon button (**Day / night**) is available in **Standard view**
and on islands with automatic time. On an island the shortcut lasts until you leave the view. It has no effect
on the other dashboards. When you set a fixed time in **Environment**, the shortcut disappears. Each click
goes to the next mode:

1. **Auto**, the default: night after sunset, day after sunrise. The button has a small A in its corner.
2. **Day**: always day, at any hour.
3. **Night**: always night, at any hour.

In **Standard view** the panel beside the home turns dark for the night too.

The icon shows what is drawn now: a sun or a moon. With a mouse, resting on the button shows what the mode does and what
a click turns on; **Don't show again** stops that tip.

## Preview

**Preview** shows the 3D large with the home's panel beside it (below it on a narrow screen held upright), as the Home
Twin dashboard does. It opens at the home view. Its corner buttons are **Whole home** (back to the whole home and the
home view), the sun or moon, and the picture button. In Preview the editor's keys do nothing; Esc goes one step back,
for example from a room to the whole home. Click a step in the top bar to go back to editing. What the panel shows is in
[The dashboard and the card](dashboard.md).

A house with a roof has an **Outside** tab in Preview, and **Environment** shows the house from outside. See
[the roof in 3D](roof.md#in-3d-and-on-the-dashboard). A home of several floors can be shown whole: see
[Floors and stairs](floors-and-stairs.md).

## On wall tablets and phones

- The picture setting is kept in each browser: a wall tablet and your computer each have their own. Set the tablet to
  **Economy** or **Light**, or leave **Auto** to find its level.
- The day and night mode is kept in each browser too. The editor's Preview and the Home Twin cards in one browser share
  it, so a choice made in Preview holds on that browser's dashboard.
- On a slow device the picture may look softer while you turn it and sharpens as soon as it stops.
- A compact Home Twin card, as on an ordinary dashboard, has no buttons over its 3D. Set the picture and day and night
  in **Preview** or on the full card in the same browser.
- Home Twin needs Safari 16.2 (iOS 16.2), Chrome 111 or newer. An older browser, such as an iPad left on iOS 15, shows
  **This browser is too old for Home Twin** in place of the editor, the panel or the card.

## With Home Assistant

- **Auto** day and night follows `sun.sun`: night while its state is `below_horizon`. Without `sun.sun` it is always
  day. On twin.sync.md the examples follow their own sunrise and sunset.
- The dashboard card opens at the plan's home view, and its picture and day and night settings are those of the browser
  it is shown in.

## Good to know

- If your device is set to reduce motion, the view stops at once when you let go, flights to the home view or a room
  jump there, curtains, doors and garage doors jump to their new place, walls hide and come back at once, and robot
  vacuums are not shown driving.
- When you open **Sensors**, a small 3D window narrower than 440 pixels grows towards that width, so you can choose the
  view. If you had hidden it, the setup's view step shows it again.
- Which view is main, side by side or not, and the small window's size are kept in this browser, not in the plan.
- While a room of the plan has a problem, the 3D stops updating: see [Walls and rooms](walls-and-rooms.md).
- In the plan file the home view is `view`: the point the camera looks at, its turn and tilt, and how much of the home
  fits the frame. See the [plan format](../plan-format.md).

## Questions

**How do I make the 3D bigger in the editor?** Click **Swap** (⇆) in the small window, or press Tab after clicking the
plan. On a wide screen, **Side by side, half screen** shows both.

**How do I choose how my home looks on the dashboard?** Open **Sensors**, turn the 3D the way you want it and click
**Save view**.

**My wall tablet is slow. What can I do?** Open the picture button on that tablet and pick **Economy**. It turns off the
real materials, lamp light, smoothing and sharpness, and the setting stays on that tablet only.

**Why is the 3D at night in Lights?** So that you see the lamps you place. **Plan** and **Furniture** show it by day. In
Preview and on the dashboard, the sun or moon button picks day, night or **Auto**.

**Why did my picture get simpler by itself?** **Auto** found the device slow. Click **Undo** in the note to keep the
picture you had, or pick a level by hand.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

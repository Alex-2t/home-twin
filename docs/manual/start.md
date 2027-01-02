# Start a home

Every home in Home Twin begins on the start screen. You trace your plan over a photo of it, draw it from scratch, let
the AI build it, or open an example to look around. A new home then asks about the number of floors and floor area, and
the guided setup takes you through the steps one at a time. The editor works the same in Home Assistant (the Home Twin
panel in the sidebar) and in a browser at [twin.sync.md](https://twin.sync.md); what differs is at the end of this page.

<!-- picture: the start screen on a return, with the Continue card, Build with AI, Draw it yourself and the examples row -->

## The start screen

It shows when you open the editor, and when you choose **New plan…** in the menu behind the house button at the top
left.

- **Your plan.** On a first visit the screen says **Your home in 3D**. Once you have worked on a plan, it says **Welcome
  back** and shows your plan as a card: its drawing, name, area, rooms and when it was last changed. Click **Continue**
  to open it. In Home Assistant, once your home has its dashboard, the card is headed **On your dashboard**. Under the
  card is **Version history** (see [Versions and backups](versions.md)).
- **Build with AI.** The AI reads a photo of your plan into walls, rooms, doors and windows, and with a package it
  furnishes the home from a video walk. The card says what is free for you and shows only where the AI build's service
  answers. See [The AI build](ai-build.md).
- **Draw it yourself.** **Over a plan photo** or **From scratch**, free and with no sign-in. On a return these sit under
  **Start over**: your current plan is kept (see [Start over](#start-over-or-open-another-plan)).
- **Or open an example.** On twin.sync.md, eight examples and **All examples**. In Home Assistant they open on
  twin.sync.md in a new tab: from **See example homes**, or, where the AI build's service answers, from the row **Try it
  in 3D** and its **All homes**.
- **Restore previous plan** shows at the bottom when an earlier plan is kept.

## Open an example

Examples are finished homes to look around and try: flats of different sizes, designer interiors, and houses of one and
two floors. Each has its own demo Home Assistant, so its lamps switch, its curtains and air conditioners work and its
sensors show readings.

1. On the start screen, click an example or choose **All examples** to see them all.
2. The example opens in **Preview**, as it would look on a dashboard. **Plan** and the other steps at the top open it in
   the editor.

Three houses open with **Outside** selected. **Pool villa** has a pool deck and solar panels. **Forest cabin** has
a hot tub and a fire circle among the trees. **Courtyard house** has a fountain and an outdoor kitchen by the pergola.
Choose **Inside** to see the rooms. To move the outdoor furniture or change the planting, open **Environment** and
choose [**Edit plot**](roof.md#draw-the-plot).

- The page may reload for the example's demo data. You change your own copy: the example itself never changes, and
  opening it again starts it afresh.
- If your own plan was open, it is kept. The editor says so, for example **“Loft” is open. Your plan is saved.** Click
  **Restore my plan** to go back to yours, or **Got it** to close the note.
- While an example is open, **Examples** beside the house button (**Back to the examples**) leads back to the start
  screen; from a gallery home, back to the gallery.

**All examples** opens the gallery, **Examples**: a large card for each home with its area and rooms, and chips to show
**All**, **Apartments**, **Houses** or **Designer**. It can also list homes made with the AI build, marked **Built by
AI**. A gallery home opens in **Preview** as an example does, as your own copy.

## Trace your plan over a photo

1. On the start screen, under **Draw it yourself**, click **Over a plan photo**.
2. Pick a picture of your floor plan: a photo or a scan, as an image file.
3. Answer the questions of the new home (below) and click **Next**.
4. Draw the outline over your home's outer corners ([Walls and rooms](walls-and-rooms.md#draw-the-outline)).

The photo lies under the plan. If it is a little tilted, up to about 20°, it is turned straight at once, along the
plan's lines. The round **Rotate photo** handle above it turns it back or further; the step card says **Photo at an
angle? Turn it by the circle above the photo.**

Not sure of the floor area? **Don't know — use a wall** takes the scale from a wall instead: click its two inner
corners, type the length in centimetres or feet as shown and press Enter, or click **Skip**.
**Set scale from a wall** on the step card does it later ([Walls and rooms](walls-and-rooms.md#trace-over-a-plan-photo)).

## Draw from scratch

1. On the start screen, under **Draw it yourself**, click **From scratch**.
2. Answer the questions of the new home (below) and click **Next**. Or click **Don't know — draw by eye** and draw at
   any size, reading the sizes beside the pointer.
3. The **Outline** step opens with the rectangle tool on and about 10 × 7 m of plan in view. Draw your home's outline.

## The questions of a new home

<!-- picture: the new home dialog with How many floors? with four tiles, Basement, Floor area and the balcony box -->

Both ways open one dialog:

- **How many floors?** 1, 2, 3 or 4. When Home Assistant has floors, the count starts at how many of them are not below
  ground, and the floors take their names. Otherwise two floors are **Downstairs** and **Upstairs**; other homes get
  **Ground floor**, **Floor 2** and so on, and **Basement**. You draw the ground floor first. More floors come later
  with **Add a floor**; see [Floors and stairs](floors-and-stairs.md).
- Tick **Basement** for a floor below ground. It is ticked already when Home Assistant has a floor below ground, and
  then shows that floor's name.
- For **Floor area**, enter the area from your documents in the unit beside the field. Enter 5 to 5000 m² or 54 to
  53,819 ft². You can use a comma or a point for decimals. See [Metres or feet](#metres-or-feet). With several
  floors it is the ground floor's only, and the title names it, for example **Floor area: Downstairs**. The other floors
  come later, one at a time.
- **Balcony is included in the area**: shown for a single floor without a basement. Tick it when the area in your
  documents counts the balcony or loggia. It is ticked at first, and this browser remembers your last answer.

Click **Next** to go on. **Don't know — use a wall** or **Don't know — draw by eye**, or Esc, goes on without an area.
To change the area before you draw the outline, click **Back** on the **Outline** step: the dialog opens again.

The area sets the plan's scale. The outline you draw is sized so that about 90% of it is the area you gave; the rest is
walls. After **Link rooms**, when the rooms have their names, the sizes are fitted again to the rooms themselves: their
total, less their walls and any shaft or column. Rooms named balcony, loggia or terrace count only when **Balcony is
included in the area** was ticked. A scale set from a wall takes over from the area.

## The guided setup

A new home starts the setup by itself. Its card shows a line of dots for the steps, what to do now, and the step's
buttons. On a computer the card is a panel on the left with a short clip of the step; on a phone or an upright tablet it
sits at the bottom, and **Watch how** plays the clip.

| Step                  | What you do                                                               | To go on                                                                       |
| --------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1 **Outline**         | Draw the outer rectangle of your home                                     | goes on by itself once it is drawn                                             |
| 2 **Rooms**           | Split it into rooms ([Walls and rooms](walls-and-rooms.md))               | **Done**; **One room** while nothing is split                                  |
| 3 **Windows & doors** | Add them ([Doors and windows](doors-and-windows.md))                      | **Done**; **For later** while none is added                                    |
| 4 **Link rooms**      | Pick each room's Home Assistant area ([Rooms and areas](areas.md))        | **Done**; **Continue** with some skipped; **Finish later** while some are left |
| 5 **Furniture**       | Place furniture ([Furniture](furniture.md))                               | **Done**; **For later** while none is placed                                   |
| 6 **Lights**          | Check each light and where it stands ([Lights](lights.md))                | **Finish placing lights**; **Finish later** while some are left                |
| **Devices**           | Check devices and switches ([Devices](devices.md))                        | **Done**                                                                       |
| **Sensors on walls**  | Save the 3D view, then keep the readings you want ([Sensors](sensors.md)) | **Save view** or **For later**, then **Done**                                  |

The last two are optional: where Home Assistant has something for them, the setup first asks, for example **Show sensor
readings on the walls — temperature, humidity, CO₂?** Click **Show** or **Skip**; a skipped one is not asked again.

At the end a summary says **The basics are done — your home is in 3D.**, or **You can return to deferred steps at any
time.** with each step left and its state; click one to go to it. **Lights** finished with **Finish placing lights**
while some were skipped counts as done, with how many were skipped. When every step is done and no floor is left, the
summary also says **A star on GitHub helps others find Home Twin.** with **Star on GitHub** beside **See the result**.
That is asked once in each browser: a browser asked there is not asked again after **Add to dashboard**, and one not
asked there is asked in the note after it. **See the result** opens **Preview**; in Home Assistant, **Add to
dashboard** there makes the home's dashboard (see [The dashboard](dashboard.md)). **Continue later**, shown while steps
are left, closes the summary. In a home of several floors, a floor still to set up is offered
instead: **Downstairs is ready.** and **Next: Upstairs**.

### Move through the steps

- **The dots:** one numbered dot for each main step, with a tick when it is done and an orange ring when it is put off,
  then dashed dots for **Devices** and **Sensors on walls**. Hover a dot for its name and state (**Done**, **For
  later**, **In progress** or **Not started**). Click or tap a dot to go to that step, where it can be done now.
- **Back** goes to the step before. On **Outline** it opens the floor area again. On **Rooms** it takes the outline away
  to draw it again; if you added walls, windows or doors, it asks first. ⌘Z / Ctrl+Z brings them back.
- **Exit setup** (top right of the card, a cross on a narrow screen) closes the setup: **Setup closed — carry on in the
  modes at the top.** **Undo** there reopens the step.
- **Run setup**, in the menu behind the house button, comes back: it opens the first main step that is not done,
  including one put off. When all six are done, it goes on to **Devices** and **Sensors on walls** (unless you skipped
  them or Home Assistant has nothing for them), then the summary.

Which steps are done and which are put off is saved with the plan. A step counts as done only while the plan still has
what it made: remove every door and window, and **Windows & doors** is in progress again. Leave in the middle of the
setup, and when you come back in the same browser, it opens on the step you left.

## The home's name

Your own home is called **My home**: that name shows at the top of the menu behind the house button and on the
**Continue** card. An example, a gallery home or a plan file keeps the name it has; the editor has no field to rename a
home. In Home Assistant the dashboard that **Add to dashboard** makes takes the name.

## Where your plan is saved

- **In Home Assistant:** the plan and its photos are saved in Home Assistant, as you work. Every browser that opens the
  Home Twin panel, and every dashboard card, sees the same plan. **Saved** at the top right confirms the save.
  If you lose the connection, look for **Offline**. Keep the editor open in the same browser while you reconnect.
  Click or tap the [save status](versions.md#check-the-plan-and-floor-photos) to check the plan and each floor photo.
- **On twin.sync.md:** in this browser, as you work (**The plan saves automatically in this browser**). Another browser
  or device does not see it. While you are signed in to the AI build's account, your own plan is also kept on that
  account; the plan photo stays in the browser.

To bring it into Home Assistant, sign in there with the same account, open **Version history**, pick **Drawn on
twin.sync.md** under **In your account** and click **Take this plan**; lights, sensors and devices your Home Assistant
lacks are left out. Or use **Save to file** on the site and **Open from file…** in Home Assistant.

## Start over or open another plan

All of these are in the menu behind the house button:

- **New plan…** opens the start screen. Pick **Over a plan photo** or **From scratch** there.
- **Open from file…** opens a plan file (`.json`). One that is not a plan gives **This isn't a plan file.**
- **Save to file** downloads the plan as `plan.json`. The plan photo is not in it.
- **Restore previous plan** swaps the plan open now with the one kept before.

Starting a new home, opening an example or a gallery home, opening another plan's file or taking a home built with AI
keeps the plan you had as the previous plan, with its photo. One is kept: the next replaces it. An empty plan, or an
example you have not changed, is not kept. **Restore previous plan** (also on the start screen and in **Version
history**) brings it back, and the plan you leave becomes the previous one, so you can swap back. In Home Assistant the
previous plan is kept in Home Assistant, and the dashboard shows it while a new plan has no rooms.

## In Home Assistant and on twin.sync.md

|                      | In Home Assistant                                     | On twin.sync.md                                         |
| -------------------- | ----------------------------------------------------- | ------------------------------------------------------- |
| Who opens it         | administrators: Home Twin in the sidebar              | anyone, with no account                                 |
| Home Assistant       | yours: its areas, floors, lights, sensors and devices | the demo data of an example                             |
| The plan             | saved in Home Assistant                               | saved in this browser, and on your account if signed in |
| Examples and gallery | open on twin.sync.md, in a new tab                    | in the editor                                           |
| Dashboard            | **Add to dashboard** in **Preview**                   | **Preview** only                                        |

## Good to know

- During **Outline** and **Rooms**, and while the home has no rooms, the steps after **Plan** in the top bar and
  **Preview** are dimmed. They still open.
- Each floor of a home of several goes through the setup on its own ([Floors and stairs](floors-and-stairs.md)).
- Open **Environment** to choose a [roof](roof.md) or [dashboard view](dashboard.md).
- For a home of several floors, the balcony box is not shown, and rooms named balcony or terrace never count in its
  area.
- An example or a gallery home counts as your own plan once you change its rooms (not only its furniture or lights).
  Starting another home then keeps it as the previous plan, in place of the one kept before.

## Metres or feet

Open **Settings** (**⋯** at the top right) and find **Units** below **Language**. The first button shows what
**Auto** uses now, for example `Auto (m)`. Choose **m** for metres, centimetres and m² or **ft** for feet,
inches and ft². Choose **Auto** again to follow the default.

- In Home Assistant, **Auto** follows the home's unit system. Metric gives you **m** and US customary gives you
  **ft**. The area on **Continue** updates when the system changes. If you are typing a plot size, finish
  entering it in the units shown beside the field. Home Twin saves your choice in your Home Assistant account.
  Open the editor on another device with the same account to use it there. Other people can choose their own
  units for the same plan.
- On twin.sync.md, **Auto** uses feet and inches for a browser set to English (United States) (`en-US`) and
  metres and centimetres for all other browser locales. A manual choice lasts until the page reloads.

New and existing users start with **Auto**. Switching units leaves every dimension intact. Opening a plan file,
undoing an edit or restoring a version keeps your current choice. Temperature and other sensor readings still
follow Home Assistant.

Here is the same home before and after choosing **ft**. The ceiling is exactly 8 feet high (2.4384 metres).
In metres the menu rounds it to 2.44 m. Switching back to feet still shows 8 ft.

<img src="../images/units-auto.webp" width="250" alt="Settings with Auto following a metric home. The ceiling reads 2.44 m.">
<img src="../images/units-ft.webp" width="250" alt="Settings for the same home with feet selected. The ceiling reads 8 ft.">

On a plan in feet:

- Lengths show as `12 ft 6 in`, areas in ft². The plan shows whole inches. Wall thicknesses, ceiling heights and the fields
  show quarters of an inch, for example `6½ in`.
- Type a length as `12.5`, `12 ft 6 in`, `12'6"` or `6 1/2 in`. A number alone is feet in these fields.
  In the finish picker, enter tile sizes and joints in decimal inches, for example `0.125` for a ⅛-inch joint.
- The grid, and dragging a door along its wall, go by 1 inch instead of 5 cm. An arrow key moves the selection 1 inch,
  Shift+arrow 1 foot. Things of the plot are dragged by half a foot.
- **Exterior walls**, **Interior walls** and **Ceiling height** offer usual US sizes: 6½, 8 and 10½ in outside, 4½ and 6½ in
  between rooms, ceilings of 8, 9, 10 and 12 ft. The size the plan has now is always in the list too.

A field shows a rounded size, but a field you leave as it was changes nothing. What cannot be read as a length is not taken:
the size stays, and a note shows an example. The rest of this manual gives sizes in metres and centimetres.

## Settings: theme, language, units, statistics

**Settings** is the **⋯** button at the top right.

- **Theme**: follow the system, or always light or dark.
- **Language**: the language of the interface, one of eleven. Until you choose one, it is the language of your Home
  Assistant profile, or the browser's on twin.sync.md. The dashboard card always follows Home Assistant.
- **Units** sets how you enter lengths and areas and see them on the plan. See [Metres or feet](#metres-or-feet).
- **Share usage statistics**, in Home Assistant only: anonymous counts of the steps you take, the catalog furniture you
  place, how many rooms, lights and devices your plan has, how long the editor is open and a click on **Star on
  GitHub**, with your language and country and a random number kept in this browser; never your account, even when you are
  signed in, and never names or photos.
  The first time the editor opens in a browser, it asks **Share anonymous usage statistics?** with **Share** and
  **Don't share**; × or Esc count as no, and a panel closed before an answer asks again next time. Nothing is sent before
  a yes, and this box turns them on or off at any time. On twin.sync.md the same counts are sent without the question,
  there is no box, and once you sign in there they go with your account.
- **Star on GitHub** opens the project's page on GitHub.

The same menu sets the walls' thickness and the ceiling height ([Walls and rooms](walls-and-rooms.md)) and opens the
keyboard shortcuts ([Keyboard](keyboard.md)).

## Questions

**I started a new plan by mistake. How do I get my old one back?** Open the menu behind the house button and choose
**Restore previous plan**. The new plan becomes the previous one, so you can swap back.

**Can I move the plan I drew on twin.sync.md into Home Assistant?** Yes. Signed in, take it from **Version history** in
Home Assistant, or move it with **Save to file** and **Open from file…**.

**How do I rename my home?** The editor has no field for it: your own home is called **My home**.

**I skipped a step. How do I get back to it?** Choose **Run setup** in the menu behind the house button, or click the
step's dot on the setup card. Every step also works from the top bar.

**Why does the same plan show different units on the site and in Home Assistant?** In **Auto**, the site follows your
browser locale and the panel follows your home's unit system. You can override either in **Settings** under **Units**.

**Should I tick the balcony box?** Tick it when the area in your documents counts the balcony or loggia. It only changes
which rooms count when the sizes are fitted to the area.

In the plan file, `name` holds the home's name, `docArea` the area in m² and `docBalcony` the balcony choice.
Lengths are always in metres. The editor preserves `dwelling` for older versions. Each step in `onboarding.steps`
is `in_progress`, `confirmed` or `deferred`. See the [plan format](../plan-format.md).

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

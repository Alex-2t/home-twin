# The AI build

The AI build draws your home for you. From a photo of your floor plan it reads the walls, rooms, doors and windows, free
once per account. From a video walk or photos of your rooms it adds your furniture, lamps and finishes, with a package.
It starts from **Build with AI** on the start screen of the editor, at twin.sync.md and in the Home Twin panel of Home
Assistant, and shows only where Home Twin's AI service answers. What it builds is a plan like one you draw: you change
everything in the editor afterwards. To draw by hand, see [Walls and rooms](walls-and-rooms.md).

<!-- picture: the start screen's Build with AI card with its two steps, Free and With a package -->

## Start

The **Build with AI** card on the start screen ([Start a home](start.md)) shows its two steps and what each costs:

- **Your plan**: walls, rooms, doors and windows, about 3 minutes. **Free** while your account has its free reading.
- **Furniture from a video**: everything in its place, in 3D, about 15 minutes. **With a package** (or the package's
  price); **In your package** once you have one.

Click or tap the card (its button says **Start free**, or **Start** with a package; signed out, it adds **Just sign in.
No card needed.**). The upload page opens with a box for each step. For one floor of a home of several floors, use
**Build this floor with AI** in that floor's menu ([Floors and stairs](floors-and-stairs.md)).

While a build is on its way, the card shows it: its state, a bar and the time left. Click it to open the build; ×
(**Hide. It stays in Version history.**) hides it. **Version history** lists all your account's builds.

## Sign in

The AI build needs an account. The upload page asks for it first: **Sign in to read your plan free**. Adding a video to
a build while signed out asks **Sign in to build** instead.

1. Type your email and click **Send code**.
2. Type the 6-digit code from the email and click **Sign in**.

There is no password. Where offered, Continue with Google or GitHub instead. In Home Assistant that opens a new tab and
the panel says **Sign in in the new tab. This page waits for you.** Once signed in, your account sits in the start
screen's top right corner as a round badge; its menu shows your package, buying one, **Pins sent to the developer** and
**Sign out**. A build is shown only to the account that started it.

## Have your plan read free

1. Drop your plan on **Floor plan**, or click it and choose the file: a photo, a scan, a PDF or a sketch with room
   names, up to 50 MB.
2. A PDF of several pages asks **Which page is the floor plan?** with **Our pick** marked. Tap another page if it is
   wrong, then click its "Use page" button. **Change page** under the plan asks again.
3. Click **Read my plan for free**.

The build finds the outer walls and the rooms, reads the written sizes for the scale, finds the doors with the way each
opens, the windows and the stairs. Then you check it. Floors on separate pictures: start with one and add the others
later with **Add a floor**; a few more floors of that home are read free too. Each account has one free plan. When the
day's free readings are all taken, the page says so: come back the next day, or buy a package.

## Check the plan

The plan as read opens full screen, **Check the plan**, over your drawing. The panel says **The plan is read**.

1. Look it over in 3D or on the plan (the switch at the top). **Your plan, side by side** shows your photo next to it.
2. Click or tap where something is wrong. A numbered pin goes there and its bubble opens. Write what to change, for
   example "this wall is 4.2 m", and click **Done**.
3. When all is right, click **All correct** (a free reading) or **All correct, go on** (a build with a video).

With pins, the button says "Send 2 changes" (their number): the plan is read again with your pins and shown again. The
panel may point at what to check: windows marked ? that the video did not show (tap one that is not there to remove it),
stairs marked ? that may be longer, sizes guessed because the plan has none, a plan with no bathroom or no windows. In
Home Assistant the rooms come linked to your areas as the build thinks; **Link rooms to Home Assistant areas (R)**
changes them as the **Link rooms** step does ([Rooms and areas](areas.md)). Here a room that is two areas is divided into
two parts: with the room highlighted, drag the circle on one of its sides (**Two areas here? Drag the circle on a
side.**).

A free reading waits for you as long as you need. It can be read again with pins a few times; after the last, the panel
says **No free readings left: fix the rest by hand, take the pins off, then press All correct.** Its **All correct**
puts the plan into the editor, free. A build with a video waits a few minutes, then goes on with the plan as read.

## Build your home from a video

1. Buy a package (see [Packages](#packages)).
2. On the upload page, put the plan in **Floor plan** and the video in **Video or photos of your home**. To build on a
   plan read free, open that build instead (the plan's box says **Your plan is ready**: click **Continue**) and click
   **Add a video**; only the video's box shows.
3. Click **Build my home** (**Build my furniture** on a plan read free).

The page's tips: **Hold the phone sideways**, **Lights on. No need to tidy up.**, **Walk slowly, turn around in each
room**. Film one walk through every room, 10 to 15 seconds a room. Instead of a video, or beside it, take **Two or three
photos of each room**, **From the corners, the whole room in view**. One build takes up to 10 videos of up to 2 GB each
and 80 photos of up to 40 MB each. A short video, one filmed upright below HD, or fewer than 3 photos gets a line saying
what may be missed; the build can still go ahead.

From the video the build sizes each room, places your furniture (a model from the catalog where one matches, else a
piece made from parts), takes colours and materials from the frames, finishes the floors and walls, and hangs the lamps
it sees. It takes about 15 minutes; you can close the page meanwhile.

## Packages

- A package is one payment, no subscription. Its price shows on its button before you pay, with links to the Terms,
  Privacy and Refunds pages under it. What is left shows in percent and lasts 30 days after your last purchase. Packages
  bought are used one after another.
- A build and each round of pins take a share. Before you send pins, the panel shows about how much, for example
  "Usually 10–15% of your package". Before a build or a round, the page warns when the package may run out midway.
- The same package pays for single models: **Add custom model from photos** in the furniture catalog and in the plot's
  garden. A model takes a few percent of it. The first for the rooms and the first for the garden are free. See
  [Add a model of your own from photos](furniture.md#add-a-model-of-your-own-from-photos).
- Buy a package once, and all pro features are free for you for good, also after the package ends. For now that is
  [your own view for a press](dashboard.md#choose-what-the-3d-shows-on-a-press) for every room and device; the first one is
  free without a package. AI builds and models from photos are not among them: they use up a package, as said above.
- The payment opens the payment provider's page. In Home Assistant it opens in a new tab: **Pay in the new tab. The
  package shows here once it is paid.**
- A package that runs out during a build: the build waits (**The package is used up**). Top up and it goes on from where
  it stopped.

## Follow the build

The build's page lists five stages, **Reading the plan**, **Rooms from the video**, **Furniture**, **Assembly** and
**Final check**, each with a line of what it works on now, and the time left at the top. The rooms appear as they are
found, each with its furniture. When many builds run, it shows its place in the queue. You can close the page: the build
goes on, and the start screen shows it. On twin.sync.md, **Copy link** copies its address to come back by.

- **No connection to our server**, **We keep trying. Your build is not lost.**: our server is away for a moment. The
  build goes on there; the page keeps asking every 2 seconds.
- An upload that breaks is sent again for about a minute, then stops with "Could not upload: no connection". Without
  leaving the page, click the button again with the same files: it goes on from where it stopped.
- **The build stopped**: click **Try again**. When the files are the problem, the card says which, with **Upload
  again**.
- A plan of several floors on one picture is cut into one build per floor, each checked on its own. Where the floors
  cannot be told apart, it asks for a plan of one floor. See [Floors and stairs](floors-and-stairs.md).

## Link the rooms

When the build is not sure of every room after the video, it waits at **Check the rooms**, on the plan, each room with a
frame of the video it will be furnished from. In Home Assistant each room is linked to an area: tap a room to change its
area. Elsewhere each room gets a name (**Name the rooms (R)**). Click **All correct, go on**; the build waits for this
answer. To link rooms later, use the **Link rooms** step ([Rooms and areas](areas.md)).

## Fix the finished home with pins

When the home is ready, it opens by itself, **Check your home** (or click **Look at my home**). The tools at the top:
**Look around (V)**, **Pin: click where something is wrong (P)**, and **Move furniture: drag it on the plan (M).
Right-click for what is under it**. **Whole home** fits the view.

1. Turn the home, then click or tap where something is wrong and write what to change. A pin placed in 3D keeps your
   angle and zoom so the build can check the change from the same view. Enter closes the bubble.
2. To show what you mean, drop, paste or click a photo onto the bubble (up to 4 a pin). The pen makes a screenshot of
   your view to draw arrows on.
3. Write anything for the whole home in the box under the pins.
4. Click "Send 3 changes". The build changes the home (**Changing your home…**) and shows it again.
5. When it is right, click **All right, finish**. The home opens in the editor.

Next time the panel says how many changes were made; the rest come back as pins, each with the app's answer: how it
understood you, what it asks, or why it could not. Answer in the bubble (**Your answer**). A change bigger than one fix
offers a button with its share of the package. **Send to the developer** on a pin that came back sends it, once, with a
line of yours. Things the build could not place clear are listed with **Did not fit: move it in the editor**. The build
may also put its own questions on the home as pins: answer them, or delete them if all is right.

## When the home opens

On twin.sync.md a line says **Your home is ready. Change anything you like.** In Home Assistant the setup goes on at the
first step left: the rooms not linked, the lights not placed, devices, sensors. The steps the build did are marked done.
Open **Environment** to choose a [roof](roof.md) or a [dashboard view](dashboard.md).

**Fix with AI** on the top bar (in **Plan**, **Furniture** and **Preview**) opens the pins again on a home taken from a
finished build of your account. Furniture and finish corrections keep your own edits. When a correction also
changes the layout, compare **Yours** and **Fixed**. **Take this version** applies the walls, openings and related
furniture together in one step. **Keep the current one** declines the change. To review it later, close the comparison
and reopen **Fix with AI** before sending another round of pins. If you changed the same place in
the meantime, the comparison says **The AI's fix doesn't fit your later changes**: put that place back as it was and open
**Fix with AI** again, and the fix can be taken.

When the developer fixes a pin you sent, the editor says so: **See** or **Later**. Rooms you did not touch since are
taken at once; for rooms you changed, pick **Yours** or **Fixed**, then **Apply**. **Undo** takes the fix back.

## What the AI sets that the editor's tools cannot

- **Finish on part of a wall or floor:** a tiled splashback, tiles up to a height, slats behind the TV, a tiled entrance
  in a parquet hall, each with its own finish and colour. The room's panel in **Plan** then says **Parts are finished by
  the AI build: a pick here replaces all of it**. Picking a **Floor** or **Walls** finish, or one for a wall's side,
  covers it whole and removes those pieces; ⌘Z / Ctrl+Z brings them back. The pieces follow the corners when you move
  walls.
- **Furniture made from parts:** a piece the catalog has no model for, built of blocks, cylinders and turned shapes in
  up to 4 materials of its own; a chair made so tucks under a table made so. In **Furniture** you move, turn, resize (it
  stretches, up to 6 m a side) and rename it (**Name it**). To replace it, delete it and place a catalog piece, or a
  [model made from your photos](furniture.md#add-a-model-of-your-own-from-photos). One whose parts cannot be drawn shows
  as a plain box.
- **Lamps it saw:** lamps from the video with no Home Assistant light. In **Lights**, select one and answer **Which of
  your lights is it?**: your light takes its place, form, height and shade. A light placed in that room takes the place
  of a seen lamp of the same kind by itself. If your light leaves that place, the lamp it saw comes back.
- **Lamps it guessed:** a ceiling light in the middle of a room where the video showed none. Any of your lights placed
  in that room takes it off the plan; it comes back when that light leaves.

## Report a problem

The bug button beside **Saved** at the top opens **Report a problem**: write what went wrong, keep or remove the
screenshot it attaches, add pictures (up to 4) and, if you like, your email for a reply. **Attach my plan** is ticked.
The app version, your language, theme, browser and screen size, where you are (Home Assistant or twin.sync.md, the
step), how many rooms and floors there are and recent errors go with it; if you are signed in, your account's email too.
The developer's answer shows the next time you open the editor in the same browser. Pins sent with **Send to the
developer** are listed under **Pins sent to the developer** in the account's menu, each with where it stands.

## With Home Assistant

- The Home Twin panel offers the AI build to administrators, through the integration. Signing in once signs in every
  browser and phone of that Home Assistant. Removing the integration signs them all out; your plan and photos stay, and
  after a reinstall you sign in again.
- The build is told your areas (with their floors) and your lights (name, area, the device's maker and model), so it
  links its rooms to your areas and puts your lights on the lamps it saw. The **Lights** step asks only about the rest.
- Your plan stays in the panel until the build's plan or home first opens in the editor; the plan before is kept in
  **Version history**.
- When the home opens, your air conditioners and curtains go onto those the video showed in their area's room, each
  switch onto the one thing of its kind in its room ([Switches and smart plugs](switches.md)), and temperature, humidity
  and CO₂ readings onto the walls of linked rooms when the plan has no readings yet ([Sensors](sensors.md)).

## Good to know

- A build with a video needs a plan too: there is no build from a video alone. The AI build does not make the roof.
- The service may offer a **New version of your home available**, rebuilt by a newer AI build: **Take this version** or
  **Keep the current one**.
- Pins not sent yet are kept in this browser.
- A build that needs its photos and videos again after they are no longer kept says so: upload them again.
- In the plan file, pieces of finish are a room's `wp` and `fp`, furniture from parts has `model: "parts"` and `parts`,
  a lamp it guessed has `guessed`, a light that took a seen lamp's place keeps it in `seen`, and `source` names the
  build the home came from. See the [plan format](../plan-format.md).

## Questions

**Is the AI build free?** Reading your plan is free once per account. The furniture from a video needs a package; its
price shows before you pay.

**Can I close the page while it builds?** Yes. The build goes on and shows on the start screen.

**The AI put a sofa in the wrong place.** Pin it in **Check your home** and say where it goes, or drag it there with the
move tool (M). Once the home is in the editor, move it as any furniture ([Furniture](furniture.md)).

**Why did picking a floor finish remove the tiles by the door?** The AI finished part of that floor. A finish picked by
hand covers the whole floor. ⌘Z / Ctrl+Z brings the tiles back.

**Can I build a house of several floors?** Yes, one floor at a time, each with its own video. See
[Floors and stairs](floors-and-stairs.md).

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

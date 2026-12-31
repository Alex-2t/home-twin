<h1 align="center">Home Twin</h1>

<p align="center"><strong>Turn your floor plan into a live 3D dashboard for Home Assistant.</strong><br>
Tap the lamp over your dining table to turn it on. Spot an open window upstairs or check the position of the driveway gate.</p>

<p align="center">
<a href="https://twin.sync.md/"><strong>Try the live demo</strong></a> ·
<a href="#install">Install</a> ·
<a href="docs/manual/README.md">Manual</a> ·
<a href="https://github.com/Alex-2t/home-twin/releases">What's new</a><br>
<sub>The demo runs in your browser without an account.</sub>
</p>

<p align="center">
<a href="https://github.com/Alex-2t/home-twin/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/Alex-2t/home-twin?label=release"></a>
<a href="https://hacs.xyz"><img alt="HACS custom repository" src="https://img.shields.io/badge/HACS-custom-41BDF5"></a>
<img alt="Home Assistant 2024.7 or newer" src="https://img.shields.io/badge/Home%20Assistant-2024.7%2B-18BCF2?logo=home-assistant&logoColor=white">
<a href="https://github.com/Alex-2t/home-twin"><img alt="Star Home Twin on GitHub" src="https://img.shields.io/github/stars/Alex-2t/home-twin?style=flat&logo=github&label=Star"></a>
<a href="https://ko-fi.com/hometwin"><img alt="Support Home Twin on Ko-fi" src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=ko-fi&logoColor=white"></a>
</p>

<img src="docs/images/quick-tour.webp" width="1088" alt="A floor plan becomes a furnished two-storey home. A sliding gate opens, the facade lights up and a tap lights up the dining table.">

<p align="center"><sub>Kaede House and Villa Cala in 15 seconds. Both are demo homes with simulated devices. Footage is sped up.</sub></p>

Home Twin is an open-source editor and dashboard for Home Assistant. Draw your floor plan, furnish it and link the rooms to your Home Assistant areas. You can do all of this for free, without an account, a separate 3D editor or YAML.

Your plan lives in Home Assistant and its backups. The dashboard and card run locally. [See when the editor contacts the Home Twin service](#how-it-works).

## Try it in your own home

- **[Draw your plan](docs/manual/start.md).** Start from scratch or trace a photo. Add doors, windows and stairs, then drag in furniture and see the result in 3D.
- **[Build the garden](docs/manual/roof.md#draw-the-plot).** Open **Environment → Create plot** to lay out the fence, paths, gates and pool. Add outdoor lights and preview them at night.
- **[Step inside](#step-inside).** Tap the floor to walk, drag to look around and tap the stairs to go up. Tap a lamp to switch it on.
- **[Save a view](docs/manual/dashboard.md#choose-what-the-3d-shows-on-a-press).** Open **Customize panel** and set a wide view for the dining room. Give the pendant light its own close-up of the table.

## From the floor plan to the garden

<table>
<tr>
<td width="50%"><a href="docs/images/plan.webp"><img alt="The editor: a photo of a printed floor plan under the plan, the bedroom, the living room and the balcony already traced over it, the other rooms still on the photo, the traced rooms in 3D in the corner" src="docs/images/plan.webp"></a><br><b>Trace the rooms</b><br>Use the original plan as a guide. The corner preview shows each new wall in 3D.</td>
<td width="50%"><a href="docs/images/live.webp"><img alt="The same flat finished and furnished in 3D, with the home panel beside it: weather, what is on now, scenes and every room with its lights, climate and temperature" src="docs/images/live.webp"></a><br><b>Connect the same flat</b><br>See room temperatures, active lights and scenes alongside the furnished plan.</td>
</tr>
<tr>
<td width="50%"><a href="docs/images/furniture.webp"><img alt="The furniture catalog beside the 3D home: beds, sofas, wardrobes, tables and chairs, the plan in the corner" src="docs/images/furniture.webp"></a><br><b>Furnish a room</b><br>Choose a style, move the sofa and try a different finish on the floor.</td>
<td width="50%"><a href="docs/images/room.webp"><img alt="The living room up close at night, its panel with five lamps, temperature, humidity, CO2 and the air conditioner" src="docs/images/room.webp"></a><br><b>Control a room</b><br>Open the living room to dim the lights, adjust the air conditioner or check CO₂.</td>
</tr>
<tr>
<td width="50%"><a href="docs/images/doors.webp"><img alt="The entrance hall up close by day, its front door standing open in 3D, the hall's lights and underfloor heating in the panel" src="docs/images/doors.webp"></a><br><b>Check the front door</b><br>Link a contact sensor and the door swings open in the model when you open it at home.</td>
<td width="50%"><a href="docs/images/floors.webp"><img alt="Both floors of a two-storey house side by side by day, the whole home's panel beside them" src="docs/images/floors.webp"></a><br><b>See every floor</b><br>Compare floors side by side, stack them or focus on a single storey.</td>
</tr>
<tr>
<td width="50%"><a href="docs/images/kaede.jpg"><img alt="Kaede House with a garden pond, a footbridge and solar panels on the tiled roof." src="docs/images/kaede.jpg"></a><br><b>Kaede House by day</b><br>Place solar panels on the roof. Link sensors to see current power and today’s energy.</td>
<td width="50%"><a href="docs/images/cala-night.jpg"><img alt="Villa Cala at night with its facade lights on, a pool and a sliding driveway gate." src="docs/images/cala-night.jpg"></a><br><b>Villa Cala after dark</b><br>Link the wall lights to Home Assistant and see which parts of the garden are lit.</td>
</tr>
</table>

## Step inside

**Kaede House · Living room**<br>
Walk up to the fireplace and drag to look around. The blue arrow on the [mini-map](docs/manual/dashboard.md#see-where-you-are-on-the-plan) turns with you. Tap another room on the map to walk there.

<a href="docs/images/kaede-living-room.jpg"><img src="docs/images/kaede-living-room.jpg" width="1920" alt="First-person view in Kaede House with a lit fireplace, a sofa and a paper pendant. The small floor plan shows where you are facing."></a>

**Villa Cala · Dining room**<br>
Tap the pendant over the dining table to switch it on. Drag its [control card](docs/manual/dashboard.md#control-things-from-inside) sideways to dim the light.

<a href="docs/images/cala-dining-room.jpg"><img src="docs/images/cala-dining-room.jpg" width="1920" alt="First-person view of Villa Cala’s dining table under a woven pendant. The light is on and its control is visible on the right."></a>

## What you get

### A dashboard for each screen

Put Home Twin in the sidebar or add a card to an existing dashboard. A tablet by the front door can show the whole house while the bedroom tablet opens upstairs. Reorder rooms, group devices on your own cards and run scenes. View all your cameras together or open the doorbell feed on its own.

Lights, blinds, fans and heaters follow their real states. See temperature, humidity and CO₂ in each room. The 3D view can automatically lower its rendering quality on an older tablet.

### Outside the house

If your [driveway gate](docs/manual/roof.md#link-a-gate) reports that it’s 40% open, you’ll see it 40% open in 3D. A binary sensor works for open and closed. Tapping the gate opens its Home Assistant controls without moving it.

Choose a gable, hip, shed or flat roof. Add a covered porch, a balcony or a garage door linked to its opener. Aim [facade lights](docs/manual/roof.md#light-the-facade) in **Night preview** without switching on the real lights. [Solar panels](docs/manual/roof.md#put-solar-panels-on-the-roof) show production on the roof, and solar water collectors can show the tank temperature.

### Custom views for rooms and devices

Each home includes **three free custom views**, shared across rooms and devices on all floors. Change them as often as you like. Whole-home and whole-floor views are always free and don’t count towards the three.

Buying an [AI build package](docs/manual/ai-build.md#packages) once unlocks unlimited custom views permanently, even after the package expires. Everyone in your home can use the views you save.

[Read the manual](docs/manual/README.md) · [Explore the 3D view](docs/manual/3d-view.md) · [Set up the dashboard](docs/manual/dashboard.md)

## Install

Home Twin requires **Home Assistant 2024.7 or newer**. Use an administrator account for setup.

[![Open Home Twin in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Alex-2t&repository=home-twin&category=integration)

1. Download Home Twin using one of these methods, then restart Home Assistant.
   - **HACS** — Use the button above or go to **HACS → ⋮ → Custom repositories**. Enter `https://github.com/Alex-2t/home-twin` and choose **Integration**. [Install HACS](https://hacs.xyz/docs/use/download/download/)
   - **Home Assistant 2026.11 or newer** — Open **Marketplace → Add from link** and paste `https://github.com/Alex-2t/home-twin`.
2. Go to **Settings → Devices & services → Add integration → Home Twin** and choose **Draw your home**.
3. At the end of setup, select **Add to dashboard**. Open your new dashboard in the sidebar.

Updates come through HACS or the Marketplace. Restart Home Assistant after each update.

<details><summary>Manual installation and adding a card to another dashboard</summary>

Download `home_twin.zip` from the [latest release](https://github.com/Alex-2t/home-twin/releases/latest), extract it into `config/custom_components/home_twin` and restart Home Assistant. Continue from step 2 above.

To add a compact view to another dashboard, use `type: custom:home-twin-card`. Tap the card to open the whole home. Add `floor: Upstairs` to start on a floor named Upstairs.

To return to the editor, open **Home Twin** in the sidebar or go to **Settings → Devices & services → Home Twin → Configure**.

</details>

## Build with AI

You can draw and furnish your whole home by hand. The optional AI tools require a sign-in and send the files you upload to the Home Twin service for processing. [Terms](https://twin.sync.md/terms) · [Privacy](https://twin.sync.md/privacy)

- **[Read a floor plan](docs/manual/ai-build.md#have-your-plan-read-free).** Upload a photo to draw walls, rooms, doors and windows. Each account gets one free plan.
- **[Make a model from photos](docs/manual/furniture.md#add-a-model-of-your-own-from-photos).** Take one to six photos of an object, such as a heater or a garden lamp. Add the model to your catalog and link a sensor or switch to show its state. The first indoor model and first garden model are free per account.
- **[Furnish the rooms](docs/manual/ai-build.md#build-your-home-from-a-video).** With a paid package, upload a video walkthrough or room photos. In Home Assistant, the build can also match rooms to areas and place curtains and air conditioners. Use **Fix with AI** to pin a mistake and describe the change.

Free plan readings and models are subject to daily availability. Additional models and redraws use your [package balance](docs/manual/ai-build.md#packages). Packages are one-time purchases.

<details><summary>How it compares with other 3D floor plans for Home Assistant</summary>

They differ mostly in how the home gets drawn:

| Approach | Projects | How the home is made |
| --- | --- | --- |
| A card for your own 3D model | floor3d-card, Floor3DX, Floor3D Pro | You model the home in Sweet Home 3D, Blender or another 3D tool and import it. Best when you already have a detailed model. |
| A 2D plan | ha-floorplan, Device Floorplan, Spatial Context | You draw an SVG in another program, or rooms over an image of your plan, and see the home mostly in 2D. |
| An editor inside Home Assistant | Easy Floorplan, NeonPlan 3D, NextFloor, Diorama, House Plan, PadSpan, Homeslice and more | You draw the home in Home Assistant, or import a scan or a Sweet Home 3D file. Several give you a prompt for an AI of your own to read a plan picture. |
| An app beside Home Assistant | HA-Floorplanner, Homescape, Zircon3D | An add-on with its own editor; Homescape starts from your areas, Zircon3D's AI reads a plan image (beta, paid). |
| Built from your areas | Sweet Home | A 3D house generated from your Home Assistant floors and areas, then adjusted in a card editor. |
| Drawn for you | Home Twin | Its own AI reads a photo of your floor plan and draws it (free once); a video walk furnishes it. Or you draw it yourself in the built-in editor. |

All 24 projects, side by side: [3D floor plans for Home Assistant compared](https://twin.sync.md/guides/home-assistant-3d-floor-plan-options).

</details>

## Good to know

- **Beta.** Report problems in [Issues](https://github.com/Alex-2t/home-twin/issues). Include your Home Assistant version, browser and a screenshot.
- **Browsers.** Use a browser with WebGL and at least Safari 16.2 (iOS or iPadOS 16.2), Chrome 111 or Firefox 113. Drawing is easiest with a mouse. On a phone or tablet, pinch to zoom.
- **Access.** Administrators edit the plan, scenes and layout. Everyone in the home can use the dashboard and card.
- **Setup.** Even after an AI build you choose which Home Assistant light each lamp controls. For a multi-storey home, add the floor plans and walkthroughs one floor at a time.
- **Languages.** English, German, French, Spanish, Italian, Dutch, Danish, Polish, Portuguese, Russian and Chinese.

## Roadmap

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/roadmap-dark.svg">
  <img alt="Home Twin roadmap: the floor-plan editor, the Home Assistant panel and dashboard card, the AI build, homes of several floors, devices that show in 3D what they do, the roof and the Sky island, the garden and the plot are done; the open beta is where we are; next come more devices in 3D, a live scan with the phone's LiDAR, real sunlight, the day replayed and climate on the plan" src="docs/images/roadmap-light.svg">
</picture>

<details><summary>What comes next (in no fixed order, without dates)</summary>

- **More devices in 3D**: a lock, a camera where it hangs, the robot vacuum on its real path; and finer models of the ones there today.
- **Scan with your phone**: walk through the home with the phone's camera and LiDAR, and the plan and the 3D home build as you go; walk up to a part that came out poorly and it fills in live.
- **Real sunlight**: the sun crosses the rooms by the time of day and the way the home faces.
- **The day, replayed**: drag a timeline back and watch the lights, doors, motion and temperature play out.
- **Climate on the plan**: a heat map of temperature, humidity or CO₂ room by room; energy drawn on the devices that use it.

</details>

## How it works

```
Editor (admins)  →  plan in Home Assistant  →  dashboard, cards (everyone)
draw, furnish        .storage, backed up        live 3D, control, scenes
```

Everything runs in your Home Assistant, and every computer and browser sees the same plan. The dashboard and the card never talk to our server (twin.sync.md). The editor's panel, which only administrators open, does, through the integration:

- **When it opens**: whether **Build with AI** is available; whether a newer Home Twin is out (with the editor's language, to tell what changed in it); and, if you reported a problem from this browser, whether it has an answer (by a key kept in the browser with the report). These go without your account.
- **Where Build with AI is available**: what its card shows, the example homes and the price, and whether this Home Assistant is signed in; when you open the furniture catalog or the plot's garden, your models made from photos (every 4 seconds while one is being made). Until someone signs in, that is all, and there are no models to show.
- **Once you have signed in**: your account, the pins you sent to the developer, and how your builds are going, while the start screen is open: every 3 seconds with a build at work, else once a minute. **Version history** also asks for the plans you drew on twin.sync.md.
- **For a home built with AI**: whether it has a fix to take and can be fixed with AI, when you come back to the page and at most once a minute.
- **When you sign in or buy**: your email and the code sent to it (or that you chose Google or GitHub), and the editor's language; the payment itself is on the payment provider's page.
- **When you build with AI**: the plan, the video and photos you upload, how long they are and how many (for an estimate), and the names of your areas and lights (with their maker and model), so that the rooms and lamps come linked. While you check the plan and the home: your pins as you write them, the rooms as you linked them, and the furniture you moved.
- **When you set up a fourth view for a room or device**, the editor checks the price and whether your account has had a package. It sends no rooms, devices or views in this check.
- **When you have a model made from photos**: the photos of the thing (made smaller in the browser), its name, its size and your words if you give them, whether it is for a room or the garden, and, if you link it to a sensor or a switch, what kind of reading it gives ("humidity, %") but not which entity it is or what it reads. Later the editor sends a new name, what to change, the version to restore, or a request to delete the model. Repeated requests for the same correction alert the developer.
- **When you report a problem**: your words, the pictures (a screenshot is added, you can remove it), your email if you give it, and your plan if you leave it ticked. With them go the app version, your language, theme, browser and screen size, where you are in the editor, how many rooms and floors there are, and recent errors; if you are signed in, your account's email too.
- **Usage statistics**, only after your yes.

**Usage statistics are off until you say yes**: the panel asks once in each browser, and **Settings (⋯) → Share usage statistics** turns them on or off at any time. Until then, and after a no, nothing about how the editor is used is sent. With them on, it counts how the editor is used, by a random id kept in your browser, never with your account (even when you are signed in), with no IP address and no names or places from your plan:
- which steps you take: the editor, an example, your own plan or the 3D opened, a piece of furniture placed, Build with AI opened, signed in, the payment page reached;
- which furniture you place by hand (its catalog card and the kind of room, such as "bedroom");
- how far your plan has got: the steps done, whether the Home Twin dashboard is made, and how many rooms, pieces of furniture, lights, devices and sensors it has;
- whether you click **Star on GitHub**;
- your language in the editor, and the country the request comes from;
- every half minute while the panel is open, that it still is.

<!-- sync-check: server calls account-plan builds estimate feedback health models plan-pages problems uploads visits whats-new; statistics 602edc941e51 -->

<details><summary>Where your data is</summary>

- `.storage/home_twin.plan` and `home_twin.photo*`: the plan and the photos of its floors. [Check the save status for each floor](docs/manual/versions.md#check-the-plan-and-floor-photos).
- `home_twin.previous*`: the home before you started over or opened another one. “Restore previous plan” brings it back, and the dashboard shows it while the new plan has no room.
- `home_twin.plan.format<N>`: the plan as it was before an update changed its format.
- `home_twin.ai`: the sign-in to your AI build account, for the whole home, once you have signed in from the panel. **Sign out** clears it, and removing the integration deletes it.

Removing the integration keeps the others, so reinstalling brings your home back; delete them to remove everything.

</details>

## Development

The repository holds the code and no personal data: the demo homes are made up.

- [Editor](editor/README.md): how to build, run and test it
- [Home Assistant integration](integration/README.md): how it works, a test Home Assistant in Docker, releasing a version
- [Plan format](docs/plan-format.md): the plan file and its versions
- [Code style](docs/code-style.md)

Comments and documents cite decisions as `D-056` and the like: a stable handle on the author's decision log, kept outside the repository with the rest of the product notes.

License: [GPL-3.0](LICENSE).

## Support

If Home Twin is useful to you, [give it a star on GitHub](https://github.com/Alex-2t/home-twin) ⭐ so more Home Assistant users can find it. You can also [buy me a coffee on Ko-fi](https://ko-fi.com/hometwin).

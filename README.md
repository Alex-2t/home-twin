<h1 align="center">Home Twin</h1>

<p align="center"><b>A live 3D floor plan of your home, right inside Home Assistant.</b><br>
Draw it over a photo of your plan, or let AI read the photo, and every light, door, curtain, heater and sensor shows up where it really is. No Blender, no Sweet Home 3D, no YAML.</p>

<p align="center">
<a href="https://twin.sync.md"><b>▶ Try the live demo</b></a> (no install, no account) · <a href="#install">Install</a> · <a href="docs/manual/README.md">Manual</a> · <a href="https://github.com/Alex-2t/home-twin/releases">What's new</a>
</p>

<p align="center">
<a href="https://github.com/Alex-2t/home-twin/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/Alex-2t/home-twin?label=release"></a>
<a href="https://hacs.xyz"><img alt="HACS custom repository" src="https://img.shields.io/badge/HACS-custom-41BDF5"></a>
<img alt="Home Assistant 2024.7 or newer" src="https://img.shields.io/badge/Home%20Assistant-2024.7%2B-18BCF2?logo=home-assistant&logoColor=white">
<a href="https://github.com/Alex-2t/home-twin"><img alt="Star Home Twin on GitHub" src="https://img.shields.io/github/stars/Alex-2t/home-twin?style=flat&logo=github&label=Star"></a>
<a href="https://ko-fi.com/hometwin"><img alt="Support Home Twin on Ko-fi" src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=ko-fi&logoColor=white"></a>
</p>

<img alt="Home Twin in Home Assistant: a two-storey house on the Sky island by day; a tap on Ground floor lifts the roof and the upper floor off and flies in, three doors open as their sensors do, night falls, a tap on the living room flies into it and its lamps are switched from the panel, then the house from outside under a ringed planet" src="docs/images/hero.webp">

<table>
<tr>
<td width="50%"><a href="docs/images/plan.webp"><img alt="The editor: a photo of a printed floor plan under the plan, the bedroom, the living room and the balcony already traced over it, the other rooms still on the photo, the traced rooms in 3D in the corner" src="docs/images/plan.webp"></a><br><b>Draw over a photo of your plan</b><br>Trace the rooms, doors and windows in minutes, or let AI read the photo, free.</td>
<td width="50%"><a href="docs/images/live.webp"><img alt="The same flat finished and furnished in 3D, with the home panel beside it: weather, what is on now, scenes and every room with its lights, climate and temperature" src="docs/images/live.webp"></a><br><b>Your home in 3D, live</b><br>The same flat, furnished: lights, curtains, climate and readings, room by room.</td>
</tr>
<tr>
<td width="50%"><a href="docs/images/furniture.webp"><img alt="The furniture catalog beside the 3D home: beds, sofas, wardrobes, tables and chairs, the plan in the corner" src="docs/images/furniture.webp"></a><br><b>Furnish it</b><br>Furniture in many styles: drag it onto the plan and see it in 3D at once.</td>
<td width="50%"><a href="docs/images/room.webp"><img alt="The living room up close at night, its panel with five lamps, temperature, humidity, CO2 and the air conditioner" src="docs/images/room.webp"></a><br><b>Tap a room</b><br>It flies in, by day or night, with its lamps, climate and readings to control.</td>
</tr>
<tr>
<td width="50%"><a href="docs/images/doors.webp"><img alt="The entrance hall up close by day, its front door standing open in 3D, the hall's lights and underfloor heating in the panel" src="docs/images/doors.webp"></a><br><b>Doors open when yours do</b><br>A door with a sensor opens and shuts in 3D, in its own form and colour.</td>
<td width="50%"><a href="docs/images/floors.webp"><img alt="Both floors of a two-storey house side by side by day, the whole home's panel beside them" src="docs/images/floors.webp"></a><br><b>Every floor</b><br>One at a time, stacked or side by side, and the house from outside with its roof.</td>
</tr>
</table>

<sub>The pictures are made-up homes, not anyone's; try the live demo's homes yourself.</sub>

## What you get

**See it**

- Lights glow, doors and windows with a sensor open and shut, curtains move; heaters, fans and air conditioners show what they do. Temperature, humidity and CO₂ stand in their rooms, live.
- Several floors with straight, L- and U-shaped and spiral staircases, terraces and balconies.
- The house from outside: a gable, hip, shed or flat roof that follows your walls, a balcony or a porch with a roof of its own, solar panels with the power they make now and today's energy, solar water heating with the water's temperature, a garage door that lifts with your opener, and the Sky island, where the weather and the season are yours.
- The plot around it: a fence with gates that open as yours do, paths, a garden and a pool, lamps on the outer walls and in the garden that light up with yours.
- **Step inside**: walk through the rooms at the height of your eyes.

**Control it**

- Tap a room for its lights, curtains and climate; tap a lamp in the 3D to switch it.
- Choose the angle you see when you press a room or device, like the TV wall when you press its light. The first three views per home are free. A single AI build package unlocks the rest for good.
- Scenes for the whole home, all cameras on one screen, the doorbell in a window of its own.
- In the sidebar or as a card on any dashboard. Drag the rooms into your order, make cards of your own, give the hall tablet another view.

**Make it yours**

- Trace rooms, walls, doors and windows over a photo of your floor plan, or let AI read the photo for free.
- Furniture in many styles, and a look for the whole home in one tap.
- A 3D model of your own thing, made by AI from your photos, with its sensor's numbers on it: the first for the rooms and the first for the garden are free.
- The lights, switches, curtains, climate devices and sensors you already have in Home Assistant, linked to your areas.

**Keep it yours**

- The plan lives in Home Assistant and in its backups. No account needed, and the plan goes to our server only if you build with AI or report a problem: [what is sent, and when](#how-it-works).
- Older wall tablets keep up: the 3D picture (Auto, Realistic, Light, Economy) steps down by itself on a slow device.
- English, German, French, Spanish, Italian, Dutch, Danish, Polish, Portuguese, Russian and Chinese.

How each part works: the [manual](docs/manual/README.md).

## Install

[![Open Home Twin in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Alex-2t&repository=home-twin&category=integration)

1. **Download** Home Twin, then restart Home Assistant:
   - **HACS** ([how to install HACS](https://hacs.xyz/docs/use/download/download/)): the button above, or HACS → ⋮ → **Custom repositories** → `https://github.com/Alex-2t/home-twin`, type **Integration**.
   - **Home Assistant 2026.11 and newer**: Marketplace → **Add from link** → `https://github.com/Alex-2t/home-twin`.
2. **Settings → Devices & services → Add integration → Home Twin**, then **Draw your home**.
3. At the end of the setup, **Add to dashboard**: your home gets its own dashboard in the sidebar. An update later comes through HACS or the Marketplace; restart Home Assistant after it.

<details><summary>Manual install, the card on other dashboards</summary>

- **Manual**: download `home_twin.zip` from the latest release, unzip it into `config/custom_components/home_twin`, restart Home Assistant.
- **The card** on any dashboard: `type: custom:home-twin-card`. There it is a compact window into the home, and a tap opens the whole home. For a home of several floors, `floor: Upstairs` (the floor's name) opens it on that floor.
- Later, the editor is **Home Twin** in the sidebar (or Settings → Devices & services → Home Twin → Configure).

</details>

## Build with AI

Upload a photo of your floor plan, and the walls, rooms, doors and windows are drawn for you, **free** once per account. Add one video walk through the home, and the furniture is put in its place too (with a paid package). In Home Assistant it also links the rooms to your areas and places your curtains and air conditioners. Something is wrong? Put a pin on it and say what: AI corrects the walls, doors, windows and furniture, also later with **Fix with AI**. The photos and video go to our server for processing and are kept with your account: [terms](https://twin.sync.md/terms), [privacy](https://twin.sync.md/privacy).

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

- **Beta.** Please report rough edges in [Issues](https://github.com/Alex-2t/home-twin/issues) with your Home Assistant version, browser and a screenshot.
- Home Assistant 2024.7 or newer, and a browser with WebGL: Safari 16.2 (iOS and iPadOS 16.2), Chrome 111, Firefox 113 or newer; an older one is told so. Drawing is easiest with a mouse; watching works on any phone or tablet, and two fingers zoom the plan.
- The editor is for administrators; the dashboard and the card are for everyone in the home (only administrators change scenes and layout).
- Your lights are placed by you, step by step, also after an AI build: it hangs the lamps it sees, and you say which light each one is. The AI reads a plan of several floors floor by floor and takes one floor's video at a time.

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
- **When you have a model made from photos**: the photos of the thing (made smaller in the browser), its name, its size and your words if you give them, whether it is for a room or the garden, and, if you link it to a sensor or a switch, what kind of reading it gives ("humidity, %") but not which entity it is or what it reads. Later: a new name, what to change, or that you deleted it.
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

- `.storage/home_twin.plan` and `home_twin.photo*`: the plan and the photos of its floors.
- `home_twin.previous*`: the home before you started over or opened another one. “Restore previous plan” brings it back, and the dashboard shows it while the new plan has no room.
- `home_twin.plan.format<N>`: the plan as it was before an update changed its format.
- `home_twin.ai`: the sign-in to your AI build account, for the whole home, once you have signed in from the panel. **Sign out** clears it, and removing the integration deletes it.

Removing the integration keeps the others, so reinstalling brings your home back; delete them to remove everything.

</details>

## Support

Home Twin is free and open. Want the roadmap sooner? [Buy me a coffee on Ko-fi](https://ko-fi.com/hometwin). A ⭐ on GitHub helps too: it is how others find Home Twin.

## Development

The repository holds the code and no personal data: the demo homes are made up.

- [Editor](editor/README.md): how to build, run and test it
- [Home Assistant integration](integration/README.md): how it works, a test Home Assistant in Docker, releasing a version
- [Plan format](docs/plan-format.md): the plan file and its versions
- [Code style](docs/code-style.md)

Comments and documents cite decisions as `D-056` and the like: a stable handle on the author's decision log, kept outside the repository with the rest of the product notes.

License: [GPL-3.0](LICENSE).

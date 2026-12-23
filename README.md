<h1 align="center">Home Twin</h1>

<p align="center"><b>A live 3D floor plan of your home, right inside Home Assistant.</b><br>
Draw it over a photo of your plan, or let AI read the photo, and every light, door, curtain and sensor shows up where it really is. No Blender, no Sweet Home 3D, no YAML.</p>

<p align="center">
<a href="https://twin.sync.md"><b>▶ Try the live demo</b></a> (no install, no account) · <a href="#install">Install</a> · <a href="https://github.com/Alex-2t/home-twin/releases">What's new</a>
</p>

<p align="center">
<a href="https://github.com/Alex-2t/home-twin/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/Alex-2t/home-twin?label=release"></a>
<a href="https://hacs.xyz"><img alt="HACS custom repository" src="https://img.shields.io/badge/HACS-custom-41BDF5"></a>
<img alt="Home Assistant 2024.7 or newer" src="https://img.shields.io/badge/Home%20Assistant-2024.7%2B-18BCF2?logo=home-assistant&logoColor=white">
<a href="https://github.com/Alex-2t/home-twin"><img alt="Star Home Twin on GitHub" src="https://img.shields.io/github/stars/Alex-2t/home-twin?style=flat&logo=github&label=Star"></a>
<a href="https://ko-fi.com/hometwin"><img alt="Support Home Twin on Ko-fi" src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=ko-fi&logoColor=white"></a>
</p>

<img alt="Home Twin in Home Assistant: a furnished loft in 3D; a tap on the living room flies into it, its lights go off and on one by one and all together, then the home switches from night to day and back" src="docs/images/hero.webp">

<table>
<tr>
<td width="33%"><a href="docs/images/plan.webp"><img alt="The editor: a two-storey family house's ground floor drawn as rooms, walls, doors and windows with their areas, the lights placed, a small live 3D in the corner" src="docs/images/plan.webp"></a><br><b>Draw it in minutes</b><br>Rooms, walls, doors and windows over a photo of your plan, sizes in metres.</td>
<td width="33%"><a href="docs/images/furniture.webp"><img alt="The furniture catalog beside the plan: beds, sofas, tables and chairs to drag into the rooms" src="docs/images/furniture.webp"></a><br><b>Furnish it</b><br>A catalog of furniture, dragged into place.</td>
<td width="33%"><a href="docs/images/live.webp"><img alt="The home in 3D with the home panel: weather, what is on now, scenes, every room with its lights, climate and temperature" src="docs/images/live.webp"></a><br><b>See it live</b><br>Lights, climate, open windows and readings, room by room.</td>
</tr>
<tr>
<td width="33%"><a href="docs/images/night.webp"><img alt="The same home at night: the rooms with their lights on glow, the others are dark" src="docs/images/night.webp"></a><br><b>Day and night</b><br>By the sun, with every lamp lit as it is at home.</td>
<td width="33%"><a href="docs/images/room.webp"><img alt="The living room up close at night, its panel with five lamps, temperature, humidity, CO2 and the air conditioner" src="docs/images/room.webp"></a><br><b>Tap a room</b><br>It flies in, with its lamps, climate and readings to control.</td>
<td width="33%"><a href="docs/images/floors.webp"><img alt="Both floors of the house side by side at night, the whole home's panel beside them" src="docs/images/floors.webp"></a><br><b>Several floors</b><br>Staircases and terraces; one floor, stacked or side by side.</td>
</tr>
</table>

<sub>The pictures are a made-up two-storey house from the live demo; try it there yourself.</sub>

## What you get

- **The whole home at a glance**: lights glow, doors and windows open, temperature, humidity and CO₂ in their rooms, live.
- **Tap a room to control it**: its lights, curtains and climate in a panel beside the 3D; scenes for the whole home.
- **A plan in minutes**: trace rooms, walls, doors and windows over a photo of your floor plan, or let AI read the photo for free.
- **Homes of several floors**: staircases, terraces and balconies; one floor at a time, stacked or side by side.
- **Furnished and yours**: a furniture catalog, and the lights, curtains, climate devices and sensors you already have in Home Assistant, linked to your areas.
- **Runs locally**: the plan lives in Home Assistant and in its backups. No account needed, and the plan goes to our server only if you build with AI or report a problem.
- **Fast on older tablets**: the 3D picture (Auto, Realistic, Light, Economy) steps down by itself on a slow device.
- **In your language**: English, German, French, Spanish, Italian, Dutch, Danish, Polish, Portuguese, Russian and Chinese.

## Install

[![Open Home Twin in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Alex-2t&repository=home-twin&category=integration)

1. **Download** Home Twin, then restart Home Assistant:
   - **HACS** ([how to install HACS](https://hacs.xyz/docs/use/download/download/)): the button above, or HACS → ⋮ → **Custom repositories** → `https://github.com/Alex-2t/home-twin`, type **Integration**.
   - **Home Assistant 2026.11 and newer**: Marketplace → **Add from link** → `https://github.com/Alex-2t/home-twin`.
2. **Settings → Devices & services → Add integration → Home Twin**, then **Draw your home**.
3. At the end of the setup, **Add to dashboard**: your home gets its own dashboard in the sidebar.

<details><summary>Manual install, the card on other dashboards</summary>

- **Manual**: download `home_twin.zip` from the latest release, unzip it into `config/custom_components/home_twin`, restart Home Assistant.
- **The card** on any dashboard: `type: custom:home-twin-card`. There it is a compact window into the home, and a tap opens the whole home. For a home of several floors, `floor: Upstairs` (the floor's name) opens it on that floor.
- Later, the editor is **Home Twin** in the sidebar (or Settings → Devices & services → Home Twin → Configure).

</details>

## How it works

```
Editor (admins)  →  plan in Home Assistant  →  dashboard, cards (everyone)
draw, furnish        .storage, backed up        live 3D, control, scenes
```

Everything runs in your Home Assistant, and every computer and browser sees the same plan. The panel talks to our server through the integration. Each time it opens, it checks that **Build with AI** is available, asks whether a newer Home Twin is out, and, if you reported a problem from this browser, whether it has an answer (by a key kept in the browser with the report). Where Build with AI is available, the panel also loads what its card shows: the example homes, the price and, once you have signed in, your account and your builds; for a home built with AI, it asks whether the developer fixed its pins. Usage statistics are off until you say yes: the panel asks once in each browser, and **Settings (⋯) → Share usage statistics** turns them on or off at any time. Until then, and after a no, nothing about how the editor is used is sent. With them on, it counts how the editor is used, by a random id kept in your browser, never with your account (even when you are signed in), with no IP address and no names or places from your plan:
- which steps you take;
- which furniture you place by hand (its catalog card and the kind of room, such as "bedroom");
- how far your plan has got: the steps done, whether the Home Twin dashboard is made, and how many rooms, pieces of furniture, lights, devices and sensors it has;
- whether you click **Star on GitHub**;
- your language in the editor, and the country the request comes from;
- every half minute while the panel is open, that it still is.

Your plan, photos and names go there only when you build with AI or report a problem.
<!-- sync-check: server calls account-plan builds estimate feedback health plan-pages problems uploads visits whats-new; statistics 602edc941e51 -->

<details><summary>Where your data is</summary>

- `.storage/home_twin.plan` and `home_twin.photo*`: the plan and the photos of its floors.
- `home_twin.previous*`: the home before you started over or opened another one. “Restore previous plan” brings it back, and the dashboard shows it while the new plan has no room.
- `home_twin.plan.format<N>`: the plan as it was before an update changed its format.
- `home_twin.ai`: the sign-in to your AI build account, for the whole home, once you have signed in from the panel.

Removing the integration keeps them, so reinstalling brings them back; delete them to remove everything.

</details>

## Build with AI

Upload a photo of your floor plan, and the walls, rooms, doors and windows are drawn for you, **free**. Add one video walk through the home, and the furniture is put in its place too (with a paid package). In Home Assistant it also links the rooms to your areas and places your curtains and air conditioners. The photos and video go to our server for processing and are kept with your account: [terms](https://twin.sync.md/terms), [privacy](https://twin.sync.md/privacy).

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
- Lights are placed by you, step by step, also after an AI build. The AI reads a plan of several floors floor by floor and takes one floor's video at a time.
- Not drawn yet: the outside of the house (facade, roof, plot).

## Roadmap

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/roadmap-dark.svg">
  <img alt="Home Twin roadmap: the floor-plan editor, the Home Assistant panel, the dashboard card, the AI build and homes of several floors are done; the first release is next; after it come more devices in 3D, a live scan with the phone's LiDAR, the outside, real sun and weather, the day replayed, climate on the plan, people and motion" src="docs/images/roadmap-light.svg">
</picture>

<details><summary>What comes after the first release (in no fixed order, without dates)</summary>

- **More devices in 3D**: more kinds of devices come alive in the model (a TV, a fan, a purifier, a washing machine, a lock, a camera, a garage door), and the ones there today get finer 3D models.
- **Scan with your phone**: walk through the home with the phone's camera and LiDAR, and the plan and the 3D home build as you go; walk up to a part that came out poorly and it fills in live.
- **The outside**: the facade, the roof and the plot, with outdoor lights, gates and sensors where they really are.
- **Real sun and weather**: the light follows the real time of day, the home's orientation and the sky.
- **The day, replayed**: drag a timeline back and watch the lights, doors, motion and temperature play out.
- **Climate on the plan**: a heat map of temperature, humidity or CO₂ room by room; energy drawn on the devices that use it.
- **People and motion**: rooms light up where someone is; the robot vacuum moves along its real path.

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

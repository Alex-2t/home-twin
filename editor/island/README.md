# Sky Island

## Home Twin editor

Run `npm run build` from `editor/` and serve `dist/` on localhost.
In the standalone editor or the Home Assistant panel, open **Environment** and select
**Sky island**. Open **Time and weather** (**Time of day** when weather is off) and drag the timeline to preview a full day
using the home's time zone in Home Assistant or the device clock in the standalone editor. Click **Now** to resume live updates. The slider
never changes the saved dashboard. **Night creatures** switches between **Dreams**
and **Starry sky**. **Santa’s sleigh** is optional per dashboard. It follows the island clock
and stays hidden when the device requests reduced motion.
Older projects open in **Standard view** by default.

Use **New dashboard** to give another view of the same home a name. Each dashboard
keeps its own display mode and night scene. **Preview** opens the selected one.
In the Home Assistant panel, **Add to dashboard** publishes it to the sidebar.
The original dashboard keeps its address. A named dashboard uses its stable ID
in the card's `dashboard` setting and its own `home-twin-3d-<id>` address.

The Home Assistant panel and card use `hass.config` for location and time zone.
If the coordinates are unavailable, they use `zone.home` and then the schedule
from `sun.sun`. The standalone editor follows the example's schedule and the device clock.
North points to the top of the plan unless the project already has a saved orientation.
Neither the panel nor the card needs the viewer's location or stores HA coordinates.

Open **Preview** in **Auto**. With a location, SunCalc uses the current instant
and the home's coordinates to calculate the sun and moon locally. The light
direction is fixed relative to the plan, including inside rooms. The sky uses
a compressed arc to keep the disc in view above the island. Light intensity,
colour, moon phase and twilight change over the day. The preview updates
once a minute and when the tab becomes visible. The forecast uses the same
sunrise and sunset times. Other demo weather data still comes from the profile.

Without coordinates the editor approximates the arc using the demo weather
profile's sunrise and sunset, or 07:00 to 19:00 local time without a profile.
The existing day/night control can override Auto. Birds fly during the day.
After sunset, **Dreams** adds a ringed planet and a herd of original animated
creatures. **Starry sky** keeps the night quiet.

The landscape adjusts to the bounds of the current model. It uses the existing
controls, walls, storeys, furniture, lighting and roof generator. The **Roof** section
in **Environment** changes the same model for all dashboards. Leave the roof
unset for a cutaway. Choose a floor or room to see the interior. The home button brings the island back.

The island uses temporary chalet finishes. The interior uses Home Twin's
wall finish shader, with paneling, plaster and tiles by room type. Exterior
boards, shutters and window boxes follow the plan openings and hide with
each facade in cutaway views. Leaving the island restores the original wall
finishes and roof trim. The plan file and undo history keep their original finishes.

The existing 3D picture settings control the number of walkers, foliage, mist,
water spray, terrain shadows and sky resolution.

| Picture | Walkers | Target ambient frames per second |
| --- | ---: | ---: |
| Realistic | 6 | 60 |
| Light | 4 | 30 |
| Economy | 2 | 20 |

Auto starts the scenery at Light on a coarse pointer and respects lower picture
levels. Camera motion and explicit updates bypass the ambient frame cap. The
standalone view pauses when hidden. Reduced motion freezes the outdoor animations.

The old `?island` and `?dream` links preview the automatic island when a
project has no saved choice. Try `?island&lang=ru#/example/family-house/preview`.
The local demo shortcut `?island&lang=ru#/example/demo/preview` needs the owner's
local demo build. Keep builds with private example data local.

The textures are bundled with the standalone editor. The scenery loads on first use.
The Home Assistant panel and dashboard card share `island-textures.js`. Only
projects showing the island fetch it. A card configured to open a specific
floor keeps that choice.

## Weather and animation

**Weather effects** follows the same current condition as the dashboard.
The editor's weather icons simulate conditions without writing them to the plan.
Click **Now** in the weather row to return to live weather. Close the section to resume live time and weather.
Rain and snow share one instanced draw call. The sky pass bakes the cloud cover,
and fog lifts the existing mist. The scene keeps its usual sky without a weather source.

The island animates while visible, respecting reduced motion. Hidden tabs and
offscreen cards pause. Screen sleep and wake belong to the dashboard or device.

With the camera at rest the renderer caches the actual home and terrain in
color and depth, including a margin for the vertical drift. The sky, wildlife,
water, airflow and moving appliances render separately. The cache uses up
to about 34 MB for the two textures and is released when the view is hidden or closed.
Camera movement and changes to the model or light use the full scene again.

## Original standalone study

This standalone Home Twin study uses the two floors of the family-house example.
The facade reads the example's openings and ceiling height. Its dimensions, timberwork,
roof and landscape are designed for that particular house. The floor buttons open
the editor's 3D view of each furnished storey. There is no live Home Assistant connection.

Run these commands in `editor/` with the project's dependencies installed.
The regular build prepares the generated modules under `src/gen/` on a fresh checkout.

```sh
npm run build
node island/build.mjs
```

Open `dist/island/index.html` in a WebGL 2 browser. The file includes its own textures
and scripts. The standalone study uses a custom chalet facade and its own perspective camera.

Drag to orbit, scroll or pinch to zoom. Choose a lighting preset on the island,
use the bottom controls to show either floor and use H to hide or restore controls.
A tap also restores hidden controls. Pause freezes the outdoor animation.

## Textures

The five local WebP files come from the earlier Home Twin outside pilot.
It used these CC0 Poly Haven assets, resized and with the lawn recolored.

- [Cliff Side](https://polyhaven.com/a/cliff_side) for cliff color and normals
- [Leafy Grass](https://polyhaven.com/a/leafy_grass) for ground cover
- [Mossy Rock](https://polyhaven.com/a/mossy_rock) for moss
- [Roof Slates 02](https://polyhaven.com/a/roof_slates_02) for roof tiles

# Troubleshooting

What to do when something in Home Twin does not work as expected: a message you see, a lamp that does not answer, a 3D
picture that is missing or slow. Each part points to the page that tells more.

## Tell us about a problem

1. Click the bug button beside **Saved** at the top right (**Report a problem**). It shows where the editor can reach
   Home Twin's service.
2. Say what happened, add pictures if they help, and leave **Attach my plan** ticked so the developer sees your home.
3. Send it. The line above **Cancel** says what else goes with it: the app version, your browser and the like.

An answer from the developer shows in the editor the next time you open it, in the browser you sent the report from:
the key to the answer is kept there. You can also open an
[issue on GitHub](https://github.com/Alex-2t/home-twin/issues).

## The plan is not saved

In Home Assistant, click or tap the status at the top right to
[check the plan and each floor photo](versions.md#check-the-plan-and-floor-photos).

- **Offline** means the editor lost its connection. The details show **No connection**. Keep the editor open in the
  same browser while you reconnect. Check for **Saved** before closing it.
- **Saved on this device** means a local copy of the plan is waiting to sync. If Home Assistant already confirmed
  the plan, the house menu can still say **Plan saved** while you are offline.
- **Photo issue** takes priority over **Offline**. Check **Floor photos** to find the affected floor and see what went
  wrong. The plan itself may already be saved.
- **Not saved** takes priority over both warnings. Check for a conflict with another window, a newer version of
  Home Twin or a plan that Home Assistant refused to save.

On twin.sync.md, point at **Not saved** to see why. If the browser cannot store the plan, the tooltip reads
**Could not save the plan in this browser. Download the plan file.** You may also see this message in the save
details in Home Assistant. In either case, open the house menu and choose **Save to file**. Keep a separate copy
of each photo. The plan file does not include them.

**The plan was changed in another window.** The plan in Home Assistant was saved from another browser, tab or person
while you worked. **Load from HA** opens that plan and drops what you changed here; **Keep mine** saves yours over it.
See [Versions and backups](versions.md#two-windows-at-once).

**Home Twin was updated** with **Reload**: Home Assistant now has a newer Home Twin, or a newer Home Twin saved the plan
in another window. Click **Reload**. Until you do, this editor does not save over a plan of the newer kind.

Opened another plan or an example by mistake? **Restore previous plan** in the menu behind the house button brings back
the one you had (see [Start a home](start.md#start-over-or-open-another-plan)). A step back: ⌘Z / Ctrl+Z.

## The 3D does not show or stops

- **“Hall” overlaps “Kitchen” — 3D on hold** (with your rooms' names) at the bottom of the plan: the 3D waits until the
  plan can be built. Click the note to select the room, then fix it or undo. A room that overlaps another, crosses
  itself, or has a side under 5 cm stops the 3D. See [Walls and rooms](walls-and-rooms.md).
- **Walls failed to build — 3D shows the previous plan**: undo your last change (⌘Z / Ctrl+Z) and try it another way.
- **This browser is too old for Home Twin**, with **It needs Safari 16.2 (iOS 16.2), Chrome 111 or newer. Update this
  device or use another one.** It shows in place of the panel, the card or the editor, often on a wall tablet left on an
  old iOS. Update the tablet, or use another one.

## The 3D is slow

The picture quality starts at **Auto**, which steps down by itself when the 3D cannot keep up, and says so:

- **The 3D was slow here: the picture is now lighter.**
- **No graphics card in this browser: the 3D picture is simplified.** The browser draws without the graphics card; in
  its settings, turn on hardware acceleration.
- **The 3D stopped: reload the page, the picture will be lighter.** Reload the page.

On an old tablet, pick a lighter picture yourself. See [The 3D view](3d-view.md).

## A lamp or device does not answer

After a tap, a tile says **Turning on…** while it waits for Home Assistant, and **No response** when the device has not
changed after 8 seconds, or Home Assistant refused the command. Home Twin only sends the command: check the device in
Home Assistant (its power, its Zigbee or Wi-Fi connection, its integration). The tile shows the state again once the
device answers.

## Something is missing in the editor

A light, switch, device or sensor shows in the editor's lists only when, in Home Assistant, it is not hidden and has no
entity category (settings and diagnostics are left out). A switch also needs an area, its own or its device's. A light,
device or sensor without one is listed under **No area**.

Then link the room to that area in **Link rooms** (see [Rooms and areas](areas.md)) and place it in its step:
[Lights](lights.md), [Switches and smart plugs](switches.md), [Devices](devices.md), [Sensors](sensors.md). A device
added to Home Assistant later shows up in the list, ready to place.

## The AI build

**No connection to our server** with **We keep trying. Your build is not lost.**: our server is being restarted or your
connection dropped. Leave the page open: it asks again every two seconds and goes on by itself. Other questions about
the build: [The AI build](ai-build.md).

## Questions

**My smart plug shows up as a light.** Tell Home Twin what it powers: see
[Switches and smart plugs](switches.md#move-a-switch-between-lights-and-devices).

**A lamp is on in Home Assistant but dark in 3D.** Check in **Lights** that the lamp is placed and linked to that light.
See [Lights](lights.md).

**My wall tablet shows nothing.** Update its browser to Safari 16.2 (iOS 16.2) or Chrome 111 or newer, or use another
tablet.

**I lost my plan.** Look in **Version history** on the start screen or in the menu (see
[Versions and backups](versions.md)), and try **Restore previous plan**.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

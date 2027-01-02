# Versions and backups

Home Twin saves your plan by itself after every change: there is no save button. Each change can be undone, and copies
of the plan are kept along the way in **Version history**, so you can go back to an earlier plan. Version history and
the other file commands are in the menu behind the house button at the top left of the editor. This page tells where the
plan is kept, what is kept when, and how to bring an earlier plan back.

<!-- picture: the Version history window, the list of versions with thumbnails on the left, one version large on the right with Restore this version -->

## Where your plan is kept

**In Home Assistant** (the Home Twin panel), the plan is kept by Home Assistant, in its storage, with the plan photo
beside it. Changes go there automatically when connected. The dashboard cards show it at once, on every device. Home
Assistant's backups take the plan and its photo with them, because they are in Home Assistant's configuration folder.
The browser keeps a copy too, so changes made while Home Assistant cannot be reached are not lost.

**On twin.sync.md**, the plan and its photo are kept in this browser only. Clearing the site's data in the browser
removes them. While you are signed in with an account (the one the AI build uses), your own plan also goes to your
account a few seconds after each change; the plan photo stays in the browser. An example you play with is never sent. In
Home Assistant, signed in with the same account, that plan shows in **Version history** under **In your account** (see
below).

## Check the plan and floor photos

In the Home Assistant editor, click or tap the status at the top right, or focus it and press Enter.
The house menu shows the same result. Open the details to check **Floor photos** for each floor.
For example, after adding a basement photo, the plan may already say **Plan saved** while the photo
still says **Saving…**. Wait for **Saved** before closing the editor. A floor with no image says **No photo**.
If you switch floors during an upload, return to the original floor to see the new drawing.
It can appear before Home Assistant has saved it. Check **Floor photos** before closing the tab.
Use **Close** or Escape to return.

- **Photo issue** means a photo operation failed. Under **Floor photos**, the affected floor's
  name appears next to its ID. For example, in `Ground · ground`, `ground` is the ID in the plan file.
  **Floor ID rejected** means Home Assistant refused that floor. Automatic retries stop. Check the
  original file and the installed integration before trying again.
- **Photo unavailable** means Home Twin could not read the photo. A drawing may still be saved
  even if the background looks empty. Check the home and floor, then resolve any **Floor ID rejected**
  warning. Reopen the plan and check **Floor photos** again before replacing the drawing.
  For example, if Ground now shows **Saved**, select Ground in **Plan** to check the original drawing.
- **Could not upload the photo.** means the image did not reach Home Assistant. If a replacement
  fails, moving it on screen leaves the saved image in its original position. In **Plan**, select
  the floor, open **Rooms** and use **Background** → **⋯** → **Replace…** to try a smaller image.
  Wait for **Saved** before relying on the new position.
- **Could not save the photo position.** means the image alone is not enough to show the background
  where you placed it. For example, after reopening the plan, Ground may have no background or
  show the last confirmed position. Open **Plan**, choose the affected floor and expand **Rooms**.
  Use **Plan photo as background** to add the image again if it is missing. If the old position
  is still visible, use **Rotate and move photo** to adjust it. Check **Floor photos** for **Saved**
  after Home Assistant confirms the position. Reloading alone does not retry a rejected change.
- If removal stops for **Previous plan**, a newer photo stays in place. Closing the details leaves
  the warning visible.
- **Offline** means the connection was lost. **Saved on this device** refers to the local plan copy.
  Keep this browser open and reconnect. Pending changes are sent again. A plan already confirmed by
  Home Assistant still shows as saved in the details. If you reopen the editor after moving
  a photo offline, it sends the move only if the same image is still on that floor. For example,
  if someone replaced the Ground photo, check the new image before moving it again.
  If you removed Basement while offline, reopen the same home in the same browser. After the
  plan saves, the editor retries the removal for the original photo only. Check **Floor photos**
  for **Could not remove the photo.** if the image changed.

In the browser editor outside Home Assistant, rest the pointer on the mark to see where the plan is kept.

| It shows        | What it means                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Saved**       | All changes are kept: **The plan is saved in Home Assistant**, or **The plan saves automatically in this browser** |
| **Draft saved** | The same, while lamps placed for you still wait for you to confirm them: see [Lights](lights.md)                   |
| **Not saved**   | Something stopped the saving; the tooltip says what (below)                                                        |

When it says **Not saved**:

- **The plan was changed in another window.** See [Two windows at once](#two-windows-at-once).
- **Home Twin was updated**: Home Twin in Home Assistant is newer than this open editor. Click **Reload**. Until then
  this editor saves nothing, so that it does not spoil a plan the newer version wrote.
- **Could not save the plan in this browser. Download the plan file.** The browser refused to keep it (it can be full,
  or a private window). Use **Save to file** now.

## Undo and redo

- Undo: ⌘Z / Ctrl+Z, or the arrow at the top right. Redo: ⇧⌘Z / Ctrl+Shift+Z, or ⌘Y / Ctrl+Y.
- Up to 200 steps per plan are kept, also after a reload.
- Arrow-key presses on one thing less than a second apart are one step.
- An undo that goes back to a step made on another floor shows that floor and says so: **Switched to {0}: that step was
  there.**
- Undo leaves the Preview scenes and the dashboard's layout as they are now.

The steps are kept in this browser, also in Home Assistant: another computer or tablet has its own. The browser keeps
the steps and the versions of the six plans you opened last; an older plan loses them.

## Version history

1. Click the house button at the top left.
2. Click **Version history**. On a return visit, the start screen has **Version history** under your plan too.
3. Click a version in the list. The right side shows it large, with its rooms' names, when it was kept, and how many
   rooms, items and lights it has.
4. Click **Restore this version**, or double-click the version in the list.

The first row, **Now**, is the plan as it is. With the keyboard, ↑ and ↓ move in the list and Esc closes the window.

A version is kept:

- **After a step of the guided setup**, done or left for later, for example "Step “Rooms”".
- **Before a big change**, named for it:

| Kept as                               | Before you                                                        |
| ------------------------------------- | ----------------------------------------------------------------- |
| **Before deleting a room**            | delete a room                                                     |
| **Before merging rooms**              | join two rooms: **Remove wall**, then **One room**                |
| **Before rotating the plan**          | use **Rotate plan with photo**                                    |
| **Before adding a staircase**         | add a staircase                                                   |
| **Before changing the roof**          | put a roof on a house that has none, or click **Remove the roof** |
| **Before auto-placing lights**        | click **Auto-place** in **Lights**                                |
| **Before auto-placing devices**       | click **Place automatically** in **Devices**                      |
| **Before recommended sensors**        | click **Place automatically** in **Sensors**                      |
| **Before opening a file**             | open a plan file with **Open from file…**                         |
| **Before the home built by AI**       | take the home an [AI build](ai-build.md) made                     |
| **Before the plan from your account** | take a plan with **Take this plan**                               |
| **Before restoring a version**        | restore an older version                                          |

- **Autosave**: after every third change, or after the first change once the latest version is 10 minutes old. When the
  editor opens, the plan as you left it last time is kept as one as well.

Moving a background counts as a change even if all rooms stay the same. For example, on Ground use
**Rotate and move photo** to line up a wall, finish the move and open another file for the same home.
In **Version history**, choose **Before opening a file** and **Restore this version** to return to
the position just before the import. This works while Ground still uses the same image. Versions
store its position, scale and rotation and do not keep a copy of the image.

A version the same as the one before it is not kept again. Versions are kept only once the plan has a room. Each plan
keeps up to 100; past that, the autosaves that are closest together go first, so the last hour stays complete and older
work thins out. Versions are kept in this browser, as the undo steps are. With no versions yet the window says **No
versions yet. They appear on their own: after wizard steps, before big changes and every few edits.**

## Bring back a version

Restoring is a change like any other:

- The plan as it was just before is kept as **Before restoring a version**.
- A note says **Version restored.** Click **Undo** in it, or press ⌘Z / Ctrl+Z, to go back.
- If the same plan photo is still on the floor, it goes back to where it lay in that version.
  For example, restoring a Ground version from Basement opens Ground and restores its background.
  Even if both floors use the same drawing, moving it now changes only Ground.
  Choose **Undo** to return to Basement with the position it had just before the restore.
  **Redo** returns to Ground.
- The Preview scenes and the dashboard's layout stay as they are now. The restored plan uses the
  [units of the current editor](start.md#metres-or-feet).

## Restore previous plan

Starting a new home does not throw the old one away. Before your plan is replaced, it goes aside with its plan photo:
when you start a new plan on the start screen (**New plan…** in the menu, then **From scratch** or **Over a plan
photo**), open a plan file of another home, open an example or another home to look at, or take a home an AI build made.

**Restore previous plan** swaps them back. It is in the menu behind the house button, on the start screen, and at the
bottom of **Version history**. It swaps both ways: the plan open now goes aside in its place. An empty plan and an
example you have not changed are not put aside, so they never push your own plan out. One plan is kept aside at a time.

Opening an example says **“{0}” is open. Your plan is saved.** with **Restore my plan**, which does the same.

In Home Assistant the plan put aside is kept by Home Assistant, so any browser brings it back. While the new plan has no
room yet, the dashboard keeps showing the home from before.

## Save and open a plan file

Open the house menu and choose **Open from file…**. A home can use its own floor IDs, for example
`ground` and `basement`. These codes link each floor to its rooms and photos. Names shown in the
editor can be in any language. Each ID must be unique within the plan and contain 1–64 English
letters, digits, underscores or hyphens. Capitalization matters. Old single-floor plans can omit the floor.
If you see **Check the floor IDs. The current plan is unchanged.**, correct the file and all references
to the affected floors, or choose another file. The editor has kept the open plan, photos and versions.
For example, if two floors use `ground`, open a corrected copy with `ground` and `basement`.
If the next file also fails, check the new warning.
In Home Assistant, check **Saved** separately to confirm the plan and its photos reached the server.
If you see **Could not keep the previous plan. Try again.**, the current plan stays open.
Check the connection and the save status. Once the plan and its photos are saved, use
**Open from file…** again.

In the standalone editor, the browser remembers photos by home ID and floor ID. For example,
open a second home with a `Ground` floor. It starts without a background unless this browser
already has one for that home and floor. Add a drawing with **Rooms** → **Plan photo as background**,
then use **Open from file…** to reopen the first home. Its Ground drawing stays in place.
Renaming a copy of a file keeps the same IDs, so both files still use the same photos.
Older photos without a home ID stay with matching floors of the plan saved in this browser at upgrade.

- **Save to file** downloads the plan as `plan.json`. The plan photo is not in it.
- **Open from file…** opens a `plan.json`. The plan open now is kept as **Before opening a file**, and when the file is
  another home's, your plan goes aside for **Restore previous plan**.
- A file that is not a plan: **This isn't a plan file.** A plan from a newer Home Twin: **This home was made in a newer
  version of Home Twin. Update Home Twin to open it.**

A plan file moves a home between twin.sync.md and Home Assistant, or between two Home Assistants. Its format is in
[Plan file format](../plan-format.md).

If you pick the wrong file, your current plan stays open. You can try again without pressing **Got it**. Open the
house menu, choose **Open from file…** and select a valid plan. For example, if you picked an unrelated JSON file,
choose the `plan.json` you downloaded with **Save to file**. When the plan opens, the earlier file error disappears.
Cancelling the file picker leaves your plan and the message as they were.

## In your account

Where you are signed in with an account, **Version history** lists under **In your account**:

- In Home Assistant, each plan you drew on twin.sync.md while signed in, as **Drawn on twin.sync.md**. **Take this
  plan** makes it your plan here; the plan before is kept as **Before the plan from your account**, and a note offers
  **Undo**. The lights, sensors and devices of the website's example Home Assistant that your Home Assistant does not
  have are left out.
- Your AI builds, each with its picture. **Open to check** or **Open** takes you to the build: see
  [The AI build](ai-build.md).

## Two windows at once

In Home Assistant, Home Twin sees when the plan was changed elsewhere: in another browser or tab, or by another person.
At its next save the editor says **The plan was changed in another window.**:

- **Load from HA**: reloads the editor with the plan Home Assistant has. What you changed here since is dropped.
- **Keep mine** writes this editor's plan over the one in Home Assistant. The editor then retries
  pending floor photo changes. For example, if you renamed the plan and moved the Ground photo
  offline, choose **Keep mine**, wait for **Saved**, then reopen **Plan** and check `Ground`.
  The name and position should both return. A move cannot overwrite a different image that
  someone uploaded in the meantime. In that case **Photo issue** stays visible when the
  replacement appears. Check the new drawing before using **Rotate and move photo** again.

The question stays until you answer it. A window that only showed another floor changed nothing and does not bring it up.

The same question comes when the editor opens with changes that never reached Home Assistant (no connection, or the tab
was closed) and the plan in Home Assistant has changed since. When it has not changed, those changes are sent.

On twin.sync.md, tabs of the same browser do not warn each other. Work in one tab at a time: the plan saved last is the
one the next visit opens.

## Good to know

- Undo steps and versions are per browser, also in Home Assistant. A plan file, Home Assistant's backups and, on
  twin.sync.md, your account are the copies that leave the browser.
- When an update of Home Twin changes the plan file's format, Home Assistant keeps the plan as it was before in its
  storage. The editor has no button for it.
- A new plan starts its own undo steps and versions. The old plan's come back with it through **Restore previous plan**,
  while it is among the six plans opened last.
- On twin.sync.md, a private window may keep nothing after it is closed. Use **Save to file**.

## Questions

**Do I need to press save?** No. Every change is saved by itself. The **Saved** mark at the top right shows it.

**I deleted a room by mistake. How do I get it back?** Press ⌘Z / Ctrl+Z. If you have done more since, open **Version
history** and restore **Before deleting a room**.

**I started a new plan and my old one is gone.** Open the menu behind the house button and click **Restore previous
plan**.

**Is my plan in Home Assistant's backups?** Yes. The plan and its photo are kept in Home Assistant's storage, which a
backup takes with it. Undo steps and versions are not: they stay in the browser.

**How do I move a home drawn on twin.sync.md into Home Assistant?** Click **Save to file** on the website and **Open
from file…** in the Home Twin panel. Or sign in with the same account in both and use **Take this plan** in **Version
history**.

**Two people edit at once. What happens?** The editor that saves second asks: **Load from HA** or **Keep mine**.

_Checked against Home Twin 0.7.0 and later changes (20 December 2026)._

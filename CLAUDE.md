# Home Twin

A live 3D floor plan of a home in Home Assistant: the editor (TypeScript, `editor/`), the integration
(`custom_components/home_twin`, Python) and the dashboard card. What it does: [README.md](README.md). How to build, run
and test: [CONTRIBUTING.md](CONTRIBUTING.md) and [editor/README.md](editor/README.md). The plan file:
[docs/plan-format.md](docs/plan-format.md). How the editor is used, page by page: [docs/manual/](docs/manual/README.md).

## Code

@docs/code-style.md

Everything in the repository is in English. The interface's translations live in `editor/src/i18n/<language>.json`,
keyed by the English text.

## When a change is done

`npm run check` in `editor/` passes: the formatter, `tsc`, the tests, the English-only check, and the sync check's report
(`npm run sync`, editor/tools/sync-check). Whatever the sync check names for your change is fixed in the same change, not
later:

- **Something a user sees** (a new field of the plan, a new step, a button renamed): its page in `docs/manual/` tells of
  it, and `docs/manual/coverage.json` maps each new plan field and step to that page. `"later: page.md"` only while that
  page is not written; `"internal"` only when no user sees or sets it. Bold in the manual is exactly the editor's English
  text of a label.
- **A field of the plan file** (`editor/src/core/types.ts`): also do what docs/plan-format.md asks (plan-format.test.ts
  stops until you do).
- **A new call to our server, or more in the usage statistics** (`editor/src/editor/visits.ts`): the README's "How it
  works" says so, and its `sync-check` marker is updated. The site's privacy page is the maintainer's to change: say so.
- **New text in the interface**: every language in `editor/src/i18n/` (i18n.test.ts).
- **A release**: a line or two for the version at the top of every `editor/src/i18n/whats-new/*.json`;
  `npm run sync -- --release X.Y.Z` checks them. Before the release is made, `npm run release-check -- X.Y.Z` in `editor/`
  checks the committed `HEAD` as a release (the zip, a clean `npm run check`, Home Assistant in Docker); every step it
  names as failed is fixed first ([integration/README.md](integration/README.md)). Then `npm run release-review -- X.Y.Z`
  asks Claude, on the maintainer's own subscription and only on the maintainer's machine, what needs judgement: is the
  manual true of each commit, are the notes. It lists; the maintainer decides. An assistant runs it only when asked to.

## Pushing

The pre-push hook (`.githooks/pre-push`; turn it on once with `git config core.hooksPath .githooks`) runs the sync check
on each commit being pushed and stops the push when it finds anything. `SKIP_SYNC_CHECK=1 git push …` lets it through.
That is the maintainer's call alone: an AI assistant never sets it on its own, it asks.

## Not here

The AI build's service (twin.sync.md) is a separate, private repository. A change the editor needs from it (an endpoint,
a file it serves) is told to the maintainer.

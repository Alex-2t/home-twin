# Home Twin: for AI assistants

The instructions for any assistant working in this repository, whatever its maker, are in [CLAUDE.md](CLAUDE.md): what a
change must bring along before it is done (its page in the manual and `docs/manual/coverage.json`, what
`docs/plan-format.md` asks of a new field of the plan, the README's word on calls to our server, every language of the
interface, a release's notes) and how pushing works. The code style is [docs/code-style.md](docs/code-style.md). Read
both before changing anything.

In short: `npm run check` in `editor/` passes, and whatever its sync check names for a change is fixed in the same
change. The pre-push hook (`.githooks/pre-push`) runs the sync check on each commit being pushed and stops the push when
it finds anything; `SKIP_SYNC_CHECK=1` lets it through, and that is the maintainer's call alone: an assistant never sets
it on its own, it asks.

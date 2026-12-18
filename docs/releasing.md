# Releasing

A checklist, kept short. When a release teaches something new, change a line here rather than
adding a section. `tests/test_version.py` and `tests/test_release.py` catch the items marked ✓.

## Version (MAJOR.MINOR.PATCH)

Minor for new features, patch for fixes only. The splash, status bar, `--version` and the MCP
server all read `__version__`; nothing else holds the number.

- [ ] `src/cppn_maker/__init__.py` `__version__` ✓
- [ ] `frontend/package.json` and `frontend/package-lock.json` (two places) ✓
- [ ] README download links ✓
- [ ] `CHANGELOG.md`: a `## X.Y.Z` section ✓ (it becomes the GitHub release notes)

## Changelog

Read `git log vPREVIOUS..HEAD`. Group by area, most interesting first, one line each; say what a
user can now do, not how. Lead with whether old projects still open.

## Docs

- [ ] `docs/mcp.md`: every command in `Session` ✓ (UI-only ones are listed in the test)
- [ ] `docs/guide.md`: each new panel or tool, a few lines
- [ ] `docs/effects.md`: new effects
- [ ] `CLAUDE.md`: new folders or rules
- [ ] README: only install steps, links and the screenshot. `scripts/readme_screenshot.py`
  remakes `docs/images/app.png` (build the UI first); look at it before committing

## Ship

- [ ] `pytest -q`, `npx vitest run`, `npm run check:theme`, `npm run build`
- [ ] Commit, then tag `vX.Y.Z` (the release workflow refuses a tag that isn't `__version__`)
- [ ] Push `app` to `origin/app` and `origin/main`, then the tag; only when the user says so
- [ ] Check the release page has the zip and the notes

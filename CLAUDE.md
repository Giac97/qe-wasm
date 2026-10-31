@AGENTS.md

Current status and next steps: the top section of `docs/PLAN.md` (read it before starting work).

## Claude Code notes

- Build commands are slow and run in Docker: run full builds (`make compare`, `rm -rf build/qe && make pw`) with `run_in_background`
  and wait for the completion notification instead of polling.
- The preview server for the e2e tests is long-running: start it in the background, then stop it by its task id (see the `pkill` trap above).
- After `node e2e/run-lessons.mjs`, Read the PNGs in `e2e/shots/` (`<id>.png` and `<id>-bottom.png`) to check the layout.

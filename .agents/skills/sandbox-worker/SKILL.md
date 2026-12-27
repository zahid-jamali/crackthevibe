---
name: sandbox-worker
description: Use when changing the worker, runner images, Docker flags, networking or job results.
---

Read docs/worker.md. Assume submitted code is malicious.

- Spawn Docker with an argument array, never a shell string.
- Never drop an isolation flag to make something work. Ask.
- App and tester stay in separate containers.
- Clean up in `finally`; remove leftovers on startup.
- Test these attacks: infinite loop, fork bomb, memory hog, huge output, internet access,
  reaching the host or metadata IP, writing outside /tmp, reading tests.
- State which were run under gVisor and which were not.

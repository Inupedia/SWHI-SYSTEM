# Third-Party Notices

This project incorporates design inspirations, selective MIT-licensed UI/CSS adaptations, and third-party open-source packages. All original copyright and license notices are preserved below.

---

## 1. ThanasOS (Selective UI/Interaction Inspiration & CSS Adaptation)

- **Repository**: https://github.com/Thanas-R/Thanas-OS
- **Pinned Commit**: `5a430db1abf4c4545c88c717b9eaebb1d789a0ae` (`main`)
- **Scope**: Visual language (Liquid Glass tokens), Dock magnification curve, Window frame / Launchpad / Spotlight interaction patterns. No third-party trademarked icons, wallpapers, cursors, or personal media assets were copied.
- **License**: MIT License

```text
MIT License

Copyright (c) 2026 Thanas R

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. Architectural References (No Source Code Copied)

- **OS.js / osjs-common** (`0aa874455e1ca5a31e7be193b3be14080300c2c1`, `45d60ea1fdd8dba765a1e74bc861e1ff741c8d33`) — BSD 2-Clause License, Copyright (c) Anders Evenrud. Referenced for Service Provider lifecycle concepts (`initialize` / `start` / `dispose` dependency ordering).
- **AspectOS** (`99c0e09a1891693818bfbe96fcdcea11b88d70ff`) — Referenced conceptually for headless window/app core separation. No source code copied.
- **shadcn/ui** (MIT License) — Component primitives structure on top of Radix UI and Tailwind CSS.

---

## 3. Runtime & Build Dependencies

All npm dependencies declared in workspace `package.json` files and locked in `pnpm-lock.yaml` remain under their respective permissive open-source licenses (MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC). License audit is checked as part of Sprint 7 verification.

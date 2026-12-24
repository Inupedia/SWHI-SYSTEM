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

Npm dependencies retain their upstream licenses. The workspace dependency versions are recorded in `pnpm-lock.yaml`.

### Files engineering viewers

- DXF Viewer 1.0.51 is distributed under MPL 2.0. The unmodified package source is available from the [upstream repository](https://github.com/vagran/dxf-viewer), and the served copy of its license is `/licenses/dxf-viewer.txt`.
- Web IFC 0.0.81 is distributed under MPL 2.0. The unmodified package source is available from [That Open](https://github.com/ThatOpen/engine_web-ifc), and the served copy of its license is `/licenses/web-ifc.txt`.
- Noto Sans SC Regular is distributed under the SIL Open Font License 1.1. The original [Simplified Chinese font](https://github.com/notofonts/noto-cjk/tree/f8d157532fbfaeda587e826d4cd5b21a49186f7c/Sans/SubsetOTF/SC) and its license are provided in `apps/files/public/cad-font`.
- GNU LibreDWG 0.15 (`dwg2dxf`) runs as an executable inside the isolated preview image and is distributed under GPL-3.0-or-later. The image contains the unmodified [GNU source archive](https://ftp.gnu.org/gnu/libredwg/libredwg-0.15.tar.xz) and the license in `/usr/share/doc/libredwg`. The Dockerfile records the source hash and build flags.
- `node-smb2` (`@swhi/file-api`) is distributed under the MIT License and used for unprivileged read-only SMB2 remote share browsing and byte-range streaming.

### Self-Hosted Theme System Fonts (`packages/system-ui/src/assets/fonts`)

- **JetBrains Mono** (`400` / `600` Latin subsets, `jetbrains-mono-*.woff2`) — Copyright 2020 The JetBrains Mono Project Authors, distributed under the SIL Open Font License 1.1 (https://github.com/JetBrains/JetBrainsMono).
- **Noto Serif CJK SC** (`SemiBold` GB2312 Level-1 + UI domain subset, `noto-serif-sc-600.woff2`) — Copyright 2014-2026 Adobe & Google, distributed under the SIL Open Font License 1.1 (https://github.com/notofonts/noto-cjk).

### UI & Animation Primitives

- **`bilalgursen/liquid-glass`** (`packages/system-ui/src/vendor/liquid-glass/`, pinned in `UPSTREAM.json`) — MIT License, Copyright (c) Bilal Abdullah Gürşen (with frosted material constants credited to Glass HQ / unzoid / ktiays, MIT). Copied verbatim as the single WebGL2 Liquid Glass engine and component kit for `@swhi/system-ui`.
- **`@ui-sdk/core` & `@ui-sdk/react`** (`0.1.0-beta.13`, pinned strictly to `UPSTREAM.json`, consumed exclusively by `@swhi/system-ui`) — Apache License 2.0, Vercel Labs (`vercel-labs/ui`).
- **`@animate-ui/react`** (`2.4.6`, consumed by `@swhi/system-ui`) — MIT + Commons Clause License Condition, Copyright (c) 2025 Elliot Sutton. Used as part of the SWHI System application UI library; components are not sold or redistributed standalone.

```text
MIT + Commons Clause License Condition

Copyright (c) 2025 Elliot Sutton

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, and distribute the Software **as part of
an application, website, or product**, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

Commons Clause Restriction:
You may use this Software, including for any commercial purpose, so long as
you do not sell or redistribute the components themselves in their original
form—whether alone or in a bundle.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

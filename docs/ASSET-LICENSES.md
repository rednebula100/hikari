# Third-party assets and code

| Item | Use | License |
|---|---|---|
| "A Beautiful Game" chess set — © 2020 ASWF (MaterialX Project); glTF conversion © 2022 Ed Mackey; via KhronosGroup/glTF-Sample-Assets | 3D board and pieces (`public/assets/ABeautifulGame.glb`, Draco + KTX2 build) | **CC BY 4.0** — attribution shown in the in-game credits |
| three.js 0.180.0 | rendering, GLTF/Draco/KTX2 loaders | MIT |
| Draco decoder (`public/decoders/draco`) | mesh decompression | Apache-2.0 |
| Basis Universal transcoder (`public/decoders/basis`) | texture transcoding | Apache-2.0 |
| chess.js 1.4.0 (dev only) | test oracle for FIDE rules | BSD-2-Clause |
| Hahmlet, Nanum Pen Script (Google Fonts, runtime) | typography | SIL OFL 1.1 |
| @dimforge/rapier3d-compat 0.17.3 | rigid-body physics for pieces leaving the board | Apache-2.0 |
| GSAP 3.13 (+ ScrambleText) | UI motion | GreenSock Standard License (free, incl. plugins) |
| `public/brand/rednebula-mark.webp` | studio logo (cropped from rednebula100/rednebula100 `logo.png`) | © Red Nebula — owner's own mark |

All sounds are synthesized at runtime. No GPL code is used.

| three.js `Sky` (examples/jsm/objects/Sky.js, Preetham model) | sunset sky of the sea world | MIT |
| dli/waves (© 2014 David Li) — FFT ocean, ported in `src/render/ocean.ts` | sea world | MIT |
| @takram/three-clouds, @takram/three-atmosphere, @takram/three-geospatial (+ textures in `public/takram/`) | cloud world | MIT |
| postprocessing (pmndrs) | cloud world composer | Zlib |
| Poly Haven "Ship Pinnace" (`public/assets/pinnace.glb`, Draco + WebP build) | sea world ship | CC0 |
| @colyseus/sdk (client, lazy), @colyseus/core + @colyseus/ws-transport (server) | online groundwork | MIT |
| firebase (web SDK, lazy), firebase-admin (server) | accounts and database | Apache-2.0 |
| Original soundtrack, 14 tracks (`public/music/`) | music | © Red Nebula, the author's own work |
| Lucide icons `volume-2`, `volume-x` (paths inlined) | sound button | ISC |
| ffmpeg-static (dev tool only, not shipped) | encodes the OST masters | GPL/LGPL binary, build-time only |

## v1.2
| 자산 | 용도 | 라이선스 |
|---|---|---|
| Poly Haven 「Theater 01」, 「Theater 02」 HDRI (8K 톤매핑 JPG를 6K로 줄임, 1K HDR) | 랭킹전 극장 배경과 환경광 | CC0 |
| Poly Haven 「Black Painted Planks」 (2K) | 무대 바닥, 청음실 레코드 상자 | CC0 |
| Archivo (Omnibus-Type, Google Fonts) | 청음실 음반 서체 | SIL OFL 1.1 |
| 음반 표지 14장 | 게임 화면을 직접 찍어 가공 (`tools/bake-covers.py`) | 자체 제작 |

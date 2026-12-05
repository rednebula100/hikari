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
| 「Record Player」 (CGTrader, 사용자 구매) | 청음실 레코드 플레이어 | 판매처 라이선스. 저장소에는 AES-GCM으로 암호화한 파일만 (`public/models/deck-a.bin`) |
| 「Stewart's Antique Record Player」 | 청음실 축음기 | 작가 라이선스. 암호화 (`deck-b.bin`) |
| 「Victorian Phone」 | 실험실 소품 | 작가 라이선스. 암호화 (`phone.bin`) |
| 「Valve Steam Engine」 (STL, 소유자가 받아 제공) | 실험실 소품, 플라이휠이 도는 증기 기관 | 작가 라이선스. 부품을 나눠 재질을 입히고 암호화 (`steam.bin`) |
| Riyoway 「vinyl-simulator」 | 청음실 플레이어의 상호작용 설계 참고(원반의 움직임이 곧 소리) | MIT, 코드는 가져오지 않고 생각만 따름 |
| @rulecad/gears 0.3.5 (JoniBach) | 승강기 기어와 치형 계산 (빌드 도구) | MIT |
| Poly Haven 「Metal Plate」, 「Rusty Metal 04」, 「Blue Metal Plate」 거칠기 | 승강기 통로와 기어 가공 흔적 | CC0 |
| Gear Animation 2 (DennisH2010, Blendswap) | 검토만 함, 쓰지 않음 (톱니가 맞물리지 않는 장식용 애니메이션) | CC BY 3.0 |
| Valve steam engine (SolidWorks) | 쓰지 않음 (변환 불가 형식) | |

## v1.8
| 자산 | 용도 | 라이선스 |
|---|---|---|
| Poly Haven 「Chess Set」 (기물 열두 개만, 512 텍스처, Draco) | 고전 대리석 기물 (`public/models/classic.bin`, 봉인) | CC0 |
| Poly Haven 「Brass Candleholders」 (512 텍스처) | 성탄 촛대 프레임의 촛대 (`public/models/candles.bin`, 봉인) | CC0 |
| Poly Haven 「Flamed Black Veneer」, 「Black Walnut Veneer 01」, 「Rosewood Veneer 1」, 「Slab Tiles」, 「Granite Tile 03」 | 흑단, 단풍나무, 자단, 석판, 화강암 재질 (`public/tex/`, 1K JPG) | CC0 |
| ambientCG 「Metal048B」, 「Metal009」, 「Ice002」, 「Marble016」, 「Moss002」 | 황동, 강철, 비취, 대리석, 이끼 재질 (`public/tex/`, 1K JPG) | CC0 |
| @gltf-transform, meshoptimizer, sharp (개발 도구) | 모델과 텍스처 압축 (`tools/assets/v18-models.mjs`, `prep-tex.mjs`) | MIT, Apache-2.0 |
| 상점 사진 (`public/shop/*.webp`) | 게임 안에서 직접 찍음 (`src/ui/thumbs.ts`) | 자체 제작 |

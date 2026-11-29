# 설계: v1.2 무대, 청음실, 비숍 경로 (승인됨: 추천안대로)

> 2026-11-29 피드백을 바탕으로 한 설계와 구조입니다. 이번에 바로 고친 버그는 마지막 절에 적었습니다.
> 원칙: 평범하면 안 된다. 모델은 직접 만들지 않고 검증된 공개 자산을 가져온다. 좋은 오픈소스는 적극적으로 가져다 쓴다(라이선스 확인). 데스크톱 전용.

---

## 1. 무대 (랭킹전 맵) 다시 만들기

### 지금의 문제
코드로 만든 피아노, 콘트라베이스, 마이크, 촛불 테이블, 셰이더 커튼이 모두 장난감처럼 보입니다. 직접 만든 모델링의 한계입니다.

### 방향: 실사 360° 사진(HDRI)을 배경으로
실제 공연장을 360° 사진으로 찍은 HDRI를 배경과 조명으로 함께 씁니다. 사진이라 질감은 현실 그대로이고, 카메라를 돌려도 원근이 맞습니다. three.js에 이미 있는 `GroundedSkybox`(바닥 투영 스카이박스)를 쓰면 사진 속 바닥이 실제 바닥처럼 보여 체스판이 그 공간에 놓인 것처럼 보입니다.

- 배경: 8K 사진을 JPG로 바꿔 `GroundedSkybox`에 씌웁니다(약 6~9MB, 랭킹전에 처음 들어갈 때 한 번만 받음).
- 조명과 반사: 같은 사진의 1K HDR을 환경광(PMREM)으로 씁니다. 기물과 판에 그 공연장의 빛이 그대로 비칩니다.
- 체스판 위에는 지금처럼 스포트라이트 하나만 둡니다. 배경은 밝기를 낮춰(`backgroundIntensity`) 판이 주인공이 되게 합니다.

### 후보 (모두 Poly Haven, CC0, 출처 표기 불필요)

| 후보 | 미리보기 | 느낌 |
|---|---|---|
| **A. Theater 01 → 02 (추천)** | ![](research/stage/theater_01.jpg) ![](research/stage/theater_02.jpg) | 같은 자리에서 찍은 두 장. 01은 붉은 막이 닫혀 있고, 02는 막이 열려 무대 세트가 보입니다. 대기실은 01, 대국은 02로 이어 쓰면 「막이 오른다」가 자연스럽습니다. |
| B. Pretville Cinema | ![](research/stage/pretville_cinema.jpg) | 붉은 좌석, 무대 위 피아노, 따뜻한 벽등. 소극장, 재즈 클럽에 가장 가까운 분위기. |
| C. Music Hall 01 | ![](research/stage/music_hall_01.jpg) | 파이프 오르간과 샹들리에가 있는 화려한 홀. |
| D. Warm Bar | ![](research/stage/warm_bar.jpg) | 나무 천장의 바. 공연장보다는 술집. |
| E. Dancing Hall | ![](research/stage/dancing_hall.jpg) | 텅 빈 무도회장. 차갑고 넓음. |

출처: [Theater 01](https://polyhaven.com/a/theater_01), [Theater 02](https://polyhaven.com/a/theater_02), [Pretville Cinema](https://polyhaven.com/a/pretville_cinema), [Music Hall 01](https://polyhaven.com/a/music_hall_01), [Warm Bar](https://polyhaven.com/a/warm_bar), [Dancing Hall](https://polyhaven.com/a/dancing_hall), [Poly Haven 라이선스(CC0)](https://polyhaven.com/license)

### 막이 열리는 연출
- 커튼은 만들지 않고 가져옵니다. 후보는 Sketchfab의 **「Cortina Curtain New 2.0」(CC BY, 애니메이션 6개)**입니다. 여기에 Poly Haven의 붉은 벨벳 재질 **「Velour Velvet」(CC0)**를 입힙니다.
  ![](research/curtain/cortina_2_anim6.jpg) ![](research/curtain/polyhaven_velour_velvet.jpg)
- 커튼은 메인 카메라와 따로 노는 앞 화면 전용 장면에 그립니다. 화면을 꽉 채운 상태에서 시작하고, 카메라가 어디를 보든 같은 모습으로 열립니다.
- 순서: 대국 시작, 화면 가득 닫힌 붉은 막, 한 박자 정적, 「탁」 하는 소리와 함께 막이 양옆으로 빠르게 걷힘(0.9초, 끝에서 출렁임), 뒤로 실사 공연장과 조명 받은 체스판.
- 대기실(온라인 화면)은 막이 닫힌 Theater 01을 쓰고, 상대를 찾으면 위 연출로 Theater 02 대국이 시작됩니다.
- 지금의 피아노, 콘트라베이스, 마이크, 촛불, 셰이더 커튼, 원목 원형 무대는 모두 지웁니다.

다른 커튼 후보: [Cortina 3.0](https://sketchfab.com/models/23a77fa61ca0499cbf940aa0f33b06b4)(CC BY, 애니메이션 2개), [Curtains](https://sketchfab.com/models/e5b01c717dbd4244b861168eddd67375)(CC BY, 애니메이션 1개, 묶인 커튼). 참고한 방식: [Codrops: Blender 천 시뮬레이션을 three.js로 가져오기](https://tympanus.net/codrops/2025/08/20/exporting-a-cloth-simulation-from-blender-to-an-interactive-three-js-scene/)

---

## 2. 청음실 (「음반장」 다시 만들기)

### 이름
「음반장」 대신 후보 셋입니다.
1. **청음실 聽音室 (추천)**: 소리를 듣는 방. 衝, 光처럼 한자 하나의 결이 맞고, 실험실 옆방이라는 공간감이 있습니다.
2. 레코드 룸
3. 축음기실

### 지금의 문제
- 슬리브 그림이 캔버스로 그린 도형이라 싸 보입니다.
- 턴테이블은 직접 만든 모델이라 장난감 같습니다.
- 화면 구성이 「왼쪽 3D, 오른쪽 격자」의 평범한 관리 화면입니다.

### 방향
**음반은 2D로 최상급 품질**로 만들고, **턴테이블은 가져온 실제 모델**을 씁니다.

#### 2-1. 슬리브 디자인: 재즈 레이블의 전통
1950~60년대 재즈 레이블(Blue Note 1500번대 등) 표지의 문법을 빌립니다. 로고나 디자인을 베끼지 않고 원리만 씁니다.
- 원리: 색을 입힌 사진 한 장, 크고 비대칭인 산세리프 타이포그래피, 넓은 단색 면, 카탈로그 번호.
- 사진은 **게임 속 실제 장면**을 씁니다. 각 곡이 담당하는 월드(바다, 구름, 오로라, 궤도, WR 104, 실험실, 무대)를 엔진에서 고해상도로 렌더해 저장하고, 듀오톤과 망점 질감을 입힙니다. 그래서 표지 열네 장이 이 게임에서만 나올 수 있는 그림이 됩니다.
- 질감: 종이 결, 모서리 닳음, 아주 약한 반사(빛이 지나가는 광택)를 CSS와 캔버스로 입힙니다.
- 서체: 라틴은 Google Fonts의 Archivo(넓은 굵기 폭) 또는 Libre Franklin, 한글은 지금의 Hahmlet.
- 공통 틀: 오른쪽 위 카탈로그 번호 「SHOU-01」, 아래 띠 「衝 Original Soundtrack」, 뒷면은 라이너 노트(곡 설명, 장르, 재생 시간, 작곡 Red Nebula).
- 잠긴 음반: 비닐 포장이 씌워진 검은 슬리브. 손을 대면 「랭킹전에서 얻습니다」 같은 조건만 보입니다.

#### 2-2. 화면 구성: 레코드 상자를 넘기는 경험
- 왼쪽 2/3: **레코드 상자**. 슬리브 14장이 비스듬히 기대어 서 있고, 마우스를 움직이면 손가락으로 넘기듯 앞의 판들이 젖혀집니다(CSS 3D 변환과 GSAP).
- 판을 고르면 슬리브가 상자에서 들려 나와 화면 가운데로 오고, 뒤집히면서 라이너 노트가 보입니다. 동시에 검은 음반이 슬리브에서 반쯤 빠져나옵니다.
- 「올려놓기」를 누르면 음반이 오른쪽 턴테이블 위로 날아가 자리를 잡습니다(GSAP Flip으로 2D 음반 위치에서 3D 플래터 위치로 이어지게).
- 오른쪽 1/3: **턴테이블**(가져온 모델). 위에서 비스듬히 내려다보고, 조명은 램프 하나. 톤암 끌기, 큐 레버, 33/45는 지금 만든 동작을 그대로 옮깁니다.
- 재생 중에는 음반 라벨 둘레에 지금 위치가 얇은 금색 호로 표시됩니다.

#### 2-3. 턴테이블 모델 후보 (Sketchfab, CC BY: 크레딧에 작가 표기)

| 후보 | 미리보기 | 메모 |
|---|---|---|
| **Pioneer PLX-1000 (추천)** | ![](research/turntable/pioneer_plx1000.jpg) | 가장 사실적. 77만 면이라 `gltf-transform`으로 줄여(약 10만 면) 씁니다. [링크](https://sketchfab.com/models/147cd49228e24746a6a2b3c45440d989) |
| Yamaha TT-300 | ![](research/turntable/yamaha_tt300.jpg) | 깔끔한 2.5만 면, 아크릴 덮개 포함. [링크](https://sketchfab.com/models/3577a2a1a0c24218bd5d768beccf218e) |
| Vinyl player Pioneer | ![](research/turntable/pioneer_vinyl.jpg) | 7천 면, 가벼움. [링크](https://sketchfab.com/models/47464eb76e604e688eae007fe8a7fa62) |
| Crosley 휴대용 | ![](research/turntable/vinyl_recordplayer.jpg) | 분위기가 게임과 맞지 않음. |
| 나팔 축음기 | ![](research/turntable/vintage_recordplayer.jpg) | 실험실과는 어울리지만 톤암 조작이 없음. |

- 톤암, 플래터, 덮개가 별도 노드인지 받은 뒤 확인합니다. 하나로 붙어 있으면 그 부분만 Blender 없이 `gltf-transform`으로 나눌 수 없으므로, 노드가 분리된 모델을 고릅니다.
- Sketchfab 내려받기는 로그인이 필요합니다. 사용자가 받아 주시거나, 브라우저 창에서 로그인해 주시면 제가 받겠습니다.

#### 2-4. 참고 레퍼런스
- 슬리브에서 음반이 빠져나오는 상호작용: [Framer Vinyl Album Cover](https://www.framer.com/marketplace/components/vinyl-album-cover), [Framer Audio Sleeve](https://www.framer.com/marketplace/components/audio-sleeve/), [21st.dev Great UI Vinyl Album Card (MIT)](https://21st.dev/@greatui/components/great-ui-vinyl-album-card), [21st.dev Record Crate Gallery (MIT)](https://21st.dev/@dhxwhy/components/record-crate-gallery)
- 레코드 상자 넘기기: [risq/cratedigger (MIT, three.js)](https://github.com/risq/cratedigger), [My Vinyl+ (물리 기반으로 슬리브에서 꺼내기)](https://apps.apple.com/us/app/id1547173908)
- 톤암을 끌어 재생 위치 정하기: [Codrops Interactive Record Player](https://tympanus.net/codrops/2016/06/15/interactive-record-player/) ([소스](https://github.com/codrops/RecordPlayer))
- 음반이 서서히 회전을 시작하는 연출: [Not The Final Vinyl 제작기](https://contra.com/p/OcAM62MW-not-the-final-vinyl-record-label-as-instrument)
- 수집 화면 아이디어: [Dribbble: Hook me up with your vinyl collection](https://dribbble.com/shots/16235611-Hook-me-up-with-your-vinyl-collection), [Dribbble: Vinyl Music Player, Gesture Based](https://dribbble.com/shots/1888600-Vinyl-Music-Player-Gesture-Based)

#### 2-5. 쓰는 라이브러리
- GSAP Flip(무료 플러그인): 2D 슬리브와 음반이 화면 사이를 이어서 움직이는 전환.
- three.js `GLTFLoader` + `MeshoptDecoder`: 가져온 턴테이블.
- `@gltf-transform/cli`(개발 도구): 모델 면 수 줄이기, 텍스처 KTX2 압축.
- 서체: Google Fonts Archivo 또는 Libre Franklin.

#### 2-6. 소리
청음실에 들어가면 배경 음악과 실험실 전등 소리를 모두 끄고 음반 소리만 들리게 합니다. (이번에 먼저 고쳤습니다.)

---

## 3. 비숍의 쿠션 경로

### 지금의 문제
1. 비숍이 판 가장자리에서 한 번 꺾여 가는 수(쿠션)도 미리보기 화살표가 출발점에서 도착점으로 **곧게** 그려집니다. 실제 경로와 다릅니다. 충돌 공식 판서의 도움닫기 화살표도 같습니다.
2. 같은 칸으로 가는 길이 두 가지일 때(서로 다른 가장자리에서 꺾임) 지금은 **승진 선택 창**이 잘못 뜹니다(같은 칸으로 가는 수가 여럿이면 승진으로 처리하는 코드).

### 설계: 간단하게, 경로를 보고 고른다
- **경로 그리기**: 쿠션 수는 출발점, 꺾이는 칸, 도착점을 잇는 꺾인 화살표로 그립니다. 꺾이는 칸에는 당구대 쿠션처럼 작은 반사 표시(짧은 호)를 둡니다. 직선 수는 지금처럼 곧게 그립니다.
- **마우스를 올리면 그 길이 보인다**: 비숍을 고른 뒤 목표 칸에 마우스를 올리면, 그 칸으로 가는 경로가 바로 흐리게 그려집니다(클릭 전에도 어디로 꺾이는지 보임).
- **길이 둘이면 고른다**:
  - 목표 칸을 처음 누르면 두 경로가 함께 그려집니다. 하나는 밝게(선택됨), 하나는 흐리게.
  - 흐린 경로의 꺾이는 칸을 누르거나, 마우스 휠을 굴리거나, Tab을 누르면 선택이 바뀝니다.
  - 목표 칸을 한 번 더 누르면 밝은 경로로 둡니다(지금의 「두 번 눌러 두기」와 같은 규칙).
  - 처음 한 번만 「길이 두 갈래입니다. 꺾이는 칸을 눌러 고르세요」라고 알려 줍니다.
- **승진 창 오류 수정**: 같은 칸으로 가는 수가 여럿이어도 승진일 때만 승진 창을 띄웁니다.
- **온라인**: 서버로 보내는 수에는 이미 `via`(꺾이는 칸)가 들어 있으므로 서버 변경은 없습니다.
- 문제집(당구 문제)의 풀이 기록, 선언(宣) 테이프에도 꺾이는 칸을 함께 적습니다.

### 확인 방법
- 단위 테스트: 같은 칸으로 가는 쿠션 수가 둘인 국면(예: `8/8/8/8/8/8/8/2B1K2k w`)에서 두 수가 모두 고를 수 있고, 각각 다른 결과가 나오는지.
- 화면: 직선, 쿠션, 두 갈래 세 경우를 스크린샷으로 확인.

---

## 4. 이번에 바로 고친 것
- 청음실(음반장)에 들어가면 배경 음악을 완전히 멈추고, 음반이 아닌 음악은 들어오지 못하게 잠갔습니다. 전등 웅웅거림도 끕니다. 타이틀 연출이 끝나기 전에 들어갔을 때 화면이 타이틀로 되돌아가던 경쟁 상태도 막았습니다.
- 로딩이 100%가 되면 명언이 화면 가운데로 올라와 로딩과 겹치던 버그: 로더가 사라질 때 쓰던 위치 애니메이션이 고정 위치인 명언의 기준을 바꾼 것이 원인이었습니다. 투명도만 바꾸도록 고쳤습니다.
- 꾸미기의 「세부 조정과 프리셋」이 오른쪽 화면 밖으로 나가던 버그: 설정 창의 폭(780px)을 물려받은 것이 원인이었습니다.
- 실험실 테이블의 턴테이블을 지웠습니다.
- 전등 모드: 빛이 판 위에만 단단한 원으로 떨어지고, 그 밖은 거의 보이지 않게 했습니다(가장자리 부드러움, 역광, 채움광, 환경광을 거의 0으로).

## 5. 구현 순서 (승인 후)
1. 비숍 경로와 선택(게임 플레이가 먼저).
2. 무대: HDRI 배경, 커튼 연출, 기존 소품 삭제.
3. 청음실: 슬리브 사진 렌더, 2D 화면, 턴테이블 모델 교체.

## 6. 정해 주실 것
- 무대 배경: A(Theater 01→02, 추천) / B / C / D / E
- 이름: 청음실(추천) / 레코드 룸 / 축음기실
- 턴테이블: Pioneer PLX-1000(추천) / Yamaha TT-300 / Vinyl player Pioneer
- Sketchfab 모델 두 개(턴테이블, 커튼) 내려받기: 직접 받아 주시거나, 브라우저 창에서 Sketchfab에 로그인해 주세요.

## 7. 진행 상황
- 완료: 비숍 경로 그리기와 두 갈래 선택, 승진 창 오류 수정.
- 완료: 극장 배경(Theater 01 대기, 02 대국), 무대 바닥, 기존 소품 삭제.
- 완료: 청음실 2D(레코드 상자, 꺼내기, 라이너 노트, 음반 옮기기), 게임 안에서 찍은 사진으로 만든 표지 14장(`tools/bake-covers.py`).
- 남음: 커튼 모델(Cortina Curtain 2.0)과 막 열림 연출, 턴테이블 모델(Pioneer PLX-1000) 교체. 두 모델 모두 Sketchfab 로그인이 있어야 받을 수 있습니다.

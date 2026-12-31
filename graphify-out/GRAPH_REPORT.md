# Graph Report - flight-fit  (2026-12-31)

## Corpus Check
- 457 files · ~36,182 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: .woff2 8, .css 2, (none) 1)

## Summary
- 279 nodes · 571 edges · 22 communities (21 shown, 1 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 41 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `e5ac6b88`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Pine & Chain
- app.js
- local_courses.py
- leaflet.js
- geo.js
- courses.yml
- flight.js
- drawLayout
- F
- p
- d
- bi
- Jt
- m
- sw.js
- oi
- renderSign
- renderRoundDetail
- renderCourse
- renderPlay
- findNear
- toast

## God Nodes (most connected - your core abstractions)
1. `renderPlay()` - 20 edges
2. `routeNow()` - 14 edges
3. `renderCourse()` - 14 edges
4. `toPar()` - 9 edges
5. `toast()` - 9 edges
6. `renderRoundDetail()` - 9 edges
7. `fly()` - 9 edges
8. `render()` - 9 edges
9. `p()` - 9 edges
10. `m()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `findNear()` --indirect_call--> `keepCourse()`  [INFERRED]
  app.js → app.js  _Bridges community 21 → community 20_
- `p()` --indirect_call--> `e()`  [INFERRED]
  vendor/leaflet.js → vendor/leaflet.js  _Bridges community 9 → community 8_
- `renderRoundDetail()` --calls--> `ask()`  [EXTRACTED]
  app.js → app.js  _Bridges community 19 → community 17_
- `takeLayout()` --calls--> `ask()`  [EXTRACTED]
  app.js → app.js  _Bridges community 19 → community 21_
- `podium()` --calls--> `toPar()`  [EXTRACTED]
  app.js → app.js  _Bridges community 18 → community 17_

## Import Cycles
- None detected.

## Communities (22 total, 1 thin omitted)

### Community 0 - "Pine & Chain"
Cohesion: 0.50
Nodes (3): Notes, Pine & Chain, Run it

### Community 1 - "app.js"
Cohesion: 0.18
Nodes (17): addTyped(), flyLater(), flyout(), importUDisc(), installHint(), loadSign(), openSheet(), openSignView() (+9 more)

### Community 2 - "local_courses.py"
Cohesion: 0.12
Nodes (15): dist(), inside(), owner(), boxes(), fetch(), geometry(), main(), query() (+7 more)

### Community 3 - "leaflet.js"
Cohesion: 0.08
Nodes (7): a(), Ci(), l(), me(), r(), x(), ze()

### Community 4 - "geo.js"
Cohesion: 0.15
Nodes (20): areaSVG(), bearing(), dist(), emit(), holes(), holeSVG(), index(), live() (+12 more)

### Community 5 - "courses.yml"
Cohesion: 0.08
Nodes (25): runs-on, steps, timeout-minutes, concurrency, cancel-in-progress, group, local_only, jobs (+17 more)

### Community 6 - "flight.js"
Cohesion: 0.23
Nodes (16): character(), fly(), lateral(), recommend(), render(), renderArm(), renderBag(), renderGaps() (+8 more)

### Community 7 - "drawLayout"
Cohesion: 0.23
Nodes (13): drawCourseMap(), drawLayout(), endLayout(), feel(), hideAce(), layoutHoles(), layPut(), layTap() (+5 more)

### Community 8 - "F"
Cohesion: 0.24
Nodes (12): F(), G(), h(), j(), k(), ke(), ne(), e() (+4 more)

### Community 9 - "p"
Cohesion: 0.22
Nodes (9): Ae(), be(), De(), ei(), Ie(), ii(), p(), pe() (+1 more)

### Community 10 - "d"
Cohesion: 0.25
Nodes (9): at(), d(), ht(), i(), Li(), Mi(), v(), W() (+1 more)

### Community 11 - "bi"
Cohesion: 0.25
Nodes (8): bi(), c(), e(), hi(), Pi(), Qe(), Ti(), u()

### Community 12 - "Jt"
Cohesion: 0.29
Nodes (7): Jt(), Le(), O(), Qt(), Re(), $t(), te()

### Community 13 - "m"
Cohesion: 0.60
Nodes (5): m(), ve(), xe(), ye(), z()

### Community 15 - "oi"
Cohesion: 0.67
Nodes (4): Je(), ni(), oi(), si()

### Community 16 - "renderSign"
Cohesion: 0.25
Nodes (11): accLine(), closeSheet(), holeGeo(), keepAwake(), prefetchSat(), pumpSat(), renderPinsSheet(), renderSign() (+3 more)

### Community 17 - "renderRoundDetail"
Cohesion: 0.27
Nodes (11): cardTable(), loadCourseMap(), podium(), renderRoundDetail(), renderSummary(), roundImage(), scoreKind(), shareRound() (+3 more)

### Community 18 - "renderCourse"
Cohesion: 0.29
Nodes (11): countUp(), mainPlayer(), renderCourse(), renderInsights(), renderRounds(), renderSettings(), renderThrows(), roundRow() (+3 more)

### Community 19 - "renderPlay"
Cohesion: 0.31
Nodes (9): ask(), changePar(), discardRound(), finishRound(), initSetup(), renderBar(), renderPlay(), setScore() (+1 more)

### Community 20 - "findNear"
Cohesion: 0.50
Nodes (5): courseRow(), findNear(), parOf(), renderCourses(), renderNearHero()

### Community 21 - "toast"
Cohesion: 0.40
Nodes (5): giveFile(), keepCourse(), sendLayout(), takeLayout(), toast()

## Knowledge Gaps
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `r()` connect `leaflet.js` to `app.js`?**
  _High betweenness centrality (0.175) - this node is a cross-community bridge._
- **Should `local_courses.py` be split into smaller, more focused modules?**
  _Cohesion score 0.12299465240641712 - nodes in this community are weakly interconnected._
- **Should `leaflet.js` be split into smaller, more focused modules?**
  _Cohesion score 0.08262108262108261 - nodes in this community are weakly interconnected._
- **Should `geo.js` be split into smaller, more focused modules?**
  _Cohesion score 0.1476923076923077 - nodes in this community are weakly interconnected._
- **Should `courses.yml` be split into smaller, more focused modules?**
  _Cohesion score 0.07692307692307693 - nodes in this community are weakly interconnected._
# Graph Report - flight-fit  (2026-12-16)

## Corpus Check
- 457 files · ~35,801 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: .woff2 8, .css 2, (none) 1)

## Summary
- 276 nodes · 560 edges · 16 communities (15 shown, 1 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 41 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `bd724e6a`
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

## God Nodes (most connected - your core abstractions)
1. `renderPlay()` - 19 edges
2. `routeNow()` - 14 edges
3. `renderCourse()` - 14 edges
4. `toPar()` - 9 edges
5. `renderRoundDetail()` - 9 edges
6. `fly()` - 9 edges
7. `render()` - 9 edges
8. `p()` - 9 edges
9. `m()` - 9 edges
10. `renderSummary()` - 8 edges

## Surprising Connections (you probably didn't know these)
- `p()` --indirect_call--> `e()`  [INFERRED]
  flight-fit/vendor/leaflet.js → flight-fit/vendor/leaflet.js  _Bridges community 9 → community 8_
- `renderCourse()` --calls--> `drawCourseMap()`  [EXTRACTED]
  flight-fit/app.js → flight-fit/app.js  _Bridges community 1 → community 7_
- `e()` --calls--> `i()`  [EXTRACTED]
  flight-fit/vendor/leaflet.js → flight-fit/vendor/leaflet.js  _Bridges community 10 → community 8_
- `z()` --calls--> `W()`  [EXTRACTED]
  flight-fit/vendor/leaflet.js → flight-fit/vendor/leaflet.js  _Bridges community 10 → community 13_
- `m()` --calls--> `F()`  [EXTRACTED]
  flight-fit/vendor/leaflet.js → flight-fit/vendor/leaflet.js  _Bridges community 8 → community 13_

## Import Cycles
- None detected.

## Communities (16 total, 1 thin omitted)

### Community 0 - "Pine & Chain"
Cohesion: 0.50
Nodes (3): Notes, Pine & Chain, Run it

### Community 1 - "app.js"
Cohesion: 0.07
Nodes (67): accLine(), addTyped(), ask(), cardTable(), changePar(), closeSheet(), countUp(), courseRow() (+59 more)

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
Cohesion: 0.24
Nodes (15): character(), fly(), lateral(), recommend(), render(), renderArm(), renderBag(), renderGaps() (+7 more)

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

## Knowledge Gaps
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `r()` connect `leaflet.js` to `app.js`?**
  _High betweenness centrality (0.174) - this node is a cross-community bridge._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0733162830349531 - nodes in this community are weakly interconnected._
- **Should `local_courses.py` be split into smaller, more focused modules?**
  _Cohesion score 0.12299465240641712 - nodes in this community are weakly interconnected._
- **Should `leaflet.js` be split into smaller, more focused modules?**
  _Cohesion score 0.08262108262108261 - nodes in this community are weakly interconnected._
- **Should `geo.js` be split into smaller, more focused modules?**
  _Cohesion score 0.1476923076923077 - nodes in this community are weakly interconnected._
- **Should `courses.yml` be split into smaller, more focused modules?**
  _Cohesion score 0.07692307692307693 - nodes in this community are weakly interconnected._
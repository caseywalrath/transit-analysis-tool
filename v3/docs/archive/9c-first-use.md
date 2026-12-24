# Phase 9c: the first use of each analysis

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** say what every figure means, choose what an analysis is about before a slow one starts, set the classes of a map, and get past anything that is missing.

**Status:** built 2026-12-23. The lead approved all four recommendations ("Build all four"). [What was decided while building](#decided-while-building) is at the end.

**Where it came from:** the lead opened the app as someone new would, with the timetable of Salt Lake City and nothing else. Everything below was then measured the same way.

## 1. What a route score is

**What it is now:** likely riders and jobs that the average likely rider along a transit route can get to on it, each counted less the longer it takes. Jobs count twice. Every transit route is taken to come every 15 minutes at 12 miles an hour.

**The problem:** route 2 scores 53,000. That reads as people, and it is not. No one can say it aloud to a board.

**A plain figure can take its place:** residents and jobs within 45 minutes, on that transit route alone, if it came every 15 minutes, with the walk and the wait counted. For route 2 it is 19,500 residents and 92,800 jobs.

The order of bus routes by each, against the order by riders per trip. 1 is the same order, 0 is none. Within so many minutes is residents and jobs added up, as the app works it out.

| | Bus routes | Score | Within 45 min | Within 30 min | Demand per acre |
|---|---:|---:|---:|---:|---:|
| Salt Lake City | 59 | 0.60 | 0.63 | 0.59 | 0.49 |
| Pittsburgh | 94 | 0.53 | 0.44 | 0.37 | 0.15 |
| Chicago | 124 | 0.70 | 0.67 | 0.58 | 0.48 |
| Portland | 71 | 0.59 | 0.52 | 0.44 | 0.15 |
| Miami | 72 | 0.50 | 0.43 | 0.38 | 0.29 |

It puts them in nearly the score's order (0.79 to 0.98). Against real riders it is as good in Salt Lake City and somewhat worse in the other four (by 0.03 to 0.09). That is the price of a figure that anyone can check and that has no weights to defend.

**Recommended:** show the plain figure in place of the score, residents and jobs apart, and call the analysis **Route reach**.

**For every analysis:** a figure is people, jobs, trips, minutes, miles or dollars, or a class with a name. Never a bare score. Only one other breaks this: demand per acre on the Demand map, which is residents and twice the jobs. It should open on **Supported frequency**, which says what the demand means, with Demand as the other choice.

## 2. When an analysis starts by itself

Time to the first answer for the whole region, with census data partly kept from before. A first visit takes longer.

| Analysis | Seconds | Goes by a transit route chosen first |
|---|---:|---|
| Travel times | 16 to 30 | **No** |
| Coverage | 6 | Yes |
| Demand map | 3 | **No** |
| Route scores | 2.5 | Yes |
| Ridership | 1.6 | Yes |
| Service and cost, Service equity, Stops, Frequency | Under 1 | Yes |

- **Choosing a transit route afterward asks another question.** Under Transit routes, Travel times then has only that one running, for everyone in the region. What was wanted is the jobs that people near it reach by all transit.
- Inputs can be changed while it runs, and it starts over. Nothing shows that.
- Service and cost is quick, but what it is about stands below the figures, so the whole system looks like the only choice.

**Recommended:**

1. **What it is about comes first** in every panel, above the figures: transit routes, area or places. Area profile already does this.
2. **What is chosen on the map counts everywhere.** Travel times and the Demand map get a further choice of area: within a mile of chosen transit routes.
3. **Slow ones wait for Run.** An analysis that would take more than about 5 seconds opens with its inputs and a Run button. Later changes leave the last answer, marked out of date, until Run. Quick ones stay as they are.

A button on every analysis was considered. It would add a click to seven that answer in under 3 seconds, and take away seeing figures move while an input is dragged.

## 3. Classes on a map

Now there are always five classes with as many values in each. Values such as jobs within reach have a long tail, so the top class is very wide.

| Jobs within 45 min, 2,061 hexagons | Classes end at | Share of hexagons in each |
|---|---|---|
| Quantile, now | 5,670 · 12,300 · 25,500 · 52,100 | 20 · 20 · 20 · 20 · 20% |
| Equal interval | 54,800 · 110,000 · 165,000 · 219,000 | 81 · 12 · 4 · 2 · 1% |
| Natural breaks | 23,500 · 59,100 · 113,000 · 176,000 | 58 · 25 · 11 · 4 · 3% |
| **Natural breaks, rounded** | **25,000 · 50,000 · 100,000 · 200,000** | 59 · 19 · 13 · 7 · 1% |

**Recommended:** start with natural breaks at round numbers. Under Look: **Classes** (3 to 7), **Method** (natural breaks, quantile, equal interval, manual), and where each class ends, which can be typed. The same for layers colored by a column. Maps whose classes have a meaning of their own keep them: Coverage, Frequency, minutes and supported frequency.

## 4. What stops someone new

"Calculation failed" in Ridership was a page and a worker of different versions, fixed in [pull request 62](https://github.com/caseywalrath/transit-analysis-tool/pull/62). It had nothing to do with setup. These remain:

| Where | Now | Recommended |
|---|---|---|
| Ridership without counts | "No weekday riders", which can be read as an answer | **Weekday riders needed**, with Add |
| Its Add | Opens the table at trips. The riders are out of sight to the right | Opens it at Weekday riders, with a file as the other way |
| Area profile and Reach, with only a timetable | Gray in the menu, without a reason | Open with Around or From empty, first in the panel |
| Area is too large | Nothing to do about it | Opens the choice of area |
| Transit feed is missing | Retry, which cannot help | Replace |
| Forecast is missing | Retry, which cannot help | Remove |
| Calculation failed | Retry, which gives the same again | Copy details, to send to whoever can fix it. Retry stays where a download failed |

Service equity, Stops, Service and cost, Frequency, Coverage, Demand map, Route scores and Travel times all answered with a timetable alone.

## For the lead

| | Question | Recommended |
|---|---|---|
| 1 | Residents and jobs within 45 minutes in place of the score? | Yes, as Route reach |
| 2 | Run for slow ones only, or for all? | Slow ones only |
| 3 | What maps start with | Natural breaks at round numbers |
| 4 | The table in section 4 | As it stands |

## Decided while building

**Route reach**
- The time limit is an input, from 5 to 90 minutes, starting at 45. A result remembers it, and the next one starts with it.
- The map colors residents and jobs together. The panel and the table have them apart, rounded to hundreds.
- Projects from before open with their Route scores as Route reach, worked out again.

**What a result is about**
- The new choice of area is **Within 1 mi of**, followed by what it is around. It takes transit routes, stops, places and drawings alike.
- Stops of a timetable can now be picked from a list wherever a place can, with their code beside them. Lists of more than 12 can be searched.

**Run**
- Jobs within reach waits from the start, since it is known to be slow. Once it took less than 5 seconds for the same area, it follows along by itself. Anything else waits after it took more than 5 seconds twice in a row, because a first time includes downloads.
- **Stop** and then **Run** is the same as before with another word. **Update** is gone.
- While an answer waits, it keeps the time limit and the kind of times that it was worked out for, on the map, in the table and in what is exported.

**Classes**
- A break is rounded as coarsely as it can be while every class keeps something in it and no more than 5% of what sets the values apart is lost.
- Classes that hold one value each show that value.
- Typing where one class ends makes the method Manual. Choosing another figure to map goes back to natural breaks, since typed ends mean nothing for it.
- Layers colored before this keep their classes, as Quantile. Results take the new ones.
- Maps of a change keep their fixed classes too.

**What stops someone new**
- Weekday riders needed has **Table** and **File** in place of Add, one for each way.
- Copy details puts the name of the analysis, the version, the error and the browser on the clipboard, and nothing of the project.

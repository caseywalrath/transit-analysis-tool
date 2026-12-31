# Version 3 documents

Each document covers one subject. You only need to read the one that answers your question.

**For planners**

| Question | Document |
|---|---|
| What does each setting control? | [Settings guide](settings.html) |
| What is each analysis for, and what are its limits? | [Guide to the analyses](analysis-guide.html) |
| How do I use the app? | [User guide](guide.md) |
| What has changed? | [Changelog](../CHANGELOG.md) |
| How are service equity, ridership, commute flows, change over time, paratransit, microtransit and commingling calculated? | [Service equity](methods/service-equity.md), [Commute flows](methods/commute-flows.md), [Change over time](methods/change-over-time.md), [Ridership](methods/ridership.md), [Paratransit](methods/paratransit.md), [Microtransit](methods/microtransit.md) and [Commingling](methods/commingling.md) |
| How does the app find the vehicles that an on-demand zone needs? | [Demand-response vehicles](methods/demand-response-vehicles.md) |
| How accurate are the ridership estimates? | [Ridership: validation](methods/ridership-validation.md) |
| Which numbers can I change? | [Adjusting the analyses](adjusting.md) |
| What is unfinished, untested or waiting? | [Status](status.md) |
| What has the project lead decided? | [Decisions](decisions.md) |
| What do consultants' studies do? | [Consultant studies](research/consultant-studies.md) |
| What evidence informs the proposed forecasting changes? | [Weekday bus frequency](research/bus-frequency-comparison/V3-frequency-study.md), [Microtransit demand and operations](research/microtransit-operations/V3-microtransit-study.md) and [implementation plan](plans/forecast-implementation.md) |
| How many trips do on-demand zones carry, and should the starting rates change? | [Microtransit request rates](research/microtransit-rates.md) |
| Can the forecast of a new route show the effect of its frequency? | [Frequency of new routes](research/fixed-route-frequency.md) |
| Do early and late trips carry fewer riders? | [Early and late service](research/service-span.md) |
| What travel pattern data is available, and how could the app use it? | [Travel pattern data](research/travel-patterns.md) |

**For developers and coding agents**

| Question | Document |
|---|---|
| How should a screen look, read and behave? | [Design](design.md) |
| How is the code organized? How do I add an analysis? | [Architecture](architecture.md) |
| What does each analysis count, and by which rules? | [Analyses](analyses.md). It has the shared rules first, then a section for each analysis |
| How do I make a number adjustable? | [Adjusting the analyses](adjusting.md#how-to-add-one) |
| How do the two apps share a project? | [Costing link](costing-link.md) |
| What is planned but not done? | [Plans](plans/README.md) |
| Why was it built this way, and what was tested? | [Archive](archive/README.md). It has the finished phases, the progress log and the audit of version 2 |

The archive is a record of past work. If it differs from a document above, trust the document above. If a document differs from the code, trust the code and correct the document.

## Study areas and analysis controls

- [Map interaction](map-interaction.md)
- [Reporting geography](geography.md)

## Keeping the documents useful

- **Put each fact in one place.** Link to it from everywhere else. The numbers behind the methods are in `adjusting.md`. Colors and sizes are in `src/styles.css`. The structure of a project is in `src/project/types.ts`.
- **Describe the app as it is now.** Move old dates and reasons to the archive or to `CHANGELOG.md`.
- **Keep a plan in `plans/` while the work is under way.** When the work is finished, move any lasting rules into the documents above. Then move the plan to `archive/`, record the result, and add it to the table there.
- **Record a decision by the project lead in `decisions.md` on the day it is made.**
- **Use plain language in the documents for planners.** Write short, complete sentences. Give each sentence one main idea.
- `test/docs.test.ts` fails if a link, a linked heading or a named file does not exist.

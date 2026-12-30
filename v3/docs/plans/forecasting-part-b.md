# V3 forecasting Part B

**Status.** Phases 9–11 are complete on `codex/v3-forecasting-part-b`, based on main at `88095a8`. Part A is tracked in [PR #96](https://github.com/caseywalrath/transit-analysis-tool/pull/96). The Part A branch contains the [full phase plan](https://github.com/caseywalrath/transit-analysis-tool/blob/b539f161a346721c071cb19c881598e96a829f14/v3/docs/plans/forecasting-changes.md#4-part-b-three-studies).

| Phase | Work | Status |
| --- | --- | --- |
| 9 | Compare observed microtransit rates with the weekday request defaults | [Study complete](../research/microtransit-rates.md). Insufficient evidence to change the defaults. |
| 10 | Check frequency response for new fixed routes | [Study complete](../research/fixed-route-frequency.md). Neither alternative met the adoption rules. |
| 11 | Check demand response to changes near the start and end of fixed-route service | [Study complete](../research/service-span.md). Keep equal trip weights. |
| 12 | Review the three study decisions | Prepare a separate Part B pull request when the lead requests it. |

## Progress log

- **Phase 9, December 29, 2026.** The primary agent reproduced the existing weekday comparison for all 14 zones. Ten zone boundaries or proxies have repeatable Census and LODES counts, including three contextual rates. Seven zones entered the decision sample. The script verified that the existing weekday inputs reproduce all 14 prior figures and that the preset decision rule was not met. Census downloads stayed outside the repository. No app method or test expectation changed.
- **Phase 10, December 29, 2026.** The primary agent ran the V3 ridership worker for five agencies and reproduced the published typical estimates and observed counts for all 16 launches. The reconstruction covered 419 of 420 existing-route cases and reproduced the 19% median error and 94% within a factor of two. Neither alternative passed all the preset criteria. The [study](../research/fixed-route-frequency.md) and its saved inputs and script record the decision. Phase 11 still starts with the 50 Pittsburgh trip changes in the original validation.
- **Phase 11, December 30, 2026.** The primary agent matched the published Pittsburgh results for 50 service changes, including the 1.09 and 0.52 span split. Both discounts raised forecast error on the 29 routes with a change in early or late departures. The wider audit of the ten large span changes found substantial effects from service changes within the day. The study and calculation inputs are saved for Part B review. The app calculation stays as published.

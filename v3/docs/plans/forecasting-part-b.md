# V3 forecasting Part B

**Status.** Phase 9 is complete on `codex/v3-forecasting-part-b`, based on main at `88095a8`. Part A is tracked in [PR #96](https://github.com/caseywalrath/transit-analysis-tool/pull/96). The Part A branch contains the [full phase plan](https://github.com/caseywalrath/transit-analysis-tool/blob/b539f161a346721c071cb19c881598e96a829f14/v3/docs/plans/forecasting-changes.md#4-part-b-three-studies).

| Phase | Work | Status |
| --- | --- | --- |
| 9 | Compare observed microtransit rates with the weekday request defaults | [Study complete](../research/microtransit-rates.md). Insufficient evidence to change the defaults. |
| 10 | Check frequency response for new fixed routes | Begin by reproducing the 420-route comparison and the 16 launches in [ridership validation](../methods/ridership-validation.md). Follow the B2 decision rules in the full plan. |
| 11 | Check demand response to changes near the start and end of fixed-route service | Begin with the 50 Pittsburgh service changes in [the ridership method](../methods/ridership.md). Follow the B3 decision rules in the full plan. |
| 12 | Review the three study decisions | Prepare a separate Part B pull request when the lead requests it. |

## Progress log

- **Phase 9, December 29, 2026.** The primary agent reproduced the existing weekday comparison for all 14 zones. Ten zone boundaries or proxies have repeatable Census and LODES counts, including three contextual rates. Seven zones entered the decision sample. The script verified that the existing weekday inputs reproduce all 14 prior figures and that the preset decision rule was not met. Census downloads stayed outside the repository. No app method or test expectation changed.

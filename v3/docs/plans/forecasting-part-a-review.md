# V3 forecasting changes • Part A review

**Scope.** Phases 1–8 are complete locally against main at `88095a8`. No changes to V2 or Part B are included.

## What changes for a planner

- Forecast layers show the change in residents and jobs. A total of 12,000 against 10,000 means +2,000. An input of 12,000 in Changes means +12,000.
- Clear boarding files still apply immediately. Competing groups require a choice in Add unless a single agency matches. Route totals take precedence over stop details, and totals take precedence over parts. The examples fall from 18,000 to 9,000 and 800 to 400. Existing imports need a fresh import for these corrections.
- Ridership Forecast flags buses above 150 weekday boardings per revenue hour without changing the count. The [five-agency check](../methods/ridership-validation.md#bus-count-warning) found no flags in 420 matched routes. A monthly total can still slip through.
- A single paired route shows the main pattern's one-way time. The five-mile to six-mile example shows 25 to 30 minutes at 12 mph. The estimate still uses minutes per mile. A $3,000 weekday increase for about 301.545 added boardings gives $9.95 per added rider. The [table and totals](../methods/ridership.md#comparing-run-time-and-cost) use changes before display rounding.
- Microtransit labels all demand as requests. Cost per trip and productivity still use completed rides. After closing (hours) displays fleet time already included in the cost. Unknown fleets leave a blank. Geographic export field names changed as listed in the changelog.
- Microtransit and Commingling use [three to ten repeatable days](../methods/demand-response-vehicles.md). Request volume determines the sample. The first day remains the replay day. Unlocked answers refresh under method 26. Locked answers keep their stored output.

## Vehicle comparison

Each pair below gives vehicles in service and average wait in minutes. Wait is evaluated at the reported fleet rounded to whole vehicles. The last two columns agree at the displayed precision. This comparison uses square zones and published volumes, not actual trip logs.

| Zone | Previous three days | Adaptive | Ten days |
|---|---:|---:|---:|
| RIDE | 13 / 14 | 13 / 14 | 13 / 14 |
| GoGastonia | 13 / 14 | 13 / 14 | 13 / 14 |
| Smart Shuttle | 2 / 12 | 2 / 12 | 2 / 12 |
| SmartRide NE | 7 / 16 | 7 / 15 | 7 / 15 |
| QuickRide | 2 / 7 | 2 / 7 | 2 / 7 |
| MetGo | 3 / 8 | 3 / 8 | 3 / 8 |
| Bay Transit Express | 1 / 9 | 1 / 8 | 1 / 8 |
| Springbank Hill | 4 / 6 | 4 / 7 | 4 / 7 |
| Ride On Flex, Rockville | 1 / 2 | 1 / 2 | 1 / 2 |
| Ride On Flex, Wheaton-Glenmont | 1 / 3 | 1 / 3 | 1 / 3 |
| Southern Salt Lake County | 7 / 7 | 7 / 7 | 7 / 7 |
| DC Neighborhood Connect, Northeast | 2 / 4 | 2 / 4 | 2 / 4 |
| DART Connect | 2 / 6 | 3 / 7 | 3 / 7 |
| Go2 | 3 / 12 | 3 / 12 | 3 / 12 |

The median fleet ratio stayed at 1.00. Median wait error went from −4.2 to −4.3 minutes. Twelve zones have fewer than 500 requests and therefore use ten days already. Only two test the seven-day choice. No observed zone tests the five- or three-day choice.

## Limits and review checks

The [performance checks](forecasting-changes.md#phase-7--adaptive-simulation) stayed under the five-second slowdown limit. At 2,001 requests the shorter sample alone raised the result from 18 to 19 vehicles. Avoid attributing that difference to the extra rider. A standalone Microtransit run and Commingling can use different samples when bookings cross a threshold.

Focused checks covered supported project versions, locked results, forecast layers, boarding counts, ridership comparisons, dispatch, replay and shared service. The browser checks exercised both affected analyses in light and dark. The full regression suite last ran in Phase 5. Public route counts were used for the warning check. The import tests used synthetic files. The final 11 forecast integrity and zone tests passed. The set-point test verifies 20 requests on each of ten days and distinct endpoints on every request. Include the reviewed screen images in the pull request.

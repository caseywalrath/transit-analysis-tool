# Demand-response vehicles: method

This is how the app finds the number of vehicles that an on-demand zone needs. It simulates days of service. Riders request trips one after another, and each request goes to the vehicle that can take it with the least added time. The app then looks for the smallest fleet that keeps to the wait that you choose.

[Microtransit](microtransit.md) and [Commingling](commingling.md) use the simulation. Commingling adds [booked ADA trips](commingling.md#vehicles) with rules of their own. You can change its numbers in **Settings**, under **Demand-response vehicles**.

## How the simulation works

**Trips.** The app draws the start, the end and the time of each trip. The draw uses fixed random numbers, so the same question always gives the same answer. The simulation tries up to 20 draws for a trip at least 0.4 miles long. A shorter trip is allowed on the last draw. If both ends coincide, it draws a different reachable end from the available locations, keeping any hub requirement. This rare fallback gives each eligible entry equal weight. If there is demand but no valid pair, the analysis stops with a warning. Two points on the map can still have only one point with residents or jobs near it. The hours of a day differ in demand. From 6 AM to 9 PM the weights are 3, 5, 7, 6, 5, 5, 6, 6, 6, 8, 9, 8, 6, 4 and 3. Any other hour has a weight of 3. This profile is our judgment of a usual weekday.

**Dispatch.** Trips are assigned in the order of the requests. The app tries every vehicle, and every place in that vehicle's list of stops. It takes the one that adds the least driving time, and it also counts 0.3 minutes for each minute that the new rider waits. A place is allowed only if every rider on that vehicle keeps to the limits. A vehicle that is on its way to a stop finishes that leg first.

| Limit | Value |
|---|---|
| Target wait, on average | Your choice, 15 minutes to start |
| Longest wait | 1⅔ times the target wait, and at least 25 minutes |
| Short detours (new zones) | Direct time plus up to half that time or five minutes, whichever is less. Tighter Settings limits apply. |
| Long detours | Settings limit, initially 1.5 times the direct ride plus 5 minutes |
| Off | One seat |
| Trips served | At least 95% |
| Seats | 6 |
| Speed | 22 mph |
| Distance by street | 1.3 times the straight line |
| Getting on and getting off | 1 minute each |

**Simulated days.** The app rounds daily requests to a whole number for each zone, scenario and day type. It uses ten days below 500, seven from 500 through 1,000, five from 1,001 through 2,000 and three above 2,000. Each sample starts with the same days. The map plays day one. Commingling uses the combined request count to choose one sample for both fleets.

These are planning choices to limit computing time. They do not measure statistical confidence. All 14 Long detours cases below matched a ten-day run for vehicles and wait rounded to minutes. Only two had 500 or more requests and none exceeded 800. A change of sample can change a fleet by itself. In a ten-square-mile example at both 2,000 and 2,001 requests, five and ten days gave 18 vehicles while three gave 19. Treat a small change across a threshold with caution.

**Vehicles.** The app tries 1, 2, 3 vehicles and so on, up to 60. It stops when the simulated days together meet the limits. Each day draws the same number of requests. Wait is the sum of minutes to pickup divided by pickups across all simulated days. Sharing uses the same denominator. A day with no pickups contributes refusals and zero wait observations. For cost, find each vehicle's last drop-off plus unloading, subtract closing time, and keep only positive differences. Sum those minutes over vehicles, average over all simulated days and divide by 60. Two overlapping late rides on one vehicle count once.

## Check against zones in operation

We compared the simulation with 14 zones of 13 agencies in the United States and Canada, with software from several companies. For each zone, we simulated its size, its hours and its trips with an average wait of 15 minutes. We did not adjust any number of the simulation to them.

**Vehicles in service** are the average over all hours of service. Where a source gives revenue hours, we divided them by the hours that the zone is open. Otherwise we used trips per revenue hour, or the number of vehicles that the source says are in service.

| Zone | Sq mi | Weekday trips | Vehicles in service | Long detours | Reported wait (min) | Wait with Long detours (min) | Short detours | Wait with Short detours (min) | Short fleet minus observed |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| [Wilson, NC](https://www.ncdot.gov/divisions/integrated-mobility/public-transit-services/on-demand-microtransit/Documents/ncdot-on-demand-microtransit-annual-report-2025.pdf) | 32.3 | 800 | 11.9 | 13 | | 14 | 15 | 16 | +3.10 |
| Gastonia, NC (same report) | 53.4 | 589 | 11.6 | 13 | | 14 | 15 | 15 | +3.44 |
| Morrisville, NC (same report) | 10.4 | 66 | 1.3 | 2 | | 12 | 2 | 13 | +0.69 |
| Eastern Wake County, NC (same report) | 129.2 | 81 | 3.3 | 7 | | 15 | 9 | 15 | +5.73 |
| Smithfield and Selma, NC (same report) | 20.4 | 57 | 2.5 | 2 | | 7 | 2 | 7 | -0.55 |
| [Wise and Norton, VA](https://drpt.virginia.gov/wp-content/uploads/2023/05/drpt-rural-microtransit-case-study-and-report-final.pdf) | 15 | 102 | 2.8 | 3 | 20 | 8 | 3 | 9 | +0.22 |
| [Gloucester, VA](https://www.ridegrtc.com/wp-content/uploads/2025/01/Richmond-Region-Micro-Transit-Study-Final_Report.pdf) | 10 | 20 | 1 | 1 | 7 to 9 | 8 | 1 | 9 | 0 |
| [Springbank Hill, Calgary](https://info.rideco.com/hubfs/2%20Pager%20Case%20Study%20Files/RideCo_Calgary-Transit_Springbank-Hill-Case-Study_DIGITAL_011723.pdf) | 6 | 326 | 4.9 | 4 | 11 | 7 | 5 | 8 | +0.06 |
| [Rockville, MD](https://montgomerycountymd.gov/DOT-Transit/Resources/Files/timetables/Flex%20Microtransit%20Performance%20Assessment%20-%20Final%20Report%20-%20Updated%202_11_2021.pdf) | 0.7 | 10 | 1 | 1 | 6 | 2 | 1 | 2 | −0.002 |
| Wheaton-Glenmont, MD (same report) | 3.4 | 23 | 1.8 | 1 | 9 | 3 | 1 | 3 | -0.85 |
| [Southern Salt Lake County, UT](https://legacy.rideuta.com/-/media/Files/About-UTA/Reports/Via/Final_UTA_microtransit_pilot_Q1_report.pdf) | 36 | 316 | 11.1 | 7 | 11 | 7 | 8 | 8 | -3.11 |
| [Northeast Washington, DC](https://www.mwcog.org/assets/1/6/DC_-_TLC_FY22_Microtransit_in_DC_Final_Report.pdf) | 11.3 | 122 | 6, the most at once | 2 | 16 | 4 | 3 | 4 | -3.00 |
| [Delaware](https://www.ridegrtc.com/wp-content/uploads/2025/01/Richmond-Region-Micro-Transit-Study-Final_Report.pdf) | 10 | 107 | 3 | 3 | 9 | 7 | 3 | 7 | 0 |
| Muskegon, MI (same study as Delaware) | 50 | 61 | 3 | 3 | 8 to 10 | 12 | 4 | 12 | +1.00 |

**Short detours tends high in total.** Using identical requests and random seeds, Short detours needs 72 vehicles, Long detours 62 and reported service averages sum to 65.3. Short detours is above seven observations, below five and equal to two, using unrounded observations. Its median signed difference is +0.03 vehicles. Three large North Carolina overestimates drive much of the excess. These square-zone simulations compare whole vehicles with average vehicles in service. The gap column uses unrounded inputs.

The simulated wait is for the number of vehicles that the zone has in service. Three zones do not state their hours, so we used 12 hours for Calgary, Delaware and Muskegon. This hardly affects the number of vehicles.

- **Long detours is centered on observed fleet size.** The median of simulated to actual vehicles is 1.00. Among the 11 zones with up to 8 vehicles in service, 9 are within one vehicle.
- **A single zone can be far off.** The ratio goes from 0.33 to 2.14. Pilots with few riders have more vehicles than the simulation needs. The zone in eastern Wake County has fewer, probably because its riders can book a day ahead and it is very large.
- **Waits are too short.** Where a wait is reported, the simulated wait is about 4 minutes shorter in the median. Compare waits between two designs, and do not promise them to riders.

The figures and their page numbers are in `test/fixtures/zones.json`, and `test/zones.test.ts` repeats the comparison. We read the reports for Washington and Utah through a tool that extracts answers from a page. The Calgary figures come from the software company. Check a figure in its source before you cite it.

## Shared trips

The simulation puts a second rider in a vehicle when nobody's ride becomes longer than the limit above. With Long detours in the 14 zones, 6% to 84% of the simulated trips are shared for some of the way, and busy zones are at the high end. Without any sharing, 5 of the 14 zones need the same number of vehicles, and most others need one more. The two busiest each need 18 instead of 13.

Agencies define a shared trip in different ways, so published figures are hard to compare. Two zones in Virginia report the share of the riders' time that is shared, which the simulation can give in the same way:

| Zone | Reported | Simulated |
|---|---:|---:|
| [MetGo, Virginia](https://drpt.virginia.gov/wp-content/uploads/2023/05/drpt-rural-microtransit-case-study-and-report-final.pdf) | 37% of riders' time | 30% |
| Bay Transit, Virginia (same study) | 21% of riders' time | 17% |
| [Southern Salt Lake County, Utah](https://legacy.rideuta.com/-/media/Files/About-UTA/Reports/Via/Final_UTA_microtransit_pilot_Q1_report.pdf) | 13% to 29% of trips, definition not stated | 50% of trips |

For the Virginia comparison, we divided the time from pickup to drop-off spent with another rider by total rider time. We used the reported fleet rounded to whole vehicles for all three comparisons. The simulation does not overstate sharing in the two small zones. In a large and busy zone it may. If you know an operator's own figure, compare it with the result before you rely on the number of vehicles.

## Vehicles in service and vehicles needed

A zone needs more vehicles than it has in service on average. Drivers take breaks, vehicles charge, and an agency puts more vehicles out at busy times. We also compared the simulation with 99 zone designs in two published studies by Via for Utah, from [2021](https://www.rideuta.com/-/media/Files/About-UTA/Reports/2021/UTA_Microtransit_Consulting_Report_Final.pdf) and [2025](https://auth.rideuta.com/-/media/Files/About-UTA/Reports/2025/2030_Microtransit_Planning_Memo.pdf). It found 71% and 75% of the vehicles in those designs, in the median. Those designs are a company's model and not observed service.

The two comparisons fit together if they are about two different numbers:

- **Vehicles in service** are what the simulation finds. Revenue hours and cost follow from them.
- **Vehicles needed** are the vehicles in service times an allowance of **1.33**, which is 1 ÷ 0.75, rounded up. They are for planning the fleet, without spares.

If the allowance were also in the revenue hours, the hours would be about one-third too high for the zones in operation.

## Where it stops being valid

- **The comparison used squares.** We do not have the boundaries of these zones, so trips were spread over a square of the same size. The app uses the census blocks of the real zone.
- **Travel is a straight line times 1.3.** A river with one bridge, or a freeway through the zone, makes the result too optimistic.
- **The number of vehicles is the same all day.** An agency can run fewer at quiet times.
- **Some zones serve less than 95% of requests.** Sources rarely say how many requests were refused.
- **It is not for a whole paratransit system.** For the first expansion in Buffalo it needed 39% more vehicles, where the [study](https://nfta.com/sites/default/files/2025-05/paratransit-study-final-report-section-two.pdf) has 22%. [Paratransit](paratransit.md) uses another method.
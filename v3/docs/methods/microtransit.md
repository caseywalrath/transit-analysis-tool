# Microtransit: method

This analysis estimates what an on-demand zone would take: weekday requests, vehicles, revenue hours, cost, trips per revenue hour and cost per trip. You choose the zones, the hours of service, where trips can go, and either the target wait or the number of vehicles.

**The number of trips is the weakest part.** Zones in operation differ by a factor of three in trips per person, and the app cannot tell why. If your agency has a zone in operation, use its own rate. You can change it in **Settings**, under **Microtransit demand**.

The method and its starting numbers were approved with the [plan](../archive/12-demand-response.md#decisions-for-the-lead) in December 2026.

## The calculation

1. **Weekday requests** = (residents + jobs in the zone) ÷ 1,000 × the trip rate. The starting rates are 1, 2 and 3 for Low, Typical and High. A local Typical rate scales all three proportionally for any pattern, including Anywhere.
2. **The hours of service** change the trips. The rate is for service from 6 AM to 8 PM or longer. A shorter day has the part of those trips that falls within its hours. The [profile by hour](demand-response-vehicles.md#how-the-simulation-works) is our judgment of a usual weekday. A longer day has no more trips.
3. **Saturday and Sunday** have 60% and 50% of a weekday's trips, if the zone runs on those days.
4. **Where trips begin and end** follows the demand of each census block, as in Market Analysis: residents, adjusted for the vehicles in their households, plus two for each job. If the zone has hubs, 15% of trip ends are there, spread evenly over the hubs. [Other patterns](#where-trips-can-go) change this step.
5. **Vehicles in service** come from a [simulation](demand-response-vehicles.md) of three to ten days depending on daily requests for each case and each type of day. It finds the fewest vehicles that keep to the target wait that you chose and serve 95% of the requests. If you set the number of vehicles instead, it finds the [wait and the trips served](#a-number-of-vehicles-instead-of-a-wait). The number of vehicles is the same all day. It is never below the minimum that you set, even on a day without trips.
6. **Revenue hours** for a day equal vehicles in service × scheduled hours, plus the simulated fleet's average time finishing rides after closing. Multiply by days of that type and sum across the year. **Cost** = revenue hours × rate per hour. The days in the year come from **Settings**, under **Cost**.
7. **Vehicles needed** = vehicles in service on the busiest type of day × 1.33, rounded up. The allowance covers breaks, charging and busier times of day. It does not include spares.

Suppose every request gets a ride and all vehicles finish by closing. A zone of 10 square miles has 40,000 residents and jobs together, so it has 80 weekday requests in the typical case. With 2 vehicles in service for 14 hours on 255 weekdays, it has 7,140 revenue hours. At $90 per hour, that costs $642,600 a year, or $31.50 per trip, with 2.86 trips per revenue hour. The fleet is 3 vehicles.

**Several zones** can each have their own hours, wait or vehicles, trip pattern and rate, and each has its own vehicles. Polygons that are not microtransit zones share the settings of the result. Daily totals use the first operating day across zones, starting with weekdays. Annual totals include all operating days. Unserved is the difference between displayed requests and displayed rides served. If zones overlap, the trips on the shared land count in each zone. The total counts the residents and jobs there once.

**Requests and completed rides.** Weekday requests include everyone who asks, even when no vehicle can serve them. For each day type, multiply requests by the share served in the simulation and then by days per year. Add those rides across day types and zones before dividing. Both fleet choices use completed rides for trips per revenue hour and cost per trip. If one zone serves 50 of 100 requests and another serves all 100, the combined service carries 150. At 30 vehicle-hours and $90 per hour, that gives 5 rides per hour and $18 per ride. A fleet with no pickups still costs money. Its wait and cost per ride are unknown.

**After closing (hours)** in the Days table is the average of the daily fleet totals for that zone, case and day type. If two vehicles finish 15 and 30 minutes late, that day contributes 0.75 vehicle-hours. The table shows zero when the fleet finishes on time and leaves the cell blank when fleet size is unknown. Revenue hours and cost already include this time.

**Closing time** is the cutoff for new requests. Each vehicle finishes the rides it accepted, including the last unloading. The extra time is paid at the usual rate. This planning convention excludes garage travel, overtime premiums and minimum shift payments. The fleet comparison uses the finish times for each fleet size. No fixed-route ridership is added or taken away when a zone overlaps a route.

## A number of vehicles instead of a wait

Microtransit shows requests, vehicles in service, average wait, served and unserved for a weekday or the first available weekend day. Only active zones contribute. Wait is weighted by riders picked up. Annual productivity and cost per ride use completed rides.

A budget often sets the vehicles, and the wait is what comes of it. When you type **Vehicles in service**, the same simulated days run with exactly that many vehicles. Read these two figures together.

- **Average wait** is from the request to the pickup, over the riders who are served.
- **Trips served** is the share of requests that get a ride. A request is turned down when no vehicle can be there within 25 minutes, or when the rider or someone on board would ride too long.

Read the two together. With far too few vehicles, the average wait stays below 25 minutes only because many requests are turned down. The app warns you when fewer than 95% of the typical trips are served. **Weekday requests** includes everyone who asks. **Trips/rev hr** and **Cost per trip** count only the trips that are served.

The two ways agree for a target wait of up to 15 minutes. If a target wait of 15 minutes takes 4 vehicles, 4 vehicles that you type give the same days and the same wait. That wait is often shorter than the target, because vehicles only come in whole numbers. With a target wait over 15 minutes, riders may also wait longer than 25 minutes before a request is turned down, so the same number of vehicles serves more of them.

## Where trips can go

| Trips | Who counts | Where trips begin and end |
|---|---|---|
| **Anywhere** | All residents and jobs in the zone | Two places in the zone, by demand. With hubs, 15% of trip ends are at one of them |
| **To or from hubs** | All residents and jobs in the zone | One end at a hub, each hub as likely as another. The other end is a place in the zone, by demand. Half of the trips go to the hub, at all hours |
| **Between set points** | Residents and jobs in the zone within ¼ mile of a set point, in a straight line | Two set points, each as likely as the demand of the blocks that are nearest to it |

A hub or set point can be up to a mile outside the zone. Vehicles then drive there in a straight line times 1.3, as they do inside.

**We found no published trip rate for the last two patterns.** Services like them exist, such as the Denver Connector, which runs only between the curb and a hub, and MARTA Reach in Atlanta, which uses virtual stops ([review of peer systems](https://baltometro.org/wp-content/uploads/files/bmc_documents/general/transportation/transit/Microtransit-Solutions%20_Peer-Case-Studies-Report.pdf)). The number of trips per 1,000 people is therefore your judgment. Until you type one, the app uses the rate for trips anywhere and shows a warning. That rate is probably too high for hubs, because trips between two other places are no longer possible. The Low and High case stay as far from your number as they are from the usual one, at half and one and a half times.

For the same number of trips, the pattern changes the vehicles little. In made-up square zones of 10 and 20 square miles with 80 to 400 trips, hubs and set points took from none to 2 fewer vehicles.

## Shared trips

**Shared trips** is the share of riders who have someone else on board for some of the way. The simulation puts riders together where nobody's ride becomes too long, so sharing is already part of the vehicles and of the trips per revenue hour. [Demand-response vehicles](demand-response-vehicles.md#shared-trips) compares it with zones in operation.

**Shared rides** applies to public trips in Microtransit and Commingling. **Off** serves one booking at a time. **Short detours** starts new zones at a limit of half the direct ride time or five extra minutes, whichever is less. A tighter limit in Settings applies. **Long detours** uses the limit in Settings, initially half the direct time plus five extra minutes. On a ten-minute trip these choices allow zero, five and ten extra minutes. Existing zones with sharing enabled use Long detours. ADA bookings retain their own rules.

## The simulated weekday on the map

The map and Hexagons table show typical requests for the displayed day. The density is requests per square mile. The replay shows only rides that the fleet serves.

The bar at the bottom of the map plays the first simulated day of the typical case, with the number of vehicles in the result. It takes 7.5 seconds. Lines are straight because the simulation does not follow streets. Riders who get no ride are not drawn. A real day would have other trips, so use it to explain the calculation and not to show where people will ride.

## Where the starting numbers come from

| Number | Value | Source | How sure |
|---|---|---|---|
| Weekday trips per 1,000 residents and jobs | 1, 2 and 3 | A [study for Lexington](https://lextran.com/wp-content/uploads/2025/08/Lextran-Microtransit-Feasibility-Study-Exec-Summary-Final-Report1.02.pdf), later planning figures for Utah, and two Utah zones in operation, at about 1.3 and 3.9 | Weak |
| Saturday and Sunday trips | 60% and 50% of a weekday | Planning assumption based on NTD demand response and DART GoLink. Evidence favors large seven-day operations. | Weak |
| Trip ends at the hubs, where trips go anywhere | 15% | Our judgment | Weak |
| Rate per hour | $90 | Published plans use $52 to $109 | Moderate, because contracts vary |
| Vehicle allowance | 1.33 | [Comparison with studies and zones in operation](demand-response-vehicles.md#vehicles-in-service-and-vehicles-needed) | Moderate |

The numbers for the vehicles, such as speed and seats, are in [Demand-response vehicles](demand-response-vehicles.md#how-the-simulation-works).

## Reading the result

- **Compare trips per revenue hour with zones in operation.** Most carry 1.5 to 4. A result outside that range needs an explanation.
- **Use all three cases.** Low and High are both plausible. The number of vehicles often changes between them.
- **The table of waits** shows the typical case with one vehicle less and with up to two more. It is for the first type of day that has service, which is usually the weekday. The cost beside each is for the whole year.
- **Do not promise the simulated wait to riders.** Reported waits were about 4 minutes longer in the median.

## Where it stops being valid

- **Trip rates may not transfer** to another region, a very high or low fare, or a zone with strong fixed-route service.
- **It does not estimate** how many riders would come from fixed routes, or what a removed transit route would save. Operating Cost has the cost of the route.
- **Travel is a straight line times 1.3.** A river with one bridge, or a freeway through the zone, makes the result too optimistic.
- **Large zones do worse.** In [Pennsylvania](https://www.pa.gov/content/dam/copapwp-pagov/en/penndot/documents/programs-and-doing-business/transit/informationandreports/studies/microtransit-study/penndot-bpt-microtransit-in-pennsylvania-study.pdf), zones under 15 square miles tended to carry more passengers per hour. The app shows a warning above that size.
- **There is no estimate above 60 vehicles in service.** The comparison with zones in operation goes up to 13.
- **Without jobs data,** trips count residents only, so they are too low. The app says so.
- **Trips stay inside the zone,** except to a hub or set point up to a mile outside it.
- **A pilot with few riders** often has more vehicles in service than the simulation finds. Set the minimum vehicles if you know that the agency will always run more than one.

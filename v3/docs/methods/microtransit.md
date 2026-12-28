# Microtransit: method

This analysis estimates what an on-demand zone would take: weekday trips, vehicles, revenue hours, cost, trips per revenue hour and cost per trip. You choose the zones, the hours of service and the average wait.

**The number of trips is the weakest part.** Zones in operation differ by a factor of three in trips per person, and the app cannot tell why. If your agency has a zone in operation, use its own rate. You can change it in **Settings**, under **Microtransit demand**.

The method and its starting numbers were approved with the [plan](../archive/12-demand-response.md#decisions-for-the-lead) in December 2026.

## The calculation

1. **Weekday trips** = (residents + jobs in the zone) ÷ 1,000 × the trip rate. The rate is 1, 2 and 3 for the Low, Typical and High case.
2. **The hours of service** change the trips. The rate is for service from 6 AM to 8 PM or longer. A shorter day has the part of those trips that falls within its hours. The [profile by hour](demand-response-vehicles.md#how-the-simulation-works) is our judgment of a usual weekday. A longer day has no more trips.
3. **Saturday and Sunday** have 35% and 25% of a weekday's trips, if the zone runs on those days.
4. **Where trips begin and end** follows the demand of each census block, as in Market Analysis: residents, adjusted for the vehicles in their households, plus two for each job. If you choose a hub, 15% of trip ends are there.
5. **Vehicles in service** come from a [simulation](demand-response-vehicles.md) of three days for each case and each type of day. It finds the fewest vehicles that keep to the average wait that you chose and serve 95% of the requests. The number of vehicles is the same all day. It is never below the minimum that you set, even on a day without trips.
6. **Revenue hours** = vehicles in service × hours of service × days in the year. **Cost** = revenue hours × rate per hour. The days in the year come from **Settings**, under **Cost**.
7. **Vehicles needed** = vehicles in service on the busiest type of day × 1.33, rounded up. The allowance covers breaks, charging and busier times of day. It does not include spares.

Here is an example. A zone of 10 square miles has 40,000 residents and jobs together, so it has 80 weekday trips in the typical case. With 2 vehicles in service for 14 hours on 255 weekdays, it has 7,140 revenue hours. At $90 per hour, that costs $642,600 a year, or $31.50 per trip, with 2.86 trips per revenue hour. The fleet is 3 vehicles.

**Several zones** can each have their own hours, wait, hub and rate, and each has its own vehicles. Polygons that are not microtransit zones share the settings of the result. In the total, weekday trips are those of the zones that run on weekdays. Vehicles in service are for a weekday, or for the busiest day of a zone without weekday service. The total adds up their trips, vehicles, hours and cost. If zones overlap, the trips on the shared land count in each zone. The total counts the residents and jobs there once.

## Where the starting numbers come from

| Number | Value | Source | How sure |
|---|---|---|---|
| Weekday trips per 1,000 residents and jobs | 1, 2 and 3 | A [study for Lexington](https://lextran.com/wp-content/uploads/2025/08/Lextran-Microtransit-Feasibility-Study-Exec-Summary-Final-Report1.02.pdf), later planning figures for Utah, and two Utah zones in operation, at about 1.3 and 3.9 | Weak |
| Saturday and Sunday trips | 35% and 25% of a weekday | [National Transit Database](https://www.transit.dot.gov/ntd), 2025. The Saturday median is 28% for general-public services and 42% for ADA services. The Sunday medians are 15% and 30% | Weak |
| Trip ends at the hub | 15% | Our judgment | Weak |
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
- **Trips stay inside the zone.** The hub can be a transfer point, but it has to be in the zone as well.
- **A pilot with few riders** often has more vehicles in service than the simulation finds. Set the minimum vehicles if you know that the agency will always run more than one.

# Paratransit: method

The **Cost** view of Paratransit estimates what ADA paratransit would take each year if the fixed-route network or the service-area policy changed. It gives trips, revenue hours, cost, trips per revenue hour, peak vehicles and cost per trip.

The app starts with what the agency counts today. It then adjusts those figures for the area that is gained or lost. Without a count of trips, the app gives no estimate. It shows the area and who is inside, and the national range of trips per resident for reference.

**The analysis does not know where riders travel.** A large dialysis clinic or medical center in the new area can matter more than all of its residents. In a sample week of 2023, eight work and day programs made 41% of the paratransit trips in [Buffalo](https://nfta.com/sites/default/files/2025-05/paratransit-study-final-report-section-two.pdf). Ask the agency about such places before you use an estimate.

The method and its starting numbers were approved on December 25, 2026 (decisions D6 to D8 of the [plan](../archive/12-demand-response.md#decisions-for-the-lead)). You can change the numbers in **Settings**, under **Paratransit** and **Paratransit demand**.

## What the agency supplies

| Figure | If it is not known |
|---|---|
| Paratransit trips per year, and the year of the count | There is no estimate |
| Trips per revenue hour | 1.9, the national median |
| Cost per revenue hour | $115, the national median |
| Peak vehicles, without spares | Revenue hours ÷ 1,921, the national median of revenue hours per vehicle |
| Distance in use | ¾ mile |

The national figures are for 2025 and come from the [National Transit Database](https://www.transit.dot.gov/ntd). They cover services where at least 90% of trips are ADA trips: 164 services for productivity and hours per vehicle, and 141 for cost. The cost of 80% of these services is between $66 and $172 per revenue hour, so an agency's own rate matters.

Trips are passenger trips as an agency reports them, including companions and attendants. The count belongs to the existing network at the distance in use. If you limit the result to an area with **Within**, the count should be of the trips inside that area.

## The calculation

1. **Two areas are drawn** by the rules of the [ADA service area](../analyses.md#ada-service-area). The existing area uses the existing network and the distance in use. The scenario uses the network, transit routes and distance that you choose.
2. **Homes are weighted** by the residents who have difficulty walking. The census reports this for each tract (table B18105, ages 5 and over). **Destinations are weighted** by jobs.
3. **The share gained** is the home weight that only the scenario covers, divided by the home weight of the existing area.
4. **The share of trips lost** takes both ends of a trip into account, because both have to be inside the area:

   Lost = 1 − (1 − share of homes lost) × (1 − share of jobs lost)

   For example, a scenario that loses 10% of homes and 20% of jobs loses 28% of trips. **Keep current riders** sets this to zero, and the existing area is then served as well.
5. **Trips** = trips today × growth × (1 − lost + response × gained)
6. **Trips per revenue hour** = trips per revenue hour today × (scenario area ÷ existing area) ^ elasticity
7. **Revenue hours** = trips ÷ trips per revenue hour. **Cost** = revenue hours × rate. **Peak vehicles** change in proportion to revenue hours and are rounded up.

Growth starts at 0% per year. It applies from the year of the count to the year that you choose.

## Trips in what is gained and lost

The **Area** view shows trips per year beside each part of a change, with the typical case and the trips of today:

- **Gained** = trips today × growth × response × home weight gained ÷ home weight of the existing area.
- **Lost** = trips today × growth × the share of trips lost from step 4.

The lost trips include trips that begin in the part that stays, because their other end is in the part that is lost. One piece on the map has the trips of that piece alone. The pieces therefore do not have to add up to the total. The figures are only shown for the whole network, because the agency's count of trips is about all of it.

## The three cases

| | Low | Typical | High |
|---|---:|---:|---:|
| Response to new area | 0.1 | 0.5 | 1.0 |
| Productivity by area | −0.1 | −0.2 | −0.3 |

**Response to new area** says how many trips the new residents make, compared with those who are covered today. At 1.0 they make as many per person. The Buffalo forecast is slightly above 1.0, with 14% more residents and 16% more trips. A [pilot in Rhode Island](https://ripta.com/sites/default/files/2026-02/RIde%20Anywhere%20FINAL%20Pilot%20Evaluation%20Report.pdf) carried about one-eighth of the trips that were forecast. That was its first full year, with little marketing. The typical value is our judgment between the two.

**Productivity by area** is an elasticity. Trips are longer in a larger area, so a vehicle carries fewer of them in an hour. The Buffalo study implies −0.23 from its trips per hour, and −0.13 to −0.19 from its trips and hours, which do not quite agree. This rests on one study.

Here is an example for an agency with 120,000 trips, 1.9 trips per revenue hour, $115 per revenue hour and 34 peak vehicles. Its area grows from 120 to 138 square miles and gains 10% in home weight.

| | Existing | Low | Typical | High |
|---|---:|---:|---:|---:|
| Trips | 120,000 | 121,200 | 126,000 | 132,000 |
| Trips per revenue hour | 1.90 | 1.87 | 1.85 | 1.82 |
| Revenue hours | 63,158 | 64,687 | 68,196 | 72,449 |
| Cost | $7,263,158 | $7,439,036 | $7,842,497 | $8,331,583 |
| Peak vehicles | 34 | 35 | 37 | 40 |

**When the area only gets smaller,** all three cases have the same trips, because the response applies only to new area. They differ in productivity alone. High then has the fewest hours and the lowest cost. Use the Low case for savings, for the reason in the comparison with Indianapolis below.

## Check against a published study

The [Buffalo study](https://nfta.com/sites/default/files/2025-05/paratransit-study-final-report-section-two.pdf) forecast 22% more revenue hours for corridors that reach 1½ miles on each side, and 45% more for 3 miles on each side. This method, with a response of 1.0 and an elasticity of −0.2, gives 22% and 42%. Both starting numbers come partly from this study, so the agreement is expected.

## Comparison with other agencies' plans

We compared the method with two more plans that publish figures before and after a change. We did not adjust the starting numbers to them. These plans are forecasts too. The comparison shows whether methods agree. It does not show what happened after a change.

| Plan | Change | Their forecast | This method: Low, Typical, High |
|---|---|---|---|
| [Rhode Island, 2022](https://www.ripta.com/wp-content/uploads/2023/04/RI-Statewide-Paratransit-Study-December-2022.pdf) | From ¾ mile to the whole state. The area becomes about 3.1 times as large and gains 28% in residents | 31% more trips, 52% more hours and cost | Trips: +3%, +14%, +28%. Hours: +15%, +43%, +80% |
| [Indianapolis, 2020](https://www.indygo.net/wp-content/uploads/2020/04/REVISED-Tasks-4-and-5-Report-Service-Delivery-Options-and-Fiscal-Impact-3-11-20.pdf) | From the whole county to the ADA area. The area becomes about one-third smaller | 16% fewer trips, 18% lower cost | Cost, with their 16% fewer trips: −19%, −23%, −26% |

- **Rhode Island.** The forecast of hours is inside the range of the three cases. The forecast of trips is slightly above the High case. We used residents for the share gained, because the study does not give the residents who have difficulty walking. The hours today are our calculation from the study's cost and its cost per hour.
- **Indianapolis.** In the plan, 11% of eligible riders live outside the ADA area, but 16% of trips are lost. This supports counting both ends of a trip. We could not test the size of the loss, because the plan does not give the share of destinations outside. The plan expects almost no gain in productivity from a smaller area. The Low case comes close to its savings. The Typical and High cases overstate them.
- **Utah.** The [Paratransit Forward study](https://utawww.rideuta.com/-/media/Files/Current-Projects/Paratransit-Forward/Paratransit_Forward_Final_Report.pdf) expects about 43% higher cost by 2029 with corridors of 1½ miles on each side. We did not find the new area or the new trips in it, so we could not make the comparison.

We read the Indianapolis report directly. We read the Rhode Island study and the Utah study through a tool that extracts answers from a page. Check their figures in the original before you cite them.

## Where it stops being valid

- **Destinations are only known by jobs.** Clinics, day programs and work programs are not separated.
- **It is for a change to a service that exists.** It does not estimate trips for an agency without paratransit.
- **A larger change is less certain.** The numbers rest on changes between about one-third less area and three times as much.
- **It leaves out** fare changes, stricter eligibility, travel training, a limited supply of drivers, and changes to the hours of service.
- **The cost per revenue hour stays the same** at every size. A large expansion may need a new garage or a new contract.
- **Difficulty walking is not eligibility.** The census asks about serious difficulty walking or climbing stairs. An agency decides eligibility person by person.
- **Without jobs data,** only homes count for the share of trips lost. The estimate of lost trips is then too low.
- **The national range of trips per resident** is for whole urban areas. An agency's figure here is for the residents of its paratransit area, so it can be somewhat higher.

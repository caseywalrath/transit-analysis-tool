# Commingling: method

Both fleets use the same [simulated days](demand-response-vehicles.md). The app adds the rounded counts of on-demand and booked requests to select three to ten days. Adding booked trips can change the sample compared with a separate Microtransit run.

Commingling means that ADA paratransit trips ride on the same vehicles as other on-demand trips. This analysis compares two ways to serve one microtransit zone:

- **Separate:** the zone has its own vehicles, and ADA trips stay on paratransit.
- **Commingled:** the zone's vehicles also take the ADA trips that begin and end inside the zone.

It gives vehicles, hours and cost for both, the change in cost, and the share of paratransit hours that must be saved for the two to cost the same.

**The answer can be that nothing is saved.** Published results are few and mixed. Use the break-even to talk with someone who schedules your paratransit. Do not use the change in cost alone.

The method was approved with the [plan](../archive/12-demand-response.md#decisions-for-the-lead) in December 2026.

## ADA trips inside the zone

If you know how many ADA trips have both ends in the zone during its hours, type the weekday number. It is better than any estimate. Otherwise the app estimates it from the trips per year in **Settings**, under **Paratransit**:

1. **An average weekday** is the trips of a year divided by 294 with the usual days per year. That number is 255 weekdays, 52 Saturdays at 42% and 58 Sundays at 30% of a weekday. The shares are the national medians of ADA services in the [National Transit Database](https://www.transit.dot.gov/ntd) for 2025.
2. **Trips begin** in proportion to the residents who have difficulty walking, in the area where paratransit is required today. This is the peak area of the [ADA service area](../analyses.md#ada-service-area) at the distance in use.
3. **Trips end** in proportion to jobs, with fewer trips to jobs that are farther away. The app finds how fast trips fall off, so that the average trip is 7.5 miles by street. That is the national average for 2025. If the area is too small for such long trips, distance has no effect.
4. **Only trips with both ends in the zone count.** If part of the zone is outside the ADA area, nothing there counts.
5. **Only trips during the zone's hours count.** The app spreads a day's ADA trips over 6 AM to 9 PM, so zone hours outside that time add none. All others stay on paratransit in both columns, and they are not in the figures.

A Saturday has 42% and a Sunday 30% of the weekday's ADA trips, adjusted for the hours of the zone on that day. The app does this for a typed number as well.

**Another year.** The trips per year in Settings belong to the year of the count. To estimate a later year, set **Growth per year** and **Year** under **Analysis settings**, as in Paratransit. A forecast changes the residents and jobs of the zone, but it does not change the agency's count, so set both together. A typed number does not grow.

If the census has no data on difficulty walking here, the app uses all residents and says so. It also names the transit routes that the ADA area leaves out or counts at all times.

**The estimate does not know where riders go.** One dialysis clinic or day program inside the zone can double the number.

## Vehicles

The zone's own trips are those of the typical case of [Microtransit](microtransit.md). The [simulation](demand-response-vehicles.md) finds the vehicles for them. Then it runs the same days again with the ADA trips added. These have rules of their own:

| ADA trips | Value |
|---|---|
| Booking | The day before. They are given to vehicles first |
| Pickup | At most 15 minutes before or after the booked time, a window of 30 minutes |
| Boarding | 4 minutes to get on and 4 minutes to get off |
| Longest ride | 1.5 times the direct ride plus 15 minutes |
| Refusals | None. If one ADA trip does not fit, the app adds a vehicle |

These are planning values, and an agency's own policy may differ. You can change them in **Settings**, under **Commingling**. The limits for all other riders stay as they are in Microtransit. The zone never needs fewer vehicles with ADA trips than without. If you set the number of vehicles, the zone starts with that number. ADA trips then add vehicles until the zone's own riders wait no longer, and are served no less often, than before or than the usual limits.

## Cost

1. **Zone cost** uses the scheduled vehicle-hours plus time finishing accepted rides after closing. Compute that time separately for each fleet, including final unloading of booked rides on shared vehicles. Multiply daily vehicle-hours by days of that type and the zone's hourly rate, then add the day types.
2. **Paratransit hours** = ADA trips in the zone in a year ÷ the agency's trips per revenue hour. **Paratransit cost** = those hours × the agency's rate per hour.
3. **Hours saved** is the share of those paratransit hours that the agency would no longer run. The three cases are **50%, 75% and 100%**. We found no published value. If a few trips leave a vehicle's day, the day does not get shorter by the same amount, so 100% is the best possible case. The Commingled column shows 75%.
4. **Break-even** = added zone cost ÷ paratransit cost. It is the share of hours that has to be saved. If it is over 100%, the app shows **Never**. If the zone needs no more vehicles, it is 0%.

Assume the last riders finish by closing. A zone needs 3 vehicles in service alone and 4 with 30 ADA trips on a weekday. It runs 14 hours on 255 days at $90 per hour. Paratransit has 1.9 trips per revenue hour at $115.

| | Separate | Commingled at 75% |
|---|---:|---:|
| Zone hours | 10,710 | 14,280 |
| Zone cost | $963,900 | $1,285,200 |
| Paratransit hours | 4,026 | 1,007 |
| Paratransit cost | $463,026 | $115,757 |
| Total cost | $1,426,926 | $1,400,957 |

The change is +$89,787 at 50%, −$25,970 at 75% and −$141,726 at 100%. The break-even is 69%.

## What the rules require

An eligible rider keeps every right of the ADA on a shared vehicle: next-day booking, no limit on the number of trips, and a fare of at most twice the fixed-route fare ([49 CFR 37.131](https://www.ecfr.gov/current/title-49/section-37.131)). An agency also has to report ADA trips separately. The analysis assumes that every vehicle of the zone is accessible.

## Where it stops being valid

- **Vehicles are whole numbers.** Ten more ADA trips can cost nothing or a whole vehicle. Try a few numbers of trips before you draw a conclusion.
- **Published results are few.** In Lincoln, Nebraska, commingling raised ADA trips per revenue hour from 1.5 to 2.0 ([TCRP Synthesis 183](https://nap.nationalacademies.org/resource/29206/9780309994750_508.pdf)). We found no zone with published figures for both ways, so we could not test the result as a whole.
- **Trips that leave the zone stay on paratransit.** They are often most of the trips of its residents.
- **The simulated waits are too short,** as in Microtransit. Compare the two columns, and do not promise the times to riders.
- **It compares one zone at a time.** Vehicles that serve several zones are not part of it.
- **It leaves out** the cost of accessible vehicles, driver training, software, and a change in how many people ask for ADA trips.
- **All limits** of [Microtransit](microtransit.md#where-it-stops-being-valid) apply here too.

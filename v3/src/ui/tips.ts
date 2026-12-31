// What a setting or a method term means, in a sentence or two, shown on hover. Nothing here is written on the page itself.
import { usedBySaid } from '../analyses/usedBy.ts'
import type { SettingsId } from '../project/settings.ts'
import type { AnalysisKind } from '../project/types.ts'
import type { Tips } from './controls/tips.ts'

export const TRACT_TIP = 'Published for census tracts only. Each block group uses the rate of its tract, so this shows less local detail than the map suggests.'
/** What the button does to the densities. */
export const TUNE_TIP = 'Sets each density so that three in four transit routes with that frequency reach it, at midday on a weekday. The whole network counts, wherever the study area is.'

const APPORTION = 'How an area partly inside a boundary is counted. Residents shares it by where people live, Land area by how much of it is inside, and Entire area counts every area it touches in full.'
const DEMAND = 'Residents, weighted by vehicles at home, plus two for each job, per acre.'
const DENSITY = 'Residents plus two for each job, per acre. Parks and water count as land.'
const SUPPORTED_SAID = 'A rating of how much service the residents and jobs per acre support. The densities, and the minutes that each rating stands for, are in Settings.'
/** Of figures that are the project's own. */
export const FIGURE_TIPS: Tips = {
  'Transit demand': DEMAND,
  'Transit demand per acre': DEMAND,
  'One-way run time': 'Time on the main pattern, excluding layover. A loop shows one full circuit. The forecast uses minutes per mile.',
  'Revenue hours': 'The time that vehicles are in service, with layover. In Service Levels, each street has the share of a route’s hours that its trips spend there.',
  'Revenue miles': 'The miles of all trips from their first stop to their last. Deadhead is left out.',
  'Supported service': SUPPORTED_SAID,
  'Density per acre': DENSITY,
}

const DELAY = 'Seconds added for each crossing of this kind when walking is measured in minutes.'
const SUPPORTED = 'Two numbers: the least residents per acre, with two added for each job, and the minutes between trips that this rating stands for.'
const DAYS = 'How many days a year run this schedule. Yearly hours and cost follow from it.'
const STARTS = 'When this part of the day starts. The part before it ends then.'
/** By section, then by the label of the row. */
export const SETTINGS_TIPS: Readonly<Record<SettingsId, Tips>> = {
  near: {
    Points: 'How far from a point counts as near it. A point can have a distance of its own.',
    'Bus stops': 'How far from a bus stop counts as near transit.',
    'Rail stations': 'How far from a rail station counts as near transit. A stop that buses and trains share counts as rail.',
  },
  walking: { Speed: 'Turns walking minutes into distance. Lower it to represent slower walkers.', 'Major crossing': DELAY, 'Minor crossing': DELAY },
  riding: {
    'Walk to a stop': 'The longest walk at the start of a trip. In Location it is the longest walk at the location in both directions. For minutes and for trips between places it applies at both ends.',
    'Longest first wait': 'How much of the wait before the first ride counts in the travel time, since riders time their walk to infrequent service. Waits for transfers count in full. Clear it to count the whole wait, for instance to compare frequencies.',
    'Walk from a stop': 'The longest walk at the end of a trip. In Location, the area within a time reaches this far from each stop, in both directions.',
    'Walk to transfer': 'The longest walk between two stops during a trip.',
    'Transfer time': 'The least time between getting off and the next departure.',
    Transfers: 'The most transfers in one trip.',
  },
  dayParts: { 'AM peak': STARTS, Midday: STARTS, 'PM peak': STARTS, Evening: STARTS, Night: STARTS },
  census: {
    Areas: 'Block groups show more local detail. Tracts are larger and have smaller margins of error.',
    Year: 'The last of the five years that the survey covers.',
    'Apportion by': APPORTION,
    Forecast: 'Adds the growth in a forecast layer to today’s residents and jobs.',
  },
  supported: { 'Values from': 'The published study, standards or network that the densities come from. Another choice replaces all the values below.', Source: 'The document that the densities come from.', High: SUPPORTED, Medium: SUPPORTED, Low: SUPPORTED },
  elasticity: {
    Trips: 'How strongly riders respond to more or fewer trips. At 0.65, 10% more trips bring about 6% more riders.',
    'Demand nearby': 'How strongly riders respond to more or fewer people and jobs near the stops.',
    'Minutes per mile': 'How strongly riders respond to slower or faster service. It is negative because slower service loses riders.',
  },
  cost: {
    'Rate per hour': 'What one hour of service costs. A transit route can have a rate of its own.',
    'Rate covers': 'Whether the rate is for revenue hours or for platform hours, which add deadhead.',
    Deadhead: 'The share of platform hours without passengers, such as trips to and from the garage.',
    Layover: 'The share of revenue hours spent waiting at the end of the line.',
    'Spare ratio': 'Reserve vehicles, as a share of those needed at the busiest time.',
    Weekdays: DAYS, Saturdays: DAYS, Sundays: DAYS,
  },
  standards: {
    'Every (min)': 'The longest allowed time between trips from the first hour to the last.',
    From: 'Service at this frequency has to start by this time.',
    Until: 'Service at this frequency has to last until this time.',
    'Riders/hour': 'The fewest riders per revenue hour. Without a number, riders are not judged.',
    Modes: 'The modes this class is for. A transit route is only placed in a class for its mode.',
  },
  equity: { 'Show as': 'Only the map and its table change. The figures of the groups count census blocks, whatever the map shows.',
   
    Limit: 'The largest difference between a group and everyone else before it counts as a disproportionate effect.',
    'Low-income': 'Who counts as low-income.',
  },
  major: {
    'Route miles': 'The change in length that makes a change major. Blank means that length is not tested.',
    'Revenue hours': 'The change in revenue hours that makes a change major. Blank means that hours are not tested.',
    Span: 'The change in weekday hours of service that makes a change major. Blank means that span is not tested.',
    'New or discontinued': 'Whether a new or discontinued transit route is always a major change.',
  },
  paratransit: {
    'Trips per year': 'One-way passenger trips, as reported to the National Transit Database. Without them there is no estimate.',
    'Year of trips': 'The year in which the trips were counted. Growth starts from it.',
    'Trips/rev hr': 'Trips per revenue hour of your paratransit. While it is blank, the national median is used.',
    'Rate per hour': 'What a revenue hour of paratransit costs. While it is blank, the national median is used.',
    'Peak vehicles': 'The most vehicles in service at once, without spares. While it is blank, they follow from the revenue hours.',
    'Distance in use': 'How far from a transit route you serve today. The federal minimum is ¾ mile.',
  },
  paratransitDemand: {
    'Response to new area': 'How strongly trips follow the people in an added area. At 0.5, 10% more residents with difficulty walking bring 5% more trips.',
    'Productivity by area': 'How trips per revenue hour change as the area grows. It is negative because longer trips lower it.',
  },
  zoneDemand: {
    'Trips per 1,000 residents and jobs': 'Weekday trips in a zone that runs from 6 AM to 8 PM or longer.',
    'Saturday trips, of a weekday': 'Saturday trips as a share of weekday trips.',
    'Sunday trips, of a weekday': 'Sunday trips as a share of weekday trips.',
    'Trip ends at the hub': 'The share of all trip starts and ends that are at a hub, where trips can go anywhere and a zone has one.',
  },
  zoneVehicles: {
    'Driving speed': 'The speed between stops, including traffic.',
    Seats: 'The most riders on board at once.',
    'Trips served': 'The share of requests that must get a ride within the limits. A higher share takes more vehicles.',
    'Boarding time': 'The time to get on, and again to get off.',
    'Longest ride, times direct': 'The longest ride as a multiple of the direct ride. A longer limit lets more riders share a vehicle.',
    'Longest ride, added time': 'Minutes added to the longest ride, whatever its length.',
    'Vehicle allowance': 'Turns vehicles in service into vehicles needed, for breaks, charging and busier times. Spares are not included.',
  },
  commingling: {
    'Paratransit hours saved': 'The share of the paratransit hours of these trips that would no longer run.',
    'Average ADA trip': 'The length of a paratransit trip by street. Longer trips leave a zone more often.',
    'ADA pickup window': 'The time between the earliest and the latest pickup.',
    'ADA boarding time': 'The time to get on, and again to get off.',
    'ADA ride, times direct': 'The longest ADA ride as a multiple of the direct ride.',
    'ADA ride, added time': 'Minutes added to the longest ADA ride, whatever its length.',
  },
}
/** No question of an analysis goes by these. They judge its answer. */
const JUDGED = 'Used in the table of transit routes, in Operating Cost and for the first target of Service Levels.'
/** With the analyses that each of them changes. */
export const settingsTips = (id: SettingsId): Tips =>
  Object.fromEntries(Object.entries(SETTINGS_TIPS[id]).map(([label, tip]) => [label, `${tip} ${id === 'standards' ? JUDGED : usedBySaid(id, label)}`.trim()]))

const TIME = 'The part of the day whose frequency counts.'
const GROWTH = 'The yearly change in ADA trips, from the year of the count to the year below.'
const AREA_RULES: Tips = {
  Basis: 'Peak extent covers routes in service at either weekday peak. All service hours covers every route with trips.',
  Distance: 'How far the area reaches from bus routes and rail stations. The federal minimum is ¾ mile.',
  'Fill gaps to': 'Pockets up to this size, surrounded by the area, count as inside it.',
  'Out-of-service gap': 'Applies only when trips resume later, as on commuter or split routes. During a wait longer than this, the route’s corridor leaves the area. After the last trip, service simply ends.',
  Within: 'Entire network counts the whole area. A polygon counts only the part inside it.',
  'Compared with': 'Another distance to set against this one. With two networks, it is the distance of the existing one.',
  'Growth per year': GROWTH,
  Year: 'The year of the estimate.',
  'Keep current riders': 'Keeps serving today’s riders in a part of the area that is lost.',
  'Trips per year': 'Estimated as in the cost: from the trips of today, by who has difficulty walking in what is gained, and by homes and jobs in what is lost.',
}
export const ZONE_TIPS: Tips = {
  'Target wait': 'The longest average wait to plan for, from the request to the pickup. A shorter wait takes more vehicles. Setting it clears the vehicles, which then follow from it.',
  'Average wait': 'What the wait would be with these vehicles, from the request to the pickup, over the trips that are served. Setting a wait clears the vehicles, which then follow from it.',
  'Vehicles in service': 'How many are out at the same time, without spares. If you set it, the wait follows from it. Clear it to go back to a target wait.',
  Trips: 'Anywhere lets riders go between any two places in the zone. To or from hubs has one end of every trip at a hub. Between set points takes riders only from one point to another.',
  Hubs: 'Points where many trips start or end, such as a station. They can be up to a mile outside the zone.',
  'Set points': 'The only places where riders get on and off. People within ¼ mile of one can use the service.',
  'Trips per 1,000 people': 'Weekday trips for each 1,000 residents and jobs that can use the service. No published rate was found for this pattern, so it is your judgment.',
  'Shared rides': 'Whether riders can share a vehicle. The longest shared ride and the seats are in Settings.',
  'Rate per hour': 'What a revenue hour in the zone costs.',
  'Minimum vehicles in service': 'The fewest vehicles in service while the zone runs, however few trips there are.',
}
/** Of the details of a drawn transit route. */
export const ROUTE_TIPS: Tips = {
  Replaces: 'The timetable routes that this one stands in for. They leave the networks it is in, and comparisons treat it as a change of them. Several are also compared as a group.',
}
const SHOWN_TIPS: Tips = {
  Direction: 'Whether people start at the location or travel to it. The walks are limited in the same way both times, so a difference comes from the timetable.',
  Map: 'Area within shades what is in reach of the location for up to three times. Minutes gives every hexagon, census area or polygon the travel time of its middle resident.',
}
const AROUND_TIP = 'Entire project + 1 mi is within a mile, in a straight line, of every drawn transit route, every stop of every GTFS layer and every other drawing. A polygon counts as it is.'
const COMMON: Tips = {
  ...FIGURE_TIPS,
  Geography: 'The units that the map is divided into. Totals stay the same, but density differs with the size of the units.',
  'Cell size': 'Smaller cells show more local detail, but their figures are less certain. Larger cells are steadier and hide small pockets of density.',
  'Apportion by': APPORTION,
  Forecast: 'Adds the growth in a forecast layer to today’s residents and jobs.',
}
/** Of all views of Service Levels. */
const SERVICE: Tips = {
  Area: 'Entire network counts everything near the chosen transit routes. A polygon counts only what is inside it, and then shows shares of all its residents and jobs.',
  None: 'These streets have no trips in the chosen part of the day. The hours and miles are of the whole day, such as those of trips that only run at the peaks.',
  Target: 'A street or a stop meets the target when trips come at least this often.',
  Measure: 'What the classes are of. A stop has the best class of the streets that its transit routes run along there.',
  Corridors: 'Lines drawn along streets. The result is then only about what runs along them. Turn on Follow streets to keep a line on its street.',
  'Street names': 'Adds the names of the streets to the table and the panel. For a whole region, this takes about half a minute more the first time.',
  'Every (min)': 'All transit routes on the corridor together. At least half of its length has this frequency or a better one.',
  'Best to worst': 'The most and the least frequent stretches of the corridor.',
  'First trip': 'When the first trip of the day comes by, along at least half of the corridor.',
  'Last trip': 'When the last trip of the day comes by, along at least half of the corridor.',
  'Span (h)': 'From the first trip that comes by to the last one.',
  Trips: 'Trips in a day this way, along at least half of the corridor.',
  'Meets target': 'The share of the corridor with trips at least as often as the target.',
  Time: TIME,
}
/** The inputs of each analysis that need a word. */
const OWN: Readonly<Partial<Record<AnalysisKind, Tips>>> = {
  areaProfile: {
    From: 'Whether distance is measured from the stops of a transit route or from its whole line.',
    Within: 'How far from the points, stops and lines counts as inside.',
    Period: 'Over time compares surveys five years apart, and the jobs of each year since 2010. The map then has hexagons.',
    'Show as': 'Census areas are what the survey counts. The figures of hexagons and polygons are spread from them by where people live, so they are less certain, above all in small hexagons. The totals stay the same.',
    'Map units': 'Percent colors the map by share, and Number by how many people there are.',
  },
  coverage: SERVICE,
  reach: { ...SHOWN_TIPS, Leaving: 'The result uses the middle travel time of trips that leave during this period.', Arriving: 'The result uses the middle travel time of trips that arrive during this period.', Minutes: 'Up to three time limits, each with an area of its own.',
    'Early arrival': 'The wait at the location before the time to be there. It counts up to the longest first wait in Settings.',
    Place: 'Click a place in the area to see the trip there: each walk, wait and ride.',
    'Travel time': 'The middle one of the trips that leave during the period, as on the map. The steps below are those of that trip.',
    Range: 'From the quickest departure to the slowest of nine in ten.',
    Existing: 'The middle travel time to the same place on the existing network.' },
  routeReach: {
    'Show segments': 'Divides each route where the rating of the residents and jobs along it changes.',
    'Shortest segment': 'A shorter stretch joins the neighbor with the closest rating.',
    'One-seat trip up to': 'How long a trip on one transit route may take. Every route has the same 7.5 minute wait and 12 mph, and the walks count. It compares where routes go, not how fast or how often they run.',
    'Residents reached': 'Residents along the route that the average resident near it gets to within the minutes, without a transfer.',
    'Jobs reached': 'Jobs along the route that the average resident near it gets to within these minutes, without a transfer.',
    Scheduled: 'The minutes between trips on this day and at this time, as the average of both directions.',
    Rating: SUPPORTED_SAID,
    'Per acre': 'Residents plus two for each job, per acre around the stops of the route.',
    'Stop boardings': 'Average boardings on the chosen kind of day at the stops there, in both directions and by every transit route that serves them. Only stops with counts are included.',
    Time: 'When the scheduled frequency is taken. What the route reaches does not depend on it.',
  },
  times: {
    ...SHOWN_TIPS,
    'Origin area': AROUND_TIP, Area: AROUND_TIP,
    'Travel time limit': 'A job counts when the trip takes no longer than this.',
    Leaving: 'The result uses the middle travel time of trips that leave during this period.',
    Arriving: 'The result uses the middle travel time of trips that arrive during this period.',
    Shortest: 'The quickest trip from any home in the first area to any home or job in the second.',
    Median: 'Half of the trips take less time. Each home in the first area counts by its residents, and each destination by its residents and jobs.',
    '9 in 10 within': 'Nine in ten trips take no longer than this. One remote block hardly moves it.',
    Longest: 'The slowest trip within two hours. One remote block can set it.',
    'With a trip': 'The share of all trips between the two areas that take two hours or less. The times above are of those.',
  },
  demand: {
    'Entire project': 'Everything drawn and every transit route in the project.',
    Distance: 'How far the area reaches from points, lines and transit routes. Polygons count as they are.',
    'Separate areas': 'Each place is an area with totals of its own. The total for all of them counts shared land once.',
    'Service filter': 'Not near transit leaves out places that the network reaches. Underserved keeps places with half of the trips that their rating stands for, or fewer.',
    Frequency: 'Only service at least this frequent counts as near transit.',
    Time: TIME,
  },
  frequency: SERVICE,
  stops: { 'Near threshold': 'Two stops closer than this are listed as candidates to combine. The map calls them close when it is colored by spacing.',
    'Far threshold': 'Stops farther than this from the next one, in a straight line, count as far apart. A quarter mile is a starting point, not a standard.',
    'Color by': 'Spacing is the distance to the closest next stop. Transfer routes counts the other transit routes of the network within the walk to transfer in Settings.',
    Show: 'Transfers finds where riders change between transit routes, how long they wait there, and where two transit routes cross without a place to change.',
    'Transfer place': 'Stops of different transit routes within this distance of each other count as one place.',
    'Median wait': 'From each arrival to the next departure of each other transit route, with the walk between the stops. A connection counts as often as it is possible, and waits over 2 hours are left out.',
  },
  equity: { 'Show on map': 'Only hexagons where the share of the group is at or above its average near the network. The figures stay those of everyone.' },
  adaArea: AREA_RULES,
  paratransit: AREA_RULES,
  flows: {
    Locations: 'A location counts as one place, or as the cities in it. One alone always stands for its cities.',
    Transit: 'Which commutes the arrows stand for. The widest arrow is the pair of places with the most, so widths do not compare between two maps.',
    Arrows: 'The largest flows on the map. The table has all of them. Pairs with fewer than 100 workers have no arrow.',
    Trip: 'Commutes with a transit trip in the time limit.',
    'Travel time limit': 'Door to door, with the walks and the wait. Commutes that take longer count as without a trip.',
    Leaving: 'LODES does not say when people work, so every commute is planned at these hours.',
    'One seat': 'Commutes with a trip without a transfer in the time limit, even when a trip with a transfer is quicker.',
    'No stop near home': 'Home is farther from every stop than the longest walk in the settings.',
    'No stop near work': 'Work is farther from every stop than the longest walk in the settings.',
    Walk: 'Up to 20 minutes on foot. These are not gaps.',
    'Change to one seat': 'Commutes that need a transfer in the existing network and none in the proposed one.',
    Pay: 'The lowest of three pay levels that the Census Bureau publishes. Part-time work is included.',
    'Share of its workers': 'Of all workers who live in that place, wherever they work. A place in another state can lack it.',
    'Work in own city, survey': 'Of the residents who live in a city and have a job, those who say that they work in that city. The American Community Survey asks people, and the worker counts use the address that the employer reports, so the two differ.',
    'Work from home, survey': 'Residents with a job who usually work from home, from the American Community Survey. The worker counts place each of them at the address that the employer reports.',
    'Beyond the map': 'These workers are in the table and in every share.',
  },
  microtransit: ZONE_TIPS,
  commingling: { ...ZONE_TIPS, 'Weekday ADA trips in zone': 'ADA trips on a weekday with both ends in the zone. While it is blank, they are estimated from your agency’s trips.', 'Growth per year': GROWTH, Year: 'The year of the estimate.' },
}
export const resultTips = (kind: AnalysisKind): Tips => ({ ...COMMON, ...OWN[kind] })

/** How something behaves on the map. */
export const mapTips = (isResult: boolean): Tips => ({
  Locked: isResult ? 'It keeps its figures when the project changes, and cannot be deleted.' : 'It cannot be moved, changed or deleted.',
  Selectable: 'When this is off, clicks on the map go to what is under it.',
})

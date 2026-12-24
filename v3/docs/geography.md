# Reporting geography

Transit Demand and Travel Times maps use the selected area as the study boundary. The Geography buttons choose how to divide the map. Travel Times between places uses the selected pairs directly.

- **Hexagons** use whole cells of 96, 192 (default) or 320 acres. Edge cells include nearby blocks outside the boundary.
- **Census areas** use tracts or block groups clipped to the boundary. Whole census areas include all intersecting areas in full.
- **Polygons** use project polygons clipped to the boundary.
- **Walksheds** in Transit Demand use project points or drawn stops and a distance or time. The standard walking controls also allow straight-line buffers.

Overlapping polygons or walksheds assign shared land to the first chosen feature. A completely covered feature has no remaining area. Disjoint shapes avoid double counting. Densities use the resulting acreage, including parks and water.

Census blocks place residents and households by their 2020 distribution and jobs by workplace block. By land area spreads survey counts uniformly across each source census area. Jobs remain at workplace blocks. This option applies to Transit Demand polygons, census areas and walksheds without a forecast or service filter. Service filters and forecasts require block locations and use the block method.

Area Profile draws the portion of each census area inside the boundary. Its colors and exported demographic fields refer to the whole source geography. The panel uses the analysis boundary. Adding the map counts can overstate the population inside it.

Job Access estimates jobs reachable from each area's population-weighted center within the travel time limit, leaving in the selected period. To a place measures the median resident's time arriving in the period. Larger or irregular areas can place the center far from residents. Compare networks using the same boundary, allocation and geography. The resident total sums the rounded counts in the displayed areas and can differ slightly from an independently rounded study total. The resident rows show the time needed or jobs reachable for at least 10%, 50% and 90% of residents, starting with the best access. For example, if the 90% row reads 45 min, at least 90% can arrive within 45 minutes. If fewer can arrive within two hours, that row reads >120 min. A dash means no estimate. The 50% row uses the same definition as the median resident.

Select one or more map areas or table rows to summarize just those origins. In a comparison, each network is ranked separately for the same set of origins. A difference between two thresholds does not measure the change experienced by a particular person. Mapped area sums the cells represented in the result or selection. It can differ from the study boundary, especially with whole cells or filtered demand.

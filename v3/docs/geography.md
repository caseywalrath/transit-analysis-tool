# Reporting geography

The maps of Market Analysis, Travel Times, Area Profile and Service Equity have a boundary, and **Show as** chooses how the map inside it is divided. Area Profile starts with census areas, and the others start with hexagons. **Between** in Travel Times uses the selected places directly.

- **Hexagons** use whole cells of 96, 192 (default) or 320 acres. A cell at the edge is cut at the boundary and counts only the people and jobs inside it. The totals therefore match the study area.
- **Census areas** use tracts or block groups clipped to the boundary. Whole census areas include all intersecting areas in full.
- **Polygons** use project polygons clipped to the boundary.
- **Separate areas** in Market Analysis gives each chosen place an area of its own: what is around a point, line or transit route within the distance, or a polygon as it is. It takes the place of **Show as**.

Polygons and separate areas may overlap. Each one keeps all of its own land, people and jobs, whatever order you chose them in. Totals count shared land once, so they can be smaller than the sum of the rows. The result says when areas overlap.

Densities use acres of land, parks and water. A hexagon or census area that the boundary cuts keeps the density and supported frequency of the whole hexagon or census area. Its color then does not depend on where the boundary falls.

Census blocks place residents and households by their 2020 distribution and jobs by workplace block. By land area spreads survey counts uniformly across each source census area. Jobs remain at workplace blocks. This option applies to Market Analysis polygons, census areas and separate areas without a forecast or service filter. Service filters and forecasts require block locations and use the block method.

Area Profile first draws the portion of each census area inside the boundary. Its colors and exported demographic fields refer to the whole source geography. The panel uses the analysis boundary. Adding the map counts can overstate the population inside it.

Area Profile **over time** draws hexagons of 0.3 square miles, or 1 square mile where the area is larger than 800 square miles. They are cut at the boundary, and their figures are those of the whole hexagon.

A hexagon that the boundary does not cut counts with its nominal size, such as 192 acres. Its drawn size differs slightly from that. Hexagons without people or jobs are not drawn. For both reasons, the mapped area can differ by about one percent from the area that Area Profile shows.

**Jobs** in Travel Times estimates jobs reachable from each area's population-weighted center within the travel time limit, leaving in the selected period. **Minutes** in the **Location** view measures the median resident's time to or from the location. Larger or irregular areas can place the center far from residents. The resident total sums rounded counts of the displayed areas, so it can differ from the study area by a few people. Compare networks using the same boundary, allocation and geography. The resident rows show the time needed or jobs reachable for at least 10%, 50% and 90% of residents, starting with the best access. For example, if the 90% row reads 45 min, at least 90% can arrive within 45 minutes. If fewer can arrive within two hours, that row reads >120 min. A dash means no estimate. The median resident in the headline is the 50% figure. With a selection or a comparison it has a row of its own.

Select one or more map areas or table rows to summarize just those origins. In a comparison, each network is ranked separately for the same set of origins. A difference between two thresholds does not measure the change experienced by a particular person. Mapped area sums the cells represented in the result or selection. It can be smaller than the study area, because cells without people or jobs are not drawn and a filter removes others. With whole census areas it can be larger.

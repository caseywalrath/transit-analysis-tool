# Phase 9: Compare and Service equity

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** set a proposal beside today's network in any analysis, see what changed for each transit route, and see who gains and who loses.

**Status:** built 2026-12-23. The lead decided G6 and G7 that day, and that a project holds one proposal beside today's network. For another, duplicate the project. [Ridership](9b-ridership.md) has its own sub-plan.

## Two networks without setting any up

Each transit route is in **Existing**, **Proposed** or **Both**:

| Transit route | Starts as |
|---|---|
| In a timetable | Both |
| In a timetable, once a copy replaces it | Existing |
| A copy, or a new one | Proposed |

- One field, **Network**, in the details of a transit route and of a timetable, and a column in the table to change many at once. A discontinued transit route is one set to Existing. A second timetable can be Proposed, and the first then Existing.
- Whoever only draws a new transit route beside a timetable has both networks already.
- Hidden transit routes stay in.

## Comparing

1. **Network** joins the inputs of an analysis once the two differ: Existing, Proposed or **Compare**. It starts as Proposed, which is what every analysis covers today.
2. **Panel:** each value has Existing, Proposed and the change beside each other.
3. **Map:** what is gained and lost, in two colors that differ in lightness as well as hue, and what stays the same in gray.
   - Coverage: areas gained and lost. Reach: the same for its times.
   - Frequency: streets where something comes more or less often, or no longer.
   - Travel times: minutes faster or slower for each hexagon.
   - Demand map: places newly near transit, or no longer.
4. **Table:** transit routes paired by number, then by name, as in 2.x. A copy is paired with what it replaces. A pair can be changed there. The project keeps it, and results about only some transit routes take the new one in and let the old one go.
5. The change in jobs that the average resident can reach, for all residents and for each group, is the headline of Travel times.

## Service equity

The [method](../methods/service-equity.md). An entry in Analyze that is there whenever a transit route is. The policy, its limit and rules for a major change, is in Settings beside Standards, and saved with the project.

## Order of work

1. Network field, saved project version 7, pairing; the port of `service-compare.js` with its 9 recorded cases.
2. Compare in Service and cost and in Coverage, then the others.
3. Service equity, with hand-worked cases for one network and two.
4. Checks: identical networks change nothing, whatever is hidden; swapping the networks turns every gain into the same loss; Pittsburgh's two timetables give the figures of the method note; speed on two large timetables.

## Left out

- Drawing an impact area by hand.
- Fare changes, which need a survey of riders.

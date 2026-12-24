# Version 3 documents

Each document covers one subject and can be read on its own. Read the one that answers your question, not all of them.

| Question | Document |
|---|---|
| How do I use the app? | [Guide](guide.md), for planners |
| What was decided, and what needs the project lead? | [Decisions](decisions.md) |
| What is unfinished, untested or waiting? | [Status](status.md) |
| How should a screen look, read and behave? | [Design](design.md) |
| How is the code put together? How do I add an analysis? | [Architecture](architecture.md) |
| What does an analysis count, and by which rules? | [Analyses](analyses.md): the shared rules, then one section for each |
| Which numbers can be changed, and where is each one kept? | [Adjusting the analyses](adjusting.md) |
| Why these equity and ridership methods, and how well do they do? | [Service equity](methods/service-equity.md), [Ridership](methods/ridership.md), [Ridership: validation](methods/ridership-validation.md) |
| How do the two apps share a project? | [Costing link](costing-link.md) |
| What do consultants' studies do? | [Consultant studies](research/consultant-studies.md) |
| What is planned but not done? | [Plans](plans/README.md) |
| Why was it built this way, and what was tested then? | [Archive](archive/README.md): finished phases, the progress log, the audit of 2.x |

The archive is a record. Where it differs from a document above, the document above is right. Where a document differs from the code, trust the code and correct the document.

## Keeping them useful

- **One home for each fact.** Elsewhere, link to it. Numbers of a method are in `adjusting.md`, colors and sizes in `src/styles.css`, the shape of a project in `src/project/types.ts`.
- **Current documents say what is,** not how it came to be. Dates and reasons that no longer decide anything go to the archive or to `CHANGELOG.md`.
- **A plan lives in `plans/` while it is being built.** When it is finished, move the rules that still hold into the current documents, and the plan into `archive/` with its result. Add it to the table there.
- **A decision by the lead** goes into `decisions.md` on the day it is made.
- `test/docs.test.ts` fails when a link, a heading that a link points to, or a file named in a current document is not there.

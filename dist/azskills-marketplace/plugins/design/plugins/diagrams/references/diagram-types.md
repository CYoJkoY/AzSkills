# Relationship to Type

Pick the diagram type from the dominant relationship in the subject. This table
is a decision aid, not a taxonomy to decorate.

| Dominant relationship | Type | Typical subject |
| :--- | :--- | :--- |
| Components and their boundaries or deployment | `architecture` | Services, modules, layers, infrastructure |
| Ordered steps with decisions and branches | `workflow` | Processes, pipelines, runbooks, agent loops |
| Messages between participants over time | `sequence` | API calls, protocols, request lifecycles |
| Data produced, transformed, stored, consumed | `dataflow` | ETL, analytics, event streams |
| States and the triggers between them | `lifecycle` | Order state, connection state, document state |
| Entities, keys, and cardinality | `erd` | Databases, domain models |
| One root with strict containment or hierarchy | `tree` | File systems, taxonomies, org or decision trees |
| Types, members, inheritance, composition | `class` | Object models, schema families |
| Events on a shared time axis | `timeline` | Incidents, history, release or project milestones |
| Nested stages with overlap or duration | `waterfall` | Call stacks, profiling, staged plans |
| A repository understood from evidence | `codebase` | Whole-repo overview, ownership map |
| An existing diagram under audit | `review` | Any artifact |

## Disambiguation

- Containment vs flow: if boxes sit inside other boxes, use a tree or an
  architecture grouping; if things move between boxes, use a dataflow.
- Order vs state: if the point is the sequence of steps, use a workflow; if the
  point is which mode the system is in, use a lifecycle.
- Participants vs stages: if lines represent messages between actors, use a
  sequence; if lines represent duration or nesting, use a waterfall.
- One repository, several possible types: choose the type that answers the
  user's actual question. A dependency question is not an ownership question.

## Mixed subjects

When a subject genuinely has two dominant relationships, produce two diagrams
with the same title family rather than one hybrid. Say in the output which
question each diagram answers.

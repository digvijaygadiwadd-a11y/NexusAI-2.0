# NexusAI 2.0: Case Study

**One line:** upload a dataset and get profiling, KPIs, detected business problems, forecasts and plain-English SQL answers in one place, with every number traceable to a calculation.

## 1. The problem
A small business team's data work is scattered: cleaning in Excel, queries in a SQL client, charts in a BI tool, forecasts somewhere else, and an AI chatbot that cannot be trusted with numbers. Each hand-off costs time, and non-technical managers wait on an analyst for every question.

## 2. Root causes
| Root cause | Consequence |
|---|---|
| Insight needs several tools and SQL skill | Managers depend on analysts, answers are slow |
| LLMs are non-deterministic and can write wrong or destructive SQL | AI answers cannot be trusted without checking |
| Dashboards show numbers but do not say *what is wrong* | Problems are noticed late |

## 3. Decisions I made, and why
1. **The LLM only translates; it never computes.** KPIs, problem detection and forecasts are deterministic code. Every finding carries evidence (the formula, the source columns).
2. **Treat AI-generated SQL as untrusted input.** Every query is parsed into an AST and must be one read-only `SELECT`, touching only dataset tables. Rows are capped, execution has a timeout, and every attempt is audit-logged.
3. **One pipeline, one platform:** ingest, profile, detect, explain, query, in a single flow with role-based access.
4. **Say nothing when there is no evidence** ("NO DATA -> NO CLAIM"). A rule that cannot run reports nothing instead of guessing.

## 4. Measured results (reproducible)
Run `npx tsx benchmarks/pipeline-benchmark.ts` and `npm test`.

| Evidence | Result |
|---|---|
| Automated tests | **18 passing** (auth, profiling, KPIs, SQL security, ingestion, end-to-end) |
| Analysis speed on the 4 built-in datasets (99 rows) | profile + KPIs + problem detection in **about 30 ms total** |
| SQL attacks blocked in tests | non-SELECT, stacked statements, other tables (`users`, `audit_logs`, `pg_catalog`), `SELECT INTO`, `pg_read_file`, `pg_sleep` |

## 5. Outcome cases (real output on the built-in sample datasets)
| Dataset | What the platform found | Decision it enables |
|---|---|---|
| SaaS subscriptions | Churned customers spiked **144.2%** above average in 2024-07 | Investigate that month's cohort and support load before more spend on acquisition |
| Corporate OpEx | Sales & Marketing exceeded budget by **$975,000 (119.6% above plan)** | Put procurement review on discretionary spend |
| Supply chain | **4 of 12** items below reorder point; worst holds 15% of its reorder level | Reorder by distance below threshold, worst first |

*These are demonstration datasets, so the outcomes show the capability and the decision logic, not real company savings.*

## 6. Bugs I found in my own work, and fixed
- **SQL validator gap:** it checked statement type only, so `SELECT ... FROM users` passed. I proved it with test queries, added a table allow-list and function deny-list, and added regression tests.
- **Wrong "segments":** the first benchmark run reported individual order IDs as "loss-making segments", and treated `lead_time_days` as a date. I traced both to the profiler, fixed them, and added tests.
- **Coverage gap:** supply-chain data reported nothing, so I added a reorder-point rule.

## 7. Limitations and next steps
- Sample datasets are small (12-39 rows); performance at scale is untested.
- Validation is in application code; production should also use a read-only database role (see `SECURITY.md`).
- Next: measure NL-to-SQL accuracy on a 30-question test set and track it.

## 8. Interview Q&A
**Why not let the LLM answer directly?** It can invent numbers. I use it for translation only and compute everything else deterministically, with evidence.
**How did you secure AI-generated SQL?** AST validation (one SELECT only), a table allow-list, a function deny-list, row cap, timeout and audit log. I also found and fixed a gap in my first version.
**What would you do differently?** Add a read-only DB role, measure NL-to-SQL accuracy, and test on larger data.

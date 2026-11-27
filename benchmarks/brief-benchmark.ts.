/**
 * Reproducible benchmark: runs the deterministic analysis pipeline
 * (profile -> KPIs -> problem detection) on the four built-in sample datasets.
 * Run with:  npx tsx benchmarks/pipeline-benchmark.ts
 */
import { performance } from 'node:perf_hooks';
import { sampleDatasets } from '../server/sampleDatasets';
import { dataProfiler } from '../server/dataProfiler';
import { kpiEngine } from '../server/kpiEngine';

const rows: any[] = [];
for (const ds of sampleDatasets) {
  const t0 = performance.now();
  const profile: any = dataProfiler.profile(ds.records, ds.id);
  const t1 = performance.now();
  const kpis = kpiEngine.generateKpis(ds.records, profile.columns, ds.id);
  const t2 = performance.now();
  const problems = kpiEngine.detectProblems(ds.records, profile.columns, ds.id);
  const t3 = performance.now();
  rows.push({
    dataset: ds.name.slice(0, 38),
    rows: ds.records.length,
    columns: profile.columns.length,
    kpis: kpis.length,
    problems: problems.length,
    problemTypes: [...new Set(problems.map((p: any) => p.type || p.category || p.severity))].join('/'),
    totalMs: +(t3 - t0).toFixed(1),
  });
}
console.table(rows);
console.log('Total datasets:', rows.length, '| rows analysed:', rows.reduce((a, r) => a + r.rows, 0),
  '| total ms:', rows.reduce((a, r) => a + r.totalMs, 0).toFixed(1));

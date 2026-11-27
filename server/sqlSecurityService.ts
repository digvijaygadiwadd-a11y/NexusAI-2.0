import NodeSqlParser from 'node-sql-parser';
import { databaseService } from './database.js';

const { Parser } = NodeSqlParser;
const parser = new Parser();

/**
 * Table allow-list: user-supplied and AI-generated SQL may ONLY read the active
 * dataset view (`uploaded_data`) or per-dataset tables (`dataset_<id>`).
 * Application tables (users, audit_logs, datasets, ...) and system catalogs
 * (pg_catalog, information_schema) are never queryable through this service.
 */
const ALLOWED_TABLE_PATTERN = /^(uploaded_data|dataset_[a-z0-9_]+)$/i;

/**
 * Function deny-list (defense in depth). Blocks server-side file access, large
 * objects, cross-database calls, config access, XML export helpers and
 * sleep/DoS helpers that a plain SELECT could otherwise invoke.
 */
const DENIED_FUNCTION_PATTERN =
  /^(pg_|lo_|dblink|set_config$|current_setting$|query_to_xml|table_to_xml|database_to_xml|schema_to_xml|cursor_to_xml|txid_|version$|current_user$|session_user$|current_database$|current_schema)/i;

/** Walk the AST collecting CTE names and function-name parts. */
function inspectAst(node: any, ctes: Set<string>, functionNames: string[]): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach(n => inspectAst(n, ctes, functionNames));
    return;
  }
  if (Array.isArray(node.with)) {
    for (const w of node.with) {
      const nm = w?.name?.value;
      if (typeof nm === 'string') ctes.add(nm.toLowerCase());
    }
  }
  if (node.type === 'function' && node.name) {
    const parts = Array.isArray(node.name.name) ? node.name.name : [node.name];
    for (const part of parts) {
      if (part && typeof part.value === 'string') functionNames.push(part.value);
    }
  }
  for (const key of Object.keys(node)) inspectAst(node[key], ctes, functionNames);
}

export interface SqlExecutionResult {
  columns: string[];
  rows: Record<string, any>[];
  rowCount: number;
  totalAvailableRows?: number;
  executionTimeMs: number;
  query: string;
  error?: string;
  metadata?: {
    isAggregated: boolean;
    rowLimitApplied: boolean;
    page: number;
    pageSize: number;
  };
}

export class SqlSecurityService {
  /**
   * Validate SQL query for security compliance using Abstract Syntax Tree (AST) validation:
   * Only SELECT or WITH (Common Table Expressions) statements are permitted.
   */
  public validateSql(sqlQuery: string): { valid: boolean; reason?: string; sanitizedQuery: string } {
    if (!sqlQuery || typeof sqlQuery !== 'string') {
      return { valid: false, reason: 'Empty query received.', sanitizedQuery: '' };
    }
    let ast: any;
    try {
      ast = parser.astify(sqlQuery, { database: 'postgresql' });
    } catch (e: any) {
      return { valid: false, reason: `SQL parse error: ${e.message}`, sanitizedQuery: sqlQuery };
    }
    const statements = Array.isArray(ast) ? ast : [ast];
    if (statements.length > 1) {
      return { valid: false, reason: 'Multiple SQL statements are not permitted.', sanitizedQuery: sqlQuery };
    }
    const stmt = statements[0];
    if (!stmt || stmt.type !== 'select') {
      return { valid: false, reason: `Only SELECT/WITH statements are permitted, got: ${stmt ? stmt.type : 'unknown'}`, sanitizedQuery: sqlQuery };
    }
    // node-sql-parser folds WITH...SELECT into a 'select' node with a `.with` property — no separate check needed.

    // SELECT ... INTO creates a new table in PostgreSQL: it is a write, so block it.
    if (stmt.into && stmt.into.position) {
      return { valid: false, reason: 'SELECT ... INTO is not permitted.', sanitizedQuery: sqlQuery };
    }

    // Collect CTE names and function calls from the whole tree (subqueries included).
    const ctes = new Set<string>();
    const functionNames: string[] = [];
    inspectAst(stmt, ctes, functionNames);

    // Table allow-list: every referenced table must be an allowed dataset table or a CTE defined in this query.
    let tableRefs: string[] = [];
    try {
      tableRefs = parser.parse(sqlQuery, { database: 'postgresql' }).tableList;
    } catch (e: any) {
      return { valid: false, reason: `SQL parse error: ${e.message}`, sanitizedQuery: sqlQuery };
    }
    for (const ref of tableRefs) {
      // tableList entries look like "select::<schema|null>::<table>"
      const [, schema, table] = ref.split('::');
      const isCte = (!schema || schema === 'null') && ctes.has(table.toLowerCase());
      if (isCte) continue;
      if (schema && schema !== 'null' && schema.toLowerCase() !== 'public') {
        return { valid: false, reason: `Access to schema "${schema}" is not permitted.`, sanitizedQuery: sqlQuery };
      }
      if (!ALLOWED_TABLE_PATTERN.test(table)) {
        return { valid: false, reason: `Access to table "${table}" is not permitted. Only the uploaded dataset can be queried.`, sanitizedQuery: sqlQuery };
      }
    }

    // Function deny-list (defense in depth).
    for (const fn of functionNames) {
      if (DENIED_FUNCTION_PATTERN.test(fn)) {
        return { valid: false, reason: `Function "${fn}" is not permitted.`, sanitizedQuery: sqlQuery };
      }
    }

    return { valid: true, sanitizedQuery: parser.sqlify(ast, { database: 'postgresql' }) };
  }

  /**
   * Execute validated SQL with timeout, row limit, and audit logging
   */
  public async executeSecureQuery(
    rawQuery: string,
    options: {
      userId?: string;
      rowLimit?: number;
      page?: number;
      pageSize?: number;
      timeoutMs?: number;
    } = {}
  ): Promise<SqlExecutionResult> {
    const start = performance.now();
    const { rowLimit = 500, page = 1, pageSize = 100, timeoutMs = 5000 } = options;

    const validation = this.validateSql(rawQuery);
    if (!validation.valid) {
      const duration = Number((performance.now() - start).toFixed(1));
      await databaseService.recordAudit({
        user_id: options.userId,
        action: 'SQL_EXECUTE_BLOCKED',
        query_text: rawQuery,
        duration_ms: duration,
        status: 'ERROR',
        error_message: validation.reason
      });

      return {
        columns: [],
        rows: [],
        rowCount: 0,
        executionTimeMs: duration,
        query: rawQuery,
        error: validation.reason
      };
    }

    let queryToRun = validation.sanitizedQuery;

    // Check if query already has a LIMIT clause
    const hasLimit = /\bLIMIT\s+\d+/i.test(queryToRun);
    if (!hasLimit) {
      queryToRun = `${queryToRun} LIMIT ${rowLimit}`;
    }

    try {
      // Execute on PostgreSQL engine with timeout race
      const executionPromise = databaseService.query(queryToRun).then(res => res.rows);

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error(`Query execution timed out after ${timeoutMs}ms.`)), timeoutMs);
      });

      const rawRows: any[] = await Promise.race([executionPromise, timeoutPromise]);
      const duration = Number((performance.now() - start).toFixed(1));

      const normalizedRows: Record<string, any>[] = rawRows.filter(r => r !== null && typeof r === 'object');
      const columns = normalizedRows.length > 0 ? Object.keys(normalizedRows[0]) : [];

      await databaseService.recordAudit({
        user_id: options.userId,
        action: 'SQL_EXECUTE_SUCCESS',
        query_text: queryToRun,
        duration_ms: duration,
        status: 'SUCCESS'
      });

      return {
        columns,
        rows: normalizedRows,
        rowCount: normalizedRows.length,
        executionTimeMs: duration,
        query: queryToRun,
        metadata: {
          isAggregated: /GROUP\s+BY|SUM\(|AVG\(|COUNT\(|MIN\(|MAX\(/i.test(queryToRun),
          rowLimitApplied: !hasLimit,
          page,
          pageSize
        }
      };
    } catch (err: any) {
      const duration = Number((performance.now() - start).toFixed(1));
      const errorMsg = (err as Error).message || 'SQL execution failed.';

      await databaseService.recordAudit({
        user_id: options.userId,
        action: 'SQL_EXECUTE_FAILED',
        query_text: queryToRun,
        duration_ms: duration,
        status: 'ERROR',
        error_message: errorMsg
      });

      return {
        columns: [],
        rows: [],
        rowCount: 0,
        executionTimeMs: duration,
        query: queryToRun,
        error: errorMsg
      };
    }
  }
}

export const sqlSecurityService = new SqlSecurityService();

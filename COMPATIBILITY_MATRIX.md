# SAP NetWeaver Compatibility Matrix — Data Dictionary, CDS & Runtime

This document tracks which SAP NetWeaver / ABAP Platform concepts are **Implemented**, **Partially Implemented**, or **Unsupported** in Mini-NetWeaver.

## A. Database Tables

| SAP Concept | Status | Notes |
| --- | --- | --- |
| Transparent Table Definitions (`TABL`) | Implemented | Full field list, `.INCLUDE` structures, delivery class, and repository lifecycle. |
| Field-Level Metadata | Implemented | Resolves Data Elements, Domains, built-in types, lengths, decimals, labels, docs, and F4 helps. |
| Primary Keys & Composite Keys | Implemented | Enforced via SQLite `PRIMARY KEY (...)` constraints and SE16/Open SQL write paths. |
| Foreign Key Relationships | Implemented | Check table & field mappings validated on activation, enforced via SQLite `FOREIGN KEY` and runtime checks. |
| Technical Settings | Implemented | Stores Data Class, Size Category, Buffering mode (`NONE`/`SINGLE`/`GENERIC`/`FULL`), and Logging flag. |
| Table Activation & Physical DB Generation | Implemented | Compiles DDL and creates or safely migrates real SQLite tables while preserving existing rows. |
| Data Insert, Modify & Delete | Implemented | Real SQLite persistence with PK, FK, domain value range, data type, and lock checks. |
| Table Content Browser (`SE16`) | Implemented | Selection screen with `*` wildcards, F4 search helps, sorting, CRUD, and SQL query inspection. |
| Table Dependency Validation | Implemented | Prevents deleting tables or DDIC objects referenced by active tables, CDS views, or ABAP programs. |
| Pooled & Cluster Tables | Unsupported | Obsolete in S/4HANA; only Transparent Tables are supported. |
| Secondary Database Indexes | Unsupported | Primary key indexes are generated automatically; custom secondary indexes are not yet supported. |
| Append Structures | Partially Implemented | Reusable `.INCLUDE` structures are implemented; customer append structures (`APPEND`) are not separate objects. |

## B. ABAP Dictionary (`SE11`)

| SAP Concept | Status | Notes |
| --- | --- | --- |
| Domains (`DOMA`) | Implemented | Supports DDIC types, length, decimals, lowercase, sign, fixed values, intervals, and value tables. |
| Data Elements (`DTEL`) | Implemented | Domain or built-in type reference, Short/Medium/Long/Heading labels, documentation, and Search Help link. |
| Structures (`STRU`) | Implemented | Reusable field structures usable as `.INCLUDE` in tables and as ABAP `DATA ... TYPE` structures. |
| Table Types (`TTYP`) | Implemented | Line type resolution (`STRU`/`TABL`/`DTEL`), access modes (`STANDARD`/`SORTED`/`HASHED`), and key definitions. |
| Database Tables (`TABL`) | Implemented | Full transparent table workbench in SE11 with DDL preview and SE16 jump. |
| Search Helps (`SHLP`) | Partially Implemented | Elementary search helps with live SQLite query execution and F4 dialog in SE16; collective search helps and search help exits are unsupported. |
| Lock Objects (`ENQU`) | Partially Implemented | Live Enqueue/Dequeue lock table (`SM12`), `E`/`S`/`X` modes, conflict detection on writes and ABAP `CALL FUNCTION 'ENQUEUE_...'`; generic wildcard key locks are simplified to `*` or exact key match. |
| Foreign Keys | Implemented | Cardinality, check table validation, composite key mapping verification, and runtime enforcement. |
| Value Ranges (Fixed Values & Intervals) | Implemented | Enforced on insert/update and surfaced as dropdowns in SE16 row editor. |
| Field Labels & Documentation | Implemented | Displayed in SE11 resolved field tables and SE16 column headers/tooltips. |
| Object Activation & Dependency Management | Implemented | `INACTIVE`/`ACTIVE`/`MODIFIED`/`ERROR` lifecycle, Where-Used list, dependency graph, and activation log persistence. |
| Classic Database Views / Maintenance Views | Unsupported | Superseded by CDS View Entities (`DDLS`). |
| Conversion Routines (`ALPHA`, etc.) | Partially Implemented | `NUMC` zero-padding is applied automatically; custom `CONVERSION_EXIT_*` function modules are unsupported. |

## C. Core Data Services (CDS)

| SAP Concept | Status | Notes |
| --- | --- | --- |
| CDS View Entities (`define view entity`) | Implemented | Lexed, parsed, semantically validated, and compiled to real SQLite `CREATE VIEW` objects. |
| CDS Projection Views (`as projection on`) | Implemented | Supports `provider contract transactional_query`, element projection, and composition redirection metadata. |
| CDS Associations (`association [min..max] to`) | Implemented | Cardinality, `$projection` ON-conditions, exposed associations, and automatic `LEFT OUTER JOIN` materialization for `_Assoc.Field` path expressions. |
| CDS Compositions (`composition [min..max] of`) | Partially Implemented | Parsed, validated, tracked in dependency graph, and exposed in metadata; deep transactional RAP save is not implemented. |
| CDS Joins (`inner`, `left outer`, `right outer`) | Implemented | Compiled directly into SQLite `JOIN` clauses. |
| CDS Annotations (`@Key.subkey: value`) | Implemented | Supports header, parameter, and element annotations with nested objects, arrays, and `#ENUM` values. |
| CDS Parameters (`with parameters`, `$parameters.*`) | Implemented | Validated and bound safely as parameterized SQLite queries in SE16, CDS Preview, and ABAP Open SQL. |
| Calculated Fields | Implemented | Supports arithmetic expressions, `CASE WHEN ... END`, `concat`, `substring`, `upper`, `lower`, `coalesce`, and `cast(... as abap.*)`. |
| Aggregations (`sum`, `count`, `avg`, `min`, `max`, `group by`, `having`) | Implemented | Validated for `GROUP BY` consistency and executed natively in SQLite. |
| Metadata Extensions (`DDLX` — `annotate view`) | Implemented | Validated against target views (`@Metadata.allowExtensions: true`) and merged into effective view metadata. |
| CDS Activation & Syntax Validation | Implemented | Line/column syntax errors, semantic checks, and persistent Activation Error Viewer logs. |
| CDS Access Controls (`DCL` / `DEFINE ROLE`) | Unsupported | `@AccessControl.authorizationCheck` is parsed as metadata; row-level DCL enforcement is unsupported. |
| CDS Table Functions (`AMDP`) | Unsupported | HANA SQLScript AMDP methods are unsupported. |
| RAP Behavior Definitions (`BDEF`) | Unsupported | Projection contracts are parsed; full EML / BDEF runtime is out of scope. |

## D. Integration & Runtime

| SAP Concept | Status | Notes |
| --- | --- | --- |
| ABAP Source Code (`PROG` / `SE38`) | Partially Implemented | Supports `REPORT`, `DATA`, `PARAMETERS`, `SELECT`, `INSERT`, `UPDATE`, `MODIFY`, `DELETE`, `LOOP AT`, `IF`/`ELSE`, `APPEND`, `CLEAR`, `WRITE`, `CALL FUNCTION 'ENQUEUE_*/DEQUEUE_*'`, and `sy-*` fields. OO ABAP classes (`CLAS`) are unsupported. |
| Open SQL | Implemented | Executes directly against real SQLite transparent tables and compiled/parameterized CDS views with DDIC/FK/Lock enforcement. |
| Database Persistence | Implemented | Backed by persistent SQLite (`data/mini-netweaver.db`) using Node's built-in `node:sqlite`. Zero mock records. |
| Object Repository (`TADIR`-like catalog) | Implemented | Unified versioned catalog for all 10 object types (`DOMA`, `DTEL`, `STRU`, `TTYP`, `TABL`, `SHLP`, `ENQU`, `DDLS`, `DDLX`, `PROG`). |
| Dependency Management & Where-Used | Implemented | Automatic extraction on save/activate, deletion guards, topological sort, and visual graph. |
| Activation Lifecycle | Implemented | Tracks working vs. active versions, compiles DDL/SQL views, and logs structured diagnostics. |
| ABAP Debugger | Partially Implemented | Interactive breakpoints, Step (F5), Continue (F8), variable & DDIC internal table inspector, `sy-*` inspection, Open SQL trace, and live lock inspection. Watchpoints and call-stack frame jumping are unsupported. |
| Transport Management System (`SE09`/`STMS`) | Unsupported | Package assignment (`$TMP`, `ZDEMO_PKG`) is stored; cross-system transport exports are unsupported. |

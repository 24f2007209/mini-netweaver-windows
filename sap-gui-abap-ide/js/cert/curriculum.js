/**
 * Complete 4-Course, 29-Unit SAP ABAP Cloud Certification Curriculum,
 * Searchable Syntax Reference, Hands-on Auto-Graded Exercises, and
 * Original Practice Question Bank (clearly labeled as original practice questions).
 */

export const COURSES = [
  {
    id: 'C1',
    title: 'Course 1: Learning Basic ABAP Programming',
    units: [
      {
        id: 'C1U1',
        title: 'Unit 1: Getting Started',
        objectives: ['Understand ADT-style workspaces, packages, and transport concepts', 'Write and run executable ABAP Cloud console classes via IF_OO_ADT_CLASSRUN'],
        topics: ['Packages & Repository Trees', 'IF_OO_ADT_CLASSRUN', 'main( out )', 'out->write( )', 'Chained statements & comments'],
        summary: 'ABAP Cloud replaces classic REPORT/WRITE programs with global classes implementing released interface IF_OO_ADT_CLASSRUN. Output is written using out->write( ).',
        exampleName: 'ZCL_C1U1_HELLO_CLOUD',
        exampleCode: `CLASS zcl_c1u1_hello_cloud DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_c1u1_hello_cloud IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    FINAL(lv_user) = cl_abap_context_info=>get_user_technical_name( ).
    out->write( |Hello ABAP Cloud! Logged in as: { lv_user }| ).
  ENDMETHOD.
ENDCLASS.`,
      },
      {
        id: 'C1U2',
        title: 'Unit 2: Applying Basic Techniques and Concepts',
        objectives: ['Use DATA, CONSTANTS, FINAL, and inline declarations', 'Apply IF/CASE, COND #(), SWITCH #(), DO/WHILE loops, and debugging'],
        topics: ['Elementary Types', 'DATA / CONSTANTS / FINAL', 'String Templates', 'COND #( ) & SWITCH #( )', 'DO & WHILE'],
        summary: 'Modern ABAP Cloud emphasizes inline declarations DATA(...) and immutable FINAL(...), expression-based branching with COND #() and SWITCH #(), and string templates |...|.',
        exampleName: 'ZCL_C1U2_BASICS',
        exampleCode: `CLASS zcl_c1u2_basics DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_c1u2_basics IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    FINAL(lv_score) = 88.
    FINAL(lv_grade) = COND string( WHEN lv_score >= 90 THEN 'A' WHEN lv_score >= 80 THEN 'B' ELSE 'C' ).
    out->write( |Score { lv_score } => Grade { lv_grade }| ).
  ENDMETHOD.
ENDCLASS.`,
      },
      {
        id: 'C1U3',
        title: 'Unit 3: Working with Local Classes',
        objectives: ['Encapsulate state in PUBLIC/PROTECTED/PRIVATE sections', 'Use constructors, NEW #(), and RETURNING VALUE() methods'],
        topics: ['CLASS DEFINITION/IMPLEMENTATION', 'Sections & Encapsulation', 'Constructors & Static Constructors', 'NEW #( )', 'RETURNING VALUE'],
        summary: 'In ABAP Cloud, logic is modularized in classes rather than FORM routines. Prefer NEW #( ... ) over legacy CREATE OBJECT.',
      },
      {
        id: 'C1U4',
        title: 'Unit 4: Reading Data from the Database',
        objectives: ['Write modern ABAP SQL with @ host variables and inline @DATA(...) declarations', 'Inspect SY-SUBRC and SY-DBCNT'],
        topics: ['SELECT SINGLE / INTO TABLE', '@ Host Variables', '@DATA(...) Inline', '/DMO/FLIGHT & /DMO/CARRIER', 'SY-SUBRC & SY-DBCNT'],
        summary: 'Modern ABAP SQL requires escaping host variables with @ and supports comma-separated field lists and CDS view consumption.',
        exampleName: 'ZCL_C1U4_ABAP_SQL',
        exampleCode: `CLASS zcl_c1u4_abap_sql DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_c1u4_abap_sql IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    DATA lt_carriers TYPE TABLE OF /dmo/carrier.
    SELECT carrier_id, name, currency_code
      FROM /dmo/carrier
      INTO TABLE @lt_carriers
      ORDER BY carrier_id ASCENDING.
    out->write( |Carriers loaded: { sy-dbcnt }| ).
    out->write( lt_carriers ).
  ENDMETHOD.
ENDCLASS.`,
      },
      {
        id: 'C1U5',
        title: 'Unit 5: Working with Structured Data Objects',
        objectives: ['Define nested structures with TYPES BEGIN OF', 'Construct and map structures with VALUE #() and CORRESPONDING #()'],
        topics: ['TYPES BEGIN OF', 'Nested Structures', 'VALUE #( )', 'CORRESPONDING #( )', 'Global DDIC Structures'],
        summary: 'Prefer CORRESPONDING #( ls_source ) over legacy MOVE-CORRESPONDING in ABAP Cloud for expression-based component mapping.',
      },
      {
        id: 'C1U6',
        title: 'Unit 6: Working with Complex Internal Tables',
        objectives: ['Choose between STANDARD, SORTED, and HASHED tables', 'Use table expressions and catch CX_SY_ITAB_LINE_NOT_FOUND'],
        topics: ['STANDARD / SORTED / HASHED', 'Unique vs Non-Unique Keys', 'LOOP AT ... ASSIGNING <fs>', 'Table Expressions itab[ ... ]', 'CX_SY_ITAB_LINE_NOT_FOUND'],
        summary: 'Table expressions like lt_tab[ key = val ] provide concise lookups and raise CX_SY_ITAB_LINE_NOT_FOUND when no row matches.',
      },
      {
        id: 'C1U7',
        title: 'Unit 7: Implementing Database Updates Using Business Objects',
        objectives: ['Modify RAP Business Objects via EML (MODIFY ENTITIES, READ ENTITIES, COMMIT ENTITIES)', 'Inspect FAILED, REPORTED, and MAPPED responses'],
        topics: ['MODIFY ENTITIES', 'CREATE / UPDATE / DELETE', 'FAILED / REPORTED / MAPPED', 'COMMIT ENTITIES', 'Transactional Buffer (LUW)'],
        summary: 'ABAP Cloud updates business data through RAP Business Objects using Entity Manipulation Language (EML) and transactional buffers.',
        exampleName: 'ZCL_C1U7_RAP_EML',
        exampleCode: `CLASS zcl_c1u7_rap_eml DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_c1u7_rap_eml IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    TYPES: BEGIN OF ty_travel_create,
             travel_id     TYPE n LENGTH 8,
             description   TYPE string,
             begin_date    TYPE d,
             end_date      TYPE d,
             total_price   TYPE p DECIMALS 2,
             currency_code TYPE c LENGTH 5,
           END OF ty_travel_create.
    DATA lt_create TYPE STANDARD TABLE OF ty_travel_create WITH DEFAULT KEY.
    DATA ls_new    TYPE ty_travel_create.

    ls_new-travel_id     = '00000099'.
    ls_new-description   = 'EML Created Business Trip'.
    ls_new-begin_date    = '20261220'.
    ls_new-end_date      = '20261225'.
    ls_new-total_price   = 1850.
    ls_new-currency_code = 'EUR'.
    APPEND ls_new TO lt_create.

    MODIFY ENTITIES OF zi_travel
      ENTITY travel
      CREATE FROM lt_create
      FAILED DATA(lt_failed)
      REPORTED DATA(lt_reported)
      MAPPED DATA(lt_mapped).

    COMMIT ENTITIES.
    out->write( |EML Create Mapped: { lines( lt_mapped ) }, Failed: { lines( lt_failed ) }| ).
  ENDMETHOD.
ENDCLASS.`,
      },
      {
        id: 'C1U8',
        title: 'Unit 8: Describing the ABAP RESTful Application Programming Model',
        objectives: ['Explain the 3 RAP layers: Data Modelling (CDS), Behavior (BDEF/BIMP), and Service Exposure (SRVD/SRVB)'],
        topics: ['CDS Data Modelling', 'Behavior Definitions & Implementations', 'Managed vs Unmanaged', 'Service Definitions & Bindings', 'OData V2/V4 & Fiori Elements'],
        summary: 'RAP is SAP’s strategic architecture for building cloud-ready, transactional OData services and Fiori Elements apps in ABAP Cloud.',
      },
    ],
  },
  {
    id: 'C2',
    title: 'Course 2: Deepening Your ABAP Programming Knowledge',
    units: [
      {
        id: 'C2U1',
        title: 'Unit 1: Analysing and Testing Code',
        objectives: ['Write automated ABAP Unit tests using FOR TESTING and CL_ABAP_UNIT_ASSERT', 'Interpret ATC static checks and SQL/CPU traces'],
        topics: ['ABAP Unit (FOR TESTING)', 'setup / teardown', 'CL_ABAP_UNIT_ASSERT', 'ATC Checks', 'Local Profiling & SQL Trace'],
        summary: 'Automated ABAP Unit tests and ATC checks ensure Clean Core compliance, performance, and regression safety.',
        exampleName: 'ZCL_C2U1_ABAP_UNIT',
        exampleCode: `CLASS ltc_calculator DEFINITION FINAL FOR TESTING.
  PRIVATE SECTION.
    DATA mv_base TYPE i.
    METHODS setup.
    METHODS test_addition FOR TESTING.
    METHODS test_multiply FOR TESTING.
ENDCLASS.

CLASS ltc_calculator IMPLEMENTATION.
  METHOD setup.
    mv_base = 10.
  ENDMETHOD.

  METHOD test_addition.
    FINAL(lv_sum) = mv_base + 5.
    cl_abap_unit_assert=>assert_equals( act = lv_sum exp = 15 msg = '10 + 5 should equal 15' ).
  ENDMETHOD.

  METHOD test_multiply.
    FINAL(lv_prod) = mv_base * 3.
    cl_abap_unit_assert=>assert_equals( act = lv_prod exp = 30 msg = '10 * 3 should equal 30' ).
  ENDMETHOD.
ENDCLASS.`,
      },
      {
        id: 'C2U2',
        title: 'Unit 2: Using Data Types and Type Conversions Correctly',
        objectives: ['Use packed decimals, DECFLOAT16/34, CONV, CAST, and CL_ABAP_CONTEXT_INFO', 'Handle CX_SY_CONVERSION_OVERFLOW and CX_SY_CONVERSION_NO_NUMBER'],
        topics: ['P / DECFLOAT16 / DECFLOAT34', 'CONV & CAST', 'Conversion Exceptions', 'Date / Time / UTCLONG', 'CL_ABAP_CONTEXT_INFO'],
        summary: 'Use explicit CONV #( ) conversions and handle numeric conversion exceptions cleanly. Replace SY-DATUM/SY-UNAME with CL_ABAP_CONTEXT_INFO in ABAP Cloud.',
      },
      {
        id: 'C2U3',
        title: 'Unit 3: Processing Character Fields',
        objectives: ['Format string templates with WIDTH/ALIGN/PAD/CASE', 'Use SUBSTRING, NUMOFCHAR, CONCAT_LINES_OF, FIND REGEX, REPLACE REGEX, MATCHES'],
        topics: ['String Template Formatting', 'STRLEN & NUMOFCHAR', 'SUBSTRING & COUNT', 'FIND / REPLACE REGEX', 'MATCHES'],
        summary: 'Modern ABAP provides built-in string functions and PCRE regular expressions for concise text processing.',
      },
      {
        id: 'C2U4',
        title: 'Unit 4: Using Code Pushdown in ABAP SQL',
        objectives: ['Push joins, aggregations, CASE/COALESCE, and CTEs down to the database layer'],
        topics: ['INNER / LEFT / RIGHT / CROSS JOIN', 'UNION / UNION ALL', 'SQL CASE / COALESCE / CAST', 'GROUP BY & HAVING', 'CTEs (WITH)'],
        summary: 'Code pushdown minimizes network transfer by aggregating, joining, and filtering directly in the database engine.',
      },
      {
        id: 'C2U5',
        title: 'Unit 5: Improving Internal Table Performance',
        objectives: ['Compare O(n), O(log n), and O(1) access across STANDARD, SORTED, and HASHED tables', 'Use FIELD-SYMBOLS, REDUCE #(), and FILTER #()'],
        topics: ['Table Complexity', 'Secondary Keys', 'FIELD-SYMBOLS', 'REDUCE #( )', 'FILTER #( )'],
        summary: 'Choose SORTED or HASHED tables for frequent lookups, use FIELD-SYMBOLS to avoid row copies, and leverage REDUCE/FILTER expressions.',
      },
      {
        id: 'C2U6',
        title: 'Unit 6: Implementing Authorization Checks',
        objectives: ['Protect actions with AUTHORITY-CHECK OBJECT and inspect SY-SUBRC', 'Understand CDS DCL roles and PFCG concepts'],
        topics: ['Authorization Objects & Fields', 'AUTHORITY-CHECK', 'SY-SUBRC = 0 vs 4', 'PFCG Roles (Local Sim)', 'CDS Access Controls (DCL)'],
        summary: 'Always enforce both imperative AUTHORITY-CHECK in ABAP logic and declarative DCL roles on CDS views.',
      },
      {
        id: 'C2U7',
        title: 'Unit 7: Designing Effective Object-Oriented Code',
        objectives: ['Apply inheritance, polymorphism, interfaces, abstract classes, aliases, and Factory/Singleton/DI patterns'],
        topics: ['Inheritance & REDEFINITION', 'Interfaces & Aliases', 'Abstract Classes', 'SOLID Principles', 'Factory / Singleton / DI'],
        summary: 'Program to interfaces and use dependency injection so classes are decoupled and easily testable with ABAP Unit.',
      },
      {
        id: 'C2U8',
        title: 'Unit 8: Defining and Working with Exception Classes',
        objectives: ['Distinguish CX_STATIC_CHECK, CX_DYNAMIC_CHECK, and CX_NO_CHECK', 'Implement TRY/CATCH/CLEANUP and custom exceptions'],
        topics: ['CX_ROOT Hierarchy', 'CX_STATIC_CHECK / DYNAMIC / NO_CHECK', 'RAISE EXCEPTION', 'TRY / CATCH / CLEANUP', 'IF_T100_MESSAGE'],
        summary: 'Class-based exceptions inherit from CX_ROOT and support structured propagation, cleanup, and T100 message integration.',
      },
      {
        id: 'C2U9',
        title: 'Unit 9: Adding Documentation to ABAP Code',
        objectives: ['Document classes, interfaces, methods, and parameters with "! ABAP Doc comments'],
        topics: ['"! ABAP Doc Syntax', 'Method & Parameter Docs', 'F2 Element Info Integration'],
        summary: 'ABAP Doc comments ("!) appear directly in F2 Element Information and keep API documentation synchronized with source code.',
      },
    ],
  },
  {
    id: 'C3',
    title: 'Course 3: ABAP Dictionary and ABAP Core Data Services',
    units: [
      { id: 'C3U1', title: 'Unit 1: Exploring Data Modelling', objectives: ['Understand Virtual Data Model (VDM) layers: Basic Interface, Composite, Consumption'], topics: ['Persistence vs Semantic Layer', 'VDM Layers', 'Basic / Composite / Consumption Views'], summary: 'The Virtual Data Model separates raw database tables from reusable semantic CDS interface and consumption views.' },
      { id: 'C3U2', title: 'Unit 2: Creating Database Tables', objectives: ['Write source-based ABAP Dictionary table DDL (define table ...)'], topics: ['Source-Based Table DDL', 'Primary Keys & Client Field', 'Technical Settings & Buffering', 'Currency/Quantity Annotations'], summary: 'In ADT/ABAP Cloud, database tables are defined declaratively using source-based DDL (define table z... { key ... }).' },
      { id: 'C3U3', title: 'Unit 3: Defining Global Data Types', objectives: ['Design reusable Domains, Data Elements, Structures, and Table Types'], topics: ['Domains & Fixed Values', 'Data Elements & Labels', 'Global Structures & Includes', 'Global Table Types'], summary: 'Domains define technical type/value ranges; Data Elements add semantic labels and F1 docs; Structures and Table Types build reusable complex types.' },
      { id: 'C3U4', title: 'Unit 4: Defining Basic CDS Views', objectives: ['Create DEFINE VIEW ENTITY with keys, aliases, and header/element annotations'], topics: ['DEFINE VIEW ENTITY', 'Keys & Aliases', 'Header & Element Annotations', 'CDS Data Preview'], summary: 'CDS View Entities supersede legacy DDIC-based CDS views, offering stricter syntax checks, better performance, and no SQL view name boilerplate.' },
      { id: 'C3U5', title: 'Unit 5: Defining Relationships and Associations', objectives: ['Model CDS associations with cardinality and path expressions (_Assoc.Field)'], topics: ['association [min..max] to', '$projection ON-Conditions', 'Path Expressions', 'Lazy Join Semantics'], summary: 'Associations act as lazy joins: SQL joins are only materialized when a consumer accesses a field via a path expression.' },
      { id: 'C3U6', title: 'Unit 6: Using Code Pushdown in CDS Views', objectives: ['Use CDS functions, CASE expressions, parameters, GROUP BY, and HAVING'], topics: ['String & Numeric Functions', 'Parameters ($parameters.*)', 'CASE Expressions', 'Aggregations & GROUP BY'], summary: 'Push calculations, string formatting, and aggregations into CDS View Entities for optimal database execution.' },
      { id: 'C3U7', title: 'Unit 7: Defining Meta Objects', objectives: ['Separate UI annotations into Metadata Extensions (DDLX) and security into DCL roles'], topics: ['Metadata Extensions (annotate view)', '@UI.lineItem', 'DCL Access Control (define role)', 'EXTEND VIEW ENTITY'], summary: 'Metadata Extensions decouple UI annotations from the data model, while DCL roles enforce row-level authorization automatically.' },
    ],
  },
  {
    id: 'C4',
    title: 'Course 4: Clean Core Extensibility for SAP S/4HANA Cloud',
    units: [
      { id: 'C4U1', title: 'Unit 1: Getting Started with Clean Core', objectives: ['Define Clean Core principles, upgrade stability, and technical debt avoidance'], topics: ['Clean Core Definition', 'Public vs Private Cloud', 'Upgrade Stability', 'Released Interfaces'], summary: 'Clean Core keeps extensions strictly decoupled from SAP standard code via released APIs so cloud upgrades remain seamless.' },
      { id: 'C4U2', title: 'Unit 2: Consumer-Grade User Experience', objectives: ['Understand SAP Fiori design principles, Fiori Elements floorplans, and OData'], topics: ['SAP Fiori Design', 'List Report / Object Page / ALP', 'SAPUI5 vs Fiori Elements', 'OData V2 & V4'], summary: 'Fiori Elements generates consistent, annotation-driven enterprise UIs directly from CDS UI annotations and RAP OData services.' },
      { id: 'C4U3', title: 'Unit 3: Diving Deep into ABAP Cloud', objectives: ['Apply ABAP Cloud language restrictions and C0–C4 Release Contracts'], topics: ['ABAP Cloud Language Version', 'Restricted Statements', 'C0 / C1 / C2 / C3 / C4 Contracts', 'Cloudification Repository'], summary: 'ABAP Cloud restricts legacy statements (REPORT, WRITE, FORM) and requires released C1/C0 APIs for Clean Core compliance.' },
      { id: 'C4U4', title: 'Unit 4: S/4HANA Cloud Extensibility', objectives: ['Choose between Key-User, Developer (On-Stack), and Side-by-Side (SAP BTP) extensibility'], topics: ['Key-User Extensibility', 'On-Stack Developer Extensibility', 'Side-by-Side (BTP / CAP / Events)', 'Integration Suite'], summary: 'Use Key-User tools for simple fields/logic, On-Stack ABAP Cloud for tightly coupled extensions, and SAP BTP side-by-side for independent cloud apps.' },
      { id: 'C4U5', title: 'Unit 5: Private Edition and On-Premise Considerations', objectives: ['Apply the 3-Tier Extensibility Model and ATC governance for upgrade readiness'], topics: ['Tier 1 (ABAP Cloud)', 'Tier 2 (Cloud API Enablement)', 'Tier 3 (Legacy Classic ABAP)', 'ATC Governance'], summary: 'The 3-Tier model guides Private Cloud / On-Premise customers to build new code in Tier 1 (ABAP Cloud) and wrap legacy APIs in Tier 2.' },
    ],
  },
];

export const SYNTAX_REFERENCE = [
  { construct: 'IF_OO_ADT_CLASSRUN', category: 'ABAP Cloud', syntax: 'INTERFACES if_oo_adt_classrun.\nMETHOD if_oo_adt_classrun~main.\n  out->write( ... ).\nENDMETHOD.', purpose: 'Entry point for executable ABAP Cloud console classes.', valid: 'out->write( \'Hello\' ).', invalid: 'WRITE: / \'Hello\'. (forbidden in ABAP Cloud)', errors: 'CLOUD002 when using WRITE in ABAP Cloud mode.' },
  { construct: 'FINAL( ) Inline Declaration', category: 'ABAP Cloud', syntax: 'FINAL(lv_name) = expr.', purpose: 'Declares an immutable variable whose value cannot be reassigned.', valid: 'FINAL(lv_tax) = 19.', invalid: 'FINAL(lv_tax) = 19. lv_tax = 20.', errors: 'SEM106: Cannot assign to immutable FINAL variable.' },
  { construct: 'COND #( ) / SWITCH #( )', category: 'ABAP Cloud', syntax: 'COND type( WHEN c THEN v1 ELSE v2 )', purpose: 'Expression-based conditional branching.', valid: 'FINAL(lv_g) = COND string( WHEN x > 5 THEN \'Hi\' ELSE \'Lo\' ).', invalid: 'Missing ELSE or invalid type.', errors: 'Type mismatch if branches return incompatible types.' },
  { construct: 'SELECT ... INTO TABLE @itab', category: 'ABAP SQL', syntax: 'SELECT col1, col2 FROM tab INTO TABLE @itab WHERE col1 = @lv_val.', purpose: 'Modern ABAP SQL database query with @-escaped host variables.', valid: 'SELECT carrid, price FROM sflight INTO TABLE @lt_f WHERE carrid = @lv_c.', invalid: 'SELECT * FROM sflight (triggers ATC-PERF01 warning).', errors: 'Missing @ before host variable in strict ABAP Cloud SQL.' },
  { construct: 'DEFINE VIEW ENTITY', category: 'CDS', syntax: 'define root view entity ZI_NAME as select from SRC { key col as Alias }', purpose: 'Defines a modern ABAP CDS View Entity.', valid: 'define view entity ZI_FLIGHT as select from /dmo/flight { key carrier_id as CarrierId }', invalid: 'Mixing aggregate functions without GROUP BY.', errors: 'Missing data source or invalid annotation syntax.' },
  { construct: 'MODIFY ENTITIES / COMMIT ENTITIES', category: 'RAP', syntax: 'MODIFY ENTITIES OF bo ENTITY ent CREATE FROM itab FAILED f REPORTED r MAPPED m.\nCOMMIT ENTITIES.', purpose: 'Performs transactional CRUD on a RAP Business Object via EML.', valid: 'MODIFY ENTITIES OF zi_travel ENTITY travel CREATE FROM lt_new FAILED DATA(lt_f).', invalid: 'Forgetting COMMIT ENTITIES leaves changes uncommitted in the LUW buffer.', errors: 'Validation failure populates FAILED and REPORTED.' },
  { construct: 'FOR TESTING & CL_ABAP_UNIT_ASSERT', category: 'OOP', syntax: 'CLASS ltc_test DEFINITION FINAL FOR TESTING.\n  METHODS m1 FOR TESTING.\nENDCLASS.', purpose: 'Automated unit testing in ABAP.', valid: 'cl_abap_unit_assert=>assert_equals( act = lv_a exp = 10 ).', invalid: 'Calling non-deterministic DB writes without teardown.', errors: 'AUNIT_ASSERT_FAIL when act <> exp.' },
  { construct: 'define table (Source DDL)', category: 'Dictionary', syntax: 'define table ztab { key client : abap.clnt not null; key id : abap.char(10); }', purpose: 'Creates a transparent table in ABAP Cloud Dictionary using DDL.', valid: 'key id : abap.char(10);', invalid: 'Table without any key field.', errors: 'Missing semicolon at end of field definition.' },
  { construct: 'Release Contracts (C0–C4)', category: 'Clean Core', syntax: 'C0=Extend, C1=Use Internally, C2=Remote API, C3=Config, C4=Cloud Dev', purpose: 'Governs upgrade-safe SAP API usage in ABAP Cloud.', valid: 'cl_abap_context_info=>get_system_date( ) (C1 Released)', invalid: 'Direct CALL FUNCTION to unreleased internal SAP FM.', errors: 'CLOUD009: Unreleased API violation.' },
  { construct: 'REPORT & WRITE', category: 'Classic ABAP', syntax: 'REPORT z_prog.\nWRITE \'Text\'.', purpose: 'Classic procedural ABAP report and list output. Explicit START-OF-SELECTION is optional for simple executable reports.', valid: 'REPORT z_demo.\nWRITE \'Hello World\'.', invalid: 'Using REPORT inside ABAP Cloud mode.', errors: 'CLOUD001 in ABAP Cloud mode.' },
];

export const CODING_EXERCISES = [
  {
    id: 'EX1',
    difficulty: 'Beginner',
    course: 'C1',
    unit: 'C1U1',
    languageMode: 'ABAP_CLOUD',
    title: 'Hello ABAP Cloud Console Class',
    objective: 'Implement IF_OO_ADT_CLASSRUN and output "ABAP Cloud Ready" using out->write( ).',
    starterCode: `CLASS zcl_ex1 DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_ex1 IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    " TODO: Write 'ABAP Cloud Ready' to console using out->write( )
  ENDMETHOD.
ENDCLASS.`,
    expectedSubstring: 'ABAP Cloud Ready',
    solution: `CLASS zcl_ex1 DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_ex1 IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    out->write( 'ABAP Cloud Ready' ).
  ENDMETHOD.
ENDCLASS.`,
  },
  {
    id: 'EX2',
    difficulty: 'Intermediate',
    course: 'C1',
    unit: 'C1U2',
    languageMode: 'ABAP_CLOUD',
    title: 'Immutable FINAL & COND Expression',
    objective: 'Declare FINAL(lv_price) = 150, compute FINAL(lv_tier) using COND string( ... ) as "PREMIUM" when > 100 else "STANDARD", and print it via out->write( ).',
    starterCode: `CLASS zcl_ex2 DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_ex2 IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    FINAL(lv_price) = 150.
    " TODO: Use COND string( ... ) and out->write( )
  ENDMETHOD.
ENDCLASS.`,
    expectedSubstring: 'PREMIUM',
    mustContain: ['FINAL(', 'COND '],
    solution: `CLASS zcl_ex2 DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_ex2 IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    FINAL(lv_price) = 150.
    FINAL(lv_tier) = COND string( WHEN lv_price > 100 THEN 'PREMIUM' ELSE 'STANDARD' ).
    out->write( lv_tier ).
  ENDMETHOD.
ENDCLASS.`,
  },
  {
    id: 'EX3',
    difficulty: 'Advanced',
    course: 'C2',
    unit: 'C2U5',
    languageMode: 'ABAP_CLOUD',
    title: 'REDUCE Expression over Internal Table',
    objective: 'Use REDUCE i( INIT s = 0 FOR x IN lt_nums NEXT s = s + x ) to sum [10, 20, 30] and output 60 via out->write( ).',
    starterCode: `CLASS zcl_ex3 DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_ex3 IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    DATA lt_nums TYPE STANDARD TABLE OF i WITH DEFAULT KEY.
    APPEND 10 TO lt_nums.
    APPEND 20 TO lt_nums.
    APPEND 30 TO lt_nums.
    " TODO: Sum lt_nums with REDUCE i( ... ) and out->write( )
  ENDMETHOD.
ENDCLASS.`,
    expectedSubstring: '60',
    mustContain: ['REDUCE'],
    solution: `CLASS zcl_ex3 DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_ex3 IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    DATA lt_nums TYPE STANDARD TABLE OF i WITH DEFAULT KEY.
    APPEND 10 TO lt_nums.
    APPEND 20 TO lt_nums.
    APPEND 30 TO lt_nums.
    FINAL(lv_total) = REDUCE i( INIT s = 0 FOR x IN lt_nums NEXT s = s + x ).
    out->write( lv_total ).
  ENDMETHOD.
ENDCLASS.`,
  },
  {
    id: 'EX4',
    difficulty: 'Certification',
    course: 'C1',
    unit: 'C1U4',
    languageMode: 'ABAP_CLOUD',
    title: 'Modern ABAP SQL Query on /DMO/CARRIER',
    objective: 'Query /DMO/CARRIER for carrier_id = \'LH\' using modern ABAP SQL with @ host variable and output "Lufthansa" via out->write( ).',
    starterCode: `CLASS zcl_ex4 DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_ex4 IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    DATA ls_carr TYPE /dmo/carrier.
    " TODO: SELECT SINGLE from /dmo/carrier where carrier_id = 'LH' and out->write( ls_carr-name )
  ENDMETHOD.
ENDCLASS.`,
    expectedSubstring: 'Lufthansa',
    mustContain: ['SELECT', '/dmo/carrier'],
    solution: `CLASS zcl_ex4 DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_oo_adt_classrun.
ENDCLASS.

CLASS zcl_ex4 IMPLEMENTATION.
  METHOD if_oo_adt_classrun~main.
    DATA ls_carr TYPE /dmo/carrier.
    SELECT SINGLE carrier_id, name, currency_code
      FROM /dmo/carrier
      INTO @ls_carr
      WHERE carrier_id = 'LH'.
    out->write( ls_carr-name ).
  ENDMETHOD.
ENDCLASS.`,
  },
];

/**
 * Original Practice Question Bank (NOT official SAP examination questions).
 */
export const QUESTION_BANK = [
  {
    id: 'Q01',
    course: 'C1',
    unit: 'C1U1',
    difficulty: 'Beginner',
    type: 'single',
    prompt: 'Which interface must a global class implement in ABAP Cloud to be executed directly in the ADT console?',
    options: ['IF_OO_ADT_CLASSRUN', 'IF_T100_MESSAGE', 'IF_ABAP_BEHV_MESSAGE', 'IF_SERIALIZABLE_OBJECT'],
    answer: [0],
    explanation: 'IF_OO_ADT_CLASSRUN defines method main( out ), enabling direct console execution via out->write( ).',
  },
  {
    id: 'Q02',
    course: 'C1',
    unit: 'C1U2',
    difficulty: 'Beginner',
    type: 'single',
    prompt: 'What happens when you attempt to assign a new value to a variable declared with FINAL(lv_x) = 10?',
    options: ['A syntax/compile error occurs because FINAL variables are immutable', 'It silently overwrites the value', 'It raises CX_SY_CONVERSION_OVERFLOW at runtime', 'It converts lv_x to a STRING'],
    answer: [0],
    explanation: 'FINAL(...) declares an immutable inline variable; subsequent assignments are rejected at compile time.',
  },
  {
    id: 'Q03',
    course: 'C1',
    unit: 'C1U6',
    difficulty: 'Intermediate',
    type: 'single',
    prompt: 'Which exception is raised when a table expression lt_items[ id = 999 ] does not find a matching row?',
    options: ['CX_SY_ITAB_LINE_NOT_FOUND', 'CX_SY_ZERODIVIDE', 'CX_SY_CONVERSION_NO_NUMBER', 'No exception — only SY-SUBRC = 4'],
    answer: [0],
    explanation: 'Unlike READ TABLE (which sets SY-SUBRC = 4), table expressions raise CX_SY_ITAB_LINE_NOT_FOUND.',
  },
  {
    id: 'Q04',
    course: 'C1',
    unit: 'C1U7',
    difficulty: 'Intermediate',
    type: 'multi',
    prompt: 'Which response parameters can be populated by a RAP MODIFY ENTITIES statement? (Select all that apply)',
    options: ['FAILED', 'REPORTED', 'MAPPED', 'SY-TABIX'],
    answer: [0, 1, 2],
    explanation: 'EML MODIFY ENTITIES returns FAILED (failed keys), REPORTED (messages), and MAPPED (key mappings for CREATE).',
  },
  {
    id: 'Q05',
    course: 'C2',
    unit: 'C2U1',
    difficulty: 'Intermediate',
    type: 'single',
    prompt: 'Which addition marks a local ABAP class and its methods as executable ABAP Unit tests?',
    options: ['FOR TESTING', 'CREATE TESTABLE', 'UNIT ENABLED', 'TEST RUNNER'],
    answer: [0],
    explanation: 'Both the test class definition and individual test methods require the FOR TESTING addition.',
  },
  {
    id: 'Q06',
    course: 'C2',
    unit: 'C2U2',
    difficulty: 'Intermediate',
    type: 'single',
    prompt: 'Which released ABAP Cloud class should replace direct access to SY-UNAME and SY-DATUM?',
    options: ['CL_ABAP_CONTEXT_INFO', 'CL_ABAP_UNIT_ASSERT', 'CL_SALV_TABLE', 'CL_GUI_ALV_GRID'],
    answer: [0],
    explanation: 'CL_ABAP_CONTEXT_INFO is the C1-released API for user, date, time, and timezone context in ABAP Cloud.',
  },
  {
    id: 'Q07',
    course: 'C2',
    unit: 'C2U5',
    difficulty: 'Advanced',
    type: 'single',
    prompt: 'What is the lookup time complexity by primary key for a HASHED internal table?',
    options: ['O(1) constant time', 'O(n) linear time', 'O(log n) logarithmic time', 'O(n^2) quadratic time'],
    answer: [0],
    explanation: 'HASHED tables use an internal hash algorithm providing O(1) lookup independent of table size.',
  },
  {
    id: 'Q08',
    course: 'C2',
    unit: 'C2U6',
    difficulty: 'Intermediate',
    type: 'single',
    prompt: 'After executing AUTHORITY-CHECK OBJECT ... in ABAP, what value of SY-SUBRC indicates the user is authorized?',
    options: ['0', '4', '8', '12'],
    answer: [0],
    explanation: 'SY-SUBRC = 0 means authorization succeeded; 4 means missing authorization for the specified field values.',
  },
  {
    id: 'Q09',
    course: 'C2',
    unit: 'C2U8',
    difficulty: 'Advanced',
    type: 'single',
    prompt: 'Which exception superclass requires callers to either catch the exception or declare it in RAISING?',
    options: ['CX_STATIC_CHECK', 'CX_DYNAMIC_CHECK', 'CX_NO_CHECK', 'CX_SY_ZERODIVIDE'],
    answer: [0],
    explanation: 'CX_STATIC_CHECK is statically checked by the compiler; callers must handle or propagate it via RAISING.',
  },
  {
    id: 'Q10',
    course: 'C3',
    unit: 'C3U4',
    difficulty: 'Intermediate',
    type: 'single',
    prompt: 'What is a key advantage of CDS View Entities (DEFINE VIEW ENTITY) over classic DDIC-based CDS views?',
    options: ['No separate DDIC SQL view object is generated and stricter checks apply', 'They only work with classic REPORT programs', 'They do not support annotations', 'They disable associations'],
    answer: [0],
    explanation: 'CDS View Entities eliminate the legacy @AbapCatalog.sqlViewName artifact and provide improved activation & syntax checks.',
  },
  {
    id: 'Q11',
    course: 'C3',
    unit: 'C3U5',
    difficulty: 'Advanced',
    type: 'single',
    prompt: 'How are CDS associations evaluated when an association is exposed but none of its fields are selected via a path expression?',
    options: ['Lazy join semantics — no SQL JOIN is executed unless a field is requested', 'Always materialized as an INNER JOIN', 'Always materialized as a CROSS JOIN', 'Causes a runtime dump'],
    answer: [0],
    explanation: 'CDS associations are joins on demand (lazy joins); the JOIN is only generated when a consumer traverses _Assoc.Field.',
  },
  {
    id: 'Q12',
    course: 'C3',
    unit: 'C3U7',
    difficulty: 'Intermediate',
    type: 'single',
    prompt: 'What is the purpose of a CDS Metadata Extension (DDLX) using "annotate view"?',
    options: ['Separate UI annotations (like @UI.lineItem) from the core CDS view definition', 'Define physical database table columns', 'Replace behavior definitions', 'Grant database row-level security'],
    answer: [0],
    explanation: 'Metadata Extensions decouple UI/presentation annotations from the underlying CDS view entity.',
  },
  {
    id: 'Q13',
    course: 'C4',
    unit: 'C4U3',
    difficulty: 'Certification',
    type: 'single',
    prompt: 'In SAP’s Release Contract framework, which contract marks an API for internal use in ABAP Cloud development (on-stack)?',
    options: ['C1 (Use System-Internally)', 'C0 (Extend)', 'C2 (Use as Remote API)', 'C3 (Manage Configuration)'],
    answer: [0],
    explanation: 'C1 = Use System-Internally (ABAP Cloud APIs); C0 = Extend; C2 = Remote API (OData/SOAP/RFC for side-by-side).',
  },
  {
    id: 'Q14',
    course: 'C4',
    unit: 'C4U4',
    difficulty: 'Certification',
    type: 'single',
    prompt: 'Which extensibility option is best for building an independent multi-system web app consuming SAP S/4HANA via OData APIs?',
    options: ['Side-by-Side Extensibility on SAP BTP', 'Key-User Custom Fields', 'Classic User Exit modification', 'Tier 3 Legacy ABAP'],
    answer: [0],
    explanation: 'Side-by-side extensibility on SAP BTP (e.g., CAP, Integration Suite) decouples independent apps using C2 remote APIs.',
  },
  {
    id: 'Q15',
    course: 'C4',
    unit: 'C4U5',
    difficulty: 'Certification',
    type: 'single',
    prompt: 'In the 3-Tier Extensibility Model for S/4HANA Cloud Private Edition, what is the role of Tier 2 (Cloud API Enablement)?',
    options: ['Wrap non-released classic SAP objects in custom released wrappers for Tier 1 ABAP Cloud', 'Modify SAP standard source code directly', 'Host SAP Fiori Launchpad', 'Disable ATC checks'],
    answer: [0],
    explanation: 'Tier 2 mitigates missing C1 APIs by creating controlled wrapper interfaces that Tier 1 ABAP Cloud code can safely call.',
  },
];

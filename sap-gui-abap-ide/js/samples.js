/**
 * 15 Editable Learning & Practice ABAP Programs covering every topic in Section 13.
 */
export const SAMPLE_PROGRAMS = [
  {
    name: 'Z_01_HELLO_WORLD',
    package: 'ZLEARN_BASICS',
    description: '01. Hello World — WRITE, ULINE & System Fields',
    active: true,
    code: `REPORT z_01_hello_world.

WRITE: / 'Hello, World from the Classic SAP GUI ABAP IDE!'.
ULINE.
WRITE: / 'System Date (sy-datum):', sy-datum.
WRITE: / 'Current User (sy-uname):', sy-uname.`,
  },
  {
    name: 'Z_02_VARIABLES_TYPES',
    package: 'ZLEARN_BASICS',
    description: '02. Variables & Elementary Data Types',
    active: true,
    code: `REPORT z_02_variables_types.

DATA lv_int    TYPE i VALUE 42.
DATA lv_name   TYPE string VALUE 'SAP ABAP'.
DATA lv_code   TYPE c LENGTH 8 VALUE 'ABAP0001'.
DATA lv_numc   TYPE n LENGTH 6 VALUE '125'.
DATA lv_price  TYPE p DECIMALS 2 VALUE '199.50'.
DATA lv_flag   TYPE abap_bool VALUE abap_true.
DATA lv_len    TYPE i.

lv_len = strlen( lv_name ).
WRITE: / |Language: { lv_name } (Length: { lv_len })|.
WRITE: / 'Integer:', lv_int, 'Code:', lv_code, 'NUMC:', lv_numc.
WRITE: / 'Price:', lv_price, 'Active Flag:', lv_flag.`,
  },
  {
    name: 'Z_03_CONSTANTS',
    package: 'ZLEARN_BASICS',
    description: '03. Constants & Arithmetic Expressions',
    active: true,
    code: `REPORT z_03_constants.

CONSTANTS gc_vat_rate TYPE p DECIMALS 2 VALUE '0.19'.
CONSTANTS gc_currency TYPE c LENGTH 3 VALUE 'EUR'.

DATA lv_net   TYPE p DECIMALS 2 VALUE '250.00'.
DATA lv_tax   TYPE p DECIMALS 2.
DATA lv_gross TYPE p DECIMALS 2.

lv_tax = lv_net * gc_vat_rate.
lv_gross = lv_net + lv_tax.
WRITE: / 'Net Amount  :', lv_net, gc_currency.
WRITE: / 'VAT (19%)   :', lv_tax, gc_currency.
WRITE: / 'Gross Amount:', lv_gross, gc_currency.`,
  },
  {
    name: 'Z_04_CONDITIONS',
    package: 'ZLEARN_BASICS',
    description: '04. Conditional Statements — IF/ELSEIF/ELSE & CASE',
    active: true,
    code: `REPORT z_04_conditions.

PARAMETERS p_score TYPE i DEFAULT 85.
DATA lv_grade TYPE c LENGTH 1.

IF p_score >= 90.
  lv_grade = 'A'.
  WRITE: / 'Score:', p_score, '-> Excellent!'.
ELSEIF p_score >= 75.
  lv_grade = 'B'.
  WRITE: / 'Score:', p_score, '-> Very Good!'.
ELSEIF p_score >= 60.
  lv_grade = 'C'.
  WRITE: / 'Score:', p_score, '-> Passed.'.
ELSE.
  lv_grade = 'F'.
  WRITE: / 'Score:', p_score, '-> Needs practice.'.
ENDIF.

CASE lv_grade.
  WHEN 'A'.
    WRITE: / 'Award: Gold Certificate'.
  WHEN 'B'.
    WRITE: / 'Award: Silver Certificate'.
  WHEN OTHERS.
    WRITE: / 'Award: Standard Completion'.
ENDCASE.`,
  },
  {
    name: 'Z_05_DO_LOOPS',
    package: 'ZLEARN_BASICS',
    description: '05. DO Loops — TIMES, CONTINUE & sy-index',
    active: true,
    code: `REPORT z_05_do_loops.

DATA lv_sum TYPE i VALUE 0.

WRITE: / 'Sum of 1..6 skipping 3:'.
DO 6 TIMES.
  IF sy-index = 3.
    CONTINUE.
  ENDIF.
  lv_sum = lv_sum + sy-index.
  WRITE: / 'Step', sy-index, '-> Running Sum =', lv_sum.
ENDDO.
WRITE: / 'Final Sum:', lv_sum.`,
  },
  {
    name: 'Z_06_WHILE_LOOPS',
    package: 'ZLEARN_BASICS',
    description: '06. WHILE Loops — Condition & EXIT',
    active: true,
    code: `REPORT z_06_while_loops.

DATA lv_count TYPE i VALUE 1.
DATA lv_fact  TYPE i VALUE 1.

WHILE lv_count <= 5.
  lv_fact = lv_fact * lv_count.
  WRITE: / |{ lv_count }! = { lv_fact }|.
  lv_count = lv_count + 1.
ENDWHILE.`,
  },
  {
    name: 'Z_07_INTERNAL_TABLES',
    package: 'ZLEARN_DATA',
    description: '07. Internal Tables — APPEND, SORT, LOOP, READ & DESCRIBE',
    active: true,
    code: `REPORT z_07_internal_tables.

TYPES: BEGIN OF ty_item,
         matnr TYPE c LENGTH 10,
         maktx TYPE string,
         price TYPE p DECIMALS 2,
       END OF ty_item.

DATA lt_items TYPE STANDARD TABLE OF ty_item WITH DEFAULT KEY.
DATA ls_item  TYPE ty_item.
DATA lv_lines TYPE i.

ls_item-matnr = 'MAT-100'.
ls_item-maktx = 'Steel Bearing'.
ls_item-price = '45.00'.
APPEND ls_item TO lt_items.

ls_item-matnr = 'MAT-200'.
ls_item-maktx = 'Optical Sensor'.
ls_item-price = '129.95'.
APPEND ls_item TO lt_items.

ls_item-matnr = 'MAT-300'.
ls_item-maktx = 'Servo Motor'.
ls_item-price = '310.00'.
APPEND ls_item TO lt_items.

SORT lt_items BY price DESCENDING.
DESCRIBE TABLE lt_items LINES lv_lines.
WRITE: / 'Total Materials:', lv_lines.
ULINE.

LOOP AT lt_items INTO ls_item.
  WRITE: / sy-tabix, ls_item-matnr, ls_item-maktx, ls_item-price.
ENDLOOP.

READ TABLE lt_items INTO ls_item WITH KEY matnr = 'MAT-200'.
IF sy-subrc = 0.
  WRITE: / 'Lookup Hit:', ls_item-maktx, 'at index', sy-tabix.
ENDIF.`,
  },
  {
    name: 'Z_08_STRUCTURES',
    package: 'ZLEARN_DATA',
    description: '08. Structures — Nested Components & MOVE-CORRESPONDING',
    active: true,
    code: `REPORT z_08_structures.

TYPES: BEGIN OF ty_address,
         city    TYPE string,
         country TYPE c LENGTH 2,
       END OF ty_address.

TYPES: BEGIN OF ty_emp,
         emp_id  TYPE n LENGTH 6,
         name    TYPE string,
         address TYPE ty_address,
       END OF ty_emp.

TYPES: BEGIN OF ty_emp_summary,
         emp_id TYPE n LENGTH 6,
         name   TYPE string,
       END OF ty_emp_summary.

DATA ls_emp     TYPE ty_emp.
DATA ls_summary TYPE ty_emp_summary.

ls_emp-emp_id          = '1042'.
ls_emp-name            = 'Clara Richter'.
ls_emp-address-city    = 'Walldorf'.
ls_emp-address-country = 'DE'.

MOVE-CORRESPONDING ls_emp TO ls_summary.
WRITE: / 'Summary:', ls_summary-emp_id, ls_summary-name.
WRITE: / 'Location:', ls_emp-address-city, ls_emp-address-country.`,
  },
  {
    name: 'Z_09_OPEN_SQL',
    package: 'ZLEARN_SQL',
    description: '09. Open SQL — SELECT, JOIN, GROUP BY & Aggregates',
    active: true,
    code: `REPORT z_09_open_sql.

TYPES: BEGIN OF ty_joined,
         carrid   TYPE c LENGTH 3,
         carrname TYPE string,
         price    TYPE p DECIMALS 2,
       END OF ty_joined.

DATA lt_flights TYPE TABLE OF sflight.
DATA ls_flight  TYPE sflight.
DATA lt_joined  TYPE TABLE OF ty_joined.
DATA ls_row     TYPE ty_joined.

START-OF-SELECTION.
  SELECT * FROM sflight INTO TABLE @lt_flights WHERE carrid = 'LH' ORDER BY price DESCENDING.
  WRITE: / 'Lufthansa Flights Found:', sy-dbcnt.
  ULINE.

  LOOP AT lt_flights INTO ls_flight.
    WRITE: / ls_flight-carrid, ls_flight-connid, ls_flight-fldate, ls_flight-price, ls_flight-currency.
  ENDLOOP.

  SKIP 1.
  SELECT a~carrid, b~carrname, a~price
    FROM sflight AS a
    INNER JOIN scarr AS b ON a~carrid = b~carrid
    INTO TABLE @lt_joined
    WHERE a~price > 600
    ORDER BY a~price DESCENDING.

  WRITE: / 'Flights over 600 (INNER JOIN SCARR):', sy-dbcnt.
  LOOP AT lt_joined INTO ls_row.
    WRITE: / ls_row-carrid, ls_row-carrname, ls_row-price.
  ENDLOOP.`,
  },
  {
    name: 'Z_10_MODULARISATION',
    package: 'ZLEARN_BASICS',
    description: '10. Modularisation — FORM Subroutines & Local Function Modules',
    active: true,
    code: `REPORT z_10_modularisation.

DATA lv_net   TYPE p DECIMALS 2 VALUE '400.00'.
DATA lv_gross TYPE p DECIMALS 2.
DATA lv_upper TYPE string.

START-OF-SELECTION.
  PERFORM calc_gross USING lv_net CHANGING lv_gross.
  WRITE: / 'Net:', lv_net, '-> Gross (via FORM):', lv_gross.

  CALL FUNCTION 'Z_FM_FORMAT_UPPER'
    EXPORTING
      iv_text = 'hello from local se37 function module'
    IMPORTING
      ev_text = lv_upper.

  WRITE: / 'FM Result:', lv_upper.

FORM calc_gross USING iv_net TYPE p CHANGING ev_gross TYPE p.
  ev_gross = iv_net * '1.19'.
ENDFORM.`,
  },
  {
    name: 'Z_11_OO_ABAP',
    package: 'ZLEARN_OO',
    description: '11. Object-Oriented ABAP — CLASS, CONSTRUCTOR & METHODS',
    active: true,
    code: `REPORT z_11_oo_abap.

CLASS lcl_bank_account DEFINITION.
  PUBLIC SECTION.
    METHODS constructor
      IMPORTING iv_owner   TYPE string
                iv_balance TYPE p DEFAULT 0.
    METHODS deposit
      IMPORTING iv_amount TYPE p.
    METHODS get_balance
      RETURNING VALUE(rv_balance) TYPE p.
    METHODS print_statement.

  PRIVATE SECTION.
    DATA mv_owner   TYPE string.
    DATA mv_balance TYPE p DECIMALS 2.
ENDCLASS.

CLASS lcl_bank_account IMPLEMENTATION.
  METHOD constructor.
    mv_owner   = iv_owner.
    mv_balance = iv_balance.
  ENDMETHOD.

  METHOD deposit.
    IF iv_amount > 0.
      mv_balance = mv_balance + iv_amount.
    ENDIF.
  ENDMETHOD.

  METHOD get_balance.
    rv_balance = mv_balance.
  ENDMETHOD.

  METHOD print_statement.
    WRITE: / |Owner: { mv_owner } - Balance: { mv_balance }|.
  ENDMETHOD.
ENDCLASS.

DATA lo_acc TYPE REF TO lcl_bank_account.
DATA lv_bal TYPE p DECIMALS 2.

START-OF-SELECTION.
  lo_acc = NEW lcl_bank_account( iv_owner = 'Max Mustermann' iv_balance = 1000 ).
  lo_acc->deposit( iv_amount = 250 ).
  lv_bal = lo_acc->get_balance( ).
  lo_acc->print_statement( ).
  WRITE: / 'Returned Balance:', lv_bal.`,
  },
  {
    name: 'Z_12_INHERITANCE',
    package: 'ZLEARN_OO',
    description: '12. Classes, Inheritance & Polymorphism',
    active: true,
    code: `REPORT z_12_inheritance.

CLASS lcl_animal DEFINITION.
  PUBLIC SECTION.
    METHODS constructor IMPORTING iv_name TYPE string.
    METHODS speak RETURNING VALUE(rv_sound) TYPE string.
  PROTECTED SECTION.
    DATA mv_name TYPE string.
ENDCLASS.

CLASS lcl_animal IMPLEMENTATION.
  METHOD constructor.
    mv_name = iv_name.
  ENDMETHOD.
  METHOD speak.
    rv_sound = |{ mv_name } makes a sound|.
  ENDMETHOD.
ENDCLASS.

CLASS lcl_dog DEFINITION INHERITING FROM lcl_animal.
  PUBLIC SECTION.
    METHODS speak REDEFINITION.
ENDCLASS.

CLASS lcl_dog IMPLEMENTATION.
  METHOD speak.
    rv_sound = |{ mv_name } says: Woof!|.
  ENDMETHOD.
ENDCLASS.

DATA lo_pet TYPE REF TO lcl_dog.
DATA lv_msg TYPE string.

START-OF-SELECTION.
  CREATE OBJECT lo_pet EXPORTING iv_name = 'Rex'.
  lv_msg = lo_pet->speak( ).
  WRITE: / lv_msg.`,
  },
  {
    name: 'Z_13_FIELD_SYMBOLS',
    package: 'ZLEARN_DATA',
    description: '13. Field Symbols — ASSIGN & LOOP AT ... ASSIGNING',
    active: true,
    code: `REPORT z_13_field_symbols.

TYPES: BEGIN OF ty_score,
         student TYPE string,
         points  TYPE i,
       END OF ty_score.

DATA lt_scores TYPE STANDARD TABLE OF ty_score WITH DEFAULT KEY.
DATA ls_score  TYPE ty_score.
FIELD-SYMBOLS <fs_row> TYPE ty_score.

START-OF-SELECTION.
  ls_score-student = 'Alice'.
  ls_score-points  = 80.
  APPEND ls_score TO lt_scores.

  ls_score-student = 'Bob'.
  ls_score-points  = 90.
  APPEND ls_score TO lt_scores.

  " Modify internal table rows in-place via field symbol
  LOOP AT lt_scores ASSIGNING <fs_row>.
    <fs_row>-points = <fs_row>-points + 5.
  ENDLOOP.

  LOOP AT lt_scores INTO ls_score.
    WRITE: / ls_score-student, '-> Bonus Points:', ls_score-points.
  ENDLOOP.`,
  },
  {
    name: 'Z_14_DATA_DICTIONARY',
    package: 'ZLEARN_DATA',
    description: '14. Using Local SE11 Data Dictionary Types & Tables',
    active: true,
    code: `REPORT z_14_data_dictionary.

" References local SE11 table ZEMPLOYEES directly as an ABAP structure & table type
DATA lt_emps TYPE TABLE OF zemployees.
DATA ls_emp  TYPE zemployees.

START-OF-SELECTION.
  SELECT emp_id, name, dept, salary
    FROM zemployees
    INTO TABLE @lt_emps
    ORDER BY salary DESCENDING.

  WRITE: / 'Local SE11 Table ZEMPLOYEES — Rows:', sy-dbcnt.
  ULINE.
  LOOP AT lt_emps INTO ls_emp.
    WRITE: / ls_emp-emp_id, ls_emp-name, ls_emp-dept, ls_emp-salary.
  ENDLOOP.`,
  },
  {
    name: 'Z_15_EXCEPTIONS',
    package: 'ZLEARN_OO',
    description: '15. Exception Handling — TRY / CATCH / CLEANUP',
    active: true,
    code: `REPORT z_15_exceptions.

DATA lv_a   TYPE i VALUE 100.
DATA lv_b   TYPE i VALUE 0.
DATA lv_res TYPE i.

START-OF-SELECTION.
  TRY.
      WRITE: / 'Attempting division by zero...'.
      lv_res = lv_a / lv_b.
      WRITE: / 'Result:', lv_res.
    CATCH cx_sy_zerodivide INTO DATA(lx_err).
      WRITE: / 'Caught CX_SY_ZERODIVIDE:', lx_err->get_text( ).
    CLEANUP.
      WRITE: / 'CLEANUP block executed.'.
  ENDTRY.
  WRITE: / 'Program recovered cleanly!'.`,
  },
];

export const DEFAULT_FUNCTION_MODULES = {
  Z_FM_FORMAT_UPPER: {
    name: 'Z_FM_FORMAT_UPPER',
    description: 'Convert input text to uppercase',
    importing: ['IV_TEXT'],
    exporting: ['EV_TEXT'],
    code: `ev_text = iv_text.\nTRANSLATE ev_text TO UPPER CASE.`,
  },
  Z_FM_CALC_DISCOUNT: {
    name: 'Z_FM_CALC_DISCOUNT',
    description: 'Apply percentage discount to an amount',
    importing: ['IV_AMOUNT', 'IV_PERCENT'],
    exporting: ['EV_FINAL'],
    code: `ev_final = iv_amount - ( iv_amount * iv_percent / 100 ).`,
  },
};

export const DEFAULT_DICTIONARY = {
  ZD_CURRENCY: { objType: 'DOMA', name: 'ZD_CURRENCY', description: 'Currency Key Domain', dataType: 'C', length: 5 },
  ZDE_EMP_ID: { objType: 'DTEL', name: 'ZDE_EMP_ID', description: 'Employee ID Data Element', domain: 'ZD_CURRENCY', dataType: 'N', length: 6 },
  ZS_ADDRESS: {
    objType: 'STRU',
    name: 'ZS_ADDRESS',
    description: 'Address Structure',
    fields: [
      { name: 'STREET', type: 'STRING', length: 40 },
      { name: 'CITY', type: 'STRING', length: 30 },
      { name: 'COUNTRY', type: 'C', length: 3 },
    ],
  },
  ZT_EMPLOYEES: { objType: 'TTYP', name: 'ZT_EMPLOYEES', description: 'Table Type of ZEMPLOYEES', lineType: 'ZEMPLOYEES', accessMode: 'STANDARD' },
  ZSH_CARRID: { objType: 'SHLP', name: 'ZSH_CARRID', description: 'Airline Search Help', selectionMethod: 'SCARR', fields: ['CARRID', 'CARRNAME'] },
};

export const DEFAULT_TCODES = {
  SE38: { tcode: 'SE38', description: 'ABAP Editor', target: 'TOOL:SE38' },
  SE80: { tcode: 'SE80', description: 'Object Navigator', target: 'TOOL:SE80' },
  SE11: { tcode: 'SE11', description: 'ABAP Dictionary (Local Learning)', target: 'TOOL:SE11' },
  SE37: { tcode: 'SE37', description: 'Function Module Explorer (Local)', target: 'TOOL:SE37' },
  SE24: { tcode: 'SE24', description: 'Class Builder (Local)', target: 'TOOL:SE24' },
  SE16: { tcode: 'SE16', description: 'Local Table Data Browser', target: 'TOOL:SE16' },
  SE93: { tcode: 'SE93', description: 'Transaction Code Registry', target: 'TOOL:SE93' },
  ST22: { tcode: 'ST22', description: 'ABAP Runtime Error Log', target: 'TOOL:ST22' },
  SM12: { tcode: 'SM12', description: 'Local Lock Simulation', target: 'TOOL:SM12' },
  SM50: { tcode: 'SM50', description: 'Local Execution Monitor', target: 'TOOL:SM50' },
};

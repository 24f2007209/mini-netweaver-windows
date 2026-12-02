/**
 * Seeds a realistic, fully activated SAP Sales & Material ecosystem
 * using the real SE11, CDS, and ABAP activation pipelines and real SQLite persistence.
 * Only runs when the repository is empty.
 */
export function seedDemoEcosystem(ctx) {
  if (ctx.repository.listObjects().length > 0) {
    return { seeded: false };
  }

  const mustActivateDdic = (type, name, description, definition) => {
    ctx.ddic.saveDdicObject({ objType: type, objName: name, packageName: 'ZDEMO_PKG', description, definition });
    const res = ctx.ddic.activate(type, name);
    if (!res.ok) {
      throw new Error(`Seed failed activating ${type} ${name}: ${JSON.stringify(res.messages)}`);
    }
  };

  // 1. Domains (DOMA)
  mustActivateDdic('DOMA', 'ZD_KUNNR', 'Customer Number Domain', { dataType: 'NUMC', length: 10 });
  mustActivateDdic('DOMA', 'ZD_VBELN', 'Sales Document Number Domain', { dataType: 'NUMC', length: 10 });
  mustActivateDdic('DOMA', 'ZD_POSNR', 'Item Number Domain', { dataType: 'NUMC', length: 6 });
  mustActivateDdic('DOMA', 'ZD_MATNR', 'Material Number Domain', { dataType: 'CHAR', length: 18 });
  mustActivateDdic('DOMA', 'ZD_NAME', 'Name / Short Text Domain', { dataType: 'CHAR', length: 40, lowercase: true });
  mustActivateDdic('DOMA', 'ZD_COUNTRY', 'Country Key Domain', {
    dataType: 'CHAR',
    length: 3,
    valueRange: {
      fixedValues: [
        { value: 'US', description: 'United States' },
        { value: 'DE', description: 'Germany' },
        { value: 'GB', description: 'United Kingdom' },
        { value: 'IN', description: 'India' },
        { value: 'JP', description: 'Japan' },
      ],
    },
  });
  mustActivateDdic('DOMA', 'ZD_WAERK', 'Currency Key Domain', {
    dataType: 'CUKY',
    length: 5,
    valueRange: {
      fixedValues: [
        { value: 'USD', description: 'US Dollar' },
        { value: 'EUR', description: 'Euro' },
        { value: 'GBP', description: 'British Pound' },
        { value: 'INR', description: 'Indian Rupee' },
        { value: 'JPY', description: 'Japanese Yen' },
      ],
    },
  });
  mustActivateDdic('DOMA', 'ZD_STATUS', 'Order Status Domain', {
    dataType: 'CHAR',
    length: 1,
    valueRange: {
      fixedValues: [
        { value: 'O', description: 'Open' },
        { value: 'P', description: 'In Process' },
        { value: 'C', description: 'Completed' },
        { value: 'X', description: 'Cancelled' },
      ],
    },
  });
  mustActivateDdic('DOMA', 'ZD_AMOUNT', 'Monetary Amount Domain', {
    dataType: 'CURR',
    length: 13,
    decimals: 2,
    sign: false,
    valueRange: {
      intervals: [{ low: '0', high: '999999999.99', description: 'Non-negative monetary amount' }],
    },
  });
  mustActivateDdic('DOMA', 'ZD_QTY', 'Quantity Domain', { dataType: 'QUAN', length: 13, decimals: 2, sign: false });
  mustActivateDdic('DOMA', 'ZD_DATS', 'Date Domain (YYYYMMDD)', { dataType: 'DATS', length: 8 });

  // 2. Data Elements (DTEL)
  mustActivateDdic('DTEL', 'ZDE_KUNNR', 'Customer Number', {
    domain: 'ZD_KUNNR',
    labels: { short: 'Cust.', medium: 'Customer', long: 'Customer Number', heading: 'Customer ID' },
    documentation: 'Unique 10-digit customer master identifier.',
  });
  mustActivateDdic('DTEL', 'ZDE_VBELN', 'Sales Order Number', {
    domain: 'ZD_VBELN',
    labels: { short: 'Order', medium: 'Sales Order', long: 'Sales Document Number', heading: 'Order ID' },
    documentation: 'Primary identifier for sales order header documents.',
  });
  mustActivateDdic('DTEL', 'ZDE_POSNR', 'Sales Order Item', {
    domain: 'ZD_POSNR',
    labels: { short: 'Item', medium: 'Item No.', long: 'Sales Document Item', heading: 'Item' },
    documentation: 'Line item sequence number within a sales order.',
  });
  mustActivateDdic('DTEL', 'ZDE_MATNR', 'Material Number', {
    domain: 'ZD_MATNR',
    labels: { short: 'Mat.', medium: 'Material', long: 'Material Number', heading: 'Material' },
    documentation: 'Alphanumeric material master key.',
  });
  mustActivateDdic('DTEL', 'ZDE_NAME', 'Description / Name', {
    domain: 'ZD_NAME',
    labels: { short: 'Name', medium: 'Name / Text', long: 'Full Name or Description', heading: 'Name' },
    documentation: 'Human-readable name or short description.',
  });
  mustActivateDdic('DTEL', 'ZDE_COUNTRY', 'Country Key', {
    domain: 'ZD_COUNTRY',
    labels: { short: 'Ctry', medium: 'Country', long: 'Country ISO Code', heading: 'Country' },
    documentation: 'ISO country code restricted by domain ZD_COUNTRY.',
  });
  mustActivateDdic('DTEL', 'ZDE_WAERK', 'Document Currency', {
    domain: 'ZD_WAERK',
    labels: { short: 'Curr.', medium: 'Currency', long: 'Document Currency Key', heading: 'Curr.' },
    documentation: 'ISO currency code restricted by domain ZD_WAERK.',
  });
  mustActivateDdic('DTEL', 'ZDE_STATUS', 'Order Status', {
    domain: 'ZD_STATUS',
    labels: { short: 'Stat.', medium: 'Status', long: 'Sales Order Status', heading: 'Status' },
    documentation: 'Lifecycle status of the sales document (O/P/C/X).',
  });
  mustActivateDdic('DTEL', 'ZDE_NETWR', 'Net Value', {
    domain: 'ZD_AMOUNT',
    labels: { short: 'Net', medium: 'Net Value', long: 'Net Monetary Value', heading: 'Net Value' },
    documentation: 'Monetary net value in document currency.',
  });
  mustActivateDdic('DTEL', 'ZDE_MENGE', 'Order Quantity', {
    domain: 'ZD_QTY',
    labels: { short: 'Qty', medium: 'Quantity', long: 'Order Line Quantity', heading: 'Quantity' },
    documentation: 'Ordered quantity for the sales item.',
  });
  mustActivateDdic('DTEL', 'ZDE_ERDAT', 'Created On', {
    domain: 'ZD_DATS',
    labels: { short: 'Cr.Date', medium: 'Created On', long: 'Record Creation Date', heading: 'Created On' },
    documentation: 'Date on which the record was created (YYYYMMDD).',
  });

  // 3. Structures (STRU)
  mustActivateDdic('STRU', 'ZS_ADMIN_DATA', 'Administrative Audit Fields Include', {
    fields: [
      { name: 'ERDAT', dataElement: 'ZDE_ERDAT', description: 'Created On' },
      { name: 'ERNAM', dataType: 'CHAR', length: 12, description: 'Created By' },
    ],
  });
  mustActivateDdic('STRU', 'ZS_SO_SUMMARY', 'Sales Order Summary Structure', {
    fields: [
      { name: 'VBELN', dataElement: 'ZDE_VBELN' },
      { name: 'KUNNR', dataElement: 'ZDE_KUNNR' },
      { name: 'NETWR', dataElement: 'ZDE_NETWR' },
      { name: 'WAERK', dataElement: 'ZDE_WAERK' },
    ],
  });

  // 4. Table Types (TTYP)
  mustActivateDdic('TTYP', 'ZT_SO_SUMMARY', 'Standard Table of Sales Order Summaries', {
    lineType: 'ZS_SO_SUMMARY',
    accessMode: 'STANDARD',
    keyType: 'USER',
    keyFields: ['VBELN'],
  });

  // 5. Transparent Database Tables (TABL)
  mustActivateDdic('TABL', 'ZDEMO_CUSTOMER', 'Customer Master Table', {
    deliveryClass: 'A',
    fields: [
      { name: 'KUNNR', isKey: true, dataElement: 'ZDE_KUNNR' },
      { name: 'NAME1', notNull: true, dataElement: 'ZDE_NAME' },
      { name: 'COUNTRY', notNull: true, dataElement: 'ZDE_COUNTRY' },
      { name: 'WAERK', notNull: true, dataElement: 'ZDE_WAERK' },
      { includeStructure: 'ZS_ADMIN_DATA' },
    ],
    technicalSettings: { dataClass: 'APPL0', sizeCategory: 1, buffering: 'FULL', logging: true },
  });

  mustActivateDdic('TABL', 'ZDEMO_MATERIAL', 'Material Master Table', {
    deliveryClass: 'A',
    fields: [
      { name: 'MATNR', isKey: true, dataElement: 'ZDE_MATNR' },
      { name: 'MAKTX', notNull: true, dataElement: 'ZDE_NAME' },
      { name: 'UNIT_PRICE', notNull: true, dataElement: 'ZDE_NETWR' },
      { name: 'WAERK', notNull: true, dataElement: 'ZDE_WAERK' },
    ],
    technicalSettings: { dataClass: 'APPL0', sizeCategory: 1, buffering: 'SINGLE', logging: false },
  });

  mustActivateDdic('TABL', 'ZDEMO_SO_HDR', 'Sales Order Header Table', {
    deliveryClass: 'A',
    fields: [
      { name: 'VBELN', isKey: true, dataElement: 'ZDE_VBELN' },
      { name: 'KUNNR', notNull: true, dataElement: 'ZDE_KUNNR' },
      { name: 'STATUS', notNull: true, dataElement: 'ZDE_STATUS' },
      { name: 'WAERK', notNull: true, dataElement: 'ZDE_WAERK' },
      { name: 'NETWR', notNull: true, dataElement: 'ZDE_NETWR' },
      { includeStructure: 'ZS_ADMIN_DATA' },
    ],
    foreignKeys: [
      {
        field: 'KUNNR',
        checkTable: 'ZDEMO_CUSTOMER',
        cardinality: 'N:1',
        mappings: [{ field: 'KUNNR', checkField: 'KUNNR' }],
      },
    ],
    technicalSettings: { dataClass: 'APPL1', sizeCategory: 2, buffering: 'NONE', logging: true },
  });

  mustActivateDdic('TABL', 'ZDEMO_SO_ITEM', 'Sales Order Item Table (Composite Key)', {
    deliveryClass: 'A',
    fields: [
      { name: 'VBELN', isKey: true, dataElement: 'ZDE_VBELN' },
      { name: 'POSNR', isKey: true, dataElement: 'ZDE_POSNR' },
      { name: 'MATNR', notNull: true, dataElement: 'ZDE_MATNR' },
      { name: 'MENGE', notNull: true, dataElement: 'ZDE_MENGE' },
      { name: 'NETWR', notNull: true, dataElement: 'ZDE_NETWR' },
    ],
    foreignKeys: [
      {
        field: 'VBELN',
        checkTable: 'ZDEMO_SO_HDR',
        cardinality: 'N:1',
        mappings: [{ field: 'VBELN', checkField: 'VBELN' }],
      },
      {
        field: 'MATNR',
        checkTable: 'ZDEMO_MATERIAL',
        cardinality: 'N:1',
        mappings: [{ field: 'MATNR', checkField: 'MATNR' }],
      },
    ],
    technicalSettings: { dataClass: 'APPL1', sizeCategory: 3, buffering: 'NONE', logging: false },
  });

  // 6. Search Helps (SHLP) & attach to Data Elements
  mustActivateDdic('SHLP', 'ZSH_CUSTOMER', 'Customer F4 Search Help', {
    selectionMethod: 'ZDEMO_CUSTOMER',
    dialogType: 'D',
    parameters: [
      { field: 'KUNNR', isImport: true, isExport: true, listPos: 1, selPos: 1 },
      { field: 'NAME1', isImport: false, isExport: true, listPos: 2, selPos: 2 },
      { field: 'COUNTRY', isImport: false, isExport: false, listPos: 3, selPos: 3 },
    ],
  });
  mustActivateDdic('SHLP', 'ZSH_MATERIAL', 'Material F4 Search Help', {
    selectionMethod: 'ZDEMO_MATERIAL',
    dialogType: 'D',
    parameters: [
      { field: 'MATNR', isImport: true, isExport: true, listPos: 1, selPos: 1 },
      { field: 'MAKTX', isImport: false, isExport: true, listPos: 2, selPos: 2 },
      { field: 'UNIT_PRICE', isImport: false, isExport: false, listPos: 3, selPos: 3 },
    ],
  });

  // Attach search helps to ZDE_KUNNR and ZDE_MATNR
  mustActivateDdic('DTEL', 'ZDE_KUNNR', 'Customer Number', {
    domain: 'ZD_KUNNR',
    searchHelp: 'ZSH_CUSTOMER',
    labels: { short: 'Cust.', medium: 'Customer', long: 'Customer Number', heading: 'Customer ID' },
    documentation: 'Unique 10-digit customer master identifier with F4 search help ZSH_CUSTOMER.',
  });
  mustActivateDdic('DTEL', 'ZDE_MATNR', 'Material Number', {
    domain: 'ZD_MATNR',
    searchHelp: 'ZSH_MATERIAL',
    labels: { short: 'Mat.', medium: 'Material', long: 'Material Number', heading: 'Material' },
    documentation: 'Alphanumeric material master key with F4 search help ZSH_MATERIAL.',
  });

  // 7. Lock Object (ENQU)
  mustActivateDdic('ENQU', 'EZ_SO_HDR', 'Sales Order Header Lock Object', {
    primaryTable: 'ZDEMO_SO_HDR',
    secondaryTables: ['ZDEMO_SO_ITEM'],
    lockMode: 'E',
    lockParameters: ['VBELN'],
  });

  // 8. Real Persisted Database Records (inserted via DataBrowserService with full validation!)
  const customers = [
    { KUNNR: '0000001001', NAME1: 'Acme Industrial Corp', COUNTRY: 'US', WAERK: 'USD', ERDAT: '20260110', ERNAM: 'ADMIN' },
    { KUNNR: '0000001002', NAME1: 'Rheinwerk Precision GmbH', COUNTRY: 'DE', WAERK: 'EUR', ERDAT: '20260115', ERNAM: 'ADMIN' },
    { KUNNR: '0000001003', NAME1: 'Nippon Robotics KK', COUNTRY: 'JP', WAERK: 'JPY', ERDAT: '20260201', ERNAM: 'ADMIN' },
    { KUNNR: '0000001004', NAME1: 'Bharat Aero Systems', COUNTRY: 'IN', WAERK: 'INR', ERDAT: '20260214', ERNAM: 'ADMIN' },
  ];
  for (const c of customers) ctx.dataBrowser.insertRow('ZDEMO_CUSTOMER', c);

  const materials = [
    { MATNR: 'MAT-TURB-01', MAKTX: 'Titanium Turbine Blade', UNIT_PRICE: 1250.0, WAERK: 'USD' },
    { MATNR: 'MAT-SENS-02', MAKTX: 'Optical Pressure Sensor', UNIT_PRICE: 320.5, WAERK: 'USD' },
    { MATNR: 'MAT-CTRL-03', MAKTX: 'PLC Servo Controller', UNIT_PRICE: 890.0, WAERK: 'EUR' },
  ];
  for (const m of materials) ctx.dataBrowser.insertRow('ZDEMO_MATERIAL', m);

  const orders = [
    { VBELN: '0000050001', KUNNR: '0000001001', STATUS: 'O', WAERK: 'USD', NETWR: 3141.0, ERDAT: '20260301', ERNAM: 'DEVELOPER' },
    { VBELN: '0000050002', KUNNR: '0000001002', STATUS: 'P', WAERK: 'EUR', NETWR: 1780.0, ERDAT: '20260305', ERNAM: 'DEVELOPER' },
    { VBELN: '0000050003', KUNNR: '0000001001', STATUS: 'C', WAERK: 'USD', NETWR: 2500.0, ERDAT: '20260312', ERNAM: 'DEVELOPER' },
  ];
  for (const o of orders) ctx.dataBrowser.insertRow('ZDEMO_SO_HDR', o);

  const items = [
    { VBELN: '0000050001', POSNR: '000010', MATNR: 'MAT-TURB-01', MENGE: 2, NETWR: 2500.0 },
    { VBELN: '0000050001', POSNR: '000020', MATNR: 'MAT-SENS-02', MENGE: 2, NETWR: 641.0 },
    { VBELN: '0000050002', POSNR: '000010', MATNR: 'MAT-CTRL-03', MENGE: 2, NETWR: 1780.0 },
    { VBELN: '0000050003', POSNR: '000010', MATNR: 'MAT-TURB-01', MENGE: 2, NETWR: 2500.0 },
  ];
  for (const it of items) ctx.dataBrowser.insertRow('ZDEMO_SO_ITEM', it);

  // 9. CDS Views (DDLS) & Metadata Extensions (DDLX)
  const mustActivateCds = (type, name, description, source) => {
    ctx.cds.saveCdsObject({ objType: type, objName: name, packageName: 'ZDEMO_PKG', description, source });
    const res = ctx.cds.activate(type, name);
    if (!res.ok) {
      throw new Error(`Seed failed activating ${type} ${name}: ${JSON.stringify(res.messages)}`);
    }
  };

  mustActivateCds(
    'DDLS',
    'ZI_SO_ITEM',
    'Sales Order Item Interface View',
    `@AccessControl.authorizationCheck: #NOT_REQUIRED
@EndUserText.label: 'Sales Order Item Interface View'
define view entity ZI_SO_ITEM
  as select from ZDEMO_SO_ITEM as Item
  inner join ZDEMO_MATERIAL as Mat on Item.MATNR = Mat.MATNR
{
  key Item.VBELN as OrderId,
  key Item.POSNR as ItemNo,
  Item.MATNR as MaterialId,
  Mat.MAKTX as MaterialName,
  Item.MENGE as Quantity,
  Mat.UNIT_PRICE as UnitPrice,
  Item.NETWR as NetAmount,
  cast(Item.MENGE * Mat.UNIT_PRICE as abap.dec(15,2)) as CalculatedTotal
}`
  );

  mustActivateCds(
    'DDLS',
    'ZI_SALES_ORDER',
    'Sales Order Root Interface View with Associations & Compositions',
    `@AccessControl.authorizationCheck: #NOT_REQUIRED
@EndUserText.label: 'Sales Order Root View'
@Metadata.allowExtensions: true
define root view entity ZI_SALES_ORDER
  as select from ZDEMO_SO_HDR as Hdr
  association [0..1] to ZDEMO_CUSTOMER as _Customer on $projection.CustomerId = _Customer.KUNNR
  composition [0..*] of ZI_SO_ITEM as _Items
{
  key Hdr.VBELN as OrderId,
  Hdr.KUNNR as CustomerId,
  _Customer.NAME1 as CustomerName,
  _Customer.COUNTRY as Country,
  Hdr.STATUS as StatusCode,
  case when Hdr.STATUS = 'O' then 'Open'
       when Hdr.STATUS = 'P' then 'In Process'
       when Hdr.STATUS = 'C' then 'Completed'
       else 'Cancelled' end as StatusText,
  concat(Hdr.VBELN, ' - ', _Customer.NAME1) as DisplayTitle,
  @Semantics.amount.currencyCode: 'Currency'
  Hdr.NETWR as NetAmount,
  Hdr.WAERK as Currency,
  Hdr.ERDAT as CreatedOn,
  _Customer,
  _Items
}`
  );

  mustActivateCds(
    'DDLS',
    'ZC_SO_BY_CURRENCY',
    'Parameterized & Aggregated Sales Order Analytics View',
    `@AccessControl.authorizationCheck: #NOT_REQUIRED
@EndUserText.label: 'Sales Order Aggregation by Currency'
define view entity ZC_SO_BY_CURRENCY
  with parameters p_currency : abap.cuky(5)
  as select from ZDEMO_SO_HDR as Hdr
  inner join ZDEMO_CUSTOMER as Cust on Hdr.KUNNR = Cust.KUNNR
  left outer join ZDEMO_SO_ITEM as Item on Hdr.VBELN = Item.VBELN
{
  key Hdr.KUNNR as CustomerId,
  Cust.NAME1 as CustomerName,
  Hdr.WAERK as Currency,
  count(Item.POSNR) as ItemCount,
  sum(Item.NETWR) as TotalItemValue,
  $parameters.p_currency as FilterCurrency
}
where Hdr.WAERK = $parameters.p_currency
group by Hdr.KUNNR, Cust.NAME1, Hdr.WAERK
having sum(Item.NETWR) > 0`
  );

  mustActivateCds(
    'DDLS',
    'ZC_SALES_ORDER',
    'Sales Order Consumption Projection View',
    `@AccessControl.authorizationCheck: #NOT_REQUIRED
@EndUserText.label: 'Sales Order Consumption Projection'
@Metadata.allowExtensions: true
define root view entity ZC_SALES_ORDER
  provider contract transactional_query
  as projection on ZI_SALES_ORDER
{
  key OrderId,
  CustomerId,
  CustomerName,
  Country,
  StatusCode,
  StatusText,
  DisplayTitle,
  NetAmount,
  Currency,
  CreatedOn,
  _Items : redirected to composition child ZI_SO_ITEM
}`
  );

  mustActivateCds(
    'DDLX',
    'ZME_SALES_ORDER',
    'UI Metadata Extension for ZC_SALES_ORDER',
    `@Metadata.layer: #CORE
annotate view ZC_SALES_ORDER with
{
  @UI.lineItem: [{ position: 10, label: 'Sales Order' }]
  @UI.identification: [{ position: 10 }]
  OrderId;

  @UI.lineItem: [{ position: 20, label: 'Customer Name' }]
  CustomerName;

  @UI.lineItem: [{ position: 30, label: 'Status' }]
  StatusText;

  @UI.lineItem: [{ position: 40, label: 'Net Amount' }]
  NetAmount;

  @UI.lineItem: [{ position: 50, label: 'Currency' }]
  Currency;
}`
  );

  // 10. ABAP Programs (PROG)
  const mustActivateProg = (name, description, source) => {
    ctx.abap.saveProgram({ objName: name, packageName: 'ZDEMO_PKG', description, source });
    const res = ctx.abap.activateProgram(name);
    if (!res.ok) {
      throw new Error(`Seed failed activating PROG ${name}: ${JSON.stringify(res.messages)}`);
    }
  };

  mustActivateProg(
    'ZDEMO_ORDER_REPORT',
    'Sales Order Report using DDIC Types, CDS Projection & Parameterized CDS View',
    `REPORT ZDEMO_ORDER_REPORT.

PARAMETERS p_curr TYPE ZDE_WAERK DEFAULT 'USD'.

DATA lt_orders TYPE TABLE OF ZC_SALES_ORDER.
DATA ls_order TYPE ZC_SALES_ORDER.
DATA lt_agg TYPE TABLE OF ZC_SO_BY_CURRENCY.
DATA ls_agg TYPE ZC_SO_BY_CURRENCY.
DATA lv_total TYPE I VALUE 0.

SELECT * FROM ZC_SALES_ORDER INTO TABLE @lt_orders WHERE CURRENCY = @p_curr ORDER BY ORDERID ASCENDING.

WRITE: '=== Sales Orders in Currency:', p_curr, '==='.
LOOP AT lt_orders INTO ls_order.
  WRITE: ls_order-ORDERID, ls_order-CUSTOMERNAME, ls_order-STATUSTEXT, ls_order-NETAMOUNT, ls_order-CURRENCY.
  lv_total = lv_total + ls_order-NETAMOUNT.
ENDLOOP.

WRITE: 'Total Net Value:', lv_total.

SELECT * FROM ZC_SO_BY_CURRENCY( p_currency = @p_curr ) INTO TABLE @lt_agg.
WRITE: '=== Aggregated by Customer (Parameterized CDS) ==='.
LOOP AT lt_agg INTO ls_agg.
  WRITE: ls_agg-CUSTOMERNAME, 'Items:', ls_agg-ITEMCOUNT, 'Sum:', ls_agg-TOTALITEMVALUE.
ENDLOOP.`
  );

  mustActivateProg(
    'ZDEMO_LOCK_AND_UPDATE',
    'Demonstrates Lock Object Enqueue/Dequeue and Open SQL Update',
    `REPORT ZDEMO_LOCK_AND_UPDATE.

DATA ls_hdr TYPE ZDEMO_SO_HDR.

CALL FUNCTION 'ENQUEUE_EZ_SO_HDR' EXPORTING VBELN = '0000050001'.

IF sy-subrc = 0.
  WRITE: 'Lock acquired on Order 0000050001'.
  SELECT SINGLE * FROM ZDEMO_SO_HDR INTO @ls_hdr WHERE VBELN = '0000050001'.
  WRITE: 'Current Status:', ls_hdr-STATUS, 'Net Value:', ls_hdr-NETWR.
  ls_hdr-STATUS = 'P'.
  UPDATE ZDEMO_SO_HDR FROM @ls_hdr.
  WRITE: 'Updated Status to P, sy-subrc =', sy-subrc.
  CALL FUNCTION 'DEQUEUE_EZ_SO_HDR' EXPORTING VBELN = '0000050001'.
  WRITE: 'Lock released.'.
ELSE.
  WRITE: 'Could not lock order, sy-subrc =', sy-subrc.
ENDIF.`
  );

  return { seeded: true };
}

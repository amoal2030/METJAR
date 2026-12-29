import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileSpreadsheet,
  Printer,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { usePlatform } from '../../../contexts/PlatformContext';
import { useToast } from '../../../contexts/ToastContext';
import { StatCard } from '../../../components/common/StatCard';
import { OrderStatus, Organization } from '../../../types/metjar';
import { ORDER_STATUS_LABELS, formatCurrency, formatDateTime, t } from '../../../utils/i18n';
import { downloadCsv } from '../../../utils/csvExport';
import {
  DateRange,
  ReportPaymentFilter,
  ReportPeriod,
  computeAppointmentsReport,
  computeDetailedReport,
  filterReportOrdersFull,
  localDateKey,
  orderPaymentKind,
  percentChange,
  previousRange,
  reportPeriodRange,
} from '../../../utils/reportLogic';
import { ReportSheet, downloadXlsx, printReport } from '../../../utils/reportExport';
import { catalogTerms, resolveBusinessType } from '../../../services/businessTypes';
import {
  AppointmentRequest,
  subscribeOrgAppointments,
} from '../../../services/firestoreDataService';
import { allBranchesOptionLabel, employeeCanSeeBranch, visibleBranchesForSession } from '../../../services/employeeAccess';
import { computePosPhase3Report } from '../../../services/posPhase3';

const ORDER_FLOW: OrderStatus[] = [
  'new', 'confirming', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'completed', 'cancelled',
];

const PERIODS: { id: ReportPeriod; ar: string; en: string }[] = [
  { id: 'today', ar: 'اليوم', en: 'Today' },
  { id: 'week', ar: 'أسبوعي', en: 'Weekly' },
  { id: 'month', ar: 'شهري', en: 'Monthly' },
  { id: 'year', ar: 'سنوي', en: 'Yearly' },
  { id: 'custom', ar: 'مخصص', en: 'Custom' },
];

const APPOINTMENT_STATUS_AR: Record<string, string> = {
  pending: 'بانتظار التأكيد',
  confirmed: 'مؤكد',
  cancelled: 'ملغي',
  completed: 'مكتمل',
};

/**
 * Reports (محمد 2026-12-26): one-tap periods today/weekly/monthly/
 * yearly/custom, comparison with the previous period, clean A4
 * printing, real multi-sheet Excel, and indicators that make running
 * the store online easy. Real orders only — small data says so.
 * Hospitals get the appointments report in their own terms.
 */
export const ReportsSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, session } = usePlatform();
  const { showToast } = useToast();
  const profile = resolveBusinessType(org.businessType);
  const terms = catalogTerms(profile);
  const isHospital = profile.appointments;

  const [period, setPeriod] = useState<ReportPeriod>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [branchId, setBranchId] = useState('all');
  const [status, setStatus] = useState('all');
  const [payment, setPayment] = useState<ReportPaymentFilter>('all');
  const [appointments, setAppointments] = useState<AppointmentRequest[]>([]);
  const [appointmentsError, setAppointmentsError] = useState('');

  useEffect(() => {
    if (!isHospital || session?.role === 'employee') return undefined;
    try {
      return subscribeOrgAppointments(
        org.id,
        (list) => { setAppointments(list); setAppointmentsError(''); },
        (err) => setAppointmentsError(err.message)
      );
    } catch {
      setAppointmentsError(t(language, 'تعذر تحميل طلبات المواعيد الآن.', 'Could not load appointments now.'));
      return undefined;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org.id, isHospital]);

  const range: DateRange = useMemo(() => {
    if (period !== 'custom') return reportPeriodRange(period);
    const fallback = reportPeriodRange('month');
    return {
      fromDate: customFrom || fallback.fromDate,
      toDate: customTo || fallback.toDate,
    };
  }, [period, customFrom, customTo]);

  const allBranches = db.branches.filter((b) => b.orgId === org.id);
  const branches = visibleBranchesForSession(allBranches, session?.role, session?.branchIds ?? []);
  const allOption = allBranchesOptionLabel(session?.role, session?.branchIds ?? [], allBranches.length);
  const scopedOrders = db.orders.filter((o) => employeeCanSeeBranch(session?.role, session?.branchIds ?? [], o.branchId));
  const catalog = useMemo(
    () => ({
      products: db.products.filter((p) => p.orgId === org.id),
      categories: db.categories.filter((c) => c.orgId === org.id),
    }),
    [db.products, db.categories, org.id]
  );

  const filteredOrders = useMemo(
    () => filterReportOrdersFull(scopedOrders, org.id, {
      branchId, status, payment, fromDate: range.fromDate, toDate: range.toDate,
    }),
    [scopedOrders, org.id, branchId, status, payment, range]
  );
  const report = useMemo(
    () => computeDetailedReport(filteredOrders, catalog, range),
    [filteredOrders, catalog, range]
  );
  const prevRange = useMemo(() => previousRange(range), [range]);
  const prevReport = useMemo(
    () => computeDetailedReport(
      filterReportOrdersFull(scopedOrders, org.id, {
        branchId, status, payment, fromDate: prevRange.fromDate, toDate: prevRange.toDate,
      }),
      catalog,
      prevRange
    ),
    [scopedOrders, org.id, branchId, status, payment, prevRange, catalog]
  );
  const appointmentsReport = useMemo(
    () => computeAppointmentsReport(appointments, { branchId, range }),
    [appointments, branchId, range]
  );
  // Phase 3: net profit from recorded costs, total tax, least
  // selling, per-cashier sales — same filtered period as above.
  const phase3 = useMemo(
    () => computePosPhase3Report(filteredOrders, catalog.products, org.id),
    [filteredOrders, catalog.products, org.id]
  );

  const money = (value: number) => formatCurrency(value, org.currency, language);
  const periodLabel = t(
    language,
    PERIODS.find((p) => p.id === period)?.ar ?? '',
    PERIODS.find((p) => p.id === period)?.en ?? ''
  );
  const rangeLabel = `${range.fromDate} ← ${range.toDate}`;

  const changeText = (current: number, previous: number): string => {
    const change = percentChange(current, previous);
    if (change === null) {
      return t(language, 'لا بيانات في الفترة السابقة للمقارنة', 'No previous-period data to compare');
    }
    const sign = change > 0 ? '+' : '';
    return t(
      language,
      `${sign}${change.toFixed(1)}٪ عن الفترة السابقة`,
      `${sign}${change.toFixed(1)}% vs previous period`
    );
  };

  const buildSheets = (): ReportSheet[] => {
    const summaryRows: (string | number)[][] = [
      [t(language, 'المؤسسة', 'Organization'), org.name],
      [t(language, 'الفترة', 'Period'), `${periodLabel} (${range.fromDate} - ${range.toDate})`],
      [t(language, 'صافي المبيعات', 'Net sales'), report.stats.totalRevenue],
      [t(language, 'الطلبات', 'Orders'), report.stats.countedCount],
      [t(language, 'متوسط قيمة الطلب', 'Average order'), Number(report.stats.averageOrderValue.toFixed(2))],
      [t(language, 'طلبات ملغية', 'Cancelled orders'), report.cancelledCount],
      [t(language, 'نسبة الإلغاء ٪', 'Cancellation %'), Number(report.cancellationRate.toFixed(1))],
      [t(language, 'دفع عند الاستلام (طلبات)', 'COD orders'), report.cod.orders],
      [t(language, 'دفع عند الاستلام (مبلغ)', 'COD amount'), report.cod.revenue],
      [t(language, 'دفع إلكتروني (طلبات)', 'Electronic orders'), report.electronic.orders],
      [t(language, 'دفع إلكتروني (مبلغ)', 'Electronic amount'), report.electronic.revenue],
      [t(language, 'كاشير نقدي مدفوع (طلبات)', 'POS cash paid orders'), report.posCash.orders],
      [t(language, 'كاشير نقدي مدفوع (مبلغ)', 'POS cash paid amount'), report.posCash.revenue],
      [t(language, 'كاشير بطاقة مدفوعة (طلبات)', 'POS card paid orders'), report.posCard.orders],
      [t(language, 'كاشير بطاقة مدفوعة (مبلغ)', 'POS card paid amount'), report.posCard.revenue],
      [t(language, 'صافي الربح (بعد التكلفة والضريبة)', 'Net profit (after cost & tax)'), phase3.netProfit],
      [t(language, 'إجمالي تكلفة البضاعة المباعة', 'Cost of goods sold'), phase3.costTotal],
      [t(language, 'إجمالي الضريبة في الفواتير', 'Total invoice tax'), phase3.taxTotal],
      [t(language, 'نسبة تغطية التكلفة ٪', 'Cost coverage %'), phase3.costCoveragePercent],
      [t(language, 'مبيعات الفترة السابقة', 'Previous period sales'), prevReport.stats.totalRevenue],
      [t(language, 'طلبات الفترة السابقة', 'Previous period orders'), prevReport.stats.countedCount],
    ];
    if (isHospital) {
      summaryRows.push(
        [t(language, 'طلبات المواعيد', 'Appointment requests'), appointmentsReport.total],
        [t(language, 'نسبة إلغاء المواعيد ٪', 'Appointment cancellation %'), Number(appointmentsReport.cancelledRate.toFixed(1))]
      );
    }
    const sheets: ReportSheet[] = [
      {
        name: t(language, 'ملخص', 'Summary'),
        headers: [t(language, 'المؤشر', 'Metric'), t(language, 'القيمة', 'Value')],
        rows: summaryRows,
        widths: [34, 24],
      },
      {
        name: t(language, 'طلبات', 'Orders'),
        headers: [
          t(language, 'رقم الطلب', 'Order'), t(language, 'الفرع', 'Branch'),
          t(language, 'العميل', 'Customer'), t(language, 'الجوال', 'Phone'),
          t(language, 'الحالة', 'Status'), t(language, 'الدفع', 'Payment'),
          t(language, 'الإجمالي', 'Total'), t(language, 'التاريخ', 'Date'),
        ],
        rows: filteredOrders.map((o) => [
          o.orderNumber, o.branchName, o.customerName, o.customerPhone,
          ORDER_STATUS_LABELS[o.status][language],
          orderPaymentKind(o) === 'pos_cash'
            ? t(language, 'كاشير نقدي مدفوع', 'POS cash paid')
            : orderPaymentKind(o) === 'pos_card'
              ? t(language, 'كاشير بطاقة مدفوعة', 'POS card paid')
              : orderPaymentKind(o) === 'pos_mixed'
                ? t(language, 'كاشير دفع مختلط', 'POS mixed paid')
              : orderPaymentKind(o) === 'pos_credit'
                ? t(language, 'كاشير آجل', 'POS credit')
              : orderPaymentKind(o) === 'pos_return'
                ? t(language, 'مرتجع كاشير', 'POS return')
              : orderPaymentKind(o) === 'cod'
                ? t(language, 'عند الاستلام', 'COD')
                : t(language, 'إلكتروني', 'Electronic'),
          o.grandTotal, formatDateTime(o.createdAt, language),
        ]),
        widths: [16, 18, 20, 16, 16, 14, 14, 22],
      },
      {
        name: t(language, terms.itemsAr, terms.itemsEn),
        headers: [
          t(language, terms.itemsAr, terms.itemsEn), t(language, 'طلبات', 'Orders'),
          t(language, 'كمية', 'Qty'), t(language, 'مبيعات', 'Sales'),
        ],
        rows: report.topProducts.map((row) => [row.name, row.orders, row.qty, row.revenue]),
        widths: [34, 14, 14, 16],
      },
      {
        name: t(language, terms.categoriesAr, terms.categoriesEn),
        headers: [
          t(language, terms.categoriesAr, terms.categoriesEn), t(language, 'طلبات', 'Orders'),
          t(language, 'كمية', 'Qty'), t(language, 'مبيعات', 'Sales'),
        ],
        rows: report.topCategories.map((row) => [row.name, row.orders, row.qty, row.revenue]),
        widths: [30, 14, 14, 16],
      },
      {
        name: t(language, 'عملاء', 'Customers'),
        headers: [
          t(language, 'العميل', 'Customer'), t(language, 'طلبات', 'Orders'),
          t(language, 'قطع', 'Items'), t(language, 'مشتريات', 'Spent'),
        ],
        rows: report.topCustomers.map((row) => [row.name, row.orders, row.qty, row.revenue]),
        widths: [30, 14, 14, 16],
      },
      {
        name: t(language, 'فروع', 'Branches'),
        headers: [
          t(language, 'الفرع', 'Branch'), t(language, 'طلبات', 'Orders'),
          t(language, 'قطع', 'Items'), t(language, 'مبيعات', 'Sales'),
        ],
        rows: report.topBranches.map((row) => [row.name, row.orders, row.qty, row.revenue]),
        widths: [30, 14, 14, 16],
      },
      {
        name: report.seriesGranularity === 'month'
          ? t(language, 'شهري', 'Monthly')
          : t(language, 'يومي', 'Daily'),
        headers: [
          report.seriesGranularity === 'month' ? t(language, 'الشهر', 'Month') : t(language, 'اليوم', 'Day'),
          t(language, 'طلبات', 'Orders'), t(language, 'مبيعات', 'Sales'),
        ],
        rows: report.series.map((point) => [point.label, point.orders, point.revenue]),
        widths: [18, 14, 16],
      },
    ];
    sheets.push(
      {
        name: t(language, 'أقل مبيعاً', 'Least selling'),
        headers: [
          t(language, terms.itemsAr, terms.itemsEn), t(language, 'كمية', 'Qty'),
          t(language, 'مبيعات', 'Sales'),
        ],
        rows: phase3.leastSelling.map((row) => [row.name, row.qty, row.revenue]),
        widths: [34, 14, 16],
      },
      {
        name: t(language, 'مبيعات الكاشير', 'Per-cashier sales'),
        headers: [
          t(language, 'الكاشير', 'Cashier'), t(language, 'فواتير', 'Invoices'),
          t(language, 'مبيعات', 'Sales'), t(language, 'نقدي', 'Cash'),
          t(language, 'شبكة', 'Card'), t(language, 'آجل غير مسدد', 'Unpaid credit'),
          t(language, 'مرتجعات', 'Returns'), t(language, 'خصومات', 'Discounts'),
        ],
        rows: phase3.perCashier.map((row) => [
          row.cashier, row.invoices, row.sales, row.cash, row.card,
          row.creditPending, row.returns, row.discounts,
        ]),
        widths: [24, 12, 16, 16, 16, 16, 16, 16],
      }
    );
    if (isHospital) {
      sheets.push({
        name: t(language, 'مواعيد', 'Appointments'),
        headers: [
          t(language, 'المريض', 'Patient'), t(language, 'الطبيب', 'Doctor'),
          t(language, 'الفرع', 'Branch'), t(language, 'التاريخ', 'Date'),
          t(language, 'الوقت', 'Time'), t(language, 'الحالة', 'Status'),
          t(language, 'الجوال', 'Phone'),
        ],
        rows: appointments
          .filter((a) => (branchId === 'all' || a.branchId === branchId)
            && (a.date || localDateKey(a.createdAt)) >= range.fromDate
            && (a.date || localDateKey(a.createdAt)) <= range.toDate)
          .map((a) => [
            a.name, a.doctor, a.branchName, a.date, a.time,
            APPOINTMENT_STATUS_AR[a.status] ?? a.status, a.phone,
          ]),
        widths: [24, 24, 18, 14, 12, 18, 16],
      });
    }
    return sheets;
  };

  const handleExportXlsx = () => {
    downloadXlsx(`metjar-report-${org.slug}-${range.fromDate}-${range.toDate}.xlsx`, buildSheets());
    showToast(t(language, 'تم تصدير تقرير Excel بنجاح.', 'Excel report exported.'), 'success');
  };

  const handleExportCsv = () => {
    if (filteredOrders.length === 0) {
      showToast(t(language, 'لا توجد بيانات لتصديرها.', 'No data to export.'), 'info');
      return;
    }
    downloadCsv(
      `metjar-report-${org.slug}.csv`,
      ['Order Number', 'Branch', 'Customer', 'Phone', 'Status', 'Payment', 'Total', 'Created At'],
      filteredOrders.map((o) => [
        o.orderNumber, o.branchName, o.customerName, o.customerPhone, o.status,
        orderPaymentKind(o), o.grandTotal, o.createdAt,
      ])
    );
    showToast(t(language, 'تم تصدير تقرير CSV بنجاح.', 'CSV report exported.'), 'success');
  };

  const handlePrint = () => {
    const ok = printReport({
      orgName: org.name,
      periodLabel,
      rangeLabel,
      generatedAtLabel: formatDateTime(new Date().toISOString(), language),
      summary: [
        {
          label: t(language, 'صافي المبيعات', 'Net sales'),
          value: money(report.stats.totalRevenue),
          change: changeText(report.stats.totalRevenue, prevReport.stats.totalRevenue),
        },
        {
          label: t(language, 'الطلبات', 'Orders'),
          value: String(report.stats.countedCount),
          change: changeText(report.stats.countedCount, prevReport.stats.countedCount),
        },
        { label: t(language, 'متوسط الطلب', 'Average order'), value: money(report.stats.averageOrderValue) },
        {
          label: t(language, 'إلغاءات', 'Cancellations'),
          value: `${report.cancelledCount} (${report.cancellationRate.toFixed(1)}٪)`,
        },
        { label: t(language, 'صافي الربح', 'Net profit'), value: money(phase3.netProfit) },
        { label: t(language, 'إجمالي الضريبة', 'Total tax'), value: money(phase3.taxTotal) },
      ],
      series: report.series,
      seriesTitle: report.seriesGranularity === 'month'
        ? t(language, 'المبيعات الشهرية', 'Monthly sales')
        : t(language, 'المبيعات اليومية', 'Daily sales'),
      tables: [
        {
          title: t(language, `أفضل ${terms.itemsAr}`, `Top ${terms.itemsEn}`),
          headers: [t(language, terms.itemsAr, terms.itemsEn), t(language, 'كمية', 'Qty'), t(language, 'مبيعات', 'Sales')],
          rows: report.topProducts.map((row) => [row.name, row.qty, money(row.revenue)]),
        },
        {
          title: t(language, `أفضل ${terms.categoriesAr}`, `Top ${terms.categoriesEn}`),
          headers: [t(language, terms.categoriesAr, terms.categoriesEn), t(language, 'طلبات', 'Orders'), t(language, 'مبيعات', 'Sales')],
          rows: report.topCategories.map((row) => [row.name, row.orders, money(row.revenue)]),
        },
        {
          title: t(language, 'أفضل العملاء', 'Top customers'),
          headers: [t(language, 'العميل', 'Customer'), t(language, 'طلبات', 'Orders'), t(language, 'مشتريات', 'Spent')],
          rows: report.topCustomers.map((row) => [row.name, row.orders, money(row.revenue)]),
        },
        {
          title: t(language, 'الفروع', 'Branches'),
          headers: [t(language, 'الفرع', 'Branch'), t(language, 'طلبات', 'Orders'), t(language, 'مبيعات', 'Sales')],
          rows: report.topBranches.map((row) => [row.name, row.orders, money(row.revenue)]),
        },
        {
          title: t(language, 'الأقل مبيعاً', 'Least selling'),
          headers: [t(language, terms.itemsAr, terms.itemsEn), t(language, 'كمية', 'Qty'), t(language, 'مبيعات', 'Sales')],
          rows: phase3.leastSelling.map((row) => [row.name, row.qty, money(row.revenue)]),
        },
        {
          title: t(language, 'مبيعات كل كاشير', 'Per-cashier sales'),
          headers: [t(language, 'الكاشير', 'Cashier'), t(language, 'فواتير', 'Invoices'), t(language, 'مبيعات', 'Sales'), t(language, 'نقدي', 'Cash'), t(language, 'شبكة', 'Card')],
          rows: phase3.perCashier.map((row) => [row.cashier, row.invoices, money(row.sales), money(row.cash), money(row.card)]),
        },
        ...(isHospital
          ? [{
              title: t(language, 'المواعيد والحجز', 'Appointments'),
              headers: [t(language, 'الطبيب', 'Doctor'), t(language, 'طلبات حجز', 'Requests')],
              rows: appointmentsReport.topDoctors.map((row) => [row.name, row.count]),
            }]
          : []),
      ],
      emptyNote: filteredOrders.length === 0
        ? t(language, 'لا طلبات حقيقية في هذه الفترة بعد؛ جرّب فترة أوسع.', 'No real orders in this period yet; try a wider period.')
        : undefined,
    });
    if (!ok) {
      showToast(
        t(language, 'المتصفح منع نافذة الطباعة؛ اسمح بالنوافذ المنبثقة لهذا الموقع ثم حاول مجدداً.', 'The browser blocked the print window; allow popups for this site and retry.'),
        'error'
      );
    }
  };

  const selectClass =
    'rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs';
  const maxSeries = Math.max(1, ...report.series.map((p) => p.revenue));
  const revenueChange = percentChange(report.stats.totalRevenue, prevReport.stats.totalRevenue);

  const rankedList = (
    title: string,
    rows: { name: string; orders: number; qty: number; revenue: number }[],
    emptyText: string
  ) => (
    <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
      <h3 className="text-base font-bold mb-3">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-xs text-stone-500">{emptyText}</p>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div key={row.name} className="flex items-center justify-between gap-3 text-sm py-2 border-b border-stone-100 dark:border-stone-800 last:border-0">
              <span className="font-medium truncate">{row.name}</span>
              <span className="font-mono-num text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                {row.orders} {t(language, 'طلب', 'orders')} · {row.qty} {t(language, 'قطعة', 'items')} · {money(row.revenue)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t(language, 'التقارير', 'Reports')}</h2>
          <p className="text-xs text-stone-500">
            {t(
              language,
              'تقريرك جاهز بضغطة: اليوم أو أسبوعي أو شهري أو سنوي، مع مقارنة بالفترة السابقة وطباعة وExcel.',
              'Your report in one tap: today, weekly, monthly or yearly, with previous-period comparison, printing and Excel.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold transition-colors hover:border-[#C9A227]"
          >
            <Printer className="w-4 h-4" />
            <span>{t(language, 'طباعة التقرير', 'Print report')}</span>
          </button>
          <button
            type="button"
            onClick={handleExportXlsx}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#171512] hover:bg-[#8A6508] text-white text-xs font-semibold transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{t(language, 'تصدير Excel', 'Export Excel')}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold transition-colors hover:border-[#C9A227]"
          >
            <Download className="w-4 h-4" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* One-tap periods */}
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPeriod(item.id)}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-colors ${
              period === item.id
                ? 'bg-[#C9A227] text-[#171512]'
                : 'border border-stone-300 dark:border-stone-700 hover:border-[#C9A227]'
            }`}
          >
            {t(language, item.ar, item.en)}
          </button>
        ))}
        <span className="text-xs text-stone-500 font-mono-num" dir="ltr">{range.fromDate} → {range.toDate}</span>
        {revenueChange !== null && (
          <span className={`inline-flex items-center gap-1 text-xs font-bold ${revenueChange >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
            {revenueChange >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
            {changeText(report.stats.totalRevenue, prevReport.stats.totalRevenue)}
          </span>
        )}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
        <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={selectClass}>
          <option value="all">{t(language, allOption.ar === 'جميع الفروع' ? 'كل الفروع' : allOption.ar, allOption.en)}</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
          <option value="all">{t(language, 'كل الحالات', 'All Statuses')}</option>
          {ORDER_FLOW.map((st) => (
            <option key={st} value={st}>{ORDER_STATUS_LABELS[st][language]}</option>
          ))}
        </select>
        <select
          value={payment}
          onChange={(e) => setPayment(e.target.value as ReportPaymentFilter)}
          className={selectClass}
        >
          <option value="all">{t(language, 'كل طرق الدفع', 'All payments')}</option>
          <option value="cod">{t(language, 'الدفع عند الاستلام', 'Cash on delivery')}</option>
          <option value="electronic">{t(language, 'الدفع الإلكتروني', 'Electronic payment')}</option>
          <option value="pos_cash">{t(language, 'كاشير نقدي مدفوع', 'POS cash paid')}</option>
          <option value="pos_card">{t(language, 'كاشير بطاقة مدفوعة', 'POS card paid')}</option>
          <option value="pos_mixed">{t(language, 'كاشير دفع مختلط', 'POS mixed paid')}</option>
          <option value="pos_credit">{t(language, 'كاشير آجل', 'POS credit')}</option>
          <option value="pos_return">{t(language, 'مرتجع كاشير', 'POS return')}</option>
        </select>
        {period === 'custom' ? (
          <div className="flex gap-2">
            <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className={`${selectClass} flex-1`} />
            <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className={`${selectClass} flex-1`} />
          </div>
        ) : (
          <div className="flex items-center text-xs text-stone-500 px-1">
            {t(
              language,
              `المقارنة مع ${prevRange.fromDate} إلى ${prevRange.toDate}`,
              `Compared with ${prevRange.fromDate} to ${prevRange.toDate}`
            )}
          </div>
        )}
      </div>

      {filteredOrders.length === 0 && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {t(
            language,
            'لا طلبات حقيقية في هذه الفترة بعد، فالأرقام صفر بصدق. جرّب فترة أوسع مثل شهري أو سنوي.',
            'No real orders in this period yet, so the numbers are honestly zero. Try a wider period such as monthly or yearly.'
          )}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label={`${t(language, 'صافي المبيعات', 'Net sales')} · ${changeText(report.stats.totalRevenue, prevReport.stats.totalRevenue)}`}
          value={money(report.stats.totalRevenue)}
          icon={BarChart3}
          tone="charcoal"
        />
        <StatCard
          label={`${t(language, 'الطلبات', 'Orders')} · ${changeText(report.stats.countedCount, prevReport.stats.countedCount)}`}
          value={report.stats.countedCount}
          icon={ShoppingBag}
          tone="gold"
        />
        <StatCard
          label={t(language, 'متوسط قيمة الطلب', 'Average Order Value')}
          value={money(report.stats.averageOrderValue)}
          icon={CheckCircle2}
          tone="ink"
        />
        <StatCard
          label={t(language, 'إلغاءات', 'Cancellations')}
          value={`${report.cancelledCount} (${report.cancellationRate.toFixed(1)}٪)`}
          icon={Ban}
          tone="gold"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          label={t(language, 'دفع عند الاستلام', 'Cash on delivery')}
          value={`${report.cod.orders} · ${money(report.cod.revenue)}`}
          icon={CreditCard}
          tone="ink"
        />
        <StatCard
          label={t(language, 'دفع إلكتروني', 'Electronic payment')}
          value={`${report.electronic.orders} · ${money(report.electronic.revenue)}`}
          icon={CreditCard}
          tone="charcoal"
        />
        <StatCard
          label={t(language, 'كاشير نقدي مدفوع', 'POS cash paid')}
          value={`${report.posCash.orders} · ${money(report.posCash.revenue)}`}
          icon={CreditCard}
          tone="gold"
        />
        <StatCard
          label={t(language, 'كاشير بطاقة مدفوعة', 'POS card paid')}
          value={`${report.posCard.orders} · ${money(report.posCard.revenue)}`}
          icon={CreditCard}
          tone="ink"
        />
        <StatCard
          label={t(language, 'ساعة الذروة', 'Peak hour')}
          value={report.peakHour
            ? `${String(report.peakHour.hour).padStart(2, '0')}:00 · ${report.peakHour.orders} ${t(language, 'طلب', 'orders')}`
            : t(language, 'لا بيانات بعد', 'No data yet')}
          icon={Clock}
          tone="gold"
        />
      </div>

      {/* Series chart */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
        <h3 className="text-base font-bold mb-4">
          {report.seriesGranularity === 'month'
            ? t(language, 'المبيعات الشهرية', 'Monthly sales')
            : t(language, 'المبيعات اليومية', 'Daily sales')}
        </h3>
        <div className="flex items-end gap-1 h-36 overflow-hidden" dir="ltr">
          {report.series.map((point) => (
            <div key={point.label} className="flex-1 flex flex-col items-center justify-end gap-1 min-w-0 h-full">
              <div
                className="w-full max-w-[28px] rounded-t bg-[#C9A227]"
                style={{ height: `${Math.max(2, (point.revenue / maxSeries) * 110)}px` }}
                title={`${point.label}: ${point.orders} · ${money(point.revenue)}`}
              />
              <span className="text-[9px] text-stone-400 whitespace-nowrap">{point.label.slice(5)}</span>
            </div>
          ))}
        </div>
      </div>

      {isHospital && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
          <h3 className="text-base font-bold flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-[#8A6508] dark:text-[#C9A227]" />
            {t(language, 'تقرير المواعيد والحجز', 'Appointments report')}
          </h3>
          {appointmentsError ? (
            <p className="text-xs text-stone-500 mt-2">{appointmentsError}</p>
          ) : appointmentsReport.total === 0 ? (
            <p className="text-xs text-stone-500 mt-2">
              {t(language, 'لا طلبات مواعيد في هذه الفترة بعد.', 'No appointment requests in this period yet.')}
            </p>
          ) : (
            <div className="mt-3 space-y-3 text-sm">
              <p className="font-bold">
                {appointmentsReport.total} {t(language, 'طلب حجز', 'requests')} ·{' '}
                {t(language, 'نسبة الإلغاء', 'cancellation')} {appointmentsReport.cancelledRate.toFixed(1)}٪
              </p>
              <div className="flex flex-wrap gap-2">
                {appointmentsReport.byStatus.map((row) => (
                  <span key={row.status} className="rounded-full bg-[#FAF7F0] dark:bg-stone-800 px-3 py-1.5 text-xs font-bold">
                    {APPOINTMENT_STATUS_AR[row.status] ?? row.status}: {row.count}
                  </span>
                ))}
              </div>
              {appointmentsReport.topDoctors.length > 0 && (
                <div className="space-y-2">
                  {appointmentsReport.topDoctors.map((row) => (
                    <div key={row.name} className="flex items-center justify-between py-2 border-b border-stone-100 dark:border-stone-800 last:border-0">
                      <span className="font-medium">{row.name}</span>
                      <span className="text-xs text-stone-500">{row.count} {t(language, 'طلب حجز', 'requests')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label={t(language, `صافي الربح بعد التكلفة والضريبة (تغطية التكلفة ${phase3.costCoveragePercent}٪)`, `Net profit after cost & tax (cost coverage ${phase3.costCoveragePercent}%)`)}
          value={money(phase3.netProfit)}
          icon={TrendingUp}
          tone="gold"
        />
        <StatCard
          label={t(language, 'تكلفة البضاعة المباعة', 'Cost of goods sold')}
          value={money(phase3.costTotal)}
          icon={ShoppingBag}
          tone="ink"
        />
        <StatCard
          label={t(language, 'إجمالي الضريبة في فواتير الكاشير', 'Total tax on cashier invoices')}
          value={money(phase3.taxTotal)}
          icon={BarChart3}
          tone="charcoal"
        />
        <StatCard
          label={t(language, 'مبيعات بلا تكلفة مسجلة (ربحها غير محسوب)', 'Sales without recorded cost (profit excluded)')}
          value={money(phase3.costMissingRevenue)}
          icon={TrendingDown}
          tone="ink"
        />
      </div>
      {phase3.costMissingRevenue > 0 && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {t(language,
            'صافي الربح محسوب فقط من الأصناف التي لها سعر تكلفة مسجل في نموذج المنتج؛ أكمل أسعار التكلفة لتصبح النسبة 100٪ والربح كاملاً.',
            'Net profit covers only items with a recorded cost price; complete cost prices for full coverage.')}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
          <h3 className="text-base font-bold mb-3">{t(language, 'الأقل مبيعاً', 'Least selling')}</h3>
          {phase3.leastSelling.length === 0 ? (
            <p className="text-xs text-stone-500">{t(language, 'لا منتجات بعد.', 'No products yet.')}</p>
          ) : (
            <div className="space-y-2">
              {phase3.leastSelling.map((row) => (
                <div key={row.productId} className="flex items-center justify-between gap-3 text-sm py-2 border-b border-stone-100 dark:border-stone-800 last:border-0">
                  <span className="font-medium truncate">
                    {row.name}
                    {row.qty === 0 && (
                      <span className="ms-2 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-black text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                        {t(language, 'لم يُبع', 'never sold')}
                      </span>
                    )}
                  </span>
                  <span className="font-mono-num text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                    {row.qty} {t(language, 'قطعة', 'items')} · {money(row.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
          <h3 className="text-base font-bold mb-3">{t(language, 'مبيعات كل كاشير', 'Per-cashier sales')}</h3>
          {phase3.perCashier.length === 0 ? (
            <p className="text-xs text-stone-500">{t(language, 'ستظهر بعد أول بيع من الكاشير في هذه الفترة.', 'Will appear after the first cashier sale in this period.')}</p>
          ) : (
            <div className="space-y-2">
              {phase3.perCashier.map((row) => (
                <div key={row.cashier} className="py-2 border-b border-stone-100 dark:border-stone-800 last:border-0 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-bold truncate">{row.cashier}</span>
                    <span className="font-mono-num text-xs whitespace-nowrap">
                      {row.invoices} {t(language, 'فاتورة', 'invoices')} · {money(row.sales)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {t(language, 'نقدي', 'Cash')} {money(row.cash)} · {t(language, 'شبكة', 'Card')} {money(row.card)}
                    {row.creditPending > 0 ? ` · ${t(language, 'آجل غير مسدد', 'unpaid credit')} ${money(row.creditPending)}` : ''}
                    {row.returns > 0 ? ` · ${t(language, 'مرتجعات', 'returns')} ${money(row.returns)}` : ''}
                    {row.discounts > 0 ? ` · ${t(language, 'خصومات', 'discounts')} ${money(row.discounts)}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {rankedList(
          t(language, `أفضل ${terms.itemsAr}`, `Top ${terms.itemsEn}`),
          report.topProducts,
          t(language, 'ستظهر بعد أول طلبات حقيقية في هذه الفترة.', 'Will appear after the first real orders in this period.')
        )}
        {rankedList(
          t(language, `أفضل ${terms.categoriesAr}`, `Top ${terms.categoriesEn}`),
          report.topCategories,
          t(language, 'ستظهر بعد أول طلبات حقيقية في هذه الفترة.', 'Will appear after the first real orders in this period.')
        )}
        {rankedList(
          t(language, 'أفضل العملاء', 'Top customers'),
          report.topCustomers,
          t(language, 'سيظهر عملاؤك هنا بعد أول طلبات.', 'Your customers will appear here after the first orders.')
        )}
        {rankedList(
          t(language, 'أفضل الفروع', 'Top branches'),
          report.topBranches,
          t(language, 'ستظهر فروعك هنا بعد أول طلبات.', 'Your branches will appear here after the first orders.')
        )}
      </div>

      <p className="text-xs text-stone-500 flex items-center gap-2">
        <Users className="w-4 h-4" />
        {t(
          language,
          'كل الأرقام من طلباتك الحقيقية فقط، والملغي لا يدخل في المبيعات. Excel فيه أوراق: ملخص وطلبات ومنتجات وتصنيفات وعملاء وفروع.',
          'All numbers come from your real orders only; cancelled orders never count in sales. Excel includes summary, orders, products, categories, customers and branches sheets.'
        )}
      </p>
    </div>
  );
};

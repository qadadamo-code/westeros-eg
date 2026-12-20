/**
 * الموارد البشرية (Mohammed, 2026-11-23): "كل خانة الها كل مزاياها وكل تفاصيلها، والقدرة على الحذف والتعديل والتطوير
 * والإضافة على كل شيء من الإدارة". Every list the screens choose from lives in the settings row and is edited from
 * الإعدادات; every record is one hr_docs row told apart by `kind`. Pure rules only here (tested in model.test.ts).
 */
import type { HrDoc } from "@/data/hrDocTypes";
import type { Units } from "@/lib/money";
import { DEFAULT_MONTH_RULES } from "./lateness";

export const K = {
  settings: "settings", file: "file", department: "department", job: "job", grade: "grade", contract: "contract",
  vacancy: "vacancy", candidate: "candidate", onboarding: "onboarding", request: "request", decision: "decision",
  evaluation: "evaluation", course: "course", progress: "progress", warning: "warning", ack: "ack", exit: "exit",
  payslip: "payslip", note: "note",
  /** التأخير والخصومات: يوم عذرته الإدارة، وخصم شهر نزل على الرواتب */
  excuse: "excuse", attDeduct: "attdeduct",
  /** العهدة: صنف اتسلم لموظف (المسلّم والمستلم)، مفتوحة لحد ما ترجع أو تتحسب عليه */
  custody: "custody",
  /** النقاط: حركة يدوية (المدير بسبب)، وقفل شهر نزّل المكافآت */
  points: "points", pointsClose: "pointsclose",
  /** رصيد نقاط الموظف من شهر اتقفل (نظام كروت الهدايا) */
  pointsBank: "pointsbank",
  /** سجل الشيت القديم: فترة شغل واحدة بكل اللي في الشيت عنها */
  archive: "archive",
} as const;

/* ───────── الإعدادات: every list is editable ───────── */

export interface Opt { id: string; name: string; active?: boolean }
export type FieldType = "text" | "number" | "date" | "select" | "yesno" | "textarea";
export interface CustomField { id: string; label: string; type: FieldType; options?: string[]; required?: boolean }
export interface LeaveType extends Opt { days: number; paid: boolean; carry: boolean }
export type Approver = "direct" | "dept" | "hr" | `role:${string}` | `member:${string}`;
export interface RequestType extends Opt { steps: Approver[]; leaveTypeId?: string | null; money?: boolean; dates?: boolean; note?: string; /** إذن: لما يتعتمد بيلغي خصم تأخير وانصراف اليوم (افتراضياً نوع "permission") */ excuses?: boolean }
export interface Criterion extends Opt { weight: number; help?: string }
export interface Penalty {
  action: "verbal" | "written" | "final" | "deduct" | "suspend" | "terminate"; days: number;
  /** مبلغ ثابت بالجنيه (لائحة الجزاءات: 100 / 50 / 30) فوق أيام الخصم */
  fixed?: number;
  /** + قيمة الصنف (بتتكتب وقت تسجيل المخالفة) */
  itemValue?: boolean;
}
export interface Violation extends Opt { ladder: Penalty[]; resetMonths: number }
export interface TaskTpl { id: string; text: string; who: string; dueDay: number }
export interface Checklist extends Opt { tasks: TaskTpl[] }
export interface Gratuity { fromYears: number; months: number }

/**
 * قواعد كل نوع تعاقد (Mohammed 2026-12-12): الساعات والراحات والإجازات والإضافي والتعويضات، وبنود زيادة تتضاف وتتشال.
 * أي قيمة مخالفة لقانون العمل (14 لسنة 2025) بتتحفظ عادي وبيظهر جنبها تنبيه (lawIssues).
 */
export interface ContractRule {
  pay: "monthly" | "daily" | "hourly";
  hoursPerDay: number;
  workDaysPerWeek: number;
  /** الراحة: أيام في الأسبوع، أو رصيد أيام في الشهر يوزعها الموظف */
  offMode: "weekly" | "monthly";
  offDays: number;
  annualFirst: number;
  annualAfter: number;
  annualSenior: number;
  casualDays: number;
  overtimeDay: number;
  overtimeNight: number;
  /** أجر يوم الأجازة الرسمية لو اشتغل (×) */
  holidayPay: number;
  probationDays: number;
  noticeDays: number;
  insurance: boolean;
  /** يقدر يشتغل شيفتين ورا بعض لو زميله في إجازة معتمدة */
  doubleShiftCover: boolean;
  /** بنود زيادة في العقد */
  clauses: { id: string; title: string; text: string }[];
}
export const RULE_BASE: ContractRule = {
  pay: "monthly", hoursPerDay: 8, workDaysPerWeek: 6, offMode: "monthly", offDays: 4, annualFirst: 15, annualAfter: 21, annualSenior: 30, casualDays: 7,
  overtimeDay: 50, overtimeNight: 50, holidayPay: 2, probationDays: 90, noticeDays: 14, insurance: true, doubleShiftCover: true, clauses: [],
};
export const DEFAULT_RULES: Record<string, Partial<ContractRule>> = {
  part: { hoursPerDay: 5 },
  daily: { pay: "daily", insurance: true, annualFirst: 0, annualAfter: 0, annualSenior: 0, casualDays: 0, offMode: "weekly", offDays: 1, probationDays: 0, noticeDays: 0 },
  trainee: { insurance: false, annualFirst: 0, annualAfter: 0, annualSenior: 0 },
};
export interface Employer { name: string; activity: string; cr: string; taxId: string; address: string; rep: string; repTitle: string; /** المحكّم في النزاعات (فاضي = المحاكم) */ arbitrator?: string }
export const EMPLOYER_BLANK: Employer = { name: "", activity: "شركة تعمل في مجال الأغذية", cr: "", taxId: "", address: "", rep: "", repTitle: "المدير المسؤول", arbitrator: "" };
/** بيانات الطرف الأول من نموذج «عقد العمل 2026» اللي بعته صقر: بتملا الخانات الفاضية لمطعم وستروس بس */
export const WESTEROS_EMPLOYER: Employer = { name: "مطعم ويستروس WESTEROS", activity: "شركة تعمل في مجال الأغذية", cr: "", taxId: "", address: "شارع إبراهيم شوقي، مدينة نصر، القاهرة", rep: "محمد ربحي رشاد صقر", repTitle: "مالك والمدير العام", arbitrator: "محمد زكي رشدي الحايك" };
export const ruleOf = (s: Pick<HrSettings, "contractRules">, typeId: string | null | undefined): ContractRule => ({ ...RULE_BASE, ...(DEFAULT_RULES[typeId ?? ""] ?? {}), ...(s.contractRules?.[typeId ?? ""] ?? {}) });

/** what in a rule goes against the Labour Law 14/2025 (saved anyway, shown as a warning) */
export function lawIssues(r: ContractRule): { key: keyof ContractRule; text: string }[] {
  const out: { key: keyof ContractRule; text: string }[] = [];
  if (r.hoursPerDay > 10) out.push({ key: "hoursPerDay", text: "القانون: مش أكتر من 10 ساعات في اليوم في كل الأحوال" });
  else if (r.hoursPerDay > 8) out.push({ key: "hoursPerDay", text: "القانون: 8 ساعات في اليوم (الزيادة إضافي)" });
  if (r.hoursPerDay * r.workDaysPerWeek > 48) out.push({ key: "workDaysPerWeek", text: "القانون: مش أكتر من 48 ساعة في الأسبوع" });
  if (r.offMode === "weekly" ? r.offDays < 1 : r.offDays < 4) out.push({ key: "offDays", text: "القانون: يوم راحة مدفوع كل أسبوع على الأقل (حوالي 4 في الشهر)" });
  if (r.annualFirst < 15) out.push({ key: "annualFirst", text: "القانون: 15 يوم إجازة سنوية في أول سنة" });
  if (r.annualAfter < 21) out.push({ key: "annualAfter", text: "القانون: 21 يوم من السنة التانية" });
  if (r.annualSenior < 30) out.push({ key: "annualSenior", text: "القانون: 30 يوم بعد 10 سنين خدمة أو سن 50" });
  if (r.casualDays > 7) out.push({ key: "casualDays", text: "القانون: العارضة 7 أيام وبتتخصم من السنوية" });
  if (r.overtimeDay < 35) out.push({ key: "overtimeDay", text: "القانون: الإضافي النهاري +35% على الأقل" });
  if (r.overtimeNight < 70) out.push({ key: "overtimeNight", text: "القانون: الإضافي الليلي +70% على الأقل" });
  if (r.holidayPay < 2) out.push({ key: "holidayPay", text: "القانون: الشغل في الأجازة الرسمية بأجر مضاعف أو يوم بداله" });
  if (r.probationDays > 90) out.push({ key: "probationDays", text: "القانون: فترة التجربة مش أكتر من 3 شهور" });
  if (!r.insurance) out.push({ key: "insurance", text: "القانون: التأمينات الاجتماعية إلزامية لكل عامل، حتى اليومية" });
  return out;
}

export interface HrSettings {
  contractTypes: Opt[];
  /** الترتيب اليدوي للموظفين والمستخدمين (Saqr 2026-12-15), ids by order */
  staffOrder?: string[];
  /** قواعد كل نوع تعاقد بالـ id بتاعه (ruleOf بيكمّل الناقص) */
  contractRules?: Record<string, Partial<ContractRule>>;
  /** أصناف العهدة اللي بتتسلم للموظفين (قيمة الوحدة بالـ Units) */
  custodyItems?: { id: string; name: string; value: Units }[];
  /** الطرف الأول في العقود (صاحب العمل) */
  employer?: Employer;
  /** نموذج العقد الأساسي بالخانات {الموظف} {الأجر} … (فاضي = النموذج الأصلي «عقد العمل 2026») */
  contractTemplate?: string;
  docTypes: (Opt & { expires: boolean; required: boolean })[];
  /** استيراد مستندات الموظفين من فولدر الدرايف مرة واحدة (Saqr 2026-12-15 18:43) خلص */
  driveImportDone?: boolean;
  leaveTypes: LeaveType[];
  requestTypes: RequestType[];
  stages: Opt[];
  sources: Opt[];
  criteria: Criterion[];
  violations: Violation[];
  onboarding: Checklist[];
  clearance: TaskTpl[];
  exitReasons: Opt[];
  exitQuestions: Opt[];
  courseCategories: Opt[];
  /** extra fields management adds to a form, by kind (file, candidate, contract, request …) */
  customFields: Record<string, CustomField[]>;
  /** days before an end date that raise an alert */
  alertDays: number;
  probationDays: number;
  noticeDays: number;
  gratuity: Gratuity[];
  /** a month's working days for a day's wage */
  monthDays: number;
  /** people needed on a shift, per branch (branch id → count) */
  minStaff: Record<string, number>;
  /** a job's role becomes the employee's role (permissions) */
  jobSetsRole: boolean;
  /** إنذار ينزل خصمه على الراتب تلقائياً */
  pushDeductions: boolean;
  passMark: number;
  /** التأخير والخصومات: قواعد الشهر (lateness.ts) */
  lateness: import("./lateness").MonthRules;
  /** قواعد الصرف والسلف والإجازات (اللائحة، Mohammed 2026-12-12: كلها بتتعدل من الإدارة) */
  pay?: PayRules;
  /** لائحة العمل الداخلية: المواد + تنبيهات التعديلات اللي بتظهر للموظفين */
  policy?: Policy;
  /** مصدر البصمة لكل وظيفة (job id) والافتراضي لأي وظيفة مش متحددة */
  punchRules?: Record<string, import("./punchRules").PunchRule>;
  punchDefault?: import("./punchRules").PunchRule;
  /** نظام النقاط والمكافآت (points.ts) */
  points?: Partial<import("./points").PointsRules>;
}

export interface PayRules {
  /** صرف المرتب من يوم كذا لـ يوم كذا في الشهر الجديد */
  payFrom: number; payTo: number;
  /** مراجعة المرتب خلال كام ساعة من الصرف */
  reviewHours: number;
  /** أقصى مجموع سلف في الشهر = نسبة من الراتب */
  advancePct: number;
  /** أيام طلب السلفة (0 = الأحد … 4 = الخميس … 6 = السبت) */
  advanceDays: number[];
  /** أو تواريخ في الشهر (1 … 31) (Saqr 2026-12-19)؛ السلفة مسموحة لو اليوم في الأيام أو التواريخ، ولو الاتنين فاضيين = أي يوم */
  advanceDates: number[];
  /** فترة حدود السلف والمشتريات (Saqr 2026-12-19): أسبوع (السبت للجمعة) أو شهر */
  drawPeriod: "week" | "month";
  /** حد المسحوبات الكلي (سلف + مشتريات) في الفترة: نسبة من الراتب (0 = مفيش) */
  drawPct: number;
  /** أو مبلغ ثابت بالجنيه (0 = مفيش)؛ الثابت يغلب النسبة */
  drawFixed: number;
  /** طلب الإجازة قبلها بكام يوم */
  leaveNoticeDays: number;
  /** الإجازة من غير موافقة = خصم كام يوم من الرصيد */
  unapprovedLeaveDays: number;
  /** الاستقالة قبل نهاية الشغل بكام يوم */
  resignNoticeDays: number;
}
export const DEFAULT_PAY: PayRules = { payFrom: 5, payTo: 7, reviewHours: 72, advancePct: 25, advanceDays: [4], advanceDates: [], drawPeriod: "month", drawPct: 0, drawFixed: 0, leaveNoticeDays: 2, unapprovedLeaveDays: 2, resignNoticeDays: 14 };
export const payOf = (s: Pick<HrSettings, "pay">): PayRules => ({ ...DEFAULT_PAY, ...(s.pay ?? {}) });

export interface PolicyArticle { id: string; title: string; body: string }
/** تنبيه تعديل: بيظهر للموظف مرة لحد ما يضغط «قريت»، وبيفضل في سجل اللائحة */
export interface PolicyNotice { id: string; at: string; title: string; lines: string[]; by: string }
export interface Policy { title: string; law: string; articles: PolicyArticle[]; notices: PolicyNotice[] }

const o = (id: string, name: string): Opt => ({ id, name, active: true });
const t = (id: string, text: string, who: string, dueDay: number): TaskTpl => ({ id, text, who, dueDay });

export const DEFAULT_SETTINGS: HrSettings = {
  contractTypes: [o("permanent", "دائم"), o("fixed", "محدد المدة"), o("part", "دوام جزئي"), o("daily", "يومية"), o("trainee", "تدريب")],
  docTypes: [
    { ...o("nid", "بطاقة الرقم القومي"), expires: true, required: true },
    { ...o("health", "الشهادة الصحية"), expires: true, required: true },
    { ...o("criminal", "فيش وتشبيه"), expires: true, required: false },
    { ...o("military", "شهادة الموقف من التجنيد"), expires: false, required: false },
    { ...o("contract", "العقد الموقع"), expires: false, required: true },
    { ...o("photo", "صورة شخصية"), expires: false, required: false },
  ],
  leaveTypes: [
    { ...o("annual", "اعتيادية"), days: 21, paid: true, carry: true },
    { ...o("casual", "عارضة"), days: 6, paid: true, carry: false },
    { ...o("sick", "مرضية"), days: 30, paid: true, carry: false },
    { ...o("unpaid", "بدون أجر"), days: 0, paid: false, carry: false },
  ],
  requestTypes: [
    { ...o("leave", "طلب إجازة"), steps: ["direct", "hr"], leaveTypeId: "annual", dates: true },
    { ...o("advance", "طلب سلفة"), steps: ["direct", "hr"], money: true, note: "الصرف من الحسابات بعد الاعتماد." },
    { ...o("swap", "تبديل وردية"), steps: ["direct"], dates: true },
    { ...o("permission", "إذن تأخير أو خروج"), steps: ["direct"], dates: true },
    { ...o("letter", "شهادة راتب أو خطاب"), steps: ["hr"] },
    { ...o("overtime", "اعتماد ساعات إضافية"), steps: ["direct", "hr"], dates: true },
    { ...o("other", "طلب آخر"), steps: ["direct", "hr"] },
  ],
  stages: [o("new", "طلب جديد"), o("screen", "فرز"), o("interview", "مقابلة"), o("trial", "يوم تجربة"), o("offer", "عرض"), o("hired", "تم التعيين"), o("rejected", "مرفوض")],
  sources: [o("walkin", "حضر للمطعم"), o("referral", "ترشيح موظف"), o("facebook", "فيسبوك"), o("wuzzuf", "وظف"), o("other", "أخرى")],
  criteria: [
    { ...o("punctual", "الالتزام بالمواعيد"), weight: 20 },
    { ...o("hygiene", "النظافة وسلامة الغذاء"), weight: 20 },
    { ...o("speed", "السرعة وجودة الشغل"), weight: 20 },
    { ...o("team", "التعاون مع الفريق"), weight: 15 },
    { ...o("guest", "التعامل مع الزبون"), weight: 15 },
    { ...o("recipe", "الالتزام بالوصفات وطريقة التصنيع"), weight: 10 },
  ],
  violations: [
    { ...o("late", "تأخير"), resetMonths: 6, ladder: [{ action: "verbal", days: 0 }, { action: "written", days: 0 }, { action: "deduct", days: 0.5 }, { action: "deduct", days: 1 }, { action: "deduct", days: 3 }] },
    { ...o("absent", "غياب بدون إذن"), resetMonths: 12, ladder: [{ action: "deduct", days: 1 }, { action: "deduct", days: 2 }, { action: "final", days: 3 }, { action: "terminate", days: 0 }] },
    { ...o("hygiene", "مخالفة النظافة وسلامة الغذاء"), resetMonths: 6, ladder: [{ action: "written", days: 0 }, { action: "deduct", days: 1 }, { action: "final", days: 2 }, { action: "terminate", days: 0 }] },
    { ...o("conduct", "سوء سلوك"), resetMonths: 12, ladder: [{ action: "written", days: 0 }, { action: "final", days: 2 }, { action: "terminate", days: 0 }] },
  ],
  onboarding: [{
    ...o("default", "استلام موظف جديد"),
    tasks: [
      t("t1", "توقيع العقد", "hr", 0), t("t2", "استلام المستندات (البطاقة، الشهادة الصحية، الفيش)", "hr", 0), t("t3", "تسليم الزي واليونيفورم", "direct", 0),
      t("t4", "تعريف بالمطعم والفريق", "direct", 1), t("t5", "تسجيل البصمة", "hr", 1), t("t6", "تدريب طريقة التصنيع والوصفات", "direct", 3),
      t("t7", "تدريب سلامة الغذاء", "direct", 5), t("t8", "تقييم نهاية الأسبوع الأول", "direct", 7),
    ],
  }],
  clearance: [t("c1", "رد الزي واليونيفورم", "direct", 0), t("c2", "رد المفاتيح والكروت", "direct", 0), t("c3", "تسوية العهدة والسلف", "hr", 0), t("c4", "إلغاء البصمة والدخول على السيستم", "hr", 0)],
  exitReasons: [o("better", "عرض أفضل"), o("personal", "ظروف شخصية"), o("study", "دراسة أو سفر"), o("performance", "ضعف الأداء"), o("conduct", "مخالفات"), o("contract", "انتهاء العقد"), o("other", "أخرى")],
  exitQuestions: [o("q1", "إيه أكتر حاجة عجبتك في الشغل؟"), o("q2", "إيه أكتر حاجة ضايقتك؟"), o("q3", "رأيك في مديرك المباشر؟"), o("q4", "ممكن ترجع تشتغل معانا؟")],
  courseCategories: [o("mfg", "طريقة التصنيع"), o("safety", "سلامة الغذاء"), o("service", "خدمة الزبائن"), o("cashier", "الكاشير"), o("general", "عام")],
  customFields: {},
  alertDays: 30,
  probationDays: 90,
  noticeDays: 30,
  gratuity: [{ fromYears: 0, months: 0.5 }, { fromYears: 5, months: 1 }],
  monthDays: 30,
  minStaff: {},
  jobSetsRole: true,
  pushDeductions: true,
  passMark: 70,
  lateness: DEFAULT_MONTH_RULES,
};

export const settingsOf = (row: HrDoc | null | undefined): HrSettings => { const d = (row?.data ?? {}) as Partial<HrSettings>; return { ...DEFAULT_SETTINGS, ...d, lateness: { ...DEFAULT_MONTH_RULES, ...(d.lateness ?? {}) } }; };
export const activeOpts = <T extends Opt>(l: T[]) => l.filter((x) => x.active !== false);
export const optName = (l: Opt[], id: string | null | undefined, none = "—") => l.find((x) => x.id === id)?.name ?? none;

/* ───────── records ───────── */

export type EmpStatus = "active" | "probation" | "notice" | "leave" | "unpaid" | "suspended" | "ended";
export const EMP_STATUS: Record<EmpStatus, { label: string; tone: "ok" | "info" | "warn" | "danger" | "neutral" }> = {
  active: { label: "على رأس العمل", tone: "ok" }, probation: { label: "فترة تجربة", tone: "info" }, notice: { label: "فترة إخطار", tone: "warn" },
  leave: { label: "في إجازة", tone: "info" }, unpaid: { label: "إجازة بدون أجر", tone: "warn" },
  suspended: { label: "موقوف", tone: "danger" }, ended: { label: "انتهت خدمته", tone: "neutral" },
};
/** ملف الموظف في الموارد البشرية (one per membership): what the users card does not hold */
export interface FileData {
  departmentId: string | null; jobId: string | null; managerId: string | null; gradeId: string | null;
  /** the employee in الحسابات > الرواتب (fin_docs kind employee) */
  finEmployeeId: string | null;
  employeeNo: string; probationEnd: string | null; empStatus: EmpStatus;
  /** المستخدم اتعتمد كموظف (Mohammed 2026-12-12): مش كل مستخدم موظف (مندوب، مورد…). undefined = اللي ليه ملف قديم موظف */
  employee?: boolean;
  /** نوع التعاقد الحالي (من العقد) */
  contractTypeId?: string | null;
  /** شيفت الوظيفة اللي متسكّن عليه */
  shiftId?: string | null;
  phone: string; email: string; address: string; maritalStatus: string; children: number; education: string;
  bank: string; iban: string; skills: string; custom: Record<string, string>;
  /** Mohammed 2026-12-12: الجنس، ومحافظة الميلاد من الرقم القومي، وصورة البطاقة أو جواز السفر */
  gender?: "male" | "female" | "";
  birthGov?: string;
  idKind?: "national" | "passport";
  idFront?: string | null;
  idBack?: string | null;
  /** الاسم والرقم زي ما اتقروا من البطاقة / الجواز */
  cardName?: string;
  /** الاسم ثنائي بالعربي وبالإنجليزي: اللي بيتبعت لجهاز البصمة (Saqr 2026-12-20) */
  shortAr?: string;
  shortEn?: string;
  passportNo?: string;
  /** الشراء من المطعم على حسابه (Saqr 2026-12-04): modules/cc/staffbuy/model.ts BuyRules */
  buy?: Partial<import("../staffbuy/model").BuyRules>;
}
export const fileOf = (d: HrDoc | null | undefined): FileData => ({
  departmentId: null, jobId: null, managerId: null, gradeId: null, finEmployeeId: null, employeeNo: "", probationEnd: null, empStatus: "active",
  phone: "", email: "", address: "", maritalStatus: "", children: 0, education: "", bank: "", iban: "", skills: "", custom: {},
  ...((d?.data ?? {}) as Partial<FileData>),
});

export interface DepartmentData { parentId: string | null; headId: string | null; description: string; color: string }
export interface JobData { departmentId: string | null; roleId: string | null; gradeId: string | null; description: string; duties: string; requirements: string; courses: string[]; headcount: number }
export interface GradeData { min: Units; max: Units; note: string }
export interface Signature { name: string; at: string; img: string }
export interface ContractData { typeId: string; start: string; end: string | null; probationEnd: string | null; salary: Units; hours: number; terms: string; renewedFrom: string | null; custom: Record<string, string>;
  /** اتبعت للموظف يشوفه ويوقّعه من صفحته */
  sentAt?: string | null;
  /** توقيع الطرف الأول (الإدارة)؛ توقيع الموظف بيتحفظ ack فيه contractId */
  signEmployer?: Signature | null;
  /** آخر مرة النص اتكتب من جديد: توقيع الموظف اللي قبلها مبقاش ساري */
  textAt?: string | null }
export interface VacancyData { jobId: string | null; count: number; description: string; requirements: string; salaryFrom: Units; salaryTo: Units; closes: string | null }
export interface Interview { id: string; date: string; by: string; score: number; note: string }
export interface CandidateData { phone: string; email: string; vacancyId: string | null; stage: string; source: string; rating: number; expected: Units; cv: string | null; notes: string; interviews: Interview[]; custom: Record<string, string>; hiredMemberId?: string | null }
export interface TaskState extends TaskTpl { done: boolean; by: string; at: string | null; note: string }
export interface OnboardingData { templateId: string; start: string; tasks: TaskState[] }
export interface RequestData { typeId: string; from: string | null; to: string | null; amount: Units; text: string; by: string; custom: Record<string, string>; /** إذن تأخير أو خروج / ساعات إضافية: من ساعة لساعة (HH:MM) */ hours?: { from: string; to: string } | null }
export interface DecisionData { requestId: string; step: number; ok: boolean; note: string; by: string; byId: string }
export interface EvaluationData { period: string; scores: Record<string, number>; total: number; strengths: string; improve: string; goals: string; by: string }
export interface Lesson { id: string; title: string; body: string; url: string }
export interface Question { id: string; q: string; options: string[]; answer: number }
export interface CourseData { categoryId: string; description: string; lessons: Lesson[]; quiz: Question[]; passMark: number; jobs: string[]; validMonths: number; minutes: number }
export interface ProgressData { courseId: string; done: string[]; score: number | null; passed: boolean; completedAt: string | null; answers: number[]; tries: number }
export interface WarningData { violationId: string; level: number; action: Penalty["action"]; days: number; amount: Units; incident: string; text: string; by: string; pushedMoveId: string | null; month: string | null }
export interface ExitEval { scores: Record<string, number>; note: string; by: string }
export interface ExitData { type: "resignation" | "termination" | "contract" | "absence" | "other"; evaluation?: ExitEval; reasonId: string; noticeDate: string; lastDay: string; clearance: TaskState[]; answers: Record<string, string>; rehire: boolean; gratuity: Units; leaveDays: number; leavePay: Units; salaryDays: number; salaryPay: Units; other: Units; deductions: Units; total: Units; note: string; by: string; pushedMoveId: string | null; done: boolean }
export interface PayslipData { month: string; payrollId: string; line: Record<string, number | string | null>; net: Units; gross: Units }

export const dataOf = <T>(d: HrDoc) => d.data as unknown as T;

/* ───────── rules ───────── */

export const ACTION_LABEL: Record<Penalty["action"], string> = { verbal: "لفت نظر شفهي", written: "إنذار كتابي", final: "إنذار نهائي", deduct: "خصم من الراتب", suspend: "إيقاف عن العمل", terminate: "إحالة للفصل" };

const dayMs = 86_400_000;
const toTime = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(toTime(d) + n * dayMs).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((toTime(b) - toTime(a)) / dayMs);
export const addMonths = (d: string, n: number) => { const x = new Date(toTime(d)); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
/** inclusive count of days of a leave */
export const spanDays = (from: string | null, to: string | null) => (from ? Math.max(1, daysBetween(from, to || from) + 1) : 0);
/** years of service, with fractions */
export const serviceYears = (hired: string | null | undefined, until: string) => (hired ? Math.max(0, daysBetween(hired, until) / 365.25) : 0);

/** مدة الخدمة بالسنين والشهور والأيام (Saqr 2026-12-15 16:05): «2 سنة، 3 شهور، 23 يوم» */
export function serviceSpan(hired: string, until: string): { y: number; m: number; d: number } {
  const [a, b] = [hired.slice(0, 10), until.slice(0, 10)];
  if (!a || a > b) return { y: 0, m: 0, d: 0 };
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  let months = (y2 - y1) * 12 + (m2 - m1);
  if (d2 < d1) months -= 1;
  const ay = y1 + Math.floor((m1 - 1 + months) / 12), am = ((m1 - 1 + months) % 12) + 1;
  const last = new Date(Date.UTC(ay, am, 0)).getUTCDate();
  const anchor = Date.UTC(ay, am - 1, Math.min(d1, last));
  const d = Math.round((Date.UTC(y2, m2 - 1, d2) - anchor) / 86_400_000);
  const y = Math.floor(months / 12), m = months % 12;
  return { y, m, d };
}
export function serviceText(hired: string | null | undefined, until: string): string {
  if (!hired) return "";
  const { y, m, d } = serviceSpan(hired, until);
  const parts = [y ? `${y} سنة` : "", m ? `${m} ${m === 1 || m > 10 ? "شهر" : "شهور"}` : "", d ? `${d} يوم` : ""].filter(Boolean);
  return parts.length ? parts.join("، ") : "أول يوم";
}

/** the next step of a warning: how many of the same violation in the reset window, and what the ladder says */
export function nextPenalty(v: Violation, past: { date: string | null; violationId: string; status: string }[], on: string): { level: number; penalty: Penalty } {
  const since = addMonths(on, -Math.max(0, v.resetMonths || 0));
  const n = past.filter((p) => p.violationId === v.id && p.status !== "cancelled" && p.date && (v.resetMonths ? p.date >= since : true) && p.date <= on).length;
  const ladder = v.ladder.length ? v.ladder : [{ action: "written", days: 0 } as Penalty];
  return { level: n + 1, penalty: ladder[Math.min(n, ladder.length - 1)] };
}
/** نوع طلب بيعذر يوم التأخير (إذن) */
export const excusesLateness = (t: RequestType | undefined) => !!t && !t.leaveTypeId && (t.excuses ?? t.id === "permission");
/** a day's wage from the monthly salary */
export const dayWage = (monthly: Units, monthDays: number) => (monthDays > 0 ? Math.round(monthly / monthDays) : 0);

/** weighted score in percent; each criterion out of 5 */
export function evalTotal(criteria: Criterion[], scores: Record<string, number>): number {
  const used = criteria.filter((c) => c.active !== false && c.weight > 0);
  const w = used.reduce((s, c) => s + c.weight, 0);
  if (!w) return 0;
  return Math.round((used.reduce((s, c) => s + (Math.min(5, Math.max(0, scores[c.id] ?? 0)) / 5) * c.weight, 0) / w) * 1000) / 10;
}
export const evalBand = (pct: number) => (pct >= 90 ? { label: "ممتاز", tone: "ok" as const } : pct >= 75 ? { label: "جيد جداً", tone: "info" as const } : pct >= 60 ? { label: "جيد", tone: "brass" as const } : pct >= 50 ? { label: "مقبول", tone: "warn" as const } : { label: "ضعيف", tone: "danger" as const });

/** quiz result in percent */
export function quizScore(quiz: Question[], answers: number[]): number {
  if (!quiz.length) return 100;
  return Math.round((quiz.filter((q, i) => answers[i] === q.answer).length / quiz.length) * 100);
}

/** مكافأة نهاية الخدمة: months of salary per year of service, by the band the years reach */
export function gratuityOf(rules: Gratuity[], years: number, monthly: Units): Units {
  const sorted = [...rules].sort((a, b) => a.fromYears - b.fromYears);
  let total = 0;
  for (let i = 0; i < sorted.length; i++) {
    const from = sorted[i].fromYears, to = sorted[i + 1]?.fromYears ?? Infinity;
    const inBand = Math.max(0, Math.min(years, to) - from);
    total += inBand * sorted[i].months * monthly;
  }
  return Math.round(total);
}

/** leave used this year per leave type (approved leave requests) */
export function leaveUsed(requests: HrDoc[], types: RequestType[], memberId: string, year: string, unapproved?: { docs: HrDoc[]; days: number }): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of requests) {
    if (r.kind !== K.request || r.memberId !== memberId || r.status !== "approved") continue;
    const d = dataOf<RequestData>(r);
    const lt = types.find((x) => x.id === d.typeId)?.leaveTypeId;
    if (!lt || !(d.from ?? "").startsWith(year)) continue;
    out.set(lt, (out.get(lt) ?? 0) + spanDays(d.from, d.to));
  }
  // اللائحة: الغياب من غير موافقة = خصم أيام من رصيد الإجازة السنوية (من خصومات الحضور اللي نزلت للشهر)
  if (unapproved && unapproved.days > 0) {
    let n = 0;
    for (const r of unapproved.docs) {
      if (r.kind !== K.attDeduct || r.memberId !== memberId || r.status === "cancelled") continue;
      const d = r.data as { month?: string; absent?: number };
      if ((d.month ?? "").startsWith(year)) n += Number(d.absent) || 0;
    }
    if (n) out.set("annual", (out.get("annual") ?? 0) + n * unapproved.days);
  }
  return out;
}
/** leaveUsed + the bylaws' unapproved-absence penalty on the annual balance */
export const leaveUsedOf = (hrx: { by: (k: string) => HrDoc[]; settings: HrSettings }, memberId: string, year: string) =>
  leaveUsed(hrx.by(K.request), hrx.settings.requestTypes, memberId, year, { docs: hrx.by(K.attDeduct), days: payOf(hrx.settings).unapprovedLeaveDays });

/** who decides each step of a request; the step is open to anyone listed */
export interface Ctx { directOf: (memberId: string) => string | null; headOf: (memberId: string) => string | null; roleOf: (memberId: string) => string | null; isHr: (memberId: string) => boolean }
export function mayDecide(step: Approver | undefined, requester: string, me: { id: string; role: string }, c: Ctx): boolean {
  if (!step) return false;
  if (me.role === "owner") return true;
  if (me.id === requester) return false;
  if (step === "direct") return c.directOf(requester) === me.id || (!c.directOf(requester) && c.isHr(me.id));
  if (step === "dept") return c.headOf(requester) === me.id || (!c.headOf(requester) && c.isHr(me.id));
  if (step === "hr") return c.isHr(me.id);
  if (step.startsWith("role:")) return c.roleOf(me.id) === step.slice(5);
  if (step.startsWith("member:")) return me.id === step.slice(7);
  return false;
}
/** where a request stands: the step waiting and the decisions so far */
export function requestState(type: RequestType | undefined, decisions: HrDoc[]): { step: number; rejected: boolean; done: boolean } {
  const steps = type?.steps ?? [];
  const ds = decisions.map((d) => dataOf<DecisionData>(d)).sort((a, b) => a.step - b.step);
  let step = 0;
  for (const d of ds) {
    if (d.step !== step) continue;
    if (!d.ok) return { step, rejected: true, done: false };
    step++;
  }
  return { step, rejected: false, done: step >= steps.length };
}
export const STEP_LABEL = (s: Approver, roleName: (id: string) => string, memberName: (id: string) => string) =>
  s === "direct" ? "المدير المباشر" : s === "dept" ? "رئيس القسم" : s === "hr" ? "الموارد البشرية" : s.startsWith("role:") ? `دور: ${roleName(s.slice(5))}` : `موظف: ${memberName(s.slice(7))}`;

/** expiring things: contracts and documents ending within `days` (or already ended) */
export interface Expiry { memberId: string; what: string; date: string; left: number }
export function expiries(items: { memberId: string; what: string; date: string | null }[], today: string, days: number): Expiry[] {
  return items.filter((x) => x.date).map((x) => ({ memberId: x.memberId, what: x.what, date: x.date!, left: daysBetween(today, x.date!) })).filter((x) => x.left <= days).sort((a, b) => a.left - b.left);
}

/** معدل الدوران: people who left in the period over the average headcount, percent */
export const turnover = (left: number, startCount: number, endCount: number) => { const avg = (startCount + endCount) / 2; return avg > 0 ? Math.round((left / avg) * 1000) / 10 : 0; };

export const nextCode = (docs: HrDoc[]) => String(Math.max(0, ...docs.map((d) => Number(d.code) || 0)) + 1);
export const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 8);

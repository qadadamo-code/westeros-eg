/**
 * Central-kitchen manufacturing (التصنيع) — the "Cost Control System" document as a system
 * (supabase/migrations/0015_production.sql; src/modules/production). Nothing here names a product: categories, meat
 * cuts, storage methods and the raw materials the methods use are all defined by the restaurant in the constants.
 *
 *  - A manufactured product (MfgProduct) is made in batches (MfgBatch, "تشغيلة") by a chef, with one of the
 *    manufacturing methods of the Cost Control document: by weight, by portion, from one raw material, burger.
 *  - Every batch is signed by the chef who made it and carries a batch number
 *    `<category code>-<DDMMYYYY>#<run of the day>(<chef code>)`, production and expiry dates (the sticker).
 *  - Quantities are in the stock item's base unit (g / ml / pc); money is Units (0.00001 EGP).
 */
import type { Units } from "@/lib/money";

interface Row {
  id: string;
  createdAt: string;
  updatedAt: string;
  restaurantId: string;
}
interface Loc {
  ar: string;
  en: string;
}

/** طريقة التصنيع */
export type MfgMethod =
  /** 1 · تصنيع مباشر يخزن بالوزن (صوصات باردة، خلطات ساخنة) */
  | "weight"
  /** 2 · تصنيع مباشر يخزن بحصة محددة "بورشن" */
  | "portion"
  /** 3 · منتجات من مادة خام واحدة (مثل الدجاج) — the id stays "chicken", the raw material is chosen per batch */
  | "chicken"
  /** 4 · البرجر (لحم / دجاج) */
  | "burger";

/** Chicken products only: how the piece is weighed against its marinade. */
export type MfgChickenMode =
  /** تصنيع مباشر لمنتج بالوزن (فرم، بايتس) */
  | "weight"
  /** متبل قبل العد (ناجيتس، كوردن بلو) */
  | "pre_count"
  /** متبل بعد العد (كرسبي، ستيك) */
  | "post_count";

/** id of a category defined in the constants (MfgSettings.productCategories) */
export type MfgCategory = string;
/** فئة الأصناف المصنعة: defined by the restaurant, with the code that starts the batch number. */
export interface MfgCategoryDef {
  id: string;
  name: Loc;
  code: number;
  /**
   * فيها برجر؟ (Saqr 2026-11-28): non-null = the category holds burger products. Each product says whether it is meat or
   * chicken (MfgMethodSetup.burger); this value is only what a product saved before that inherits.
   */
  burger: "beef" | "chicken" | null;
}
/** طبيعة فئة الخام (Saqr 2026-11-28): fixed kinds the system needs to know a category by */
export type RawCatKind = "meat" | "chicken" | "packaging";
/** a meat cut of a beef burger product: its raw material and the fat it takes per kilo */
export interface MfgCut { id: string; stockItemId: string | null; fatGramsPerKg: number }
/**
 * أسئلة طريقة التصنيع (Saqr 2026-11-28): asked on the product instead of the old system constants. A missing field
 * means the product still follows the old constants (meat types, fat, minced chicken, the one raw material).
 */
export interface MfgMethodSetup {
  /** مادة خام واحدة: the raw material the product is cut from */
  rawItemId?: string | null;
  /** البرجر: meat or chicken */
  burger?: "beef" | "chicken";
  /** برجر لحم: the cuts the chef picks from on the batch, each with its fat grams per kilo */
  cuts?: MfgCut[];
  /** برجر لحم: the fat added (raw or manufactured), costed at its price */
  fatItemId?: string | null;
  /** برجر دجاج: the minced chicken (raw or manufactured) */
  minceItemId?: string | null;
  /** كارت الوصفة للشيف (Saqr 2026-12-12): خطوات بالصور، الشكل النهائي، الأدوات، فيديو */
  card?: RecipeCard | null;
}
export interface RecipeStep { id: string; text: string; photo?: string | null; minutes?: number | null; tempC?: number | null }
export interface RecipeCard { steps: RecipeStep[]; finalPhoto?: string | null; tools?: string; video?: string }
export type MfgStorageTemp = "chilled" | "frozen" | "room";

/** One ingredient of a recipe: `qty` base units of a stock item. */
export interface MfgRecipeLine {
  itemId: string;
  qty: number;
  /** sale items only: "dine" = only on a dine-in order (ورق صواني), "pickup" = only on takeaway/delivery (علبة، شنطة). Missing = both. */
  use?: LineUse;
  /** صنف بيع جوه صنف بيع (Saqr 2026-12-28): itemId is a menu item, counted through its own components */
  sale?: boolean;
}
/** محلي / استلام (Saqr 2026-11-25): the packaging that goes with one kind of order only */
export type LineUse = "dine" | "pickup";

export interface MfgProduct extends Row {
  code: string;
  name: Loc;
  category: MfgCategory;
  /** numeric category code — the first part of the batch number */
  categoryCode: number;
  method: MfgMethod;
  chickenMode: MfgChickenMode | null;
  /** the recipe was saved in الوصفات (it may have no ingredients yet) */
  recipeDefined?: boolean;
  /** ملاحظات التصنيع: written with the recipe, shown when the product is manufactured */
  mfgNotes?: string;
  /** وصفة رئيسية / فرعية / تتبيلة */
  recipeType: "main" | "sub" | "marinade";
  /** stored and costed per kilo or per piece */
  unit: "kg" | "pc";
  /** وزن الحصة (جم) */
  portionGrams: number | null;
  /** طريقة التخزين (كيس صغير، نايلون مكبس، GN 1/1 …) */
  storageMethod: string;
  storageTemp: MfgStorageTemp;
  /** نوع المخزن (STORE_TYPES id); unset = read from storageTemp */
  storeType?: string | null;
  /** صلاحية المنتج بالأيام */
  shelfLifeDays: number;
  /** شرح مبسط للمكونات — يطبع على ستيكر الصلاحية */
  ingredientsText: string;
  /**
   * Recipe. weight / portion methods: quantities for ONE meal (عدد الوجبات multiplies them).
   * single raw material / burger: quantities per 1 kg of the net raw material or meat.
   */
  lines: MfgRecipeLine[];
  /** باكيج التخزين, scaled like `lines`: costed on the batch, never part of the product's weight */
  packaging: MfgRecipeLine[];
  /** the stock item this product is held as (kind "prep") */
  stockItemId: string;
  /* Cost Control 3.2 — optional so older rows stay valid */
  imageUrl?: string | null;
  /** وحدة التصنيع, from the constants */
  mfgUnit?: string;
  /** كمية وحدة التخزين: how much of the product one storage unit holds */
  storageQty?: number | null;
  /** 0068: the answers to its method's questions (MfgMethodSetup) */
  setup?: MfgMethodSetup | null;
  active: boolean;
  sort: number;
}

export type MfgInputRole = "main" | "fat" | "ingredient" | "packaging";
export interface MfgBatchInput {
  itemId: string;
  name: Loc;
  role: MfgInputRole;
  /** base units taken out of stock */
  qty: number;
  /** grams this line adds to the mix (0 for packaging and piece items) */
  weightG: number;
  unitCost: Units;
  cost: Units;
  /** chicken batches: which output this line belongs to */
  outputIndex: number | null;
}

export interface MfgBatchOutput {
  /** the warehouse chosen for this product when the batch was saved (absent on older batches) */
  locationId?: string | null;
  productId: string;
  stockItemId: string;
  name: Loc;
  unit: "kg" | "pc";
  weightKg: number | null;
  count: number | null;
  portionGrams: number | null;
  /** هدر / فرق الميزان بالجرام لهذا المنتج */
  scaleDiffG: number;
  totalCost: Units;
  /** سعر الكيلو أو سعر القطعة */
  unitCost: Units;
  shelfLifeDays: number;
  expiresAt: string;
  storageTemp: MfgStorageTemp;
  storageMethod: string;
  ingredientsText: string;
}

export interface MfgBatch extends Row {
  branchId: string;
  locationId: string;
  /** رقم التشغيلة: 2-21102026#1(5) */
  number: string;
  seq: number;
  method: MfgMethod;
  category: MfgCategory;
  categoryCode: number;
  madeAt: string;
  /** business day "YYYY-MM-DD" (Cairo) */
  day: string;
  /** the chef who made it: membership id + a snapshot of the name and code */
  chefId: string;
  chefName: string;
  chefCode: number;
  /** عدد الوجبات (weight / portion) */
  meals: number | null;
  /** main raw material: the one the batch was cut from, or the meat cut */
  mainItemId: string | null;
  /** وزن المادة الخام / اللحم قبل التشغيل */
  mainWeightKg: number | null;
  /** الوزن الصافي: sauce after cooking, meat after trimming */
  netWeightKg: number | null;
  /** الوزن الإجمالي للمكونات قبل التجهيز */
  grossWeightKg: number | null;
  fatWeightKg: number | null;
  suggestedFatKg: number | null;
  meatTypeId: string | null;
  /** portion method */
  expectedCount: number | null;
  /** الهدر: grams (weight) or pieces (portion) */
  waste: number | null;
  debrisKg: number | null;
  /** نسبة الدوبريه، basis points */
  debrisBp: number | null;
  scaleDiffG: number | null;
  inputs: MfgBatchInput[];
  outputs: MfgBatchOutput[];
  totalCost: Units;
  status: "done" | "void";
  voidedBy: string | null;
  voidedAt: string | null;
  voidReason: string;
  note: string;
  labelsPrinted: number;
  /** stock moves of this batch share this group id */
  moveGroupId: string;
}

export interface MfgMeatType {
  id: string;
  name: Loc;
  /** the raw stock item this cut is bought as */
  stockItemId: string | null;
  /** وزن الدهن المقترح: grams of fat per kilo of trimmed meat */
  fatGramsPerKg: number;
}

/** ثوابت التصنيع — one row per restaurant. */
export interface MfgSettings extends Row {
  /** membership id → chef code printed in the batch number */
  chefCodes: Record<string, number>;
  meatTypes: MfgMeatType[];
  storageMethods: string[];
  /** فئات الأصناف المصنعة; absent on rows saved before categories became constants */
  productCategories?: MfgCategoryDef[];
  /** the raw material the single-raw-material method offers first (the chef can pick another per batch) */
  chickenItemId: string | null;
  /** the fat raw material used in meat burgers, costed at its purchase price */
  rawFatItemId: string | null;
  /** no longer used (kept for rows saved earlier) */
  burgerFatItemId?: string | null;
  /** minced chicken used in chicken burgers */
  mincedChickenItemId: string | null;
  /** where finished products are stored */
  productLocationId: string | null;
  /** the remaining constants of the Cost Control document (section 4) */
  lists?: MfgLists | null;
}

export interface MfgUnitDef { name: string; base: "g" | "ml" | "pc"; factor: number }
export interface StoreTypeDef {
  id: string;
  name: string;
  temp: number | null;
}
/** لينك الطلب أونلاين (Saqr 2026-12-11): /app/r/<slug> */
export interface OnlineSetup {
  on: boolean;
  delivery: boolean;
  takeaway: boolean;
  /** the branch that gets the orders (an area's own branch wins for delivery); null = the main branch */
  branchId: string | null;
  deliveryChannelId: string | null;
  takeawayChannelId: string | null;
  /** أقل طلب، بالجنيه */
  minOrder: number;
  welcome: string;
  /** categories shown; empty = all */
  catIds: string[];
  /** الفئات المخفية على الموقع (Saqr 2026-12-29): زر العين بيخفي الفئة فعلاً؛ لو موجودة بتحل محل catIds */
  hiddenCatIds?: string[];
  /** ترتيب الفئات على الموقع (Saqr 12-27); missing ids follow in the menu order */
  catOrder?: string[];
  payCard: boolean;
  /** لوجو العلامة التجارية (منسوخ من ملف الشركة) عشان الموقع اللي من غير دخول يقدر يعرضه */
  logo?: string | null;
  /** بيانات النشاط منسوخة من ملف الشركة (Saqr 2026-12-25) عشان الموقع اللي من غير دخول يعرضها */
  brand?: OnlineBrand;
  /** وقت تجهيز الطلب بالدقايق لكل فرع (branchId → دقايق) منسوخ من «وقت المطبخ» بتاع الفرع (Saqr 2026-12-25) */
  prep?: Record<string, number>;
  /** خانات الكسور في المبالغ، منسوخة من ثوابت النظام > الحسابات (Saqr 2026-12-26) */
  places?: number;
  /** شكل المنيو على الموقع (Saqr 2026-12-26): قائمة / شبكة / صور كبيرة */
  design?: "list" | "grid" | "big";
  /** إعدادات طريقة عرض المنيو على الموقع (Saqr 2026-12-26) */
  look?: MenuLook;
  /** مكان كل فرع (branchId → إحداثيات) من «موقع الفرع»، عشان وقت التوصيل بالمسافة (Saqr 2026-12-26) */
  spots?: Record<string, { lat: number; lng: number }>;
  /** نقاط تقييم طلب الأونلاين للزبون العضو (مرة لكل طلب)؛ الافتراضي 10، 0 = من غير نقاط */
  ratePoints?: number;
  /** أسئلة تقييم الزبون وأوزانها (Saqr 2026-12-27) من التسويق ← تقييمات الزبائن */
  ratings?: Partial<import("@/modules/cc/ratings/model").RateSetup>;
  /** صورة الغلاف فوق الموقع؛ فاضي = صورة أول صنف */
  cover?: string | null;
  /** شركة الرسائل (Saqr 2026-12-19): تسجيل الدخول برقم الموبايل وكود التحقق بيظهر بس لما تتفعّل */
  sms?: OnlineSms;
  /** دخول الزبون بحساب جوجل/فيسبوك (Saqr 2026-12-26): الزرار بيظهر بس بعد ما الشركة تفعّل الدخول ده في سوبابيس */
  login?: { google?: boolean; facebook?: boolean };
  /** خصم أول طلب أونلاين للزبون الجديد */
  firstOrder: { on: boolean; kind: "pct" | "amount"; value: number };
  /** طرق الدفع على اللينك (Saqr 2026-12-17): كاش/كارت عند الاستلام، تحويل محفظة أو إنستاباي (للرقم ده) */
  pay?: OnlinePay;
  /** طرق دفع خاصة بفرع (branchId → اللي شغال فيه)؛ مش موجود = العامة */
  payBy?: Record<string, OnlinePay>;
  /** طرق الدفع والتحقق (Saqr 12-27): لكل طريقة تفعيل، تظهر في أنهي نوع طلب، ولأنهي فروع (فاضي = كلهم). لما تكون موجودة بتكسب على pay/payBy/dine.pay؛ بيانات التحويل في pay */
  payM?: Record<SitePayMethod, PayRule>;
  /** الزبون يقدر يطلب لمعاد بعدين في مواعيد الفرع */
  later?: boolean;
  /** «اختيارات على ذوقك» أول المنيو (Saqr 2026-12-28): الأصناف اللي المطعم اختارها بالترتيب؛ فاضي = الأكثر طلباً آخر 30 يوم */
  picks?: string[];
  /** أصناف «ضيف معاها» في السلة؛ فاضي = النظام بيختار */
  upsellIds?: string[];
  /** الطلب من جوا المطعم (Saqr 2026-12-18): QR على كل ترابيزة، الطلب بيوصل لزرار «المحلي» في الكاشير */
  dine?: OnlineDine;
  /** بوابة الدفع أونلاين (Saqr 2026-12-18): جاهزة للربط وقت التعاقد؛ المفاتيح السرية على السيرفر بس، مش هنا */
  gateway?: OnlineGateway;
  /** إعلانات الموقع (Saqr 2026-12-26) من التسويق ← إعلانات الموقع: بوب أب، بانر ثابت فوق المنيو، بانر في السلة */
  ads?: ShopAd[];
  /** إعلانات الشاشات (Saqr 2026-12-29): شاشات سمارت في المطعم بتفتح لينك وبتعرض شرايح لوحدها */
  screens?: AdScreen[];
  /** «ركّب صنفك بنفسك» (Saqr 2026-12-26): الأصناف اللي الزبون بيبنيها طبقة طبقة، وشكل كل إضافة كطبقة */
  byo?: OnlineByo;
}
/** نوع الطبقة: بيحدد الرسمة الجاهزة وسُمكها لو مفيش صورة؛ none = مش طبقة (زي البطاطس والمشروب) */
export type ByoKind = "bun" | "patty" | "chicken" | "cheese" | "lettuce" | "tomato" | "onion" | "pickle" | "bacon" | "egg" | "sauce" | "mushroom" | "avocado" | "other" | "none";
export interface OnlineByo {
  /** الأصناف اللي بتتركّب (ids) */
  items: string[];
  /** شكل كل إضافة (modifier id): صورتها من الجنب PNG بخلفية فاضية، ونوعها؛ مش موجود = النظام بيخمّن من الاسم */
  layers?: Record<string, { img?: string | null; kind?: ByoKind }>;
  /** أقصى عدد طبقات (من غير الخبز)؛ الافتراضي 12 */
  max?: number;
}
/** شريحة على شاشة العرض: صورة/فيديو، صنف من المنيو بسعره، أو نص */
export interface ScreenSlide {
  id: string;
  type: "media" | "item" | "text";
  on: boolean;
  /** صورة أو فيديو (رابط) */
  media?: string;
  /** صنف من المنيو (type item) */
  itemId?: string;
  title?: string;
  body?: string;
  /** يظهر السعر على شريحة الصنف */
  price?: boolean;
  /** لون الخلفية */
  color?: string;
  /** مدة الشريحة بالثواني؛ فاضي = مدة الشاشة. الفيديو بيكمل لآخره لو المدة 0 */
  secs?: number;
  from?: string;
  to?: string;
  days?: number[];
  start?: string;
  end?: string;
}
export interface AdScreen {
  id: string;
  name: string;
  on: boolean;
  branchId: string | null;
  /** عرضي ولا طولي */
  orient: "h" | "v";
  /** الشاشة مركّبة طولي بس التلفزيون مش بيلف الصورة: النظام يلفها 90° */
  rotate?: boolean;
  /** المدة الافتراضية لكل شريحة (ثواني) */
  secs: number;
  /** شكل الانتقال بين الشرايح */
  fx?: "fade" | "slide" | "zoom";
  /** لوجو المطعم في الركن */
  logo?: boolean;
  /** الساعة في الركن */
  clock?: boolean;
  /** شريط نص متحرك تحت */
  ticker?: string;
  /** أوقات تشغيل الشاشة؛ برا الوقت بتبقى سودا */
  start?: string;
  end?: string;
  slides: ScreenSlide[];
}
export type ShopAdKind = "popup" | "banner" | "cart";
export interface ShopAd {
  id: string;
  kind: ShopAdKind;
  on: boolean;
  /** اسم داخلي للإعلان في القائمة */
  name: string;
  title: string;
  body?: string;
  /** صورة أو فيديو (رابط) */
  media?: string;
  /** زرار الإعلان */
  cta?: string;
  /** الزرار بيودّي على: صنف، فئة، أو رابط */
  link?: { type: "none" | "item" | "category" | "url"; id?: string; url?: string };
  /** لون خلفية لو مفيش صورة */
  color?: string;
  /** الفروع اللي يظهر فيها؛ فاضي = كل الفروع */
  branchIds?: string[];
  /** توصيل/استلام؛ فاضي = الاتنين */
  modes?: ("delivery" | "takeaway")[];
  /** من/لحد تاريخ (YYYY-MM-DD)؛ فاضي = من غير حد */
  from?: string;
  to?: string;
  /** أيام الأسبوع (0 = الحد)؛ فاضي = كل يوم */
  days?: number[];
  /** ساعات اليوم HH:MM؛ فاضي = طول اليوم */
  start?: string;
  end?: string;
  /** مين يشوفه: الكل، الزبون الجديد، أعضاء النقاط */
  audience?: "all" | "new" | "members";
  /** البوب أب: كل زيارة، مرة في اليوم، مرة واحدة بس */
  every?: "visit" | "day" | "once";
  /** البوب أب: بعد كام ثانية من فتح الموقع */
  delay?: number;
  /** البانر في السلة: يظهر لما السلة أقل من المبلغ ده (بالجنيه)، زي «فاضلك X وتاخد توصيل مجاني» */
  under?: number;
  sort: number;
}
export interface OnlineBrand {
  about?: string; slogan?: string; color?: string; phone?: string; whatsapp?: string; email?: string; address?: string;
  website?: string; facebook?: string; instagram?: string; tiktok?: string;
}
export interface OnlineSms {
  /** دخول الزبون بكود تحقق على الموبايل يظهر في الموقع؛ بيتفتح بس بعد ما الربط يتأكد */
  on: boolean;
  provider: "victorylink" | "cequens" | "smsmisr" | "twilio" | "whatsapp";
  /** اسم المرسل اللي بيظهر للزبون (Sender ID) */
  sender: string;
  /** اتربطت المفاتيح على السيرفر واتجربت */
  linked: boolean;
  /** طول الكود وصلاحيته بالدقايق */
  digits: 4 | 6;
  ttl: number;
}
export interface OnlineGateway {
  /** يظهر للزباين؛ بيتفتح بس بعد ما الربط يتأكد */
  on: boolean;
  provider: "paymob" | "kashier" | "fawry" | "geidea";
  methods: ("card" | "wallet" | "applepay" | "kiosk")[];
  /** تجربة أو حقيقي */
  mode: "test" | "live";
  /** رقم التاجر / المعرّف العام (مش سري) */
  merchantId: string;
  /** اتربطت المفاتيح على السيرفر واتجربت */
  linked: boolean;
  /** يظهر في الطلب المحلي كمان */
  dine: boolean;
}
export interface OnlineDine {
  on: boolean;
  /** الفرع اللي الـQR بتاعه (كل فرع ليه ترابيزاته) */
  branchId: string | null;
  /** أسماء الترابيزات اللي بيتطبعلها QR */
  tables: string[];
  /** قناة البيع اللي الطلب بيتفتح عليها؛ null = قناة الصالة */
  channelId: string | null;
  /** طرق الدفع للطلب المحلي: كاش/كارت عند الكاشير، تحويل بصورة الإشعار */
  pay: OnlinePay;
  /** نسخة من نظام الصالة للفرع (اعدادات التشغيل > الصالة) علشان صفحة الزبون تشوفها (Saqr 2026-12-18):
   *  ذاتية/شبه ذاتية = كود واحد لكل الترابيزات والكاشير بيقبل، كاملة = كود لكل ترابيزة والجرسون بيأكد من جهازه */
  system?: HallSystem;
  /** شاشة استدعاء الزبون (QR الاستلام) شغالة في الصالة */
  pickup?: boolean;
  /** الطلب المحلي (Saqr 12-27): زرار آخر خطوة عند الزبون. cashier = «ابعت الطلب للكاشير»، waiter = «نادي الجرسون» والجرسون يبعته، show = الزبون يجهز طلبه ويعرضه على الكاشير من غير ما يتبعت */
  flow?: "cashier" | "waiter" | "show";
  /** شكل كارت الـQR المطبوع والكلام اللي عليه (Saqr 2026-12-18) */
  card?: { design: 1 | 2 | 3; texts?: { head?: string; sub?: string; steps?: string[]; foot?: string }; lang?: "ar" | "en" | "both"; styles?: Partial<Record<1 | 2 | 3, CardStyle>> };
}
/** تعديل كامل لشكل كارت الـQR (Saqr 2026-12-29). كل المقاسات بالمللي؛ فاضي = شكل التصميم الأصلي */
export type CardFont = "cairo" | "tajawal" | "almarai" | "kufi" | "plex" | "changa" | "messiri" | "lalezar";
export type CardTextKey = "name" | "head" | "sub" | "steps" | "foot";
export interface CardTextStyle { size?: number; color?: string; font?: CardFont; bold?: boolean; hide?: boolean }
export interface CardStyle {
  w?: number; h?: number; radius?: number; pad?: number;
  bg?: string; bg2?: string; accent?: string;
  border?: number; borderColor?: string;
  qr?: number; qrColor?: string; logo?: number; hideLogo?: boolean;
  font?: CardFont;
  t?: Partial<Record<CardTextKey, CardTextStyle>>;
}
/** wallet = تحويل: رقم المحفظة، لينك إنستاباي، رقم/لينك فودافون كاش (Saqr 2026-12-18): الزبون لازم يرفق صورة الوصل قبل التأكيد */
export type SitePayMethod = "cash" | "wallet" | "insta" | "gateway";
export type PayMode = "delivery" | "takeaway" | "dine";
export interface PayRule { on: boolean; modes: PayMode[]; branches: string[] }
export interface OnlinePay { cash: boolean; card: boolean; wallet: boolean; walletNo?: string; instaLink?: string; vfNo?: string; vfLink?: string; /** رقم واتساب يستقبل إشعار التحويل (Saqr 2026-12-26) */ waNo?: string }

export interface MfgLists {
  /** مين بيصنّع (Saqr 2026-12-22): on = بس المستخدمين اللي هنا يقدروا يصنّعوا؛ لكل واحد المنتجات المسموحة (فاضي = كل المنتجات) */
  makers?: { on: boolean; by: Record<string, string[]> };
  /** المخازن (Saqr 2026-12-12): رف كل صنف في كل مخزن (locationId → itemId → "رف 1")، علشان الجرد يمشي بالترتيب */
  shelves?: Record<string, Record<string, string>>;
  /** الجرد السريع اليومي: الأصناف الغالية اللي بتتعد كل يوم (لحم، جبنة، صوصات) */
  quickCount?: string[];
  /** طلب التوريد التلقائي لكل فرع: من الساعة دي النظام بيجهز مسودة من حدود المخزون، ومدير الفرع يراجع ويبعت */
  autoSupply?: Record<string, { on: boolean; time: string }>;
  /** استلام التوريد (Saqr 2026-12-28): the branch scans the stickers (required, the default) or may type the quantities (optional) */
  supplyScan?: "required" | "optional";
  /** التوريد والنقل (Saqr 2026-12-28): رقابة سواق التوريد */
  supplyTransport?: Partial<import("./inventoryTypes").TransportCfg>;
  /** سجل حرارة الثلاجات والفريزرات: الحدود لكل مخزن (درجة مئوية) ومعاد القرايتين في اليوم */
  tempRanges?: Record<string, { min: number; max: number }>;
  tempTimes?: [string, string];
  /** كل موظف يدخل من جهازه المعتمد بس (Mohammed 2026-12-12, الموارد البشرية > أجهزة الموظفين); أجهزة المطعم المسجلة مفتوحة للكل */
  staffDeviceLock?: boolean;
  /** الكاشير والكول سنتر بيفتحوا على الأجهزة المسجلة بس (Saqr 2026-12-04, اعدادات التشغيل > الكاشير) */
  posDevicesOnly?: boolean;
  /** شاشة المطبخ تفتح على أجهزة المطبخ المسجلة بس (Saqr 2026-12-04) */
  kitchenDevicesOnly?: boolean;
  /** الكول سنتر يفتح على أجهزته المسجلة بس (Saqr 2026-12-04); undefined = same as posDevicesOnly */
  ccDevicesOnly?: boolean;
  /** الكول سنتر شغال (Saqr 2026-12-04); undefined = on */
  callCenterOn?: boolean;
  /** أنواع مخازن مضافة (Saqr 2026-11-28), after the four fixed ones; each with its temperature */
  storeTypes?: StoreTypeDef[];
  /** المنيو: الخيارات الجانبية (زي Side Options في Bonbell), the names a group's options are picked from; price in pounds */
  /** عدد الوجبات في تصنيع صنف: the ready buttons (Saqr 2026-11-25), default 0.5 · 1 · 2 · 4 · 8 */
  mealOptions?: number[];
  /** اللاسلكي (Saqr 2026-11-25): who may use it, with whom, and the group chats */
  radio?: RadioSetup;
  /** الطابعات وشكل الفاتورة وطلبية المطبخ (Saqr 2026-11-25, التشغيل > اعدادات التشغيل) */
  printing?: PrintSetup;
  /** اعدادات التشغيل لكل فرع (Saqr 2026-11-25); a branch without its own uses `printing` */
  printingByBranch?: Record<string, PrintSetup>;
  /** مجموعات خيارات مخفية عن كل الأصناف المربوطة بيها (Saqr 2026-12-04 21:01) */
  offGroups?: string[];
  /** اعدادات تكلفة المنيو (Saqr 2026-12-06): نسبة التكلفة من السعر اللي فوقها بتتلون بالأحمر (افتراضي 40) */
  menuCostWarnPct?: number;
  /** ستيكرات الأعمال اليومية في المطبخ (Saqr 2026-12-10): الأصناف ومدة صلاحيتها بالساعات، وتصميم الستيكر */
  dailyLabels?: { id: string; name: string; hours: number; afterOpen?: boolean; active?: boolean }[];
  dailyLabelDesign?: 1 | 2;
  /** إضافات الولاء (Saqr 2026-12-17) اللي مالهاش عمود في loyalty_programs: قنوات النقاط، طريقة التصنيف، المضاعفات، التحدي، نقاط الاستطلاع */
  loyaltyX?: import("@/lib/promo/loyalty").LoyaltyExtras;
  /** لينك الطلب أونلاين (التسويق 2026-12-11) */
  online?: OnlineSetup;
  /** خيارات مخفية عن صنف واحد (Saqr 2026-12-04 23:05): itemId → ids of options of its linked groups it doesn't offer */
  itemOffMods?: Record<string, string[]>;
  /** أصناف اتحذفت بعد ما اتباع منها (Saqr 2026-12-05): الصف بيفضل علشان الفواتير القديمة، ومخفي من كل الشاشات */
  deletedItems?: string[];
  sideOptions?: { id: string; name: string; nameAr?: string; price: number; /** سعر 2 و3 (Saqr 2026-12-04): حسب مستوى سعر قناة البيع، فاضي = سعر 1 */ price2?: number; price3?: number; available?: boolean; menuItemId?: string | null; /** صورة الخيار الإضافي اللي مش صنف رئيسي (Saqr 2026-12-02) */ image?: string | null; /** مكونات الخيار (Saqr 2026-12-03): أصناف المنيو اللي جوه الخيار وكمية كل صنف، لتكلفته وخصم مخزونه */ parts?: { itemId: string; qty: number }[] | null; /** وين يظهر الخيار (Saqr 2026-12-28): false = مخفي عن المطبخ أو الكاشير أو الزبون، ولسه بيخصم مخزونه وبيتحسب في تكلفته */ show?: { kitchen?: boolean; cashier?: boolean; customer?: boolean } }[];
  /** الإضافات لكل فرع (Saqr 2026-11-28): another branch's own side options (same ids, its own names, prices and on/off); the main branch keeps `sideOptions`. A branch with none yet starts from the main branch's list */
  sideOptionsByBranch?: Record<string, NonNullable<MfgLists["sideOptions"]>>;
  /** شجرة الفروع (Saqr 2026-12-12): مستويات فوق الفروع (جمهورية مصر ← القاهرة), each under another or at the top */
  branchGroups?: { id: string; name: string; parentId: string | null }[];
  /** branch id → the group it sits under */
  branchParent?: Record<string, string>;
  /** ملف الشركة (Saqr 2026-12-14): البيانات والمستندات والهوية البصرية، مصدر واحد للطباعة والعقود */
  company?: CompanyProfile;
  /** شجرة المخازن (Saqr 2026-12-12 19:12): مستويات فوق المخازن جوه كل فرع، أسماء بس ومن غير حركات (غرفة التبريد ← ثلاجة 1) */
  storeGroups?: { id: string; name: string; parentId: string | null; branchId: string }[];
  /** warehouse id → "g:<group id>" it sits under (older rows: a warehouse id of the same branch) */
  storeParent?: Record<string, string>;
  /** وصف كل مخزن (Saqr 2026-12-23): warehouse id → text, بيظهر تحت اسمه في الشجرة والكرت */
  storeNotes?: Record<string, string>;
  /** خصم البيع (Saqr 2026-12-30): من المخزن التلقائي للخامة، أو من أي مخزن في الفرع فيه رصيد؛ store = مخزن البيع لكل فرع (لما الخامة ما لهاش مخزن تلقائي في الفرع) */
  saleDeduct?: { from?: "home" | "stock"; store?: Record<string, string> };
  /** دخول المشتريات للمخزن (Saqr 2027-01-01): بفاتورة الشراء (التلقائي)، بتوثيق مسؤول المخازن، أو بالاثنين مع بعض */
  buyStock?: "invoice" | "receipt" | "both";
  /** وحدة التخزين لمواد الخام */
  storageUnits: string[];
  /** وحدة التصنيع لمواد الخام */
  mfgUnits: MfgUnitDef[];
  /** فئات مواد الخام */
  rawCategories: string[];
  /** طبيعة كل فئة خام (Saqr 2026-11-28): category name → kind. A category not listed is a plain one. */
  rawCategoryKinds?: Record<string, RawCatKind>;
  /** فئة الخام that holds the meats: تعريف اللحوم offers only its raw materials. Unset = the category named لحوم. */
  meatCategory?: string;
  /** فئة الخام that holds storage packaging: باكيج التخزين offers only its raw materials. Unset = the category named تغليف. */
  packagingCategory?: string;
  /** فئة الأصناف المصنعة whose products دجاج الفرم may pick (id of a product category). Unset = the category named دجاج. */
  chickenProductCategory?: string;
  /** أنواع المخازن */
  /** the removed "تعريف أنواع المخازن" list: kept only as saved, no screen reads it */
  warehouseTypes?: { id: string; name: string; holds: "raw" | "products" | "branch" }[];
  /** أنواع البرجر */
  burgerTypes: { id: "beef" | "chicken"; name: string }[];
  /** اسماء الوصفات */
  recipeNames: { main: string; sub: string; marinade: string };
  /** sticker sizes added by the restaurant (mm), offered next to the built-in ones */
  labelSizes?: MfgLabelSize[];
  /** مدى أكواد كل فئة: raw by category name, sale and product by category id. Ranges of one kind never overlap. */
  codeRanges?: { raw?: Record<string, CodeRange>; sale?: Record<string, CodeRange>; product?: Record<string, CodeRange> };
  /** أنواع المستخدمين (طبيعة المستخدم): the name the restaurant uses and the permissions it gives */
  userTypes?: MfgUserType[];
  /** membership id → user type id */
  userTypeOf?: Record<string, string>;
  /** صلاحيات مستخدم بعينه فوق صلاحيات دوره (Mohammed 2026-12-12): ids زي permGroups/acc:…; add = زيادة، remove = متشالة. بتاخد الأولوية على الدور */
  memberPerms?: Record<string, { add: string[]; remove: string[] }>;
}
/**
 * طبيعة المستخدم. Its users take their codes from one range: `from` … `from + count − 1`. Ranges of two types never overlap.
 * (`code` is the first shape of this, kept so rows saved with it still read.)
 */
/** Codes `from` … `from + count − 1` */
export interface CodeRange { from: number; count: number }
/** مقاس ستيكر مضاف من شاشة الطباعة، بالمليمتر */
export interface MfgLabelSize { w: number; h: number }
export interface MfgUserType { id: string; name: string; from?: number; count?: number; code?: number; role: "admin" | "manager" | "chef" | "kitchen" | "cashier"; /** the screens its users may open (module ids); missing = what the role allows */ screens?: string[]; /** may see prices and costs (الأمور المالية); unset = only the level that manages users */ seePrices?: boolean; /** may take changes back from السجل والاسترجاع; unset = only the level that manages users */ restore?: boolean; /** what its users may do in الحسابات (finance/perms.ts); unset = what the level allows */ finance?: string[]; /** the other permissions ticked on the role (cc/perms.ts: supply.branch, supply.handle, purchase.handle); unset = what the level allows */ perms?: string[]; /** the detailed permissions, "area:act" (cc/access.ts); unset = every action on the tabs of its screens */ access?: string[]; /** 2 = `access` saved after the ملخص tabs were added (2026-11-22) */ accessVer?: number; /** طلب موافقة المدير من موبايله لمستخدمين الدور ده (Saqr 2026-12-04): يرن كام ثانية، ولو محدش رد يتبعت للمالك أو يتلغي */ approval?: { ringSec?: number; onTimeout?: "owner" | "cancel" }; /** دور مناديب التوصيل (Saqr 2026-12-25): مستخدمينه بس بيظهروا في «حساب الدخول» بكرت المندوب */ driver?: boolean }

/* ───────── قوائم فتح وقفل الوردية (0016_checklists.sql; src/modules/checklists) ───────── */

export type ChecklistKind = "opening" | "closing" | "other";
export type ChecklistArea = "kitchen" | "cashier" | "floor" | "all";

export interface ChecklistTask {
  id: string;
  text: Loc;
}

/** A list of tasks done every day by one department (kitchen opening, cashier closing …). */
export interface ChecklistTemplate extends Row {
  name: Loc;
  kind: ChecklistKind;
  area: ChecklistArea;
  /** roles that do this list; empty = everyone */
  roles: string[];
  items: ChecklistTask[];
  active: boolean;
  sort: number;
}

export interface ChecklistRunItem {
  taskId: string;
  text: Loc;
  /** membership id of who ticked it, with a snapshot of the name */
  doneBy: string | null;
  doneByName: string;
  doneAt: string | null;
  note: string;
}

/** One list on one business day in one branch: who ticked what and when. */
export interface ChecklistRun extends Row {
  branchId: string;
  templateId: string;
  templateName: Loc;
  kind: ChecklistKind;
  area: ChecklistArea;
  /** business day "YYYY-MM-DD" (Cairo) */
  day: string;
  items: ChecklistRunItem[];
  startedBy: string | null;
  startedByName: string;
  startedAt: string;
  completedAt: string | null;
}

/** اللاسلكي: per employee (membership id) allowed or not and the people they may talk to; named groups. */
export interface RadioSetup {
  access: Record<string, { on: boolean; peers: "all" | string[]; /** مباشر: hears messages at once and talks from the floating mic, like a walkie-talkie */ live?: boolean }>;
  groups: { id: string; name: string; memberIds: string[]; /** مين يقدر يتكلم فيها (الباقي بيسمع بس); none = everyone */ sendIds?: string[] }[];
}

/** a printer of the system: a name and its paper; it prints from the device set as that printer (see cc/print) */
export interface PrinterDef { id: string; name: string; paper: "58" | "80"; /** عنوان الطابعة على الشبكة */ ip?: string; /** فواتير الكاشير، طلبيات المطبخ (ESC/POS) أو ستيكرات (TSPL); none = فواتير (older printers did both) */ kind?: "receipt" | "kitchen" | "label"; /** طابعة احتياطية (Saqr 2026-12-09): الشغل يتحول عليها لو دي ما طبعتش بعد backupAfterSec ثانية */ backupId?: string | null; backupAfterSec?: number; /** القص بعد كل ورقة (Saqr 2026-12-14): full = الورقة تنفصل (الافتراضي)، partial = تفضل ماسكة */ cut?: "full" | "partial" }
export interface KitchenTicketDesign {
  fontSize: number;
  header: string;
  channel: boolean;
  table: boolean;
  customer: boolean;
  modifiers: boolean;
  notes: boolean;
  time: boolean;
  cashier: boolean;
  /** كود الطلب في تطبيق التوصيل (Saqr 2026-11-25) */
  appCode?: boolean;
  /** ترتيب البيانات ومكانها: keys in print order; keys in `bottom` print under the items */
  layout?: { order: string[]; bottom: string[] };
  /** الهامش فوق الطلبية بالمليمتر (Saqr 2026-11-26) */
  topMarginMm?: number;
}
export interface PrintSetup {
  printers: PrinterDef[];
  receiptPrinterId: string | null;
  /** طابعة المطبخ مفعلة: tickets print; off = the kitchen works on the internal kitchen screen only */
  kitchenPrint: boolean;
  /** where a category with no printer of its own prints */
  kitchenDefaultPrinterId: string | null;
  /** menu category id → printer ids (more than one allowed) */
  categoryPrinters: Record<string, string[]>;
  kitchen: KitchenTicketDesign;
  /** محطة الطباعة: a Windows PC with the station program prints every job by IP */
  stationOn?: boolean;
  /** طابعة ستيكرات الصلاحية (التصنيع) */
  stickerPrinterId?: string | null;
  /** ترتيب الأصناف في طلبية وشاشة المطبخ (Saqr 2026-11-26): as entered, or by the menu category order */
  kitchenSort?: "entry" | "category" | "custom";
  /** ترتيب خاص (Saqr 2026-11-28): menu category ids in the order the kitchen shows them; a category not listed goes after, by the menu order */
  kitchenCatOrder?: string[];
  /** ترتيب فئات الكاشير (Saqr 2026-11-28): menu category ids in the order the cashier shows them; empty = the menu order */
  posCatOrder?: string[];
  /** البيع في الكاشير لمنتجات غير متوفرة في الفرع (Saqr 2026-12-30: إعداد تشغيل بدل صلاحية الدور «pos.sellOut»): مقفول = الصنف اللي عليه علامة تعجب بيترفض */
  sellOut?: boolean;
  /** قفل عهدة المندوبين عند تسليم الوردية (Saqr 2026-11-29): close_all = لازم كل الفواتير المفتوحة تتقفل الأول؛ carry = تترحل مفتوحة بإجماليها */
  deliveryClose?: "close_all" | "carry";
  /** إقفال اليوم (Saqr 2026-12-05): الساعة (0-23، توقيت القاهرة) اللي اليوم بيتقفل فيها تلقائي لو محدش قفله؛ null = من غير إقفال تلقائي */
  dayAutoHour?: number | null;
  /** ممنوع إقفال اليوم لو فيه فواتير مفتوحة؛ من غيره الفواتير المفتوحة بتترحل لليوم اللي بعده */
  dayBlockOpen?: boolean;
  /** جهاز محطة الطباعة في الفرع (Saqr 2026-12-09): الجهاز ده بس بيطلب تنزيل المحطة */
  stationHostId?: string | null;
  /** تنبيه وقوف المحطة (Saqr 2026-12-09): بعد كام دقيقة، ولمين (موبايلات المستخدمين دول) */
  stationAlert?: { on: boolean; minutes: number; to: string[] } | null;
  /** أسباب حركات الدرج (Saqr 2026-12-03): الإيداع والصرف وفتح الصندوق بدون بيع */
  drawerReasons?: { in: string[]; out: string[]; no_sale: string[] };
  /** شاشة المندوب والمشرف (Saqr 2026-12-02): اعدادات التشغيل > التوصيل */
  driverRules?: Partial<DriverRules>;
  /** نظام الصالة (Saqr 2026-11-29): اعدادات التشغيل > الصالة */
  hall?: Partial<HallSetup>;
  /** الكشك (Saqr 2026-12-03): اعدادات التشغيل > الكشك */
  kiosk?: Partial<KioskSetup>;
  /** وقت الأوردر في نظام الطابعات (Saqr 2026-11-26): the first `baseOrders` orders in the kitchen take `baseMin`, each order past them `perOrder` more, plus `perCategory` per distinct category */
  kitchenTime?: KitchenTime;
  /** وقت التجهيز لكل فئة بالدقايق (Saqr 2026-12-10, نظام الطابعات): menu category id → minutes */
  catPrepMin?: Record<string, number>;
  /** لون الفئة في شاشة الكاشير (Saqr 2026-12-10): menu category id → css colour */
  posCatColors?: Record<string, string>;
  /** مراجعة (Saqr 2026-11-27, شاشة المطبخ التفاعلية): minutes after send before a line not made ready goes to «مراجعة»; 0 = off */
  kitchenReviewMin?: number;
}

export interface DriverRules {
  /** الاستلام مسموح بس لو المندوب في حدود كام متر من الفرع (0 = من غير شرط) */
  pickupM: number;
  /** التسليم مسموح بس لو المندوب في حدود كام متر من الزبون (0 = من غير شرط) */
  dropM: number;
  /** الطلب جاهز والمندوب ما استلمش بعد كام دقيقة = متأخر في الاستلام */
  latePickupMin: number;
  /** المندوب في الطريق أكتر من كام دقيقة = متأخر في التسليم */
  lateRoadMin: number;
  /** آخر موقع أقدم من كام دقيقة = الموقع مقطوع */
  staleGpsMin: number;
  /** الطلب من غير مندوب بعد كام دقيقة من فتحه = تنبيه للمشرف */
  unassignedMin: number;
  /** أقصى كاش مع المندوب بالجنيه، لو عدّاه يورّد قبل ما ياخد طلب جديد (0 = من غير حد، Saqr 2026-12-11) */
  maxCash?: number;
  /** إثبات التسليم (Saqr 2026-12-11، التوصيل مرحلة 2): كود الزبون (4 أرقام من لينك المتابعة)، صورة، أي واحد، أو من غير */
  proof?: "none" | "code" | "photo" | "either";
}

export interface KitchenTime {
  baseMin: number;
  baseOrders: number;
  perOrder: number;
  perCategory: number;
  /** عدد الأصناف (Saqr 2026-12-23): كل itemsEvery صنف (بالكمية) يزود itemsMin دقيقة؛ 0 = مش مفعّل */
  itemsEvery?: number;
  itemsMin?: number;
}

/** نظام الصالة (Saqr 2026-11-29): خدمة ذاتية، شبه ذاتية، أو خدمة كاملة */
export type HallSystem = "self" | "semi" | "full";
/** الكشك (Saqr 2026-12-03): the customer orders on a touch screen in the restaurant; an extra channel tied to the cashier */
export interface KioskSetup {
  on: boolean;
  /** صالة / تيك أواي: which the customer may pick */
  dineIn: boolean;
  takeaway: boolean;
  /** sales channel of each (empty = the channel of that order type) */
  dineChannelId: string | null;
  takeawayChannelId: string | null;
  /** cashier = يدفع عند الكاشير; card = بالكارت على الكشك (needs a payment provider); both = the customer picks */
  pay: "cashier" | "card" | "both";
  /** after_pay = the kitchen gets it once paid; now = at once */
  kitchen: "after_pay" | "now";
  /** menu categories shown (empty = all of the cashier's) */
  catIds: string[];
  /** ask the customer's phone: off / optional */
  phone: "off" | "optional";
  /** back to the welcome screen after this many seconds without a touch */
  idleSec: number;
  welcome: string;
  /** the code that takes the device out of kiosk mode */
  exitPin: string;
  /** prints the customer's order number slip on the receipt printer */
  printSlip: boolean;
}

export interface HallSetup {
  system: HallSystem;
  /** أجهزة الاستدعاء (بيجر): أرقامها، والكاشير بيختار واحد لطلب الصالة */
  pagers: { on: boolean; numbers: string[] };
  /** شاشة الاستدعاء (كيو) */
  queue: {
    on: boolean; title: string; sound: "bell" | "chime" | "none"; theme: "dark" | "light"; info: string;
    /** صور وفيديوهات الوجبات (لينكات؛ الفيديو بامتداده mp4/webm/mov) */
    images: string[];
    /** مكان الصور والفيديوهات على الشاشة وحجمها (Saqr 2026-11-30) */
    mediaAt?: "end" | "start" | "top" | "bottom";
    mediaSize?: "s" | "m" | "l";
  };
  /** الاستدعاء من غير بيجر: QR على الفاتورة يفتح شاشة الزبون */
  qr: {
    on: boolean;
    title: string;
    welcome: string;
    survey: { on: boolean; questions: string[] };
    googleUrl: string;
    /** مكافأة على الاستطلاع بس (جوجل بتمنع المكافأة على التقييم) */
    reward: { on: boolean; kind: "pct" | "amount"; value: number; days: number; note: string };
    /** لعبة وقت الانتظار (Saqr 2026-12-15 17:45): اختيارية، نقاط توصل لكوبون، وأحسن 3 في الشهر */
    game?: { on: boolean; /** اللعبة اللي بتظهر للزبون (Saqr 2026-12-15 19:11) */ kind?: "catch" | "maze" | "flappy"; target: number; couponOn: boolean; /** تصفير السكورات (Saqr 2026-12-18): الترتيب وآخر سكور بيتحسبوا من بعد الوقت ده بس */ resetAt?: string | null; coupon?: { kind: "pct" | "amount"; value: number; days: number; note: string } | null };
    /** لينك تطبيق/موقع الطلب أونلاين: بانر «نزّل التطبيق» للزبون اللي مش مسجل */
    appUrl?: string;
    appOffer?: string;
    /** لوجو النشاط جوا ألعاب شاشة الاستلام، بيتنسخ تلقائي من ملف الشركة (Saqr 2026-12-16) */
    logo?: string | null;
  };
  /** المرافق اللي الويتر يقدر ينادي الخدمات ليها (حمامات، مدخل، منطقة أطفال…) */
  facilities: string[];
  /** مهام الموظفين الدورية: كل مهمة كل كام دقيقة، والموظف بيدوس «تم» */
  tasks: StaffTask[];
}
export interface StaffTask {
  id: string;
  title: string;
  place: string;
  /** كل كام دقيقة */
  everyMin: number;
  /** from/to "HH:MM" (empty = all day) */
  from?: string;
  to?: string;
  /** مهام الموظفين (Saqr 2026-12-02): every = كل كام دقيقة، at = في مواعيد محددة، shift = مرة خلال الدوام */
  mode?: "every" | "at" | "shift";
  /** mode "at": "HH:MM" */
  at?: string[];
  /** الموظفين المسؤولين (فاضي = مهمة عامة لأي موظف) */
  memberIds?: string[];
  /** يطلب صورة النتيجة عند الانتهاء (default true) */
  photo?: boolean;
}

/** ملف الشركة (Saqr 2026-12-14) */
export interface CompanyProfile {
  nameAr?: string; nameEn?: string; legalForm?: string; activity?: string; founded?: string; slogan?: string;
  /** لوجو الشركة الرسمي (العقود والقرارات)؛ فاضي = لوجو العلامة */
  companyLogo?: string | null;
  /** النشاط والعلامة التجارية (Saqr 2026-12-15 18:31): اللي بيشوفه الزبون (الفاتورة، الموقع، شاشات الزبون) */
  trade?: { nameAr?: string; nameEn?: string; about?: string };
  /** السجل التجاري، البطاقة الضريبية… كل واحد برقمه وتاريخ انتهاءه */
  legal?: { id: string; kind: string; number: string; issued?: string; expires?: string }[];
  contact?: { address?: string; phones?: string; email?: string; website?: string; whatsapp?: string; facebook?: string; instagram?: string; tiktok?: string };
  /** data URLs (kept small) and colours */
  brand?: { logo?: string | null; logoPrint?: string | null; icon?: string | null; primary?: string; secondary?: string; font?: string };
  /** أرشيف الملفات: path inside the private "company-docs" bucket (or a data URL in the demo) */
  docs?: { id: string; name: string; category: string; path: string; mime: string; size: number; expires?: string; addedBy?: string; addedAt: string }[];
  banks?: { id: string; bank: string; accountName?: string; accountNo?: string; iban?: string; branch?: string; swift?: string; onPrint?: boolean }[];
  /** المفوضين بالتوقيع: names (and signature images) printed under statements */
  signers?: { id: string; role: string; name: string; signature?: string | null }[];
  stamp?: string | null;
}

/** طريقة عرض أصناف المنيو على موقع الطلب: الخط وحجمه وإظهار الوصف والسعر والخصم والشارات */
export interface MenuLook {
  font?: "tajawal" | "plex" | "cairo" | "almarai" | "kufi";
  size?: "s" | "m" | "l";
  desc?: boolean;
  price?: boolean;
  badges?: boolean;
  /** auto = حسب التصميم */
  discount?: "auto" | "pct" | "amount" | "none";
  /** شاشة تعديل التصميم (Saqr 12-27): لون الأزرار والأسعار على الموقع (فاضي = لون العلامة من ملف الشركة) */
  color?: string;
  /** لون خلفية شارة الخصم «وفّر» / ٪ (Saqr 2026-12-29)؛ فاضي = لون كل تصميم */
  saveBg?: string;
  /** لون بطاقة العروض على الموقع (Saqr 2026-12-30) */
  offerBg?: string;
  /** صور الأصناف في تصميم «قائمة» */
  photos?: boolean;
  /** شكل الصورة في «قائمة» */
  imgShape?: "rounded" | "square" | "circle";
  /** أرقام الموقع: 123 أو ١٢٣ (فاضي = 123) */
  digits?: "en" | "ar";
  /** ثيم المناسبة (Saqr 2026-12-27): رمضان/كريسماس وراس السنة/هجرية/صيف/شتاء، بتاريخ بداية ونهاية وجملة ترحيب */
  season?: { key: string; from?: string; to?: string; greet?: string; sub?: string };
  /** إعدادات تصميم إضافية (Saqr 2026-12-29 «نفذ»): شكل الهيدر */
  header?: "big" | "small" | "none";
  /** شكل شريط الفئات */
  catBar?: "line" | "pills" | "boxes";
  /** الوضع الليلي */
  dark?: boolean;
  /** شكل زر الإضافة */
  addBtn?: "round" | "square" | "text";
  /** حركة طيران الصنف للسلة */
  fly?: boolean;
  /** شريط إعلان متحرك فوق الصفحة */
  ticker?: { on?: boolean; text?: string };
}

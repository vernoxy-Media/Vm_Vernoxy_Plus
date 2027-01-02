import type { HelpTopic, Lang } from './help-topic';

/**
 * Finds the topic a question is about without an AI service. People mix three languages and two scripts, so words that
 * mean the same are first turned into one word (chutti, raja, છુટ્ટી and leave all become "leave").
 */
const SAME: Record<string, string> = {
  leave: 'leave leaves chutti chhutti chuti chhuti chuttiya chhuttiyan chuttiyan raja rajao rja holidayleave छुट्टी छुट्टियां छुट्टियों રજા રજાઓ છુટ્ટી',
  holiday: 'holiday holidays tyohar tehvar tahevar अवकाश त्योहार તહેવાર',
  attendance: 'attendance hajri haajri hajiri haziri hazri attendence हाजिरी उपस्थिति હાજરી',
  absent: 'absent gerhajar gairhajir गैरहाजिर ગેરહાજર',
  salary: 'salary pagar pagaar tankhwah tankha vetan payslip सैलरी वेतन तनख्वाह પગાર સેલેરી',
  slip: 'slip slips payslips स्लिप સ્લિપ',
  payroll: 'payroll पेरोल પેરોલ',
  expense: 'expense expenses kharcha kharche kharch kharcho खर्च खर्चा खर्चे ખર્ચ ખર્ચો ખર્ચના ખર્ચનું ખર્ચનો',
  bill: 'bill bills receipt receipts बिल બિલ',
  money: 'paisa paise paid money पैसा पैसे પૈસા payment reimbursement reimbursed reimburse',
  password: 'password passwords pasword passward pass पासवर्ड પાસવર્ડ',
  forgot: 'forgot forget forgotten bhool bhul bhuli bhoola bhul भूल ભૂલી ભુલી',
  login: 'login signin लॉगिन લોગિન',
  logout: 'logout signout लॉगआउट લોગઆઉટ',
  change: 'change changed badlu badalna badlo badlvo badlvu badalvo badalvu badle badlau edit update बदलूं बदलना बदलें બદલવો બદલવું બદલવી બદલવા',
  complaint: 'complaint complaints complain shikayat sikayat fariyad fariyaad शिकायत ફરિયાદ',
  task: 'task tasks kaam kam tasku टास्क काम ટાસ્ક કામ work',
  team: 'team टीम ટીમ ટીમમાં ટીમની ટીમનો',
  report: 'report reports रिपोर्ट રિપોર્ટ રિપોર્ટ્સ',
  project: 'project projects प्रोजेक्ट પ્રોજેક્ટ પ્રોજેક્ટનો',
  bug: 'bug bugs error errors बग બગ',
  company: 'company companies कंपनी કંપની કંપનીનો કંપનીના',
  employee: 'employee employees staff karmchari कर्मचारी કર્મચારી કર્મચારીને કર્મચારીએ',
  approve: 'approve approved approval approvals manjur manzoor manjoor मंजूर મંજૂર મંજૂરી',
  reject: 'reject rejected rejection',
  cancel: 'cancel cancelled cancellation withdraw radd रद्द રદ',
  today: 'today todays aaj aaje aaj આજે આજના આજની आज',
  tomorrow: 'tomorrow kale કાલે',
  yesterday: 'yesterday gaikale',
  // "kal" is tomorrow or yesterday, so it stays a word of its own
  remaining: 'remaining left bachi bacha bache baki baaki बची बचा बाकी બાકી balance pending',
  howmany: 'kitni kitna kitne ketli ketla ketlo कितनी कितना कितने કેટલી કેટલા કેટલું many much',
  status: 'status स्टेटस',
  apply: 'apply आवेदन lagau lagana mukvi મૂકવી request रिक्वेस्ट',
  create: 'create make banau banana banavvo banavvu banavvi banaye new naya nayi nava navu navi navo add umervo umervi umervu jodna बनाएं बनाऊं नया नई जोड़ूं બનાવવો બનાવવું બનાવવી નવો નવું નવી ઉમેરવો ઉમેરવું ઉમેરવી',
  start: 'start chalu shuru begin चालू शुरू ચાલુ શરૂ',
  running: 'running ongoing current currently',
  stop: 'stop pause bandh band बंद બંધ',
  finish: 'finish finished complete completed done khatam puru पूरा પૂરો પૂરું',
  timer: 'timer टाइमर ટાઇમર',
  timesheet: 'timesheet टाइमशीट ટાઇમશીટ',
  hours: 'hours hour ghante ghanta kalak घंटे કલાક',
  overtime: 'overtime ot ओवरटाइम ઓવરટાઇમ',
  wfh: 'wfh',
  punch: 'punch',
  clockin: 'clockin punchin',
  clockout: 'clockout punchout',
  break: 'break lunch ब्रेक બ્રેક',
  home: 'home ghar ghare घर ઘરેથી ઘરે',
  office: 'office ऑफिस ઓફિસ ઓફિસના ઓફિસની ઓફિસમાંથી',
  software: 'software सॉफ्टवेयर સોફ્ટવેર',
  license: 'license licenses licence लाइसेंस લાઇસન્સ',
  message: 'message messages msg मैसेज મેસેજ chat',
  group: 'group groups ग्रुप ગ્રુપ',
  delete: 'delete remove hatana डिलीट ડિલીટ',
  file: 'file files photo screenshot',
  meeting: 'meeting meetings मीटिंग મીટિંગ meet',
  reminder: 'reminder reminders रिमाइंडर રિમાઇન્ડર',
  notification: 'notification notifications alert alerts नोटिफिकेशन નોટિફિકેશન',
  profile: 'profile प्रोफाइल પ્રોફાઇલ',
  color: 'color colour theme rang रंग રંગ',
  review: 'review reviews appraisal performance परफॉर्मेंस रिव्यू પરફોર્મન્સ રિવ્યુ',
  policy: 'policy policies rules rule niyam नियम નિયમો નિયમ',
  article: 'article articles guide guides आर्टिकल લેખ',
  lead: 'lead leads लीड લીડ લીડને',
  client: 'client clients customer customers क्लाइंट ક્લાયન્ટ',
  followup: 'followup followups फॉलोअप ફોલોઅપ',
  quotation: 'quotation quotations quote कोटेशन કોટેશન',
  campaign: 'campaign campaigns कैंपेन કેમ્પેન',
  call: 'call calls कॉल કોલ કોલની',
  candidate: 'candidate candidates उम्मीदवार ઉમેદવારને ઉમેદવાર',
  sprint: 'sprint sprints स्प्रिंट સ્પ્રિન્ટ',
  shift: 'shift shifts शिफ्ट શિફ્ટ',
  wrong: 'wrong galat khoti khotu गलत ખોટી ખોટું ખોટો',
  less: 'less ocho ochi कम ઓછો',
  me: 'my mine i me mera meri mere mujhe maro mari maru mara mare mane मेरी मेरा मेरे मुझे मैं મારી મારો મારું મારા મારે મને',
  when: 'when kab kyare कब ક્યારે',
  who: 'who kaun kon कौन કોણ',
  why: 'why kyun kyu kem क्यों કેમ',
  help: 'help madad contact मदद મદદ',
  search: 'search find dhundhna dhundho shodhvo ढूंढूं શોધવો શોધવું',
  month: 'month monthly mahina mahine mahino महीने મહિનાની મહિનાનો મહિનો',
  late: 'late મોડા',
  early: 'early jaldi vahela जल्दी વહેલું વહેલા',
};

const PHRASES: Array<[RegExp, string]> = [
  [/\b(clock|punch)\s*-?\s*in\b/g, ' clockin '],
  [/\b(clock|punch)\s*-?\s*out\b/g, ' clockout '],
  [/\bwork(ing)?\s+from\s+home\b/g, ' wfh '],
  [/\b(log|sign)\s*-?\s*out\b|लॉग आउट/g, ' logout '],
  [/\b(log|sign)\s*-?\s*in\b/g, ' login '],
  [/\bfollow\s*-?\s*ups?\b|फॉलो-अप|ફોલો-અપ/g, ' followup '],
  [/\bday\s+off\b/g, ' leave '],
  [/घर से काम|ઘરેથી કામ/g, ' wfh '],
];

/** Words that say nothing about the subject. */
const FILLER = new Set(
  ('how do does did i a an the to for of in on at is are was be it its this that and or with from by can could should would will what where which there have has had am please want need tell show see get which whose kaunsa kaunse kaunsi konsa konse konsi kayo kayu right now abhi ' +
    'kaise kese kaisa kare karu karna karne karni karo kar hai hain he ho hu hoon ka ki ke ko se me mein par pe aur ya kya kahan kaha wala bhai sir ji chahiye batao dikhao dekhu raha rahi gaya gayi kisi koi apna apni liye ' +
    'kevi rite karvu karvo karvi karva che chu chhe nu no na ne ma thi mate kya kai joie batavo ane ke shu thay hoy male malse mathi bhai ' +
    'कैसे कैसा करूं करें करना है हैं हो का की के को से में पर और या क्या कहां कहाँ चाहिए रहा रही गया गई किसी अपना अपने लिए हूं ' +
    'કેવી રીતે કરવું કરવો કરવી કરવા છે છું નું નો ના ની ને માં થી માટે ક્યાં કયા કયું કે અને શું થાય હોય મળે મળશે કોઈ જોઈએ').split(' '),
);

const CANON = new Map<string, string>();
for (const [word, all] of Object.entries(SAME)) for (const w of all.split(' ')) CANON.set(w.normalize('NFC'), word);

export function words(text: string): string[] {
  let t = text.normalize('NFC').toLowerCase();
  for (const [re, to] of PHRASES) t = t.replace(re, to);
  const out = new Set<string>();
  for (const raw of t.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []) {
    const canon = CANON.get(raw);
    if (canon) out.add(canon);
    else if (!FILLER.has(raw) && (raw.length > 1 || /\p{N}/u.test(raw))) out.add(raw);
  }
  return [...out];
}

/** Typing mistakes: "attendnce" still means attendance. Short words have to be exact. */
export function closeTo(a: string, b: string): boolean {
  if (a === b) return true;
  const longest = Math.max(a.length, b.length);
  if (Math.min(a.length, b.length) < 5) return false;
  const allowed = longest >= 9 ? 2 : 1;
  if (Math.abs(a.length - b.length) > allowed) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length] <= allowed;
}

/** What a question can be about: two questions with different ones are never the same question. */
const SUBJECTS = new Set(['leave', 'salary', 'expense', 'complaint', 'task', 'project', 'bug', 'meeting', 'notification', 'lead', 'quotation', 'candidate', 'license', 'holiday']);

export interface TopicMatch {
  topic: HelpTopic;
  /** 0 to 1. */
  score: number;
}

/** From here on the answer is given without asking anybody else. */
export const SURE = 0.62;
/** Two topics closer than this are a toss-up, so the person gets to choose. */
export const CLEAR_LEAD = 0.06;

export class QuestionMatcher {
  private readonly entries: Array<{ topic: HelpTopic; words: string[] }> = [];
  private readonly weight = new Map<string, number>();

  constructor(topics: HelpTopic[]) {
    const seenIn = new Map<string, Set<string>>();
    for (const topic of topics) {
      for (const q of Object.values(topic.questions).flat()) {
        const w = words(q);
        if (!w.length) continue;
        this.entries.push({ topic, words: w });
        for (const x of w) (seenIn.get(x) ?? seenIn.set(x, new Set()).get(x)!).add(topic.id);
      }
    }
    for (const [w, ids] of seenIn) this.weight.set(w, Math.log(1 + topics.length / ids.size));
  }

  private weightOf(word: string): number {
    const known = this.weight.get(word);
    if (known !== undefined) return known;
    for (const [w, n] of this.weight) if (closeTo(w, word)) return n;
    // A word no topic knows: the question may be about something else, so it counts against every topic
    return 2.5;
  }

  /** Every word of the question belongs to this topic: no name, and nothing it does not speak about. */
  covers(topic: HelpTopic, question: string): boolean {
    const known = new Set(this.entries.filter((e) => e.topic === topic).flatMap((e) => e.words));
    return words(question).every((w) => [...known].some((k) => closeTo(k, w)));
  }

  rank(question: string, limit = 5): TopicMatch[] {
    const asked = words(question);
    if (!asked.length) return [];
    const askedTotal = asked.reduce((n, w) => n + this.weightOf(w), 0);
    const best = new Map<string, TopicMatch>();
    for (const e of this.entries) {
      let shared = 0;
      for (const w of asked) if (e.words.some((x) => closeTo(x, w))) shared += this.weightOf(w);
      if (!shared) continue;
      const total = e.words.reduce((n, w) => n + (this.weight.get(w) ?? 1), 0);
      // "How many bugs are left" is not "how many leaves are left", however alike the rest is
      const otherSubject = asked.some((w) => SUBJECTS.has(w) && !e.words.includes(w));
      const score = Math.min(1, (2 * shared) / (askedTotal + total)) * (otherSubject ? 0.7 : 1);
      if (score > (best.get(e.topic.id)?.score ?? 0)) best.set(e.topic.id, { topic: e.topic, score });
    }
    return [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit);
  }

  /** The topic the question is clearly about, or null when it is not clear. */
  sure(ranked: TopicMatch[]): HelpTopic | null {
    const [first, second] = ranked;
    if (!first || first.score < SURE) return null;
    if (second && first.score < 0.999 && first.score - second.score < CLEAR_LEAD) return null;
    return first.topic;
  }
}

const GUJLISH = /\b(che|chhe|chu|kevi|rite|ketli|ketla|ketlo|maru|mari|maro|mara|mare|joie|karvu|karvo|karvi|shu|nathi|kyare|batavo|aaje|raja|pagar|hoy|thay|thayu|ane)\b/;
const HINGLISH = /\b(hai|hain|kaise|kese|karu|karna|karni|kya|kahan|kaha|mera|meri|mere|mujhe|nahi|kab|kyun|chahiye|batao|dikhao|aaj|kitni|kitna|kitne|chutti|hua|hui|raha|rahi|gaya|bhai)\b/;

export function detectLang(text: string): Lang {
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  const t = text.toLowerCase();
  const gu = (t.match(new RegExp(GUJLISH, 'g')) ?? []).length;
  const hi = (t.match(new RegExp(HINGLISH, 'g')) ?? []).length;
  if (!gu && !hi) return 'en';
  return gu > hi ? 'gu' : 'hi';
}

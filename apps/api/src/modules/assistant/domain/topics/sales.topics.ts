import type { HelpTopic } from '../help-topic';

/** The sales screens, open to the Sales department and Admins; campaigns also to project managers. */
export const SALES_TOPICS: HelpTopic[] = [
  {
    id: 'add-company', module: 'Sales', access: 'sales', path: '/sales/companies',
    questions: {
      en: ['How do I add a company?', 'new company in the database', 'add contact person to a company'],
      hi: ['Nayi company kaise add karu?', 'company me contact person jodna hai', 'नई कंपनी कैसे जोड़ूं?'],
      gu: ['નવી company કેવી રીતે ઉમેરવી?', 'company ma contact person umervo che', 'નવી કંપની કેવી રીતે ઉમેરવી?'],
    },
    answer: {
      en: 'Open **Sales > Company Database** and press **Add Company**. Fill in the details and contacts and save. Later use **Add Contact** on the company page.',
      hi: '**Sales > Company Database** kholein aur **Add Company** dabayein. Details aur contacts bharkar save karein. Baad me company page par **Add Contact** use karein.',
      gu: '**Sales > Company Database** ખોલો અને **Add Company** દબાવો. Details અને contacts ભરીને save કરો. પછી company page પર **Add Contact** વાપરો.',
    },
  },
  {
    id: 'import-companies', module: 'Sales', access: 'sales', path: '/sales/import',
    questions: {
      en: ['How do I import companies from Excel?', 'bulk upload company data', 'download the blank excel format'],
      hi: ['Excel se companies kaise import karu?', 'ek saath company data upload karna hai', 'एक्सेल से कंपनी डेटा कैसे डालूं?'],
      gu: ['Excel માંથી companies કેવી રીતે import કરવી?', 'excel thi company data nakhvo che', 'એક્સેલથી કંપનીનો ડેટા કેવી રીતે નાખવો?'],
    },
    answer: {
      en: 'Open **Sales > Import & Export** and choose import. Press **Download Blank Excel (.xlsx)**, fill it in, upload it and check the rows before you confirm. Your Admin must give you the import right.',
      hi: '**Sales > Import & Export** me import chunein. **Download Blank Excel (.xlsx)** karke bharein, upload karein aur confirm se pehle rows check karein. Import ki permission Admin deta hai.',
      gu: '**Sales > Import & Export** માં import પસંદ કરો. **Download Blank Excel (.xlsx)** કરીને ભરો, upload કરો અને confirm પહેલા rows તપાસો. Import ની મંજૂરી Admin આપે છે.',
    },
  },
  {
    id: 'create-lead', module: 'Sales', access: 'sales', path: '/sales/leads',
    questions: {
      en: ['How do I create a lead and move it in the pipeline?', 'convert company to lead', 'change lead stage'],
      hi: ['Lead kaise banau aur stage kaise badlu?', 'company ko lead me convert karna hai', 'लीड कैसे बनाएं?'],
      gu: ['Lead કેવી રીતે બનાવવી અને stage કેવી રીતે બદલવો?', 'company ne lead banavvi che', 'લીડ કેવી રીતે બનાવવી?'],
    },
    answer: {
      en: 'Open the company and press **Convert to Lead**. The lead then appears in **Sales > Lead Pipeline**, where you change its stage.',
      hi: 'Company kholein aur **Convert to Lead** dabayein. Lead **Sales > Lead Pipeline** me aa jati hai, wahin stage badalte hain.',
      gu: 'Company ખોલો અને **Convert to Lead** દબાવો. Lead **Sales > Lead Pipeline** માં આવે છે, ત્યાં જ stage બદલો.',
    },
  },
  {
    id: 'won-lost', module: 'Sales', access: 'sales', path: '/sales/leads',
    questions: {
      en: ['How do I mark a lead as won or lost?', 'convert lead to client', 'deal closed'],
      hi: ['Lead ko won ya lost kaise karu?', 'deal final ho gayi client banana hai', 'लीड को क्लाइंट कैसे बनाएं?'],
      gu: ['Lead ને won કે lost કેવી રીતે કરવી?', 'deal final thai client banavvo che', 'લીડને ક્લાયન્ટ કેવી રીતે બનાવવો?'],
    },
    answer: {
      en: 'Open the lead. Press **Mark as Won** and fill in the deal details to make it a client, or mark it as lost and choose the reason.',
      hi: 'Lead kholein. Client banane ke liye **Mark as Won** dabakar deal details bharein, ya lost karke reason chunein.',
      gu: 'Lead ખોલો. Client બનાવવા **Mark as Won** દબાવીને deal details ભરો, અથવા lost કરીને કારણ પસંદ કરો.',
    },
  },
  {
    id: 'follow-up', module: 'Sales', access: 'sales', path: '/sales/follow-ups',
    questions: {
      en: ['How do I schedule or complete a follow-up?', 'todays follow ups', 'reschedule follow up call'],
      hi: ['Follow-up kaise schedule ya complete karu?', 'aaj ke follow up dikhao', 'फॉलो-अप कैसे लगाएं?'],
      gu: ['Follow-up કેવી રીતે schedule કે complete કરવું?', 'aajna follow up batavo', 'ફોલો-અપ કેવી રીતે ગોઠવવું?'],
    },
    answer: {
      en: 'Open **Sales > Follow-ups** to see what is due and overdue. **Schedule Follow-up** adds one, and **Complete** records the outcome. You can also reschedule it.',
      hi: '**Sales > Follow-ups** me due aur overdue follow-ups hain. **Schedule Follow-up** se naya banayein, aur **Complete** se outcome likhein. Reschedule bhi kar sakte hain.',
      gu: '**Sales > Follow-ups** માં due અને overdue follow-ups છે. **Schedule Follow-up** થી નવું બનાવો, અને **Complete** થી outcome લખો. Reschedule પણ કરી શકો.',
    },
  },
  {
    id: 'log-call', module: 'Sales', access: 'sales', path: '/sales/companies',
    questions: {
      en: ['How do I log a call or conversation with a company?', 'call not received entry', 'write a note about a meeting with a customer'],
      hi: ['Customer ke call ya baat-cheet ko kaise log karu?', 'call receive nahi hua entry karni hai', 'कॉल की एंट्री कैसे करूं?'],
      gu: ['Customer ના call કે વાતચીતને કેવી રીતે log કરવી?', 'call ni entry karvi che', 'કોલની એન્ટ્રી કેવી રીતે કરવી?'],
    },
    answer: {
      en: 'Open the company or lead and press **Log conversation** or **Log call**. Choose connected or not received, write what was said and set the next follow-up.',
      hi: 'Company ya lead kholein aur **Log conversation** ya **Log call** dabayein. Connected ya not received chunein, baat likhein aur next follow-up set karein.',
      gu: 'Company કે lead ખોલો અને **Log conversation** અથવા **Log call** દબાવો. Connected કે not received પસંદ કરો, વાત લખો અને next follow-up મૂકો.',
    },
  },
  {
    id: 'quotation', module: 'Sales', access: 'sales', path: '/sales/clients',
    questions: {
      en: ['How do I create a quotation and download it?', 'quotation as PDF or Word', 'use a quotation template'],
      hi: ['Quotation kaise banau aur download karu?', 'quotation PDF me chahiye', 'कोटेशन कैसे बनाएं?'],
      gu: ['Quotation કેવી રીતે બનાવવું અને download કરવું?', 'quotation PDF ma joie che', 'કોટેશન કેવી રીતે બનાવવું?'],
    },
    answer: {
      en: 'Open the lead or client and press **Add Quotation**. Start from a template, fill in the items and save. Then use **Download as PDF** or **Download as Word**. Templates are in **Quotation Master**.',
      hi: 'Lead ya client kholein aur **Add Quotation** dabayein. Template se shuru karein, items bharein aur save karein. Phir **Download as PDF** ya **Download as Word**. Templates **Quotation Master** me hain.',
      gu: 'Lead કે client ખોલો અને **Add Quotation** દબાવો. Template થી શરૂ કરો, items ભરો અને save કરો. પછી **Download as PDF** અથવા **Download as Word**. Templates **Quotation Master** માં છે.',
    },
  },
  {
    id: 'sales-reports', module: 'Sales', access: 'sales', path: '/sales/reports',
    questions: {
      en: ['Where are the sales reports?', 'employee wise call report', 'export leads to excel'],
      hi: ['Sales ki reports kahan hain?', 'kis employee ne kitne call kiye report', 'सेल्स रिपोर्ट कहां है?'],
      gu: ['Sales ના reports ક્યાં છે?', 'kya employee e ketla call karya report', 'સેલ્સ રિપોર્ટ ક્યાં છે?'],
    },
    answer: {
      en: 'Open **Sales > Reports**, choose the report and the filters. Exports need the export right, which the Admin gives.',
      hi: '**Sales > Reports** kholein, report aur filters chunein. Export ke liye permission Admin deta hai.',
      gu: '**Sales > Reports** ખોલો, report અને filters પસંદ કરો. Export ની મંજૂરી Admin આપે છે.',
    },
  },
  {
    id: 'campaign', module: 'Sales', access: 'campaigns', path: '/sales/campaigns',
    questions: {
      en: ['How do I run a campaign and send emails or WhatsApp?', 'create a marketing campaign', 'send bulk email to companies'],
      hi: ['Campaign kaise banau aur email ya WhatsApp bheju?', 'companies ko bulk email bhejna hai', 'कैंपेन कैसे चलाएं?'],
      gu: ['Campaign કેવી રીતે બનાવવું અને email કે WhatsApp મોકલવું?', 'companies ne email moklvo che', 'કેમ્પેન કેવી રીતે ચલાવવું?'],
    },
    answer: {
      en: 'Open **Sales > Campaign Management**. Create a campaign if you may manage them, add companies, then open a company in it to call, email or send WhatsApp. Emails need your own mailbox connected in **Email account**.',
      hi: '**Sales > Campaign Management** kholein. Permission ho to campaign banayein, companies add karein, phir company kholkar call, email ya WhatsApp karein. Email ke liye pehle **Email account** me mailbox connect karein.',
      gu: '**Sales > Campaign Management** ખોલો. મંજૂરી હોય તો campaign બનાવો, companies ઉમેરો, પછી company ખોલીને call, email કે WhatsApp કરો. Email માટે પહેલા **Email account** માં mailbox connect કરો.',
    },
  },
  {
    id: 'documents', module: 'Sales', access: 'campaigns', path: '/sales/documents',
    questions: {
      en: ['Where are brochures and sales documents?', 'document catalogue', 'attach brochure to an email'],
      hi: ['Brochure aur sales documents kahan hain?', 'catalogue kahan milega', 'ब्रोशर कहां मिलेगा?'],
      gu: ['Brochure અને sales documents ક્યાં છે?', 'catalogue kya malse', 'બ્રોશર ક્યાં મળશે?'],
    },
    answer: {
      en: 'Open **Sales > Document Catalogue**. When you write a campaign email, **Add from Document Catalogue** attaches one.',
      hi: '**Sales > Document Catalogue** kholein. Campaign email likhte waqt **Add from Document Catalogue** se attach karein.',
      gu: '**Sales > Document Catalogue** ખોલો. Campaign email લખતી વખતે **Add from Document Catalogue** થી attach કરો.',
    },
  },
  {
    id: 'my-sales', module: 'Sales', access: 'sales', path: '/sales/dashboard', live: 'sales',
    questions: {
      en: ['How many open leads and follow-ups do I have today?', 'my follow-ups today', 'my leads status', 'overdue follow-ups'],
      hi: ['Aaj mere kitne leads aur follow-up hain?', 'aaj ke mere follow-up dikhao', 'mere open leads kitne hai', 'आज मेरे फॉलोअप कितने हैं?'],
      gu: ['આજે મારા કેટલા leads અને follow-up છે?', 'aaj na mara follow-up batavo', 'mara open lead ketla che'],
    },
    answer: { en: 'Your leads and follow-ups:', hi: 'Aapke leads aur follow-up:', gu: 'તમારા leads અને follow-up:' },
  },
];

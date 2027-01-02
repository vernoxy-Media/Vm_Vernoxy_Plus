import type { HelpTopic } from '../help-topic';

/** Account, attendance, leave, salary, expenses and the other pages every employee has. */
export const EVERYDAY_TOPICS: HelpTopic[] = [
  {
    id: 'change-password', module: 'Account', access: 'all', path: '/profile',
    questions: {
      en: ['How do I change my password?', 'update my login password', 'I want to set a new password'],
      hi: ['Password kaise change karu?', 'mera password badalna hai', 'पासवर्ड कैसे बदलूं?'],
      gu: ['પાસવર્ડ કેવી રીતે બદલવો?', 'password kevi rite badlu?', 'મારે નવો પાસવર્ડ રાખવો છે'],
    },
    answer: {
      en: 'Open your profile from your photo at the top right, then press **Change Password**. Enter the current password and the new one.',
      hi: 'Upar right me apni photo se Profile kholein, phir **Change Password** dabayein. Purana password aur naya password daalein.',
      gu: 'ઉપર જમણી બાજુ તમારા ફોટા પરથી Profile ખોલો, પછી **Change Password** દબાવો. જૂનો અને નવો પાસવર્ડ લખો.',
    },
  },
  {
    id: 'forgot-password', module: 'Account', access: 'all', path: '/forgot-password',
    questions: {
      en: ['I forgot my password. What should I do?', 'cannot log in, password not working', 'reset code for login not received'],
      hi: ['Password bhool gaya, kya karu?', 'login nahi ho raha password galat bata raha hai', 'मैं पासवर्ड भूल गया'],
      gu: ['પાસવર્ડ ભૂલી ગયો છું, શું કરવું?', 'password bhuli gayo chu', 'લોગિન થતું નથી'],
    },
    answer: {
      en: 'On the sign-in page choose the forgot password link, enter your email and press **Send Reset Code**. Type the code from the email and set a new password. If no email comes, check Spam, then ask your Admin.',
      hi: 'Sign-in page par forgot password link kholein, apna email daalein aur **Send Reset Code** dabayein. Email me aaya code daalkar naya password set karein. Email na aaye to Spam dekhein, phir Admin se baat karein.',
      gu: 'Sign-in પેજ પર forgot password લિંક ખોલો, તમારો email લખો અને **Send Reset Code** દબાવો. Email માં આવેલો code લખીને નવો પાસવર્ડ રાખો. Email ન આવે તો Spam જુઓ, પછી Admin ને કહો.',
    },
  },
  {
    id: 'edit-profile', module: 'Account', access: 'all', path: '/profile',
    questions: {
      en: ['How do I see or edit my profile?', 'change my profile photo', 'update my phone number or address'],
      hi: ['Apni profile kaise dekhu ya edit karu?', 'profile photo kaise badlu', 'मेरा फोन नंबर या पता कैसे बदलूं?'],
      gu: ['મારી પ્રોફાઇલ કેવી રીતે જોવી કે બદલવી?', 'profile photo kevi rite badlvo', 'મારો ફોન નંબર કે સરનામું બદલવું છે'],
    },
    answer: {
      en: 'Open **Profile** from your photo at the top right and press **Edit Profile**. If a detail cannot be changed there, ask your Admin to change it.',
      hi: 'Upar right me apni photo se **Profile** kholein aur **Edit Profile** dabayein. Jo detail wahan nahi badalti, use Admin badal sakta hai.',
      gu: 'ઉપર જમણી બાજુ તમારા ફોટા પરથી **Profile** ખોલો અને **Edit Profile** દબાવો. જે વિગત ત્યાં ન બદલાય તે Admin બદલી શકે છે.',
    },
  },
  {
    id: 'logout', module: 'Account', access: 'all', path: '/profile',
    questions: {
      en: ['How do I log out, or log out of all devices?', 'sign out from other computers', 'I left my account open on another device'],
      hi: ['Logout kaise karu? Sabhi devices se logout?', 'dusre computer se account band karna hai', 'लॉग आउट कैसे करूं?'],
      gu: ['લોગઆઉટ કેવી રીતે કરવું? બધા devices માંથી?', 'logout kevi rite karvu', 'બીજા કમ્પ્યુટરમાંથી એકાઉન્ટ બંધ કરવું છે'],
    },
    answer: {
      en: 'Press your photo at the top right. Choose **Log out** for this device, or **Log out of all devices** to sign out everywhere.',
      hi: 'Upar right me apni photo dabayein. Sirf is device ke liye **Log out**, aur har jagah se nikalne ke liye **Log out of all devices** chunein.',
      gu: 'ઉપર જમણી બાજુ તમારો ફોટો દબાવો. ફક્ત આ device માટે **Log out**, અને બધેથી નીકળવા **Log out of all devices** પસંદ કરો.',
    },
  },
  {
    id: 'office-network', module: 'Account', access: 'all', path: '/support',
    questions: {
      en: ['Why does it say I am outside the office network?', 'app not opening from home', 'access blocked because of network'],
      hi: ['"Outside the office network" kyun aa raha hai?', 'ghar se app nahi khul raha', 'घर से ऐप क्यों नहीं खुल रहा?'],
      gu: ['"Outside the office network" કેમ આવે છે?', 'ghare thi app khultu nathi', 'ઘરેથી એપ કેમ ખુલતી નથી?'],
    },
    answer: {
      en: 'Your company may allow the app only from the office internet. Connect to the office Wi-Fi and press **Try again**. If you work from home, ask your Admin for work from home access.',
      hi: 'Company app ko sirf office ke internet se chalne de sakti hai. Office Wi-Fi se connect karke **Try again** dabayein. Ghar se kaam karte hain to Admin se work from home access maangein.',
      gu: 'કંપની એપને ફક્ત ઓફિસના internet પરથી ચાલવા દે તેવું બની શકે. ઓફિસના Wi-Fi સાથે જોડાઈને **Try again** દબાવો. ઘરેથી કામ કરતા હો તો Admin પાસે work from home access માંગો.',
    },
  },
  {
    id: 'theme', module: 'Account', access: 'all', path: '/dashboard',
    questions: {
      en: ['How do I change the theme or colour of the app?', 'change app colour', 'different look for the app'],
      hi: ['App ka theme ya colour kaise badlu?', 'rang badalna hai app ka', 'ऐप का रंग कैसे बदलूं?'],
      gu: ['એપની theme કે રંગ કેવી રીતે બદલવો?', 'app no color kevi rite badlvo', 'એપનો રંગ બદલવો છે'],
    },
    answer: {
      en: 'Press the theme (palette) icon in the top bar and pick a colour. On a phone it is at the top of the side menu.',
      hi: 'Upar ki bar me theme (palette) icon dabayein aur colour chunein. Phone me ye side menu ke upar milega.',
      gu: 'ઉપરની bar માં theme (palette) icon દબાવો અને રંગ પસંદ કરો. ફોનમાં તે side menu માં ઉપર મળશે.',
    },
  },
  {
    id: 'notification-settings', module: 'Notifications', access: 'all', path: '/settings/notifications',
    questions: {
      en: ['How do I change notification or email alert settings?', 'stop email notifications', 'turn on desktop notifications'],
      hi: ['Notification ya email alert ki setting kaise badlu?', 'email notification band karna hai', 'नोटिफिकेशन कैसे चालू या बंद करें?'],
      gu: ['Notification કે email alert ની setting કેવી રીતે બદલવી?', 'notification bandh karvu che', 'નોટિફિકેશન ચાલુ કે બંધ કેવી રીતે કરવું?'],
    },
    answer: {
      en: 'Open **Notification settings**. For each event choose email **Instantly**, **Daily digest** or **Never**, and turn desktop notifications on or off.',
      hi: '**Notification settings** kholein. Har event ke liye email **Instantly**, **Daily digest** ya **Never** chunein, aur desktop notifications on ya off karein.',
      gu: '**Notification settings** ખોલો. દરેક event માટે email **Instantly**, **Daily digest** અથવા **Never** પસંદ કરો, અને desktop notifications ચાલુ કે બંધ કરો.',
    },
  },
  {
    id: 'notifications-read', module: 'Notifications', access: 'all', path: '/dashboard',
    questions: {
      en: ['Where do I see my notifications and mark them read?', 'clear all notifications', 'bell icon count'],
      hi: ['Notifications kahan dikhenge aur read kaise karu?', 'saare notification read karne hai', 'नोटिफिकेशन कहां दिखते हैं?'],
      gu: ['Notifications ક્યાં જોવા મળે અને read કેવી રીતે કરવા?', 'badha notification read karva che', 'નોટિફિકેશન ક્યાં દેખાય?'],
    },
    answer: {
      en: 'Press the bell icon in the top bar. **Mark all read** clears the count, and pressing one notification opens the page it is about.',
      hi: 'Upar ki bar me bell icon dabayein. **Mark all read** se count hat jata hai, aur kisi notification par click karne se uska page khulta hai.',
      gu: 'ઉપરની bar માં bell icon દબાવો. **Mark all read** થી count હટી જાય છે, અને notification પર click કરવાથી તેનું page ખુલે છે.',
    },
  },
  {
    id: 'attendance-today', module: 'Attendance', access: 'all', path: '/attendance', live: 'attendance_today',
    questions: {
      en: ['What is my attendance today?', 'how many hours have I worked today', 'when did I clock in today'],
      hi: ['Aaj ki meri attendance kya hai?', 'aaj maine kitne ghante kaam kiya', 'आज मेरी हाजिरी क्या है?'],
      gu: ['આજની મારી હાજરી શું છે?', 'aaje me ketla kalak kam karyu', 'આજે મેં કેટલા કલાક કામ કર્યું?'],
    },
    answer: { en: 'Your attendance today:', hi: 'Aaj ki aapki attendance:', gu: 'આજની તમારી હાજરી:' },
  },
  {
    id: 'clock-in', module: 'Attendance', access: 'all', path: '/attendance',
    questions: {
      en: ['How do I clock in and clock out?', 'punch in punch out', 'mark my attendance'],
      hi: ['Clock in aur clock out kaise karu?', 'attendance kaise lagau', 'हाजिरी कैसे लगाएं?'],
      gu: ['Clock in અને clock out કેવી રીતે કરવું?', 'hajri kevi rite puravi', 'હાજરી કેવી રીતે પૂરવી?'],
    },
    answer: {
      en: 'Open **Attendance** and press **Web Clock-in** when you start. Press **Web Clock-out** when you finish for the day.',
      hi: '**Attendance** kholein aur kaam shuru karte waqt **Web Clock-in** dabayein. Din ka kaam khatam hone par **Web Clock-out** dabayein.',
      gu: '**Attendance** ખોલો અને કામ શરૂ કરો ત્યારે **Web Clock-in** દબાવો. દિવસનું કામ પૂરું થાય ત્યારે **Web Clock-out** દબાવો.',
    },
  },
  {
    id: 'break', module: 'Attendance', access: 'all', path: '/attendance',
    questions: {
      en: ['How do I take a break?', 'start lunch break', 'resume work after tea break'],
      hi: ['Break kaise lu?', 'lunch break kaise start karu', 'ब्रेक के बाद काम कैसे शुरू करूं?'],
      gu: ['Break કેવી રીતે લેવો?', 'lunch break kevi rite chalu karvo', 'બ્રેક પછી કામ કેવી રીતે શરૂ કરવું?'],
    },
    answer: {
      en: 'On **Attendance** press **Start Break** and choose the kind of break. Press **Resume Work** when you are back.',
      hi: '**Attendance** par **Start Break** dabayein aur break ka type chunein. Wapas aane par **Resume Work** dabayein.',
      gu: '**Attendance** પર **Start Break** દબાવો અને break નો પ્રકાર પસંદ કરો. પાછા આવો ત્યારે **Resume Work** દબાવો.',
    },
  },
  {
    id: 'regularize', module: 'Attendance', access: 'all', path: '/attendance?tab=regularization',
    questions: {
      en: ['I missed a punch. How do I correct my attendance?', 'regularize attendance', 'forgot to clock out yesterday', 'wrong punch time'],
      hi: ['Punch miss ho gaya, attendance kaise theek karu?', 'kal clock out karna bhool gaya', 'regularization kaise kare', 'हाजिरी गलत है, कैसे ठीक करूं?'],
      gu: ['Punch રહી ગયો, હાજરી કેવી રીતે સુધારવી?', 'kale clock out karvanu bhuli gayo', 'હાજરી ખોટી છે, કેવી રીતે સુધારવી?'],
    },
    answer: {
      en: 'Open **Attendance > Attendance Requests > Regularization** and press **Request regularization**. Choose the date, correct times and reason, then send it. You can also press **Regularise** on that day in the Attendance Log.',
      hi: '**Attendance > Attendance Requests > Regularization** kholein aur **Request regularization** dabayein. Date, sahi time aur reason daalkar bhejein. Attendance Log me us din par **Regularise** bhi daba sakte hain.',
      gu: '**Attendance > Attendance Requests > Regularization** ખોલો અને **Request regularization** દબાવો. તારીખ, સાચો સમય અને કારણ લખીને મોકલો. Attendance Log માં તે દિવસ પર **Regularise** પણ દબાવી શકો.',
    },
  },
  {
    id: 'wfh', module: 'Attendance', access: 'all', path: '/attendance?tab=regularization&view=place',
    questions: {
      en: ['How do I request work from home or on duty?', 'apply for WFH', 'client visit on duty request'],
      hi: ['Work from home ya on duty ki request kaise karu?', 'wfh kaise apply kare', 'घर से काम की रिक्वेस्ट कैसे करूं?'],
      gu: ['Work from home કે on duty ની request કેવી રીતે કરવી?', 'wfh kevi rite levu', 'ઘરેથી કામ કરવાની રજૂઆત કેવી રીતે કરવી?'],
    },
    answer: {
      en: 'Open **Attendance > Attendance Requests > WFH & On Duty** and press **New request**. Choose the kind, the dates and the reason.',
      hi: '**Attendance > Attendance Requests > WFH & On Duty** kholein aur **New request** dabayein. Type, dates aur reason bharein.',
      gu: '**Attendance > Attendance Requests > WFH & On Duty** ખોલો અને **New request** દબાવો. પ્રકાર, તારીખો અને કારણ ભરો.',
    },
  },
  {
    id: 'partial-day', module: 'Attendance', access: 'all', path: '/attendance?tab=regularization&view=partial',
    questions: {
      en: ['How do I ask to come late or leave early?', 'partial day request', 'short leave for two hours'],
      hi: ['Late aane ya jaldi jaane ki permission kaise lu?', 'partial day request kaise kare', 'जल्दी जाने की अनुमति कैसे लूं?'],
      gu: ['મોડા આવવા કે વહેલા જવાની મંજૂરી કેવી રીતે લેવી?', 'vahela java mate request', 'મારે આજે વહેલું જવું છે'],
    },
    answer: {
      en: 'Open **Attendance > Attendance Requests > Partial Day** and press **Request partial day**. Fill in the date, time and reason.',
      hi: '**Attendance > Attendance Requests > Partial Day** kholein aur **Request partial day** dabayein. Date, time aur reason bharein.',
      gu: '**Attendance > Attendance Requests > Partial Day** ખોલો અને **Request partial day** દબાવો. તારીખ, સમય અને કારણ ભરો.',
    },
  },
  {
    id: 'overtime', module: 'Attendance', access: 'all', path: '/attendance?tab=regularization&view=overtime',
    questions: {
      en: ['How do I request overtime?', 'OT hours approval', 'I worked extra hours'],
      hi: ['Overtime ki request kaise karu?', 'extra ghante kaam kiya OT kaise milega', 'ओवरटाइम कैसे डालूं?'],
      gu: ['Overtime ની request કેવી રીતે કરવી?', 'vadhare kalak kam karyu OT kevi rite male', 'ઓવરટાઇમ કેવી રીતે નાખવો?'],
    },
    answer: {
      en: 'Open **Attendance > Attendance Requests > Overtime**. It also lists overtime you have not requested yet. Press **Request overtime** and send it for approval.',
      hi: '**Attendance > Attendance Requests > Overtime** kholein. Jo overtime abhi request nahi kiya wo bhi yahan dikhta hai. **Request overtime** dabakar approval ke liye bhejein.',
      gu: '**Attendance > Attendance Requests > Overtime** ખોલો. જે overtime હજી request નથી કર્યો તે પણ અહીં દેખાય છે. **Request overtime** દબાવીને મંજૂરી માટે મોકલો.',
    },
  },
  {
    id: 'attendance-history', module: 'Attendance', access: 'all', path: '/attendance',
    questions: {
      en: ['Where can I see my attendance history for the month?', 'see attendance of last month', 'attendance calendar'],
      hi: ['Is mahine ki meri attendance kahan dikhegi?', 'pichle mahine ki attendance dekhni hai', 'पूरे महीने की हाजिरी कहां देखूं?'],
      gu: ['આ મહિનાની મારી હાજરી ક્યાં જોવા મળશે?', 'mahina ni hajri kya jovi'],
    },
    answer: {
      en: 'Open **Attendance**. **Attendance Log** lists each day, and the **Calendar** tab shows the whole month.',
      hi: '**Attendance** kholein. **Attendance Log** me har din ki detail hai, aur **Calendar** tab me poora mahina dikhta hai.',
      gu: '**Attendance** ખોલો. **Attendance Log** માં દરેક દિવસની વિગત છે, અને **Calendar** tab માં આખો મહિનો દેખાય છે.',
    },
  },
  {
    id: 'leave-balance', module: 'Leave', access: 'all', path: '/leave', live: 'leave_balance',
    questions: {
      en: ['How many leaves do I have left?', 'my leave balance', 'how much paid leave is remaining'],
      hi: ['Meri kitni leave bachi hai?', 'bhai meri kitni chutti baki hai', 'मेरी कितनी छुट्टियां बची हैं?'],
      gu: ['મારી કેટલી રજા બાકી છે?', 'mari ketli raja baki che', 'મારું leave balance કેટલું છે?'],
    },
    answer: { en: 'Your leave balance:', hi: 'Aapka leave balance:', gu: 'તમારી બાકી રજાઓ:' },
  },
  {
    id: 'leave-status', module: 'Leave', access: 'all', path: '/leave', live: 'leave_requests',
    questions: {
      en: ['What is the status of my leave request?', 'is my leave approved', 'my recent leave requests'],
      hi: ['Meri leave approve hui kya?', 'leave request ka status kya hai', 'मेरी छुट्टी मंजूर हुई क्या?'],
      gu: ['મારી રજા મંજૂર થઈ?', 'mari raja approve thai ke nahi', 'મારી leave request નું status શું છે?'],
    },
    answer: { en: 'Your latest leave requests:', hi: 'Aapki latest leave requests:', gu: 'તમારી છેલ્લી leave requests:' },
  },
  {
    id: 'apply-leave', module: 'Leave', access: 'all', path: '/leave',
    questions: {
      en: ['How do I apply for leave?', 'request a day off', 'apply half day leave', 'I am sick and want leave tomorrow'],
      hi: ['Leave kaise apply karu?', 'kal chutti chahiye', 'half day ki chutti kaise lu', 'छुट्टी के लिए आवेदन कैसे करूं?'],
      gu: ['રજા માટે કેવી રીતે apply કરવું?', 'kale raja joie che', 'અડધા દિવસની રજા કેવી રીતે લેવી?', 'raja kevi rite mukvi'],
    },
    answer: {
      en: 'Open **Leaves** and press **Apply Leave**. Choose the leave type, Full Day or Half Day, the dates and a reason of at least 10 characters. The form shows the leave days before you send it.',
      hi: '**Leaves** kholein aur **Apply Leave** dabayein. Leave type, Full Day ya Half Day, dates aur kam se kam 10 characters ka reason bharein. Bhejne se pehle form leave days dikha deta hai.',
      gu: '**Leaves** ખોલો અને **Apply Leave** દબાવો. Leave type, Full Day કે Half Day, તારીખો અને ઓછામાં ઓછા 10 અક્ષરનું કારણ ભરો. મોકલતા પહેલા form માં leave days દેખાશે.',
    },
  },
  {
    id: 'cancel-leave', module: 'Leave', access: 'all', path: '/leave',
    questions: {
      en: ['How do I cancel or withdraw my leave?', 'I do not need the leave any more', 'cancel approved leave'],
      hi: ['Leave cancel ya withdraw kaise karu?', 'ab chutti nahi chahiye cancel karni hai', 'छुट्टी कैसे रद्द करूं?'],
      gu: ['રજા cancel કેવી રીતે કરવી?', 'have raja nathi joiti cancel karvi che', 'મંજૂર થયેલી રજા રદ કરવી છે'],
    },
    answer: {
      en: 'Open **Leaves** and find the request. A pending request can be withdrawn at once. For an approved leave that has not started, ask for cancellation there; an Admin decides it.',
      hi: '**Leaves** kholein aur apni request dhoondhein. Pending request turant withdraw ho jati hai. Approved leave jo shuru nahi hui, uske liye wahin se cancellation maangein; faisla Admin karta hai.',
      gu: '**Leaves** ખોલો અને તમારી request શોધો. Pending request તરત withdraw થાય છે. Approved રજા જે શરૂ નથી થઈ, તેના માટે ત્યાંથી cancellation માંગો; નિર્ણય Admin કરે છે.',
    },
  },
  {
    id: 'no-leave-policy', module: 'Leave', access: 'all', path: '/leave',
    questions: {
      en: ['Why can I not apply for leave?', 'apply leave button not working', 'you cannot apply for leave yet'],
      hi: ['Main leave apply kyun nahi kar pa raha?', 'apply leave ka button kaam nahi kar raha', 'छुट्टी अप्लाई क्यों नहीं हो रही?'],
      gu: ['હું રજા માટે apply કેમ નથી કરી શકતો?', 'apply leave thatu nathi', 'રજા કેમ apply થતી નથી?'],
    },
    answer: {
      en: 'Usually no leave policy is set on your profile, and an Admin has to add one. Otherwise the form shows the reason in red, such as too few days left, notice period or a missing attachment.',
      hi: 'Aksar wajah ye hoti hai ki aapki profile par leave policy set nahi hai; wo Admin lagata hai. Warna form me hi wajah dikhti hai, jaise balance kam, notice period ya attachment missing.',
      gu: 'મોટે ભાગે તમારી profile પર leave policy set નથી હોતી; તે Admin ઉમેરે છે. નહીંતર form માં જ કારણ દેખાય છે, જેમ કે balance ઓછું, notice period કે attachment બાકી.',
    },
  },
  {
    id: 'holidays', module: 'Calendar', access: 'all', path: '/calendar', live: 'holidays',
    questions: {
      en: ['When is the next holiday?', 'list of office holidays', 'is tomorrow a holiday'],
      hi: ['Agli holiday kab hai?', 'office ki chhuttiyon ki list', 'अगला अवकाश कब है?'],
      gu: ['આગામી holiday ક્યારે છે?', 'office ni jaher raja nu list', 'તહેવારની રજા ક્યારે છે?'],
    },
    answer: {
      en: 'Open **Calendar** and keep **Holidays** switched on. The **Dashboard** also shows the next holiday.',
      hi: '**Calendar** kholein aur **Holidays** on rakhein. **Dashboard** par bhi agli holiday dikhti hai.',
      gu: '**Calendar** ખોલો અને **Holidays** ચાલુ રાખો. **Dashboard** પર પણ આગામી holiday દેખાય છે.',
    },
  },
  {
    id: 'salary-slip', module: 'Salary', access: 'all', path: '/my-salary-slips',
    questions: {
      en: ['How do I download my salary slip?', 'payslip for last month', 'salary slip pdf'],
      hi: ['Meri salary slip kaise download karu?', 'pichle mahine ki payslip chahiye', 'सैलरी स्लिप कहां मिलेगी?'],
      gu: ['મારી salary slip કેવી રીતે download કરવી?', 'pagar slip kya malse', 'ગયા મહિનાની પગાર સ્લિપ જોઈએ છે'],
    },
    answer: {
      en: 'Open **My Salary Slips**, choose the month and view or download it. A month appears only after the company releases that slip.',
      hi: '**My Salary Slips** kholein, mahina chunein aur view ya download karein. Mahina tabhi dikhta hai jab company slip release kar de.',
      gu: '**My Salary Slips** ખોલો, મહિનો પસંદ કરો અને view કે download કરો. કંપની slip release કરે પછી જ મહિનો દેખાય છે.',
    },
  },
  {
    id: 'salary-problem', module: 'Salary', access: 'all', path: '/complaints',
    questions: {
      en: ['My salary is wrong or less. What should I do?', 'salary not received', 'wrong deduction in payslip'],
      hi: ['Salary kam ya galat aayi hai, kya karu?', 'salary nahi aayi', 'सैलरी गलत कटी है, क्या करूं?'],
      gu: ['પગાર ઓછો કે ખોટો આવ્યો છે, શું કરવું?', 'pagar nathi aavyo', 'પગારમાં ખોટી કપાત થઈ છે'],
    },
    answer: {
      en: 'First open the slip in **My Salary Slips** and compare the paid days, LOP days and deductions with your attendance. If it is still wrong, message your Admin or HR, or raise it from **Complaints**.',
      hi: 'Pehle **My Salary Slips** me slip kholkar paid days, LOP days aur deductions ko apni attendance se milayein. Phir bhi galat lage to Admin ya HR ko message karein, ya **Complaints** se likhein.',
      gu: 'પહેલા **My Salary Slips** માં slip ખોલીને paid days, LOP days અને deductions ને તમારી હાજરી સાથે સરખાવો. છતાં ખોટું લાગે તો Admin કે HR ને message કરો, અથવા **Complaints** માંથી લખો.',
    },
  },
  {
    id: 'add-expense', module: 'Expenses', access: 'all', path: '/expense',
    questions: {
      en: ['How do I submit an expense claim?', 'claim travel bill reimbursement', 'add a receipt for office expense'],
      hi: ['Expense claim kaise daalu?', 'petrol ka bill claim karna hai', 'खर्चे का बिल कैसे जमा करूं?'],
      gu: ['Expense claim કેવી રીતે મૂકવો?', 'petrol na bill na paisa kevi rite leva', 'ખર્ચનું બિલ કેવી રીતે મૂકવું?'],
    },
    answer: {
      en: 'Open **Expenses** and press **Add Expense**. Fill in the type, category, date and amount, add the receipt and press **Submit Claim**. **Save as Draft** keeps it for later.',
      hi: '**Expenses** kholein aur **Add Expense** dabayein. Type, category, date, amount bharein, receipt lagayein aur **Submit Claim** dabayein. Baad ke liye **Save as Draft** karein.',
      gu: '**Expenses** ખોલો અને **Add Expense** દબાવો. Type, category, તારીખ, રકમ ભરો, receipt ઉમેરો અને **Submit Claim** દબાવો. પછી માટે **Save as Draft** કરો.',
    },
  },
  {
    id: 'expense-status', module: 'Expenses', access: 'all', path: '/expense', live: 'expenses',
    questions: {
      en: ['When will my expense be paid? Where is its status?', 'expense claim rejected why', 'reimbursement pending'],
      hi: ['Mera expense ka paisa kab milega? Status kahan dikhega?', 'expense reject kyun hua', 'खर्चे का पैसा कब मिलेगा?'],
      gu: ['મારા expense ના પૈસા ક્યારે મળશે? Status ક્યાં?', 'expense reject kem thayu', 'ખર્ચના પૈસા ક્યારે મળશે?'],
    },
    answer: {
      en: 'Open **Expenses > My Expenses**. Each claim shows whether it is waiting, approved, rejected with a reason, or reimbursed. For a payment date, ask the person who approves claims.',
      hi: '**Expenses > My Expenses** kholein. Har claim par status dikhta hai: waiting, approved, rejected (reason ke saath) ya reimbursed. Payment ki date approver se poochein.',
      gu: '**Expenses > My Expenses** ખોલો. દરેક claim પર status દેખાય છે: waiting, approved, rejected (કારણ સાથે) કે reimbursed. Payment ની તારીખ approver ને પૂછો.',
    },
  },
  {
    id: 'raise-complaint', module: 'Complaints', access: 'all', path: '/complaints',
    questions: {
      en: ['How do I raise a complaint?', 'report a problem in the office', 'I want to complain about something'],
      hi: ['Complaint kaise karu?', 'office me problem hai shikayat karni hai', 'शिकायत कैसे दर्ज करूं?'],
      gu: ['ફરિયાદ કેવી રીતે કરવી?', 'mare fariyad karvi che', 'ઓફિસની સમસ્યા કોને કહેવી?'],
    },
    answer: {
      en: 'Open **Complaints** and press **Add Complaint**. Choose the type and priority, write the subject and description, add files if needed and press **Submit Complaint**.',
      hi: '**Complaints** kholein aur **Add Complaint** dabayein. Type aur priority chunein, subject aur description likhein, zaroorat ho to file lagayein aur **Submit Complaint** dabayein.',
      gu: '**Complaints** ખોલો અને **Add Complaint** દબાવો. Type અને priority પસંદ કરો, subject અને description લખો, જરૂર હોય તો file ઉમેરો અને **Submit Complaint** દબાવો.',
    },
  },
  {
    id: 'complaint-status', module: 'Complaints', access: 'all', path: '/complaints', live: 'complaints',
    questions: {
      en: ['What happened to my complaint?', 'reopen my complaint', 'complaint not resolved yet'],
      hi: ['Meri complaint ka kya hua?', 'complaint dobara kholni hai', 'मेरी शिकायत का स्टेटस क्या है?'],
      gu: ['મારી ફરિયાદનું શું થયું?', 'complaint fari kholvi che', 'મારી ફરિયાદ ક્યાં પહોંચી?'],
    },
    answer: {
      en: 'Open **Complaints > My Complaints** and open the complaint to see its status and history. When it is marked resolved you can confirm the resolution, or reopen it if the problem is still there.',
      hi: '**Complaints > My Complaints** me complaint kholkar status aur history dekhein. Resolved hone par aap confirm kar sakte hain, ya problem baki ho to reopen kar sakte hain.',
      gu: '**Complaints > My Complaints** માં complaint ખોલીને status અને history જુઓ. Resolved થાય ત્યારે તમે confirm કરી શકો, અથવા સમસ્યા બાકી હોય તો reopen કરી શકો.',
    },
  },
  {
    id: 'my-software', module: 'Licenses', access: 'all', path: '/licenses?tab=my',
    questions: {
      en: ['Which software is assigned to me, and how do I ask for more?', 'I need a software license', 'software not working report'],
      hi: ['Mujhe kaunsa software mila hai? Naya kaise maangu?', 'software license chahiye', 'सॉफ्टवेयर काम नहीं कर रहा, किसे बताऊं?'],
      gu: ['મને કયું software મળ્યું છે? નવું કેવી રીતે માંગવું?', 'software license joie che', 'સોફ્ટવેર ચાલતું નથી, કોને કહેવું?'],
    },
    answer: {
      en: 'Open **Licenses**. **My Software** lists what you have. To ask for new software, or when something does not work, press **Request Software or Report a Problem**.',
      hi: '**Licenses** kholein. **My Software** me aapke software ki list hai. Naya software maangne ya kharabi batane ke liye **Request Software or Report a Problem** dabayein.',
      gu: '**Licenses** ખોલો. **My Software** માં તમારા software ની યાદી છે. નવું software માંગવા કે ખામી જણાવવા **Request Software or Report a Problem** દબાવો.',
    },
  },
  {
    id: 'self-review', module: 'Performance', access: 'all', path: '/performance',
    questions: {
      en: ['How do I fill my self review?', 'performance review form', 'submit appraisal'],
      hi: ['Self review kaise bharu?', 'performance form kaise submit kare', 'परफॉर्मेंस रिव्यू कैसे भरूं?'],
      gu: ['Self review કેવી રીતે ભરવો?', 'performance form kevi rite bharvu', 'પરફોર્મન્સ રિવ્યુ કેવી રીતે ભરવો?'],
    },
    answer: {
      en: 'Open **Performance > Self Review** while the review is open and press **Fill Review**. You can **Save Draft**. After **Submit Review** it is locked and only an Admin can open it again.',
      hi: 'Review khula ho tab **Performance > Self Review** kholein aur **Fill Review** dabayein. **Save Draft** kar sakte hain. **Submit Review** ke baad lock ho jata hai, phir sirf Admin khol sakta hai.',
      gu: 'Review ચાલુ હોય ત્યારે **Performance > Self Review** ખોલો અને **Fill Review** દબાવો. **Save Draft** કરી શકો. **Submit Review** પછી lock થઈ જાય છે, પછી ફક્ત Admin ખોલી શકે.',
    },
  },
  {
    id: 'kb-find', module: 'Knowledge Base', access: 'all', path: '/knowledge-base',
    questions: {
      en: ['Where are the company policies and guides?', 'find a knowledge base article', 'read company rules'],
      hi: ['Company ki policy aur guides kahan hai?', 'company ke rules kahan padhu', 'कंपनी के नियम कहां मिलेंगे?'],
      gu: ['કંપનીની policy અને guides ક્યાં છે?', 'company na niyam kya vanchva', 'કંપનીના નિયમો ક્યાં મળશે?'],
    },
    answer: {
      en: 'Open **Knowledge Base** and search by a word, or choose a category. You see the articles meant for you. Where an article asks for it, confirm with **I have read and understood**.',
      hi: '**Knowledge Base** kholein aur koi word search karein ya category chunein. Aapko wahi articles dikhenge jo aapke liye hain. Jahan maanga ho, **I have read and understood** se confirm karein.',
      gu: '**Knowledge Base** ખોલો અને શબ્દ search કરો અથવા category પસંદ કરો. તમારા માટેના articles જ દેખાશે. જ્યાં માંગ્યું હોય ત્યાં **I have read and understood** થી confirm કરો.',
    },
  },
  {
    id: 'kb-write', module: 'Knowledge Base', access: 'all', path: '/knowledge-base',
    questions: {
      en: ['How do I write a knowledge base article?', 'create a new guide', 'submit article for approval'],
      hi: ['Knowledge Base me article kaise likhu?', 'naya guide banana hai', 'नया आर्टिकल कैसे लिखें?'],
      gu: ['Knowledge Base માં article કેવી રીતે લખવો?', 'navi guide banavvi che', 'નવો લેખ કેવી રીતે લખવો?'],
    },
    answer: {
      en: 'If your role may write articles, **Knowledge Base** shows **New Article**. Write it, choose the category and audience, then press **Submit for approval**. Readers see it after approval.',
      hi: 'Agar aapke role ko article likhne ki permission hai, to **Knowledge Base** me **New Article** dikhega. Likhkar category aur audience chunein, phir **Submit for approval** dabayein. Approval ke baad sabko dikhega.',
      gu: 'તમારા role ને article લખવાની મંજૂરી હોય તો **Knowledge Base** માં **New Article** દેખાશે. લખીને category અને audience પસંદ કરો, પછી **Submit for approval** દબાવો. મંજૂરી પછી વાચકોને દેખાશે.',
    },
  },
  {
    id: 'message-someone', module: 'Messenger', access: 'all', path: '/messenger',
    questions: {
      en: ['How do I chat with a colleague or send a file?', 'message someone', 'share a photo in chat'],
      hi: ['Kisi ko message ya file kaise bheju?', 'colleague se chat karni hai', 'किसी को मैसेज कैसे भेजूं?'],
      gu: ['કોઈને message કે file કેવી રીતે મોકલવી?', 'colleague sathe chat karvi che', 'કોઈને મેસેજ કેવી રીતે મોકલવો?'],
    },
    answer: {
      en: 'Open **Messenger**, press **New chat** and choose the person. Type and press Enter to send. Use **Attach file** or drop a file in the chat to share it.',
      hi: '**Messenger** kholein, **New chat** dabayein aur person chunein. Type karke Enter dabayein. File ke liye **Attach file** dabayein ya file chat me drop karein.',
      gu: '**Messenger** ખોલો, **New chat** દબાવો અને વ્યક્તિ પસંદ કરો. લખીને Enter દબાવો. File માટે **Attach file** દબાવો અથવા file chat માં drop કરો.',
    },
  },
  {
    id: 'create-group', module: 'Messenger', access: 'all', path: '/messenger',
    questions: {
      en: ['How do I create a group chat?', 'add members to group', 'leave a group'],
      hi: ['Group chat kaise banau?', 'group me member add karna hai', 'ग्रुप कैसे बनाएं?'],
      gu: ['Group chat કેવી રીતે બનાવવી?', 'group ma member add karva che', 'ગ્રુપ કેવી રીતે બનાવવું?'],
    },
    answer: {
      en: 'In **Messenger** press **New group**, name it, choose the members and press **Create group**. Open **Chat info** later to add members or leave the group.',
      hi: '**Messenger** me **New group** dabayein, naam dein, members chunein aur **Create group** dabayein. Baad me member add karne ya group chhodne ke liye **Chat info** kholein.',
      gu: '**Messenger** માં **New group** દબાવો, નામ આપો, members પસંદ કરો અને **Create group** દબાવો. પછી member ઉમેરવા કે group છોડવા **Chat info** ખોલો.',
    },
  },
  {
    id: 'delete-message', module: 'Messenger', access: 'all', path: '/messenger',
    questions: {
      en: ['How do I delete, edit or star a message?', 'delete message for everyone', 'pin or mute a chat'],
      hi: ['Message delete, edit ya star kaise karu?', 'galti se message chala gaya hatana hai', 'मैसेज कैसे डिलीट करूं?'],
      gu: ['Message delete, edit કે star કેવી રીતે કરવો?', 'bhul thi message moklai gayo delete karvo che', 'મેસેજ કેવી રીતે ડિલીટ કરવો?'],
    },
    answer: {
      en: 'Open the actions of the message to edit, copy, forward, star or delete it (**Delete for me** or **Delete for everyone**). Pin, mute and archive are in the actions of the chat.',
      hi: 'Message ke actions kholein: edit, copy, forward, star ya delete (**Delete for me** ya **Delete for everyone**). Pin, mute aur archive chat ke actions me hain.',
      gu: 'Message ના actions ખોલો: edit, copy, forward, star કે delete (**Delete for me** અથવા **Delete for everyone**). Pin, mute અને archive chat ના actions માં છે.',
    },
  },
  {
    id: 'create-meeting', module: 'Calendar', access: 'all', path: '/calendar',
    questions: {
      en: ['How do I schedule a meeting with a Google Meet link?', 'create a calendar event', 'invite people to a meeting'],
      hi: ['Google Meet ke saath meeting kaise schedule karu?', 'calendar me meeting banani hai', 'मीटिंग कैसे बनाएं?'],
      gu: ['Google Meet સાથે meeting કેવી રીતે ગોઠવવી?', 'meeting kevi rite banavvi', 'મીટિંગ કેવી રીતે ગોઠવવી?'],
    },
    answer: {
      en: 'Open **Calendar**, press **Create** or choose a time, and pick a meeting. Add the title, time and people, then use **Add Google Meet video conferencing** for a video link and save.',
      hi: '**Calendar** kholein, **Create** dabayein ya time chunein, aur meeting chunein. Title, time aur log add karein, video ke liye **Add Google Meet video conferencing** use karein aur save karein.',
      gu: '**Calendar** ખોલો, **Create** દબાવો અથવા સમય પસંદ કરો, અને meeting પસંદ કરો. Title, સમય અને લોકો ઉમેરો, video માટે **Add Google Meet video conferencing** વાપરો અને save કરો.',
    },
  },
  {
    id: 'reminder-note', module: 'Calendar', access: 'all', path: '/calendar',
    questions: {
      en: ['How do I add a reminder or note in the calendar?', 'set a reminder', 'write a note for a day'],
      hi: ['Calendar me reminder ya note kaise add karu?', 'reminder lagana hai', 'रिमाइंडर कैसे लगाएं?'],
      gu: ['Calendar માં reminder કે note કેવી રીતે ઉમેરવી?', 'reminder mukvu che', 'રિમાઇન્ડર કેવી રીતે મૂકવું?'],
    },
    answer: {
      en: 'Open **Calendar**, press **Create** or choose the day, and pick Reminder or Note. Write it and save.',
      hi: '**Calendar** kholein, **Create** dabayein ya din chunein, aur Reminder ya Note chunein. Likhkar save karein.',
      gu: '**Calendar** ખોલો, **Create** દબાવો અથવા દિવસ પસંદ કરો, અને Reminder કે Note પસંદ કરો. લખીને save કરો.',
    },
  },
  {
    id: 'get-help', module: 'Support', access: 'all', path: '/support',
    questions: {
      en: ['Who can help me with the app?', 'contact admin or HR', 'app has an error'],
      hi: ['App me problem hai, kisse baat karu?', 'admin ya HR se contact karna hai', 'ऐप में दिक्कत है, किससे बात करूं?'],
      gu: ['એપમાં તકલીફ છે, કોને કહેવું?', 'admin ke HR no contact karvo che', 'એપમાં મદદ કોણ કરશે?'],
    },
    answer: {
      en: 'Open **Support**. Press **Copy details** there and send them to your Admin or HR in **Messenger** with what went wrong. A screenshot helps.',
      hi: '**Support** kholein. Wahan **Copy details** dabakar Admin ya HR ko **Messenger** me bhejein aur problem likhein. Screenshot bhi bhej dein.',
      gu: '**Support** ખોલો. ત્યાં **Copy details** દબાવીને Admin કે HR ને **Messenger** માં મોકલો અને તકલીફ લખો. Screenshot પણ મોકલો.',
    },
  },
  {
    id: 'email-account', module: 'Account', access: 'campaigns', path: '/settings/email',
    questions: {
      en: ['How do I connect my email account?', 'connect mailbox', 'send campaign emails from my address'],
      hi: ['Apna email account kaise connect karu?', 'mailbox jodna hai', 'अपना ईमेल कैसे जोड़ूं?'],
      gu: ['મારું email account કેવી રીતે connect કરવું?', 'mailbox jodvu che', 'મારો ઈમેલ કેવી રીતે જોડવો?'],
    },
    answer: {
      en: 'Open **Email account** from your photo at the top right, enter your mailbox address and password, and press **Connect**. Campaign emails then go out from your own address.',
      hi: 'Upar right me apni photo se **Email account** kholein, mailbox ka address aur password daalein, aur **Connect** dabayein. Phir campaign emails aapke address se jayenge.',
      gu: 'ઉપર જમણી બાજુ તમારા ફોટા પરથી **Email account** ખોલો, mailbox નું address અને password લખો, અને **Connect** દબાવો. પછી campaign emails તમારા address પરથી જશે.',
    },
  },
  {
    id: 'attendance-month', module: 'Attendance', access: 'all', path: '/attendance', live: 'attendance_month',
    questions: {
      en: ['How many days was I present or absent this month?', 'my absent days and half days', 'what is my shift timing'],
      hi: ['Is mahine me kitne din present ya absent raha?', 'mere absent aur half day kitne hai', 'meri shift ka time kya hai'],
      gu: ['આ મહિને હું કેટલા દિવસ હાજર કે ગેરહાજર રહ્યો?', 'mara absent ane half day ketla che', 'મારી shift નો સમય શું છે?'],
    },
    answer: { en: 'Your attendance this month:', hi: 'Is mahine ki aapki attendance:', gu: 'આ મહિનાની તમારી હાજરી:' },
  },
  {
    id: 'my-meetings', module: 'Calendar', access: 'all', path: '/calendar', live: 'meetings',
    questions: {
      en: ['Which meetings do I have this week?', 'my meetings today', 'when is my next meeting', 'is there any meeting for me'],
      hi: ['Is week meri kaunsi meetings hain?', 'aaj meri meeting hai kya', 'meri agli meeting kab hai', 'आज मेरी कोई मीटिंग है?'],
      gu: ['આ week મારી કઈ meetings છે?', 'aaje mari meeting che', 'આજે મારી કોઈ મીટિંગ છે?'],
    },
    answer: { en: 'Your next meetings:', hi: 'Aapki agli meetings:', gu: 'તમારી આગામી meetings:' },
  },
  {
    id: 'unread', module: 'Getting started', access: 'all', path: '/', live: 'unread',
    questions: {
      en: ['Do I have unread messages or notifications?', 'how many unread messages', 'any new message for me'],
      hi: ['Mere kitne unread message aur notification hain?', 'unread message kitne hai', 'मेरे कितने मैसेज unread हैं?'],
      gu: ['મારા કેટલા unread message અને notification છે?', 'unread message ketla che', 'મારા unread મેસેજ કેટલા છે?'],
    },
    answer: { en: 'Unread for you:', hi: 'Aapke unread:', gu: 'તમારા unread:' },
  },
  {
    id: 'my-details', module: 'Getting started', access: 'all', path: '/profile', live: 'my_profile',
    questions: {
      en: ['What is my employee code, and who is my manager?', 'my joining date', 'my department and designation'],
      hi: ['Mera employee code kya hai aur manager kaun hai?', 'meri joining date kya hai', 'मेरा मैनेजर कौन है?'],
      gu: ['મારો employee code શું છે અને manager કોણ છે?', 'mari joining date kai che', 'મારો મેનેજર કોણ છે?'],
    },
    answer: { en: 'Your details in the app:', hi: 'App me aapki details:', gu: 'એપમાં તમારી વિગતો:' },
  },
  {
    id: 'my-salary', module: 'Salary', access: 'all', path: '/my-salary-slips', live: 'salary_slips',
    questions: {
      en: ['What was my last salary?', 'how much salary did I get', 'my net salary', 'see my salary'],
      hi: ['Meri last salary kitni thi?', 'meri salary kitni hai', 'mujhe kitni salary mili', 'मेरी सैलरी कितनी है?'],
      gu: ['મારો છેલ્લો પગાર કેટલો હતો?', 'maro pagar ketlo che', 'મારો પગાર કેટલો છે?'],
    },
    answer: { en: 'Your released salary:', hi: 'Aapki released salary:', gu: 'તમારો release થયેલો પગાર:' },
  },
];

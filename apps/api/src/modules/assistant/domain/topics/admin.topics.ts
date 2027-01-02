import type { HelpTopic } from '../help-topic';

/** Screens only an Admin can open. */
export const ADMIN_TOPICS: HelpTopic[] = [
  {
    id: 'add-employee', module: 'Employees', access: 'admin', path: '/admin/employees/new',
    questions: {
      en: ['How do I add a new employee?', 'create login for new joiner', 'import employees from excel'],
      hi: ['Naya employee kaise add karu?', 'naye bande ka login banana hai', 'नया कर्मचारी कैसे जोड़ूं?'],
      gu: ['નવો employee કેવી રીતે ઉમેરવો?', 'nava mansa nu login banavvu che', 'નવા કર્મચારીને કેવી રીતે ઉમેરવો?'],
    },
    answer: {
      en: 'Open **Admin > People > All Employees** and press **Add Employee**. Fill in the details, department, designation, shift and leave policy, then press **Save Employee**. The login goes to the office email.',
      hi: '**Admin > People > All Employees** kholein aur **Add Employee** dabayein. Details, department, designation, shift aur leave policy bharkar **Save Employee** dabayein. Login office email par jata hai.',
      gu: '**Admin > People > All Employees** ખોલો અને **Add Employee** દબાવો. Details, department, designation, shift અને leave policy ભરીને **Save Employee** દબાવો. Login office email પર જાય છે.',
    },
  },
  {
    id: 'deactivate-employee', module: 'Employees', access: 'admin', path: '/admin/employees',
    questions: {
      en: ['How do I deactivate an employee or reset their password?', 'employee left the company', 'employee cannot log in, give new password'],
      hi: ['Employee ko deactivate ya uska password reset kaise karu?', 'employee ne company chhod di', 'कर्मचारी ने नौकरी छोड़ दी, क्या करूं?'],
      gu: ['Employee ને deactivate કે તેનો password reset કેવી રીતે કરવો?', 'employee e company chodi didhi', 'કર્મચારીએ નોકરી છોડી દીધી, શું કરવું?'],
    },
    answer: {
      en: 'Open the employee from **All Employees**. The password reset there makes a temporary password. Deactivate asks for a date and a reason, and warns you about what is still assigned to the person.',
      hi: '**All Employees** se employee kholein. Wahan password reset se temporary password banta hai. Deactivate me date aur reason dena hota hai, aur jo kaam uske naam hai uski warning aati hai.',
      gu: '**All Employees** માંથી employee ખોલો. ત્યાં password reset થી temporary password બને છે. Deactivate માં તારીખ અને કારણ આપવું પડે, અને તેના નામે બાકી કામની ચેતવણી આવે છે.',
    },
  },
  {
    id: 'departments', module: 'Employees', access: 'admin', path: '/departments',
    questions: {
      en: ['How do I add a department or designation?', 'who gets admin rights', 'change the role of an employee'],
      hi: ['Department ya designation kaise add karu?', 'kisi ko admin banana hai', 'नया विभाग कैसे बनाएं?'],
      gu: ['Department કે designation કેવી રીતે ઉમેરવું?', 'koi ne admin banavvo che', 'નવો વિભાગ કેવી રીતે બનાવવો?'],
    },
    answer: {
      en: 'Open **Admin > People > Department** to add departments and their designations. A designation can be marked as an admin one; anyone with it can manage the organisation, so give it with care.',
      hi: '**Admin > People > Department** me departments aur designations add karein. Designation ko admin mark kiya ja sakta hai; jiske paas wo ho, wo poora organisation manage kar sakta hai, isliye soch kar dein.',
      gu: '**Admin > People > Department** માં departments અને designations ઉમેરો. Designation ને admin mark કરી શકાય; જેની પાસે તે હોય તે આખું organisation manage કરી શકે, તેથી વિચારીને આપો.',
    },
  },
  {
    id: 'approve-leave', module: 'Leave', access: 'admin', path: '/leave?tab=requests',
    questions: {
      en: ['How do I approve or reject leave requests?', 'pending leave approvals', 'add leave for an employee'],
      hi: ['Leave request approve ya reject kaise karu?', 'pending chutti approve karni hai', 'छुट्टी कैसे मंजूर करूं?'],
      gu: ['Leave request approve કે reject કેવી રીતે કરવી?', 'baki raja approve karvi che', 'રજા કેવી રીતે મંજૂર કરવી?'],
    },
    answer: {
      en: 'Open **Leaves > Leave Requests**, press **Review** on a request, check the balance and who else is away, then approve or reject it with remarks.',
      hi: '**Leaves > Leave Requests** kholein, request par **Review** dabayein, balance aur us din kaun nahi hai dekhein, phir remarks ke saath approve ya reject karein.',
      gu: '**Leaves > Leave Requests** ખોલો, request પર **Review** દબાવો, balance અને તે દિવસે કોણ નથી તે જુઓ, પછી remarks સાથે approve કે reject કરો.',
    },
  },
  {
    id: 'adjust-leave', module: 'Leave', access: 'admin', path: '/leave?tab=balances',
    questions: {
      en: ['How do I adjust leave balance or set the leave policy?', 'credit leave to an employee', 'leave types and policy settings'],
      hi: ['Leave balance adjust ya policy set kaise karu?', 'employee ko extra leave deni hai', 'छुट्टी का बैलेंस कैसे बदलूं?'],
      gu: ['Leave balance adjust કે policy set કેવી રીતે કરવી?', 'employee ne vadhare raja aapvi che', 'રજાનું બેલેન્સ કેવી રીતે બદલવું?'],
    },
    answer: {
      en: 'Open **Leaves > Balances** and press **Adjust** on the employee to credit or debit days. Leave types, policies and the leave year are in **Settings > Leave Settings**.',
      hi: '**Leaves > Balances** me employee par **Adjust** dabakar din credit ya debit karein. Leave types, policies aur leave year **Settings > Leave Settings** me hain.',
      gu: '**Leaves > Balances** માં employee પર **Adjust** દબાવીને દિવસ credit કે debit કરો. Leave types, policies અને leave year **Settings > Leave Settings** માં છે.',
    },
  },
  {
    id: 'attendance-settings', module: 'Attendance', access: 'admin', path: '/admin/attendance-settings',
    questions: {
      en: ['How do I set shifts, holidays, weekly offs or office locations?', 'add a holiday for the company', 'biometric device setup', 'assign shift to employee'],
      hi: ['Shift, holiday, weekly off ya office location kaise set karu?', 'company ki holiday add karni hai', 'शिफ्ट और छुट्टी कैसे सेट करूं?'],
      gu: ['Shift, holiday, weekly off કે office location કેવી રીતે set કરવું?', 'company ni holiday umervi che', 'શિફ્ટ અને રજાના દિવસ કેવી રીતે ગોઠવવા?'],
    },
    answer: {
      en: 'Open **Admin > Time & Leave > Attendance Management**. Shifts, working days, holidays, offices, devices, penalties and request rules are all there. Daily shifts are in **Attendance > Shift Roster**.',
      hi: '**Admin > Time & Leave > Attendance Management** kholein. Shifts, working days, holidays, offices, devices, penalties aur request rules sab wahin hain. Roz ki shift **Attendance > Shift Roster** me hai.',
      gu: '**Admin > Time & Leave > Attendance Management** ખોલો. Shifts, working days, holidays, offices, devices, penalties અને request rules બધું ત્યાં છે. રોજની shift **Attendance > Shift Roster** માં છે.',
    },
  },
  {
    id: 'attendance-reports', module: 'Attendance', access: 'admin', path: '/attendance/reports',
    questions: {
      en: ['Where is the attendance report of all employees?', 'who is absent today', 'download monthly attendance register'],
      hi: ['Sab employees ki attendance report kahan hai?', 'aaj kaun absent hai', 'सबकी हाजिरी की रिपोर्ट कहां है?'],
      gu: ['બધા employees ની હાજરીનો report ક્યાં છે?', 'aaje kon gerhajar che', 'બધાની હાજરીનો રિપોર્ટ ક્યાં છે?'],
    },
    answer: {
      en: 'Open the **Attendance Register** for each day, or **Attendance Reports** for daily, monthly and employee-wise reports. Use **Export** to download. **Attendance > Analytics** shows the trends.',
      hi: 'Har din ke liye **Attendance Register**, aur daily, monthly, employee-wise report ke liye **Attendance Reports** kholein. **Export** se download karein. Trends **Attendance > Analytics** me hain.',
      gu: 'દરેક દિવસ માટે **Attendance Register**, અને daily, monthly, employee-wise report માટે **Attendance Reports** ખોલો. **Export** થી download કરો. Trends **Attendance > Analytics** માં છે.',
    },
  },
  {
    id: 'run-payroll', module: 'Payroll', access: 'admin', path: '/admin/payroll',
    questions: {
      en: ['How do I run payroll and release salary slips?', 'start salary processing for this month', 'lock payroll', 'publish payslips'],
      hi: ['Payroll kaise chalau aur salary slip release karu?', 'is mahine ki salary banani hai', 'सैलरी कैसे बनाएं?'],
      gu: ['Payroll કેવી રીતે ચલાવવું અને salary slip release કરવી?', 'aa mahina no pagar banavvo che', 'પગાર કેવી રીતે બનાવવો?'],
    },
    answer: {
      en: 'Open **Admin > Finance > Salary & Payroll** and press **Start payroll** for the month. Check each employee, add adjustments, then **Lock Payroll**. Use **Generate Slips** and **Publish Selected Slips**, and **Mark as Paid** after paying.',
      hi: '**Admin > Finance > Salary & Payroll** me us mahine par **Start payroll** dabayein. Har employee check karein, adjustments daalein, phir **Lock Payroll**. Uske baad **Generate Slips**, **Publish Selected Slips**, aur payment ke baad **Mark as Paid**.',
      gu: '**Admin > Finance > Salary & Payroll** માં તે મહિના પર **Start payroll** દબાવો. દરેક employee તપાસો, adjustments ઉમેરો, પછી **Lock Payroll**. ત્યાર બાદ **Generate Slips**, **Publish Selected Slips**, અને ચુકવણી પછી **Mark as Paid**.',
    },
  },
  {
    id: 'approve-expense', module: 'Expenses', access: 'admin', path: '/expense?tab=claims',
    questions: {
      en: ['How do I approve expense claims and mark them paid?', 'reject an expense', 'reimburse with salary'],
      hi: ['Expense claim approve aur paid kaise karu?', 'expense reject karna hai', 'खर्चे का क्लेम कैसे मंजूर करूं?'],
      gu: ['Expense claim approve અને paid કેવી રીતે કરવો?', 'expense reject karvo che', 'ખર્ચનો ક્લેમ કેવી રીતે મંજૂર કરવો?'],
    },
    answer: {
      en: 'Open **Expenses > Expense Claims**, open a claim, check the receipt and press **Approve** or **Reject** with a reason. In **Reimbursement** pay it with **Mark as Reimbursed** or **Add to payroll**.',
      hi: '**Expenses > Expense Claims** me claim kholein, receipt dekhein aur **Approve** ya reason ke saath **Reject** karein. **Reimbursement** me **Mark as Reimbursed** ya **Add to payroll** se payment karein.',
      gu: '**Expenses > Expense Claims** માં claim ખોલો, receipt જુઓ અને **Approve** અથવા કારણ સાથે **Reject** કરો. **Reimbursement** માં **Mark as Reimbursed** અથવા **Add to payroll** થી ચુકવો.',
    },
  },
  {
    id: 'manage-complaints', module: 'Complaints', access: 'admin', path: '/complaints?tab=manage',
    questions: {
      en: ['How do I assign and close complaints of employees?', 'complaint handler change', 'complaint reports'],
      hi: ['Employees ki complaint assign aur close kaise karu?', 'complaint ka handler badalna hai', 'शिकायत किसी को कैसे सौंपूं?'],
      gu: ['Employees ની complaint assign અને close કેવી રીતે કરવી?', 'complaint no handler badalvo che', 'ફરિયાદ કોઈને કેવી રીતે સોંપવી?'],
    },
    answer: {
      en: 'Open **Complaints > Manage Complaints**, open a complaint and press **Accept & Assign** to choose the handler and target date. After the resolution is recorded, close it. Trends are in **Reports**.',
      hi: '**Complaints > Manage Complaints** me complaint kholein aur **Accept & Assign** se handler aur target date chunein. Resolution likhne ke baad close karein. Trends **Reports** me hain.',
      gu: '**Complaints > Manage Complaints** માં complaint ખોલો અને **Accept & Assign** થી handler અને target date પસંદ કરો. Resolution લખ્યા પછી close કરો. Trends **Reports** માં છે.',
    },
  },
  {
    id: 'recruitment', module: 'Recruitment', access: 'admin', path: '/recruitment',
    questions: {
      en: ['How do I add a candidate and convert them to an employee?', 'start onboarding of selected candidate', 'mark candidate rejected'],
      hi: ['Candidate kaise add karu aur employee banau?', 'interview wale candidate ko select karna hai', 'उम्मीदवार को कर्मचारी कैसे बनाएं?'],
      gu: ['Candidate કેવી રીતે ઉમેરવો અને employee બનાવવો?', 'candidate ne select karvo che', 'ઉમેદવારને કર્મચારી કેવી રીતે બનાવવો?'],
    },
    answer: {
      en: 'Open **Admin > People > Recruitment** and press **Add Candidate**. Change the stage as interviews go on and use **Mark Decision**. For a selected person press **Start Onboarding**, then **Convert to Employee**.',
      hi: '**Admin > People > Recruitment** me **Add Candidate** dabayein. Interview ke saath stage badlein aur **Mark Decision** karein. Selected ke liye **Start Onboarding**, phir **Convert to Employee** dabayein.',
      gu: '**Admin > People > Recruitment** માં **Add Candidate** દબાવો. Interview સાથે stage બદલો અને **Mark Decision** કરો. Selected માટે **Start Onboarding**, પછી **Convert to Employee** દબાવો.',
    },
  },
  {
    id: 'create-project', module: 'Projects', access: 'admin', path: '/projects',
    questions: {
      en: ['How do I create a project and set its manager?', 'new project for a client', 'change the project manager'],
      hi: ['Naya project kaise banau aur manager set karu?', 'project ka PM badalna hai', 'नया प्रोजेक्ट कैसे बनाएं?'],
      gu: ['નવો project કેવી રીતે બનાવવો અને manager મૂકવો?', 'project no PM badalvo che', 'નવો પ્રોજેક્ટ કેવી રીતે બનાવવો?'],
    },
    answer: {
      en: 'Open **Projects** and press **Create project**. Fill in the client, manager, team and dates. To change the manager later, use **Change PM** on the project.',
      hi: '**Projects** kholein aur **Create project** dabayein. Client, manager, team aur dates bharein. Baad me manager badalne ke liye project par **Change PM** use karein.',
      gu: '**Projects** ખોલો અને **Create project** દબાવો. Client, manager, team અને તારીખો ભરો. પછી manager બદલવા project પર **Change PM** વાપરો.',
    },
  },
  {
    id: 'manage-licenses', module: 'Licenses', access: 'admin', path: '/licenses',
    questions: {
      en: ['How do I add software and assign license seats?', 'renew a software license', 'remove license from employee'],
      hi: ['Software kaise add karu aur seat kisi ko kaise du?', 'software license renew karna hai', 'सॉफ्टवेयर लाइसेंस किसी को कैसे दूं?'],
      gu: ['Software કેવી રીતે ઉમેરવું અને seat કેવી રીતે આપવી?', 'software license renew karvu che', 'સોફ્ટવેર લાઇસન્સ કોઈને કેવી રીતે આપવું?'],
    },
    answer: {
      en: 'Open **Licenses > Software Register**. **Add Software** registers one. On its page use **Assign Seats**, **Revoke / Transfer** and **Renew New Term**.',
      hi: '**Licenses > Software Register** kholein. **Add Software** se register karein. Uske page par **Assign Seats**, **Revoke / Transfer** aur **Renew New Term** hain.',
      gu: '**Licenses > Software Register** ખોલો. **Add Software** થી register કરો. તેના page પર **Assign Seats**, **Revoke / Transfer** અને **Renew New Term** છે.',
    },
  },
  {
    id: 'performance-cycle', module: 'Performance', access: 'admin', path: '/admin/settings/performance',
    questions: {
      en: ['How do I start a performance review cycle and set its questions?', 'open a submitted review again', 'final ratings of employees'],
      hi: ['Performance cycle aur questions kaise set karu?', 'submit hua review wapas kholna hai', 'परफॉर्मेंस साइकिल कैसे शुरू करूं?'],
      gu: ['Performance cycle અને questions કેવી રીતે set કરવા?', 'submit thayelo review fari kholvo che', 'પરફોર્મન્સ સાયકલ કેવી રીતે શરૂ કરવી?'],
    },
    answer: {
      en: 'In **Settings** use **Cycle Master** for the dates and **Question Master** for the form. Results are in **Performance > Rating Summary**, where a submitted review can be opened again.',
      hi: '**Settings** me dates ke liye **Cycle Master** aur form ke liye **Question Master** hai. Results **Performance > Rating Summary** me hain, wahin submit hua review dobara khul sakta hai.',
      gu: '**Settings** માં તારીખો માટે **Cycle Master** અને form માટે **Question Master** છે. Results **Performance > Rating Summary** માં છે, ત્યાં submit થયેલો review ફરી ખોલી શકાય.',
    },
  },
  {
    id: 'kb-approve', module: 'Knowledge Base', access: 'admin', path: '/knowledge-base',
    questions: {
      en: ['How do I approve knowledge base articles?', 'publish an article', 'who has read the policy'],
      hi: ['Knowledge Base ke article approve kaise karu?', 'article publish karna hai', 'आर्टिकल कैसे मंजूर करूं?'],
      gu: ['Knowledge Base ના article approve કેવી રીતે કરવા?', 'article publish karvo che', 'લેખ કેવી રીતે મંજૂર કરવો?'],
    },
    answer: {
      en: 'Open **Knowledge Base** and press **Approvals**. Read the article, then **Approve & Publish** or **Reject & Return** with feedback. Categories are in **Settings**.',
      hi: '**Knowledge Base** me **Approvals** dabayein. Article padhkar **Approve & Publish**, ya feedback ke saath **Reject & Return** karein. Categories **Settings** me hain.',
      gu: '**Knowledge Base** માં **Approvals** દબાવો. Article વાંચીને **Approve & Publish**, અથવા feedback સાથે **Reject & Return** કરો. Categories **Settings** માં છે.',
    },
  },
  {
    id: 'network-access', module: 'Settings', access: 'admin', path: '/admin/settings/network-access',
    questions: {
      en: ['How do I allow the app only from the office network?', 'add office IP address', 'give an employee work from home access'],
      hi: ['App ko sirf office network se kaise chalau?', 'office ka IP add karna hai', 'ऐप सिर्फ ऑफिस से कैसे चले?'],
      gu: ['App ને ફક્ત office network પરથી કેવી રીતે ચલાવવી?', 'office nu IP umervu che', 'એપ ફક્ત ઓફિસમાંથી કેવી રીતે ચાલે?'],
    },
    answer: {
      en: 'Open **Settings > Network access**, add the office network and turn the rule on. Employees who work from home get **Work from home access** on their employee page.',
      hi: '**Settings > Network access** me office network add karke rule on karein. Ghar se kaam karne walon ko employee page par **Work from home access** dein.',
      gu: '**Settings > Network access** માં office network ઉમેરીને rule ચાલુ કરો. ઘરેથી કામ કરનારને employee page પર **Work from home access** આપો.',
    },
  },
  {
    id: 'settings-masters', module: 'Settings', access: 'admin', path: '/admin/settings/employment-types',
    questions: {
      en: ['Where do I change dropdown values and app settings?', 'add lead source or task type', 'master data', 'client portal login'],
      hi: ['Dropdown ki values aur app settings kahan badlu?', 'master me nayi entry add karni hai', 'ऐप की सेटिंग कहां है?'],
      gu: ['Dropdown ની values અને app settings ક્યાં બદલવી?', 'master ma navi entry umervi che', 'એપની સેટિંગ ક્યાં છે?'],
    },
    answer: {
      en: 'Open **Admin > Settings** and search for the list you need, such as Task Types, Lead Sources, Break Types, Expense Settings or Client logins.',
      hi: '**Admin > Settings** kholein aur jo list chahiye use search karein, jaise Task Types, Lead Sources, Break Types, Expense Settings ya Client logins.',
      gu: '**Admin > Settings** ખોલો અને જે list જોઈએ તે search કરો, જેમ કે Task Types, Lead Sources, Break Types, Expense Settings કે Client logins.',
    },
  },
  {
    id: 'templates', module: 'Settings', access: 'admin', path: '/admin/templates',
    questions: {
      en: ['How do I make offer letter, NDA or salary slip templates?', 'edit document template', 'generate an offer letter'],
      hi: ['Offer letter, NDA ya salary slip ka template kaise banau?', 'offer letter banana hai', 'ऑफर लेटर कैसे बनाएं?'],
      gu: ['Offer letter, NDA કે salary slip નું template કેવી રીતે બનાવવું?', 'offer letter banavvo che', 'ઓફર લેટર કેવી રીતે બનાવવો?'],
    },
    answer: {
      en: 'Create and edit templates in **Admin > Template Master**. To make a letter for one person, open the employee, go to the documents and press **Generate**.',
      hi: '**Admin > Template Master** me templates banayein aur edit karein. Kisi ek ke liye letter banane ko employee kholein, documents me **Generate** dabayein.',
      gu: '**Admin > Template Master** માં templates બનાવો અને edit કરો. કોઈ એક માટે letter બનાવવા employee ખોલો, documents માં **Generate** દબાવો.',
    },
  },
  {
    id: 'sales-rights', module: 'Sales', access: 'admin', path: '/sales/rights',
    questions: {
      en: ['How do I give sales import or export rights?', 'sales permissions for an employee'],
      hi: ['Sales me import ya export ki permission kaise du?', 'सेल्स की परमिशन कैसे दूं?'],
      gu: ['Sales માં import કે export ની permission કેવી રીતે આપવી?', 'sales ni permission aapvi che'],
    },
    answer: {
      en: 'Open **Sales > Permissions** and switch import or export on for the employee. The sales pages themselves open for everybody in the Sales department.',
      hi: '**Sales > Permissions** me employee ke liye import ya export on karein. Sales ke pages Sales department ke sab logon ko khulte hain.',
      gu: '**Sales > Permissions** માં employee માટે import કે export ચાલુ કરો. Sales ના pages Sales department ના બધાને ખુલે છે.',
    },
  },
  {
    id: 'company-today', module: 'Employees', access: 'admin', path: '/', live: 'company_today',
    questions: {
      en: ['How many people are in today, and what is pending in the company?', 'company summary today', 'how many employees are on leave today', 'pending approvals of the company'],
      hi: ['Aaj kitne log aaye aur company me kya pending hai?', 'aaj company ka summary', 'aaj kitne employee leave par hai'],
      gu: ['આજે કેટલા લોકો આવ્યા અને company માં શું બાકી છે?', 'aaje company nu summary', 'aaje ketla employee raja par che'],
    },
    answer: { en: 'The company today:', hi: 'Aaj company me:', gu: 'આજે company માં:' },
  },
];

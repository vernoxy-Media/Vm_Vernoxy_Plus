import type { HelpTopic } from '../help-topic';

/** Tasks, projects and time. */
export const WORK_TOPICS: HelpTopic[] = [
  {
    id: 'my-tasks', module: 'Tasks', access: 'all', path: '/my-tasks', live: 'my_tasks',
    questions: {
      en: ['What are my tasks today?', 'show my pending work', 'which of my tasks are overdue'],
      hi: ['Mere aaj ke tasks kya hain?', 'mera pending kaam dikhao', 'आज मेरे कौन से काम हैं?'],
      gu: ['આજે મારા tasks કયા છે?', 'maru baki kam batavo', 'આજે મારે શું કામ કરવાનું છે?'],
    },
    answer: { en: 'Your open tasks:', hi: 'Aapke open tasks:', gu: 'તમારા બાકી tasks:' },
  },
  {
    id: 'create-task', module: 'Tasks', access: 'all', path: '/my-tasks?create=1',
    questions: {
      en: ['How do I create a task?', 'add a quick task', 'make a new task for myself'],
      hi: ['Naya task kaise banau?', 'quick task add karna hai', 'नया टास्क कैसे बनाएं?'],
      gu: ['નવો task કેવી રીતે બનાવવો?', 'quick task banavvo che', 'નવું ટાસ્ક કેવી રીતે ઉમેરવું?'],
    },
    answer: {
      en: 'Press **Create** in the top bar, or **Create quick task** in **Tasks**. On a project page, **Create** makes an issue in that project.',
      hi: 'Upar ki bar me **Create** dabayein, ya **Tasks** me **Create quick task**. Project page par **Create** us project me issue banata hai.',
      gu: 'ઉપરની bar માં **Create** દબાવો, અથવા **Tasks** માં **Create quick task**. Project page પર **Create** તે project માં issue બનાવે છે.',
    },
  },
  {
    id: 'start-task', module: 'Tasks', access: 'all', path: '/my-tasks',
    questions: {
      en: ['How do I start, pause or hold a task?', 'start timer on a task', 'put task on hold', 'resume work on task'],
      hi: ['Task start, pause ya hold kaise karu?', 'task ka timer chalu karna hai', 'टास्क का टाइमर कैसे चालू करूं?'],
      gu: ['Task start, pause કે hold કેવી રીતે કરવો?', 'task nu timer chalu karvu che', 'ટાસ્કનું ટાઇમર કેવી રીતે ચાલુ કરવું?'],
    },
    answer: {
      en: 'Open the task in **Tasks**. **Start Work** starts the timer, **Pause Work** stops it for now, and **Put on Hold** needs a reason. **Resume Work** carries on.',
      hi: '**Tasks** me task kholein. **Start Work** se timer chalta hai, **Pause Work** se rukta hai, aur **Put on Hold** me reason dena hota hai. **Resume Work** se phir shuru karein.',
      gu: '**Tasks** માં task ખોલો. **Start Work** થી timer ચાલે, **Pause Work** થી અટકે, અને **Put on Hold** માં કારણ આપવું પડે. **Resume Work** થી ફરી શરૂ કરો.',
    },
  },
  {
    id: 'finish-task', module: 'Tasks', access: 'all', path: '/my-tasks',
    questions: {
      en: ['How do I finish a task and send it for approval?', 'submit completed task', 'mark task as done'],
      hi: ['Task khatam karke approval ke liye kaise bheju?', 'task complete ho gaya submit karna hai', 'टास्क पूरा हो गया, कैसे जमा करूं?'],
      gu: ['Task પૂરો કરીને approval માટે કેવી રીતે મોકલવો?', 'task puru thai gayu submit karvu che', 'ટાસ્ક પૂરું થયું, કેવી રીતે મોકલવું?'],
    },
    answer: {
      en: 'Open the task and press **Finish Work** (**Submit** on the list). It goes to the tester first if one is set, then for approval. If it is sent back, you see the note on the task.',
      hi: 'Task kholein aur **Finish Work** dabayein (list me **Submit**). Tester set hai to pehle uske paas, phir approval me jata hai. Wapas aaye to task par note dikhega.',
      gu: 'Task ખોલો અને **Finish Work** દબાવો (list માં **Submit**). Tester set હોય તો પહેલા તેની પાસે, પછી approval માં જાય છે. પાછો આવે તો task પર note દેખાશે.',
    },
  },
  {
    id: 'log-time', module: 'Timesheet', access: 'all', path: '/timesheet',
    questions: {
      en: ['How do I log time or fill my timesheet?', 'add hours to a task by hand', 'log work for yesterday'],
      hi: ['Timesheet kaise bharu? Time kaise log karu?', 'task me ghante daalne hai', 'टाइमशीट कैसे भरूं?'],
      gu: ['Timesheet કેવી રીતે ભરવી? Time કેવી રીતે log કરવો?', 'task ma kalak nakhva che', 'ટાઇમશીટ કેવી રીતે ભરવી?'],
    },
    answer: {
      en: 'Open **Timesheet** and click the day of an issue to log work, or use **Log work** on the task itself. Time from the task timer is added by itself.',
      hi: '**Timesheet** kholein aur issue ke din par click karke time log karein, ya task par **Log work** use karein. Task timer ka time apne aap jud jata hai.',
      gu: '**Timesheet** ખોલો અને issue ના દિવસ પર click કરીને time log કરો, અથવા task પર **Log work** વાપરો. Task timer નો સમય આપોઆપ ઉમેરાય છે.',
    },
  },
  {
    id: 'search-issue', module: 'Issues', access: 'all', path: '/issues',
    questions: {
      en: ['How do I search for an issue or save a filter?', 'find a task by its key', 'export issues to Excel'],
      hi: ['Issue ya task kaise search karu? Filter save kaise karu?', 'purana task dhundhna hai', 'पुराना टास्क कैसे ढूंढूं?'],
      gu: ['Issue કે task કેવી રીતે શોધવો? Filter save કેવી રીતે કરવું?', 'juno task shodhvo che', 'જૂનું ટાસ્ક કેવી રીતે શોધવું?'],
    },
    answer: {
      en: 'Type in **Search** in the top bar, or open **Issues** and use the filters. **Save filter** keeps a search, and a starred filter appears in the side menu. **Export** gives Excel or CSV.',
      hi: 'Upar **Search** me type karein, ya **Issues** kholkar filters lagayein. **Save filter** se search save hota hai, aur star kiya filter side menu me aata hai. **Export** se Excel ya CSV milta hai.',
      gu: 'ઉપર **Search** માં લખો, અથવા **Issues** ખોલીને filters લગાવો. **Save filter** થી search save થાય છે, અને star કરેલું filter side menu માં આવે છે. **Export** થી Excel કે CSV મળે છે.',
    },
  },
  {
    id: 'task-comment', module: 'Tasks', access: 'all', path: '/my-tasks',
    questions: {
      en: ['How do I comment, mention someone or attach a file on a task?', 'attach screenshot to task', 'tag a person in a comment'],
      hi: ['Task par comment, mention ya file kaise lagau?', 'task me screenshot lagana hai', 'टास्क पर कमेंट कैसे करूं?'],
      gu: ['Task પર comment, mention કે file કેવી રીતે ઉમેરવી?', 'task ma screenshot mukvo che', 'ટાસ્ક પર કોમેન્ટ કેવી રીતે કરવી?'],
    },
    answer: {
      en: 'Open the task and write in the comment box. Type **@** to mention a team member, and use **Attach file** for files or screenshots.',
      hi: 'Task kholein aur comment box me likhein. Kisi ko mention karne ke liye **@** type karein, aur file ya screenshot ke liye **Attach file** dabayein.',
      gu: 'Task ખોલો અને comment box માં લખો. કોઈને mention કરવા **@** લખો, અને file કે screenshot માટે **Attach file** દબાવો.',
    },
  },
  {
    id: 'watch-task', module: 'Tasks', access: 'all', path: '/my-tasks',
    questions: {
      en: ['How do I watch a task to get its updates?', 'follow an issue', 'stop watching an issue'],
      hi: ['Kisi task ko watch kaise karu?', 'task ke updates chahiye', 'किसी टास्क के अपडेट कैसे पाऊं?'],
      gu: ['કોઈ task ને watch કેવી રીતે કરવો?', 'task na update joie che', 'ટાસ્કના અપડેટ કેવી રીતે મળે?'],
    },
    answer: {
      en: 'Open the task and press **Start watching**. Tasks you watch are in **Tasks > My tasks** under **Watching**. **Stop watching** ends it.',
      hi: 'Task kholein aur **Start watching** dabayein. Watch kiye tasks **Tasks > My tasks** me **Watching** ke andar hain. Band karne ke liye **Stop watching**.',
      gu: 'Task ખોલો અને **Start watching** દબાવો. Watch કરેલા tasks **Tasks > My tasks** માં **Watching** માં છે. બંધ કરવા **Stop watching**.',
    },
  },
  {
    id: 'shortcuts', module: 'Tasks', access: 'all', path: '/issues',
    questions: {
      en: ['What are the keyboard shortcuts?', 'shortcut keys', 'use the app faster with the keyboard'],
      hi: ['Keyboard shortcuts kya hain?', 'shortcut keys batao', 'कीबोर्ड शॉर्टकट क्या हैं?'],
      gu: ['Keyboard shortcuts કયા છે?', 'shortcut keys batavo', 'કીબોર્ડ શોર્ટકટ કયા છે?'],
    },
    answer: {
      en: 'Press **?** to see them all. **c** creates an issue, **/** goes to search, **j** and **k** move in the list, **o** opens, **a** assigns to you and **m** jumps to the comment box.',
      hi: 'Sab dekhne ke liye **?** dabayein. **c** se issue banta hai, **/** se search, **j** aur **k** se list me neeche-upar, **o** se open, **a** se apne ko assign, **m** se comment box.',
      gu: 'બધા જોવા **?** દબાવો. **c** થી issue બને, **/** થી search, **j** અને **k** થી list માં નીચે-ઉપર, **o** થી open, **a** થી પોતાને assign, **m** થી comment box.',
    },
  },
  {
    id: 'my-projects', module: 'Projects', access: 'all', path: '/projects', live: 'my_projects',
    questions: {
      en: ['Where can I see my projects?', 'open project board', 'I cannot see a project'],
      hi: ['Mere projects kahan dikhenge?', 'project board kaise kholu', 'मुझे प्रोजेक्ट क्यों नहीं दिख रहा?'],
      gu: ['મારા projects ક્યાં જોવા મળશે?', 'project dekhatu nathi', 'પ્રોજેક્ટ બોર્ડ કેવી રીતે ખોલવું?'],
    },
    answer: {
      en: 'Open **Projects** and choose one to see its board. You see the projects you belong to. If one is missing, ask its Project Manager or an Admin to add you to the team.',
      hi: '**Projects** kholein aur project chunkar board dekhein. Aapko wahi projects dikhte hain jinme aap hain. Koi na dikhe to Project Manager ya Admin se team me add karwayein.',
      gu: '**Projects** ખોલો અને project પસંદ કરીને board જુઓ. તમે જેમાં છો તે projects જ દેખાય છે. કોઈ ન દેખાય તો Project Manager કે Admin પાસે team માં ઉમેરાવો.',
    },
  },
  {
    id: 'report-bug', module: 'Projects', access: 'all', path: '/projects',
    questions: {
      en: ['How do I report a bug in a project?', 'found an error in the project', 'create bug'],
      hi: ['Project me bug kaise report karu?', 'bug mila hai kahan daalu', 'बग कैसे रिपोर्ट करूं?'],
      gu: ['Project માં bug કેવી રીતે report કરવો?', 'bug malyo che kya nakhvo', 'બગ કેવી રીતે નોંધાવવો?'],
    },
    answer: {
      en: 'Open the project, go to **Bugs** and press **Report bug**. Add steps, priority and screenshots. The Project Manager or an Admin accepts it, or closes it as not a bug with a reason.',
      hi: 'Project kholein, **Bugs** me jayein aur **Report bug** dabayein. Steps, priority aur screenshot daalein. Project Manager ya Admin use accept karta hai, ya reason ke saath "not a bug" karta hai.',
      gu: 'Project ખોલો, **Bugs** માં જાઓ અને **Report bug** દબાવો. Steps, priority અને screenshot ઉમેરો. Project Manager કે Admin તેને accept કરે છે, અથવા કારણ સાથે "not a bug" કરે છે.',
    },
  },
  {
    id: 'my-bugs', module: 'Tasks', access: 'all', path: '/my-tasks?tab=bugs', live: 'my_bugs',
    questions: {
      en: ['Where are the bugs assigned to me?', 'my bugs list', 'how many bugs do I have', 'start work on a bug'],
      hi: ['Mujhe assign hue bugs kahan hain?', 'mere bugs dikhao', 'mere kitne bug baki hai', 'मेरे बग कहां दिखेंगे?'],
      gu: ['મને assign થયેલા bugs ક્યાં છે?', 'mara bugs batavo', 'mara ketla bug baki che', 'મારા બગ ક્યાં દેખાશે?'],
    },
    answer: {
      en: 'Open **Tasks > My bugs**. It lists the bugs assigned to you. Open one to start work on it, put it on hold or send it to QA.',
      hi: '**Tasks > My bugs** kholein. Wahan aapko assign hue bugs hain. Bug kholkar kaam shuru karein, hold karein ya QA ko bhejein.',
      gu: '**Tasks > My bugs** ખોલો. ત્યાં તમને assign થયેલા bugs છે. Bug ખોલીને કામ શરૂ કરો, hold કરો કે QA ને મોકલો.',
    },
  },
  {
    id: 'team-leave', module: 'Leave', access: 'manager', path: '/leave?tab=team',
    questions: {
      en: ['Where do I see the leave of my team?', 'see leave requests of my team', 'team leave calendar'],
      hi: ['Meri team ki leave kahan dikhegi?', 'team ki leave requests dekhni hai', 'टीम की छुट्टी कहां दिखेगी?'],
      gu: ['મારી team ની રજા ક્યાં જોવા મળશે?', 'team ni raja kya jovi', 'ટીમની રજાની requests ક્યાં જોવી?'],
    },
    answer: {
      en: 'Open **Leaves > Team Leave** for the requests of your team, and **Leave Calendar** for who is away on which day. Admins approve or reject the requests.',
      hi: 'Team ki requests ke liye **Leaves > Team Leave**, aur kaun kis din nahi hai uske liye **Leave Calendar** kholein. Approve ya reject Admin karta hai.',
      gu: 'Team ની requests માટે **Leaves > Team Leave**, અને કોણ કયા દિવસે નથી તે માટે **Leave Calendar** ખોલો. Approve કે reject Admin કરે છે.',
    },
  },
  {
    id: 'team-attendance', module: 'Attendance', access: 'manager', path: '/attendance?tab=team',
    questions: {
      en: ['How do I see and approve the attendance of my team?', 'approve regularization request'],
      hi: ['Team ki attendance kaise dekhu aur approve karu?', 'regularization approve karna hai', 'टीम की हाजिरी कैसे मंजूर करूं?'],
      gu: ['Team ની હાજરી કેવી રીતે જોવી અને approve કરવી?', 'regularization approve karvu che', 'ટીમની હાજરી કેવી રીતે મંજૂર કરવી?'],
    },
    answer: {
      en: 'Open **Attendance > My Team** to see today, and **Attendance > Approvals** to approve or reject regularization, WFH, partial day and overtime requests.',
      hi: 'Aaj ki haalat ke liye **Attendance > My Team**, aur regularization, WFH, partial day aur overtime ko approve ya reject karne ke liye **Attendance > Approvals** kholein.',
      gu: 'આજની સ્થિતિ માટે **Attendance > My Team**, અને regularization, WFH, partial day અને overtime ને approve કે reject કરવા **Attendance > Approvals** ખોલો.',
    },
  },
  {
    id: 'team-review', module: 'Performance', access: 'manager', path: '/performance',
    questions: {
      en: ['How do I review the performance of my team?', 'give rating to my team member', 'team review pending'],
      hi: ['Team ka performance review kaise karu?', 'team member ko rating deni hai', 'टीम का रिव्यू कैसे करूं?'],
      gu: ['Team નો performance review કેવી રીતે કરવો?', 'team member ne rating aapvi che', 'ટીમનો રિવ્યુ કેવી રીતે કરવો?'],
    },
    answer: {
      en: 'Open **Performance > Team Review** while the review is open, choose the employee, fill the ratings and submit.',
      hi: 'Review khula ho tab **Performance > Team Review** kholein, employee chunein, rating bharein aur submit karein.',
      gu: 'Review ચાલુ હોય ત્યારે **Performance > Team Review** ખોલો, employee પસંદ કરો, rating ભરો અને submit કરો.',
    },
  },
  {
    id: 'manage-tasks', module: 'Tasks', access: 'project_manager', path: '/my-tasks?tab=management',
    questions: {
      en: ['How do I assign a task and approve submitted work?', 'approve or reject a task', 'give task to my team'],
      hi: ['Task assign aur approve kaise karu?', 'team ko kaam dena hai', 'टास्क किसी को कैसे दूं?'],
      gu: ['Task assign અને approve કેવી રીતે કરવો?', 'team ne kam aapvu che', 'કોઈને ટાસ્ક કેવી રીતે આપવું?'],
    },
    answer: {
      en: 'Open **Tasks > Task management**. Create a task and choose the assignee. For submitted work press **Approve Task**, or **Reject Task** with a note so it goes back. A Project Manager sees the projects they manage.',
      hi: '**Tasks > Task management** kholein. Task banakar assignee chunein. Submit hue kaam par **Approve Task**, ya note ke saath **Reject Task** dabayein. Project Manager ko apne projects dikhte hain.',
      gu: '**Tasks > Task management** ખોલો. Task બનાવીને assignee પસંદ કરો. Submit થયેલા કામ પર **Approve Task**, અથવા note સાથે **Reject Task** દબાવો. Project Manager ને પોતાના projects દેખાય છે.',
    },
  },
  {
    id: 'sprints', module: 'Projects', access: 'project_manager', path: '/projects',
    questions: {
      en: ['How do I create and start a sprint?', 'plan the backlog', 'complete a sprint'],
      hi: ['Sprint kaise banau aur start karu?', 'sprint complete karna hai', 'स्प्रिंट कैसे शुरू करूं?'],
      gu: ['Sprint કેવી રીતે બનાવવી અને શરૂ કરવી?', 'sprint chalu karvi che', 'સ્પ્રિન્ટ કેવી રીતે શરૂ કરવી?'],
    },
    answer: {
      en: 'Open the project and go to **Backlog**. Press **Create sprint**, move issues into it and press **Start sprint**. At the end press **Complete sprint** and choose where unfinished issues go.',
      hi: 'Project me **Backlog** kholein. **Create sprint** dabayein, issues usme daalein aur **Start sprint** dabayein. Ant me **Complete sprint** dabakar baaki issues ki jagah chunein.',
      gu: 'Project માં **Backlog** ખોલો. **Create sprint** દબાવો, issues તેમાં મૂકો અને **Start sprint** દબાવો. અંતે **Complete sprint** દબાવીને બાકી issues ની જગ્યા પસંદ કરો.',
    },
  },
  {
    id: 'project-reports', module: 'Projects', access: 'project_manager', path: '/projects',
    questions: {
      en: ['Where are the project reports, releases and time reports?', 'velocity chart burndown', 'release a version'],
      hi: ['Project ki reports aur releases kahan hain?', 'project me kitna time laga report', 'प्रोजेक्ट की रिपोर्ट कहां है?'],
      gu: ['Project ના reports અને releases ક્યાં છે?', 'project ma ketlo time lagyo report', 'પ્રોજેક્ટનો રિપોર્ટ ક્યાં છે?'],
    },
    answer: {
      en: 'Open the project and use its left menu: reports such as Velocity Chart and Time Tracking, and **Releases** for versions. The overall view is **Projects > Dashboard**.',
      hi: 'Project kholein aur left menu use karein: Velocity Chart, Time Tracking jaise reports, aur versions ke liye **Releases**. Sabka overall view **Projects > Dashboard** me hai.',
      gu: 'Project ખોલો અને left menu વાપરો: Velocity Chart, Time Tracking જેવા reports, અને versions માટે **Releases**. બધાનો overall view **Projects > Dashboard** માં છે.',
    },
  },
  {
    id: 'automation', module: 'Projects', access: 'project_manager', path: '/projects',
    questions: {
      en: ['How do I set automation, recurring work or custom fields in a project?', 'create automation rule', 'task that repeats every week'],
      hi: ['Project me automation ya recurring task kaise lagau?', 'har hafte repeat hone wala task', 'हर हफ्ते अपने आप बनने वाला टास्क कैसे लगाऊं?'],
      gu: ['Project માં automation કે recurring task કેવી રીતે મૂકવો?', 'dar athvadiye repeat thay tevo task', 'દર અઠવાડિયે આપોઆપ બને તેવું ટાસ્ક'],
    },
    answer: {
      en: 'Open the project and look in its left menu and settings for **Automation**, **Recurring work** and **Custom fields**. In Automation press **Create rule** and choose when it runs, the condition and the action.',
      hi: 'Project kholein aur left menu aur settings me **Automation**, **Recurring work** aur **Custom fields** dekhein. Automation me **Create rule** dabakar kab chale, condition aur action chunein.',
      gu: 'Project ખોલો અને left menu તથા settings માં **Automation**, **Recurring work** અને **Custom fields** જુઓ. Automation માં **Create rule** દબાવીને ક્યારે ચાલે, condition અને action પસંદ કરો.',
    },
  },
  {
    id: 'deliver-project', module: 'Projects', access: 'project_manager', path: '/projects',
    questions: {
      en: ['How do I change the status of a project or deliver it?', 'project completed mark delivered', 'add member to project'],
      hi: ['Project ka status kaise badlu ya deliver karu?', 'project me member add karna hai', 'प्रोजेक्ट पूरा हो गया, कैसे डिलीवर करूं?'],
      gu: ['Project નું status કેવી રીતે બદલવું કે deliver કરવું?', 'project ma member add karvo che', 'પ્રોજેક્ટ પૂરો થયો, કેવી રીતે deliver કરવો?'],
    },
    answer: {
      en: 'Open the project **Overview**. Change the status there, use **Add Member** in Team Members, and **Deliver project** when the work is finished. It warns you about work that is still open.',
      hi: 'Project ka **Overview** kholein. Wahan status badlein, Team Members me **Add Member** karein, aur kaam khatam hone par **Deliver project** dabayein. Baaki kaam ho to warning aati hai.',
      gu: 'Project નું **Overview** ખોલો. ત્યાં status બદલો, Team Members માં **Add Member** કરો, અને કામ પૂરું થાય ત્યારે **Deliver project** દબાવો. કામ બાકી હોય તો ચેતવણી આવે છે.',
    },
  },
  {
    id: 'running-timer', module: 'Tasks', access: 'all', path: '/my-tasks', live: 'running_timer',
    questions: {
      en: ['Which bug or task is running right now?', 'which bug is my running bug', 'my running task', 'what am I working on now', 'is my timer running'],
      hi: ['Abhi mera kaunsa bug ya task chal raha hai?', 'mera running bug kaunsa hai', 'mera chalu bug kaunsa hai', 'chalu task kaunsa hai', 'mera timer kis par chal raha hai', 'abhi me kis par kaam kar raha hu', 'अभी मेरा कौन सा टास्क चल रहा है?'],
      gu: ['હમણાં મારો કયો bug કે task ચાલે છે?', 'maro running bug kayo che', 'maro timer shena par chale che', 'હમણાં મારો timer શેના પર ચાલે છે?'],
    },
    answer: { en: 'Your running timer:', hi: 'Aapka chalu timer:', gu: 'તમારો ચાલુ timer:' },
  },
  {
    id: 'testing-queue', module: 'Tasks', access: 'all', path: '/my-tasks', live: 'testing_queue',
    questions: {
      en: ['What is waiting for me to test?', 'my testing queue', 'which tasks and bugs are ready for QA'],
      hi: ['Mujhe kya kya test karna hai?', 'meri testing list dikhao', 'testing ke liye kya pending hai'],
      gu: ['મારે શું શું test કરવાનું છે?', 'mari testing list batavo', 'testing mate shu baki che'],
    },
    answer: { en: 'Waiting for you to test:', hi: 'Aapke test karne ke liye:', gu: 'તમારા test માટે:' },
  },
  {
    id: 'time-logged', module: 'Tasks', access: 'all', path: '/timesheet', live: 'time_logged',
    questions: {
      en: ['How much time did I log this week?', 'my logged hours', 'total time on my tasks this week'],
      hi: ['Is hafte maine kitna time log kiya?', 'mere logged hours kitne hai', 'timesheet me kitne ghante hai'],
      gu: ['આ અઠવાડિયે મેં કેટલો time log કર્યો?', 'mara logged hours ketla che', 'timesheet ma ketla kalak che'],
    },
    answer: { en: 'Your logged time:', hi: 'Aapka logged time:', gu: 'તમારો logged time:' },
  },
  {
    id: 'team-today', module: 'Attendance', access: 'manager', path: '/attendance?tab=team', live: 'team_today',
    questions: {
      en: ['Who in my team is present, late or on leave today?', 'who in my team is on leave', 'who in my team is late today', 'team attendance today'],
      hi: ['Aaj meri team me kaun aaya, late hai ya leave par hai?', 'team me kaun chutti par hai', 'aaj team me kaun late hai', 'मेरी टीम में कौन छुट्टी पर है?'],
      gu: ['આજે મારી team માં કોણ આવ્યું, મોડું છે કે રજા પર છે?', 'team ma kon raja par che', 'મારી ટીમમાં કોણ રજા પર છે?'],
    },
    answer: { en: 'Your team today:', hi: 'Aaj aapki team:', gu: 'આજે તમારી team:' },
  },
  {
    id: 'managed-projects', module: 'Projects', access: 'project_manager', path: '/projects', live: 'managed_projects',
    questions: {
      en: ['How are the projects I manage doing?', 'overdue tasks in projects I manage', 'work waiting for my approval in projects'],
      hi: ['Jo projects main manage karta hu unka kya haal hai?', 'mere managed projects ka status', 'projects me meri approval ke liye kya pending hai'],
      gu: ['હું manage કરું છું તે projects કેવા ચાલે છે?', 'mara managed projects nu status', 'projects ma mari approval mate shu baki che'],
    },
    answer: { en: 'The projects you manage:', hi: 'Aapke managed projects:', gu: 'તમારા managed projects:' },
  },
  {
    id: 'my-epics', module: 'Projects', access: 'all', path: '/projects', live: 'epics',
    questions: {
      en: ['Which epics are in my projects?', 'show epics', 'epic progress'],
      hi: ['Mere projects me kaunse epics hain?', 'epics dikhao', 'epic kitna complete hua'],
      gu: ['મારા projects માં કયા epics છે?', 'epics batavo', 'epic ketlu thayu'],
    },
    answer: { en: 'Epics of your projects:', hi: 'Aapke projects ke epics:', gu: 'તમારા projects ના epics:' },
  },
];

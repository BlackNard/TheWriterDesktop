const bibleEntry = (type, name, tags, fields, answers, inside) => ({
  type,
  name,
  tags,
  fields,
  answers,
  inside
})

export const ENGLISH = {
  language: 'en',
  title: 'The Lamplighter of Saltmere',
  summary:
    'A harbour town keeps one lamp burning for ships that never come home. When the lamp goes out, its keeper learns what the town has been hiding.',
  genre: 'Literary mystery',
  period: '1880s',
  pool: [
    'The tide came in slowly, as if it had all night to think about it.',
    'Mara trimmed the wick and counted the boats that should have been home.',
    'Nobody in Saltmere spoke of the Corvid after the second winter.',
    'Salt had worked its way into the hinges, the bread and the letters.',
    'From the gallery the town looked like a handful of dice thrown on the shingle.',
    'Elias said the ledger was only a ledger, and then he locked it away.',
    'A gull walked the rail and watched her with great suspicion.',
    'The bell at the chapel rang twice, which it never did without a reason.',
    'She had inherited the lamp, the debts and her father’s habit of waiting.',
    'Fog rolled off the point and swallowed the far end of the quay.',
    'Tobias drew ships on everything, even the backs of unpaid bills.',
    'The harbour master smiled with his mouth and nothing else.',
    'There was a light on the water where no light had any business being.',
    'Her boots left two dark prints on every step of the spiral stair.',
    'Old Nan sold eels and secrets, and charged more for the eels.',
    'The wind changed before midnight and brought the smell of tar.',
    'He folded the chart along creases that were older than he was.',
    'Somewhere below, a door that should have been barred banged in the dark.',
    'Mara wrote the hour in the margin and underlined it, hard.',
    'By morning the story would be different, because someone would make it so.'
  ],
  chapters: [
    {
      title: 'The lamp goes out',
      status: 'final',
      synopsis: 'Mara finds the lamp cold and the oil store unlocked.',
      opening: 'At a quarter past two the lamp of Saltmere went out for the first time in forty years.',
      section: 'The oil store',
      quote: 'Keep it lit for them, and they will find their way.',
      list: ['Three empty casks', 'A wet bootprint', 'The store key, still warm'],
      paragraphs: 24,
      pageBreakAt: 18
    },
    {
      title: 'What the harbour keeps',
      status: 'revision',
      synopsis: 'The harbour master wants the matter closed; Elias will not say why.',
      opening: 'Harbour business was conducted before breakfast, when people were too hungry to argue.',
      section: 'The ledger',
      quote: 'Every ship that owes us is a ship that has to come back.',
      list: ['The Corvid, lost', 'The Marigold, sold', 'The Ninth Wave, unpaid'],
      paragraphs: 26,
      pageBreakAt: 12
    },
    {
      title: 'Low water',
      status: 'in_progress',
      synopsis: 'At the lowest tide of the year the wreck shows its ribs.',
      opening: 'The sea went out farther than anyone living had seen it go.',
      section: 'Among the ribs',
      quote: 'What the water takes it only lends to the sand.',
      list: ['A brass compass', 'A child’s shoe', 'A sealed oilskin packet'],
      paragraphs: 22
    },
    {
      title: 'The second light',
      status: 'draft',
      synopsis: 'Someone else has been keeping a lamp for the Corvid.',
      opening: 'She saw it from the gallery: small, yellow and patient, out beyond the point.',
      section: 'Across the causeway',
      quote: 'One lamp calls them home. Two lamps call them onto the rocks.',
      list: ['The causeway floods at five', 'Nan’s skiff leaks', 'Tell no one'],
      paragraphs: 18
    }
  ],
  snapshots: ['First opening', 'Before the oil store'],
  freePage: [
    'Loose lines that do not have a home yet.',
    'The town that waits is also the town that forgets.',
    'Try the ending from Tobias’s point of view.'
  ],
  scenes: [
    { title: 'Cold glass', heading: 'Lamp room, night', characters: 'Mara', place: 'The lamp room', time: '2 a.m.', goal: 'Relight the lamp', conflict: 'The oil is gone', outcome: 'She lights it with house oil', readiness: 'written', colour: 'blue', synopsis: 'The lamp is cold.', purpose: 'Open the mystery', emotionalGoal: 'Dread' },
    { title: 'Breakfast with the master', heading: 'Harbour office', characters: 'Mara, Crane', place: 'Harbour office', time: 'Dawn', goal: 'Report the theft', conflict: 'Crane calls it carelessness', outcome: 'She is warned', readiness: 'written', colour: 'amber', synopsis: 'Crane closes the matter.', purpose: 'Meet the opposition', emotionalGoal: 'Anger' },
    { title: 'Eels and secrets', heading: 'Fish market', characters: 'Mara, Nan', place: 'The market', time: 'Morning', goal: 'Learn who bought oil', conflict: 'Nan wants payment', outcome: 'A name: Elias', readiness: 'ready', colour: 'green', synopsis: 'Nan trades a name.', purpose: 'Turn suspicion', emotionalGoal: 'Doubt' },
    { title: 'The locked drawer', heading: 'Elias’s study', characters: 'Mara, Elias', place: 'Vane house', time: 'Evening', goal: 'See the ledger', conflict: 'Elias stands in the way', outcome: 'He burns a page', readiness: 'ready', colour: 'red', synopsis: 'A page goes into the fire.', purpose: 'Raise the stakes', emotionalGoal: 'Betrayal' },
    { title: 'Out on the sand', heading: 'The wreck, low water', characters: 'Mara, Tobias', place: 'The Corvid', time: 'Noon', goal: 'Reach the wreck', conflict: 'The tide is turning', outcome: 'They carry off the packet', readiness: 'idea', colour: 'violet', synopsis: 'The wreck gives up a packet.', purpose: 'Midpoint', emotionalGoal: 'Wonder' },
    { title: 'Two lamps', heading: 'The point', characters: 'Everyone', place: 'Gull Point', time: 'Midnight', goal: 'Stop the false light', conflict: 'Fog and a rising tide', outcome: 'Open', readiness: 'idea', colour: 'none', synopsis: 'The climax on the rocks.', purpose: 'Climax', emotionalGoal: 'Resolve' }
  ],
  sceneGroup: 'Act one',
  events: [
    { title: 'The Corvid sails', synopsis: 'Eleven men leave on a spring tide.', time: 'Ten years before', place: 'Saltmere quay' },
    { title: 'The storm', synopsis: 'The lamp is seen twice that night.', time: 'Ten years before', place: 'Gull Point' },
    { title: 'Elias takes over the ledger', synopsis: 'The harbour debts change hands.', time: 'Nine years before', place: 'Harbour office' },
    { title: 'The lamp goes out', synopsis: 'The story begins.', time: 'Present', place: 'The lamp room' }
  ],
  beats: [
    { title: 'Setup', note: 'Saltmere and its lamp.', colour: 'blue', scenes: [0] },
    { title: 'Inciting incident', note: 'The oil is stolen.', colour: 'amber', scenes: [0, 1] },
    { title: 'Midpoint', note: 'The wreck shows itself.', colour: 'violet', scenes: [4] },
    { title: 'Climax', note: 'Two lamps in the fog.', colour: 'red', scenes: [5] },
    { title: 'Resolution', note: 'The names are read aloud.', colour: 'green', scenes: [] }
  ],
  threads: [
    { title: 'The missing oil', note: 'Who needs a second lamp?', colour: 'amber', scenes: [0, 2, 5] },
    { title: 'The Vane ledger', note: 'What the debts hide.', colour: 'red', scenes: [1, 3] }
  ],
  moments: ['Night 1', 'Day 1', 'Day 1, later', 'Day 2', 'Day 4', 'Night 4'],
  bible: [
    bibleEntry('character', 'Mara Quill', ['lead', 'keeper'], { aliases: 'Mara, the keeper', role: 'Lamp keeper', age: '29', appearance: 'Tall, ink on her fingers, her father’s coat.', personality: 'Patient until she is not.', background: 'Raised in the tower.', goal: 'Keep the lamp lit.', flaw: 'Waits too long before asking for help.' }, { fear: 'That her father left on purpose.', wantsMost: 'To know what happened.', habit: 'Writes the hour in margins.' }),
    bibleEntry('character', 'Elias Vane', ['ledger'], { aliases: 'Vane', role: 'Clerk of the harbour', age: '46', appearance: 'Neat, pale, spotless cuffs.', personality: 'Careful and quiet.', background: 'Came to Saltmere with nothing.', goal: 'Keep the past closed.', flaw: 'Loyal to the wrong man.' }, { secret: 'He saw the second light.' }),
    bibleEntry('character', 'Silas Crane', ['harbour', 'antagonist'], { aliases: 'Crane, the master', role: 'Harbour master', age: '61', appearance: 'Broad, silver watch chain.', personality: 'Pleasant and immovable.', background: 'Owns half the boats.', goal: 'Collect every debt.', flaw: 'Believes everything has a price.' }),
    bibleEntry('character', 'Old Nan', ['market'], { aliases: 'Nan', role: 'Eel seller', age: '72', appearance: 'Red shawl, strong hands.', personality: 'Sharp and fond.', background: 'Widow of the Corvid’s cook.', goal: 'Outlive Crane.', flaw: 'Sells what should be given.' }),
    bibleEntry('character', 'Tobias Reed', ['youth'], { aliases: 'Toby', role: 'Errand boy', age: '12', appearance: 'Small, chalk dust everywhere.', personality: 'Curious and quick.', background: 'Born after the storm.', goal: 'Draw every ship.', flaw: 'Goes where he is told not to.' }),
    bibleEntry('location', 'Saltmere', ['town'], { kind: 'Harbour town', description: 'A crescent of grey houses around one quay.', atmosphere: 'Tar, salt and held breath.', history: 'Grew rich on herring, poor on storms.' }, { sounds: 'Gulls and halyards.' }),
    bibleEntry('location', 'The lamp room', ['lamp'], { kind: 'Tower room', description: 'Glass on every side and a brass lamp.', atmosphere: 'Warm, humming, lonely.', history: 'Lit every night for forty years.' }, { smells: 'Oil and hot brass.' }, 'Saltmere'),
    bibleEntry('location', 'Harbour office', ['harbour'], { kind: 'Office', description: 'A room of ledgers above the fish scales.', atmosphere: 'Cold stove, loud clock.', history: 'Once the customs house.' }, {}, 'Saltmere'),
    bibleEntry('location', 'Gull Point', ['rocks'], { kind: 'Headland', description: 'Black rock running out under the sea.', atmosphere: 'Wind and spray.', history: 'Nineteen wrecks on the chart.' }, { secret: 'A hut with a second lamp.' }),
    bibleEntry('term', 'Lamp oath', ['custom'], { definition: 'The keeper’s promise never to let the lamp go dark.', origin: 'First keeper' }),
    bibleEntry('term', 'Neap tide', ['sea'], { definition: 'The weakest tide, when the wreck stays hidden.', origin: 'Sailors’ usage' }),
    bibleEntry('term', 'Debt knot', ['harbour', 'custom'], { definition: 'A knot tied in a boat’s line while money is owed on it.', origin: 'Saltmere' }),
    bibleEntry('term', 'False light', ['sea'], { definition: 'A lamp set to draw ships onto rocks.', origin: 'Wreckers' })
  ],
  relations: [
    ['Mara Quill', 'Elias Vane', 'suspects'],
    ['Elias Vane', 'Silas Crane', 'works for'],
    ['Silas Crane', 'Mara Quill', 'holds her debt'],
    ['Old Nan', 'Mara Quill', 'protects'],
    ['Tobias Reed', 'Mara Quill', 'follows'],
    ['Mara Quill', 'The lamp room', 'keeps'],
    ['Silas Crane', 'Harbour office', 'rules'],
    ['Old Nan', 'Saltmere', 'born in']
  ],
  notes: [
    { owner: 'Mara Quill', folder: 'Backstory', entries: [
      { title: 'Her father’s last night', lines: ['He went out to [[Gull Point]] and did not come back. #backstory', 'Only [[Old Nan]] saw him leave.'] },
      { title: 'How she talks', lines: ['Short answers, long silences. #voice', 'She never says the name of the Corvid aloud.'] },
      { title: 'What she owes', lines: ['The debt is written in the [[Debt book]] kept by [[Elias Vane]]. #debt #plot'] }
    ] },
    { owner: 'Elias Vane', folder: 'Secrets', entries: [
      { title: 'Debt book', lines: ['Three pages are missing. #debt', 'Ask what [[Silas Crane]] pays him for.'] },
      { title: 'The second light', lines: ['He saw it and said nothing. #plot', 'Links back to [[Her father’s last night]].'] }
    ] },
    { owner: 'The lamp room', folder: 'Details', entries: [
      { title: 'Sound and smell', lines: ['The hum changes before the wick fails. #senses'] },
      { title: 'The rules', lines: ['The [[Lamp oath]] is carved above the door. #custom', '[[Mara Quill]] touches it without thinking.'] }
    ] }
  ],
  vault: {
    files: {
      'Inbox/Fog words.md': 'Words for fog the town uses: #language\n\n- breath\n- the grey\n- [[Weather log]]',
      'Inbox/Overheard at market.md': '"Crane paid in silver that week." #rumour\n\nAsk [[Old Nan]] which week.',
      'Inbox/A line for the ending.md': 'The lamp is only a lamp until someone waits for it. #ending',
      'Research/Weather log.md': '## Spring\nFog most mornings. #weather\n\nSee [[Tides and lamps]].',
      'Research/Tides and lamps.md': 'A **neap tide** hides the wreck. #sea\n\nLinks to [[Weather log]] and [[Gull Point]].',
      'Research/Sailors/Knots.md': 'The [[Debt knot]] is tied left over right. #harbour #custom',
      'Drafting/Questions.md': '1. Who bought the oil?\n2. Why does [[Elias Vane]] stay? #plot'
    },
    filings: [
      ['Overheard at market', [3, 2]],
      ['Tides and lamps', [8]],
      ['Questions', [1]]
    ]
  },
  ideas: [
    { text: 'The lamp oil smells of cloves: traceable to one shop.', x: 40, y: 40, colour: 'amber', group: 'Clues' },
    { text: 'A button from a clerk’s cuff in the oil store.', x: 320, y: 60, colour: 'amber', group: 'Clues' },
    { text: 'Elias keeps the burnt page after all.', x: 600, y: 90, colour: 'red', group: 'Clues' },
    { text: 'Tobias’s drawings show the second light years ago.', x: 60, y: 300, colour: 'violet', group: 'Turns' },
    { text: 'Nan’s husband survived the wreck?', x: 340, y: 320, colour: 'violet', group: 'Turns' },
    { text: 'End on Mara letting someone else tend the lamp.', x: 640, y: 300, colour: 'green', group: 'Endings' },
    { text: 'A chapter told entirely through ledger entries.', x: 900, y: 80, colour: 'blue', group: '' },
    { text: 'The town votes to put the lamp out for good.', x: 920, y: 300, colour: 'none', group: 'Endings' }
  ],
  tasks: [
    'Check how long a neap tide lasts',
    'Fix the hour in chapter one',
    'Give Crane one kind moment',
    'Name the eleven men of the Corvid',
    'Read chapter two aloud',
    'Decide who lit the second lamp'
  ],
  template: 'Revision desk'
}

export const ARABIC = {
  language: 'ar',
  title: 'حارس المنارة',
  summary: 'بلدة على الساحل تنتظر سفينة غابت منذ سنين، وحارسة شابة تكتشف أن أحدا لا يريد لها أن تعود.',
  genre: 'رواية تشويق',
  period: 'أواخر القرن التاسع عشر',
  pool: [
    'كان البحر يقترب ببطء كأن أمامه الليل كله ليفكر.',
    'أشعلت ليلى الفتيل وأحصت القوارب التي كان ينبغي أن تعود.',
    'لم يعد أحد في البلدة يذكر السفينة بعد الشتاء الثاني.',
    'تسلل الملح إلى المفاصل والخبز والرسائل.',
    'من أعلى المنارة بدت البيوت كحفنة من الحصى على الشاطئ.',
    'قال سالم إن الدفتر مجرد دفتر، ثم أقفل عليه الدرج.',
    'وقف طائر النورس على السور يراقبها بكثير من الريبة.',
    'دق جرس الميناء مرتين، وهو لا يفعل ذلك دون سبب.',
    'ورثت المصباح والديون وعادة أبيها في الانتظار.',
    'زحف الضباب من الرأس البحري وابتلع آخر الرصيف.',
    'كان الصغير يرسم السفن على كل شيء، حتى على ظهر الفواتير.',
    'ابتسم رئيس الميناء بفمه فقط.',
    'لاح ضوء فوق الماء حيث لا يحق لأي ضوء أن يكون.',
    'تركت حذاءاها أثرين داكنين على كل درجة من السلم.',
    'كانت أم حسن تبيع السمك والأسرار، وتطلب ثمنا أكبر للسمك.',
    'تغيرت الريح قبل منتصف الليل وحملت رائحة القطران.',
    'طوى الخريطة على ثنيات أقدم من عمره.',
    'في الأسفل ارتطم باب كان يجب أن يكون موصدا.',
    'كتبت ليلى الساعة في الهامش ووضعت تحتها خطا ثقيلا.',
    'مع الصباح ستتغير الحكاية، لأن أحدا سيحرص على تغييرها.'
  ],
  chapters: [
    {
      title: 'انطفاء المصباح',
      status: 'final',
      synopsis: 'تجد ليلى المصباح باردا ومخزن الزيت مفتوحا.',
      opening: 'في الثانية وربع فجرا انطفأ مصباح البلدة للمرة الأولى منذ أربعين عاما.',
      section: 'مخزن الزيت',
      quote: 'أبقه مضيئا لأجلهم، وسيعرفون طريق العودة.',
      list: ['ثلاثة براميل فارغة', 'أثر قدم مبلل', 'مفتاح ما زال دافئا'],
      paragraphs: 22,
      pageBreakAt: 16
    },
    {
      title: 'ما يخفيه الميناء',
      status: 'in_progress',
      synopsis: 'رئيس الميناء يريد إغلاق الأمر، وسالم يرفض أن يقول لماذا.',
      opening: 'كانت شؤون الميناء تقضى قبل الفطور، حين يكون الناس أجوع من أن يجادلوا.',
      section: 'الدفتر',
      quote: 'كل سفينة مدينة لنا سفينة لا بد أن ترجع.',
      list: ['النورس، مفقودة', 'الياسمينة، بيعت', 'الموجة التاسعة، لم تسدد'],
      paragraphs: 24
    },
    {
      title: 'الضوء الثاني',
      status: 'draft',
      synopsis: 'هناك من يشعل مصباحا آخر للسفينة الغائبة.',
      opening: 'رأته من الشرفة: صغيرا أصفر صبورا، خلف الرأس البحري.',
      section: 'عبر الممر',
      quote: 'مصباح واحد يهديهم إلى البيت، ومصباحان يقودانهم إلى الصخر.',
      list: ['يغمر الماء الممر في الخامسة', 'القارب يسرب', 'لا تخبري أحدا'],
      paragraphs: 20
    }
  ],
  snapshots: ['المطلع الأول', 'قبل مخزن الزيت'],
  freePage: ['سطور لم تجد مكانها بعد.', 'البلدة التي تنتظر هي نفسها البلدة التي تنسى.'],
  scenes: [
    { title: 'الزجاج البارد', heading: 'غرفة المصباح، ليلا', characters: 'ليلى', place: 'غرفة المصباح', time: 'الثانية', goal: 'إشعال المصباح', conflict: 'الزيت مفقود', outcome: 'تشعله بزيت البيت', readiness: 'written', colour: 'blue', synopsis: 'المصباح بارد.', purpose: 'فتح اللغز', emotionalGoal: 'القلق' },
    { title: 'فطور مع الرئيس', heading: 'مكتب الميناء', characters: 'ليلى، منصور', place: 'المكتب', time: 'الفجر', goal: 'الإبلاغ عن السرقة', conflict: 'يتهمها بالإهمال', outcome: 'ينذرها', readiness: 'ready', colour: 'amber', synopsis: 'منصور يغلق الملف.', purpose: 'ظهور الخصم', emotionalGoal: 'الغضب' },
    { title: 'سمك وأسرار', heading: 'سوق السمك', characters: 'ليلى، أم حسن', place: 'السوق', time: 'الصباح', goal: 'معرفة المشتري', conflict: 'أم حسن تريد الثمن', outcome: 'اسم: سالم', readiness: 'ready', colour: 'green', synopsis: 'اسم مقابل دين.', purpose: 'تحول الشك', emotionalGoal: 'الحيرة' },
    { title: 'الدرج المقفل', heading: 'بيت سالم', characters: 'ليلى، سالم', place: 'بيت سالم', time: 'المساء', goal: 'رؤية الدفتر', conflict: 'سالم يمنعها', outcome: 'يحرق ورقة', readiness: 'idea', colour: 'red', synopsis: 'ورقة في النار.', purpose: 'رفع الرهان', emotionalGoal: 'الخيانة' },
    { title: 'على الرمل', heading: 'الحطام عند الجزر', characters: 'ليلى، ياسر', place: 'الحطام', time: 'الظهر', goal: 'بلوغ الحطام', conflict: 'المد يعود', outcome: 'يحملان اللفافة', readiness: 'idea', colour: 'violet', synopsis: 'الحطام يبوح.', purpose: 'المنتصف', emotionalGoal: 'الدهشة' },
    { title: 'مصباحان', heading: 'الرأس البحري', characters: 'الجميع', place: 'رأس النوارس', time: 'منتصف الليل', goal: 'إطفاء الضوء الكاذب', conflict: 'ضباب ومد', outcome: 'مفتوح', readiness: 'idea', colour: 'none', synopsis: 'الذروة على الصخور.', purpose: 'الذروة', emotionalGoal: 'العزم' }
  ],
  sceneGroup: 'الفصل الافتتاحي',
  events: [
    { title: 'إبحار السفينة', synopsis: 'أحد عشر رجلا يغادرون مع المد.', time: 'قبل عشر سنوات', place: 'الرصيف' },
    { title: 'العاصفة', synopsis: 'يشاهد ضوءان تلك الليلة.', time: 'قبل عشر سنوات', place: 'رأس النوارس' },
    { title: 'انطفاء المصباح', synopsis: 'تبدأ الحكاية.', time: 'الحاضر', place: 'المنارة' }
  ],
  beats: [
    { title: 'التمهيد', note: 'البلدة ومصباحها.', colour: 'blue', scenes: [0] },
    { title: 'الحدث المحرك', note: 'سرقة الزيت.', colour: 'amber', scenes: [0, 1] },
    { title: 'المنتصف', note: 'ظهور الحطام.', colour: 'violet', scenes: [4] },
    { title: 'الذروة', note: 'مصباحان في الضباب.', colour: 'red', scenes: [5] }
  ],
  threads: [
    { title: 'الزيت المفقود', note: 'من يحتاج مصباحا ثانيا؟', colour: 'amber', scenes: [0, 2, 5] },
    { title: 'دفتر الديون', note: 'ما تخفيه الأرقام.', colour: 'red', scenes: [1, 3] }
  ],
  moments: ['الليلة الأولى', 'اليوم الأول', 'اليوم الأول مساء', 'اليوم الثاني', 'اليوم الرابع', 'الليلة الرابعة'],
  bible: [
    bibleEntry('character', 'ليلى الحداد', ['البطلة'], { aliases: 'ليلى', role: 'حارسة المنارة', age: '29', appearance: 'طويلة، على أصابعها حبر.', personality: 'صبورة حتى تنفد.', background: 'نشأت في المنارة.', goal: 'أن يبقى المصباح مضيئا.', flaw: 'تتأخر في طلب العون.' }, { fear: 'أن يكون أبوها قد رحل باختياره.', wantsMost: 'أن تعرف الحقيقة.' }),
    bibleEntry('character', 'سالم العطار', ['الدفتر'], { aliases: 'سالم', role: 'كاتب الميناء', age: '46', appearance: 'أنيق شاحب.', personality: 'حذر قليل الكلام.', background: 'جاء إلى البلدة معدما.', goal: 'أن يبقى الماضي مغلقا.', flaw: 'وفاؤه لمن لا يستحق.' }, { secret: 'رأى الضوء الثاني.' }),
    bibleEntry('character', 'منصور النجار', ['الميناء', 'الخصم'], { aliases: 'منصور', role: 'رئيس الميناء', age: '61', appearance: 'عريض، بسلسلة ساعة فضية.', personality: 'لطيف لا يتزحزح.', background: 'يملك نصف القوارب.', goal: 'تحصيل كل دين.', flaw: 'يظن أن لكل شيء ثمنا.' }),
    bibleEntry('character', 'أم حسن', ['السوق'], { aliases: 'أم حسن', role: 'بائعة السمك', age: '72', appearance: 'شال أحمر ويدان قويتان.', personality: 'حادة وحنون.', background: 'أرملة طباخ السفينة.', goal: 'أن تعيش أكثر من منصور.', flaw: 'تبيع ما يجب أن يوهب.' }),
    bibleEntry('location', 'بلدة المرسى', ['البلدة'], { kind: 'بلدة ساحلية', description: 'هلال من البيوت حول رصيف واحد.', atmosphere: 'قطران وملح وترقب.', history: 'أغناها السمك وأفقرتها العواصف.' }, { sounds: 'النوارس والحبال.' }),
    bibleEntry('location', 'غرفة المصباح', ['المصباح'], { kind: 'غرفة في البرج', description: 'زجاج من كل جانب ومصباح نحاسي.', atmosphere: 'دافئة موحشة.', history: 'أضيئت كل ليلة أربعين عاما.' }, { smells: 'الزيت والنحاس الساخن.' }, 'بلدة المرسى'),
    bibleEntry('location', 'رأس النوارس', ['الصخر'], { kind: 'رأس بحري', description: 'صخر أسود يمتد تحت الماء.', atmosphere: 'ريح ورذاذ.', history: 'تسعة عشر حطاما على الخريطة.' }, { secret: 'كوخ فيه مصباح ثان.' }),
    bibleEntry('term', 'عهد المصباح', ['عرف'], { definition: 'وعد الحارس ألا يظلم المصباح.', origin: 'الحارس الأول' }),
    bibleEntry('term', 'الضوء الكاذب', ['البحر'], { definition: 'مصباح يستدرج السفن إلى الصخر.', origin: 'لصوص الحطام' })
  ],
  relations: [
    ['ليلى الحداد', 'سالم العطار', 'تشك فيه'],
    ['سالم العطار', 'منصور النجار', 'يعمل لديه'],
    ['منصور النجار', 'ليلى الحداد', 'دائنها'],
    ['أم حسن', 'ليلى الحداد', 'تحميها'],
    ['ليلى الحداد', 'غرفة المصباح', 'تحرسها']
  ],
  notes: [
    { owner: 'ليلى الحداد', folder: 'الماضي', entries: [
      { title: 'ليلة الأب الأخيرة', lines: ['خرج إلى [[رأس النوارس]] ولم يعد. #الماضي', 'لم تره إلا [[أم حسن]].'] },
      { title: 'طريقة كلامها', lines: ['أجوبة قصيرة وصمت طويل. #الصوت'] },
      { title: 'ما عليها', lines: ['الدين مكتوب في دفتر [[سالم العطار]]. #الدين'] }
    ] },
    { owner: 'غرفة المصباح', folder: 'تفاصيل', entries: [
      { title: 'قوانين الغرفة', lines: ['نقش [[عهد المصباح]] فوق الباب. #عرف', 'تلمسه [[ليلى الحداد]] دون أن تنتبه.'] }
    ] }
  ],
  vault: {
    files: {
      'وارد/كلمات الضباب.md': 'أسماء الضباب عند أهل البلدة. #لغة\n\nانظر [[سجل الطقس]].',
      'وارد/حديث السوق.md': 'دفع رئيس الميناء فضة ذلك الأسبوع. #إشاعة',
      'وارد/سطر للنهاية.md': 'المصباح مجرد مصباح حتى ينتظره أحد. #نهاية',
      'بحث/سجل الطقس.md': '## الربيع\nضباب في أغلب الصباحات. #طقس\n\nراجع [[المد والمصباح]].',
      'بحث/المد والمصباح.md': 'المد الضعيف يخفي الحطام. #بحر\n\nمرتبطة بـ [[سجل الطقس]].',
      'بحث/البحارة/العقد.md': 'عقدة الدين تعقد من اليسار. #ميناء'
    },
    filings: [
      ['حديث السوق', [3, 2]],
      ['المد والمصباح', [8]]
    ]
  },
  ideas: [
    { text: 'للزيت رائحة القرنفل، ولا يبيعه إلا دكان واحد.', x: 40, y: 40, colour: 'amber', group: 'أدلة' },
    { text: 'زر من كم كاتب في المخزن.', x: 320, y: 60, colour: 'amber', group: 'أدلة' },
    { text: 'سالم يحتفظ بالورقة المحروقة.', x: 600, y: 90, colour: 'red', group: 'أدلة' },
    { text: 'رسومات الصغير تظهر الضوء الثاني منذ سنين.', x: 60, y: 300, colour: 'violet', group: 'منعطفات' },
    { text: 'هل نجا زوج أم حسن؟', x: 340, y: 320, colour: 'violet', group: 'منعطفات' },
    { text: 'النهاية: ليلى تسلم المصباح لغيرها.', x: 640, y: 300, colour: 'green', group: 'نهايات' }
  ],
  tasks: ['مراجعة مواعيد المد والجزر', 'ضبط الساعة في الفصل الأول', 'تسمية رجال السفينة', 'قراءة الفصل الثاني بصوت عال'],
  template: 'مكتب المراجعة'
}

/**
 * ============================================================
 *  今月のプログラム（パパが毎月 AI と一緒に書き換えるファイル）
 * ============================================================
 *
 *  - 毎月の変更は このファイルだけ。`npm run deploy` で 画面と いっしょに GitHub Pages へ（Apps Script は さわらない）
 *  - 子どもに見せる文字は「ひらがな＋1年生で習ったカタカナ・漢字」で書きます。
 *  - タスクは 4つで 固定です。id は変えないでください（記録の集計に使います）。
 *      shukudai … がっこうの しゅくだい（ひとまとめで 1こ。まいにち。ない ひも「やった」で OK）
 *      razkids  … ラズキッズ（えいご）
 *      dokusho  … どくは ノート（id は そのまま dokusho）
 *      sansu    … さんすう（math: true … アプリの「さんすう」タブで もんだいを とくと できた！になる）
 *  - days: 0=にち 1=げつ 2=か 3=すい 4=もく 5=きん 6=ど（省略すると毎日）
 *  - 素の JavaScript（var で宣言・関数呼び出しなし）で書いてください。
 */
var PROGRAM = {
  version: '2026-12',            // 月が変わったら更新（例: '2026-12'）
  appTitle: 'そだててできた',
  monthTitle: '12がつは しばまると クリスマスを むかえよう！',

  // 見た目のテーマ
  theme: {
    color: '#D2463C',            // メインカラー（クリスマスの あか）
    stamp: '🎄',                 // 1日ぜんぶできた日に押されるスタンプ
    confetti: ['🎄', '🎁', '⭐', '❄️', '🐾']
  },

  // 毎日のしゅくだい
  tasks: [
    { id: 'shukudai', label: 'しゅくだい',      icon: '🎒', stars: 1,                         hint: 'ない ひ・ふゆやすみは「やった」で OK！' },
    { id: 'razkids',  label: 'ラズキッズ',      icon: '🔤', stars: 1,                         hint: 'えいごの ほんを よもう' },
    { id: 'dokusho',  label: 'どくは ノート',   icon: '📒', stars: 1,                         hint: 'よんだ ほんを かこう' },
    { id: 'sansu',    label: 'さんすう',        icon: '🔢', stars: 1, math: true,             hint: 'もんだいに ちょうせん！' }
  ],

  // さんすう タブ：「ずに かいて かんがえる」おはなしの もんだい（1か月ぶんの けいかく）
  //  その日の 日にちで「テーマ」が きまり、まいにち ちがう もんだいが count もん でる（テーマ 3もん ＋ ドリル 1もん ＋ とけい 1もん。おなじ日は おなじ もんだい）
  //  types（もんだいの しゅるい）:
  //    total     … まえから ○ばんめ、うしろに △ → ぜんぶで（4＋8）
  //    behind    … ○にん ならぶ、まえから △ばんめ → うしろには なんにん（12−5）
  //    front     … まえに ○にん → なんばんめ（5＋1）
  //    ends      … ひだりから ○ばんめ・みぎから △ばんめ → みんなで（7＋5−1）
  //    between   … ○ばんめと △ばんめの あいだは なんにん（9−3−1）
  //    behindrank… まえから ○ばんめは うしろから なんばんめ（12−5＋1）
  //    give      … ○こを △にんに 1こずつ → のこりは（15−8）
  //    seats     … いす ○こ・こども △にん → すわれないのは（11−8）
  //    gotback   … △にんが 1こずつ とって ○こ のこった → はじめは（6＋5）
  //    more/less … ○より △ おおい／すくない → いくつ（7＋4／12−5）
  //    drill     … ドリル（たすのかな ひくのかな）と おなじ かたち（total / ends / give の どれか）
  //    clock     … とけいを よむ（ちょうど・はん・5ふん きざみ。ながい はり と みじかい はり）
  //    roll      … ころがる つみき：○かい ころがすと うえは なんに なる（4かいで もとに もどる）
  //    rollsum   … ころがる つみき：うえに きた かずの ごうけい（はじめの うえは かぞえない）
  //  extras: まいにちの もんだいに かならず 1もんずつ たす しゅるい（count の うちわけ）
  //  practice: れんしゅう だけに でる テーマ
  math: {
    count: 5,
    extras: ['drill', 'clock'],
    practice: [
      { icon: '📘', title: 'ドリルと おなじ もんだい', types: ['total', 'ends', 'give'] },
      { icon: '🕐', title: 'とけい', types: ['clock'] },
      { icon: '🎲', title: 'ころがる つみき', types: ['roll', 'rollsum'] }
    ],
    plan: [
      { from: 1,  to: 7,  icon: '⛄', title: 'りょうはしと あいだ',   types: ['ends', 'between', 'behindrank', 'ends'] },
      { from: 8,  to: 14, icon: '🎁', title: 'プレゼントを くばろう', types: ['give', 'seats', 'gotback', 'seats'] },
      { from: 15, to: 19, icon: '🍰', title: 'おおい・すくない',     types: ['more', 'less', 'gotback', 'less'] },
      { from: 20, to: 28, icon: '🎲', title: 'ころがる つみき',     types: ['roll', 'rollsum', 'rollsum'] },
      { from: 29, to: 31, icon: '🏆', title: '1ねんの まとめ',       types: ['rollsum', 'ends', 'between', 'behindrank', 'seats', 'less'] }
    ]
  },

  // えいごで はなそう：おだいを みて じぶんで かんがえた えいごを ろくおん する。おだいは 日がわり（themes の じゅん）
  //  声は「こえ」シートに のこり、どの端末でも きける。★には 入らない。いらなくなったら english を まるごと けす
  //  themes: 2〜3ぶんで こたえる おだいに する（「○○は なに？」だけに しない）。tips＝はなす じゅんばん（いつも みえる）、start・words＝ヒントの いいだし
  //  stickers: はなした 日の かずだけ もらえる シール。⚠ じゅんばんを かえない（もらった シールが かわってしまう）。たすときは したに。7まいめごとに キラキラ
  english: {
    seconds: 40,                                 // ろくおんの ながさ（さいだい びょう。40より ながく しない）
    themes: [
      { icon: '🍎', ja: 'すきな たべものと、すきな わけを おしえて！',
        en: 'What is your favorite food? Why?', tips: ['なにが すき？', 'どんな あじ？', 'いつ たべる？'],
        start: 'My favorite food is …', words: ['I like it because …', 'It tastes …', 'I eat it with my family.'] },
      { icon: '🌅', ja: 'きょう したことを じゅんばんに はなそう',
        en: 'What did you do today?', tips: ['はじめに なにを した？', 'つぎは？', 'どうだった？'],
        start: 'First, I …', words: ['Then, I …', 'After that, I …', 'It was fun!'] },
      { icon: '🐕', ja: 'しばまるは どんな いぬ？ くわしく はなそう',
        en: 'Tell me about Shibamaru.', tips: ['どんな いろ？', 'なにが できる？', 'どこが すき？'],
        start: 'Shibamaru is a …', words: ['He has …', 'He can …', 'I love him because …'] },
      { icon: '🎂', ja: 'たんじょうびに なにを したい？',
        en: 'What do you want to do on your birthday?', tips: ['だれと？', 'なにを する？', 'なにを たべる？'],
        start: 'On my birthday, I want to …', words: ['I want to eat …', 'I will play with …', 'It will be …'] },
      { icon: '🏖️', ja: 'たのしかった おでかけの はなしを しよう',
        en: 'Tell me about a fun trip.', tips: ['どこへ いった？', 'だれと？', 'なにを した？'],
        start: 'I went to …', words: ['I went with …', 'I saw …', 'I had fun because …'] },
      { icon: '🦸', ja: 'おおきくなったら なにに なりたい？ どうして？',
        en: 'What do you want to be? Why?', tips: ['なにに なりたい？', 'どうして？', 'なにを したい？'],
        start: 'I want to be a …', words: ['because I like …', 'I want to help …', 'I will …'] },
      { icon: '👭', ja: 'ともだちを しょうかい しよう',
        en: 'Tell me about your friend.', tips: ['どんな こ？', 'いっしょに なにを する？', 'どこが すき？'],
        start: 'My friend is …', words: ['We like to … together.', 'He is good at …', 'She is kind because …'] },
      { icon: '🏠', ja: 'いえの なかで すきな ばしょは どこ？',
        en: 'What is your favorite place at home?', tips: ['どこ？', 'なにが ある？', 'そこで なにを する？'],
        start: 'My favorite place is …', words: ['There is …', 'I like to … there.', 'I feel …'] },
      { icon: '🦁', ja: 'どうぶつに なれるなら、なにに なる？',
        en: 'If you were an animal, what would you be?', tips: ['なにに なる？', 'なにが できる？', 'なにを したい？'],
        start: 'I want to be a …', words: ['because it can …', 'I would eat …', 'I would live in …'] },
      { icon: '📖', ja: 'すきな ほんの おはなしを おしえて！',
        en: 'Tell me about a book you like.', tips: ['だれが でてくる？', 'なにが おきる？', 'どこが すき？'],
        start: 'I like the book about …', words: ['The story is about …', 'In the story, …', 'My favorite part is …'] },
      { icon: '🪄', ja: 'まほうが つかえたら、なにを する？',
        en: 'If you had magic, what would you do?', tips: ['どんな まほう？', 'だれに つかう？', 'どう なる？'],
        start: 'If I had magic, I would …', words: ['I would make …', 'I would fly to …', 'Everyone would be …'] },
      { icon: '🍳', ja: 'すきな りょうりの つくりかたを おしえて！',
        en: 'How do you make your favorite food?', tips: ['なにを いれる？', 'つぎに なにを する？', 'どんな あじ？'],
        start: 'First, you need …', words: ['Then, you cut …', 'Next, you mix …', 'Finally, you eat it!'] },
      { icon: '☔', ja: 'あめの ひは なにを して あそぶ？',
        en: 'What do you do on a rainy day?', tips: ['なにを する？', 'だれと？', 'どうして すき？'],
        start: 'On a rainy day, I …', words: ['I play … with …', 'I like it because …', 'When it stops, I …'] },
      { icon: '🏫', ja: 'がっこうで すきな じかんは なに？',
        en: 'What do you like about school?', tips: ['どの じかん？', 'なにを する？', 'どうして？'],
        start: 'At school, I like …', words: ['because we can …', 'My teacher is …', 'My friends and I …'] },
      { icon: '🎄', ja: 'すきな きせつは いつ？ どうして？',
        en: 'What season do you like? Why?', tips: ['いつが すき？', 'どんな てんき？', 'なにが できる？'],
        start: 'My favorite season is …', words: ['because it is …', 'I can … in summer.', 'I can … in winter.'] },
      { icon: '🧸', ja: 'たからものを しょうかい しよう',
        en: 'Tell me about your treasure.', tips: ['なに？', 'だれに もらった？', 'どうして だいじ？'],
        start: 'My treasure is …', words: ['I got it from …', 'It looks …', 'It is special because …'] },
      { icon: '😂', ja: 'さいきん わらった ことを おしえて！',
        en: 'What made you laugh?', tips: ['なにが あった？', 'だれと いた？', 'どう なった？'],
        start: 'I laughed because …', words: ['I was with …', 'He said …', 'It was so funny!'] },
      { icon: '🚀', ja: 'うちゅうへ いったら、なにを する？',
        en: 'What would you do in space?', tips: ['なにで いく？', 'なにが みえる？', 'だれと あう？'],
        start: 'I would go to space by …', words: ['I would see …', 'I would meet …', 'I would feel …'] },
      { icon: '🙏', ja: 'かぞくに ありがとうを つたえよう',
        en: 'Say thank you to your family.', tips: ['だれに？', 'なにを して くれた？', 'どんな きもち？'],
        start: 'Thank you for …', words: ['You always …', 'It makes me happy because …', 'I want to … for you.'] },
      { icon: '⚽', ja: 'とくいな ことの やりかたを おしえて！',
        en: 'Teach me something you can do well.', tips: ['なにが とくい？', 'どう やる？', 'こつは なに？'],
        start: 'I am good at …', words: ['First, you …', 'Then, you …', 'Please try it!'] },
      { icon: '🍽️', ja: 'ばんごはんに なにを たべたい？ だれと？',
        en: 'What do you want for dinner?', tips: ['なにを たべる？', 'だれと？', 'デザートは？'],
        start: 'For dinner, I want …', words: ['because it is …', 'I want to eat with …', 'For dessert, I want …'] },
      { icon: '😴', ja: 'どんな ゆめを みたい？',
        en: 'What do you want to dream about?', tips: ['どこに いる？', 'だれが でてくる？', 'なにが おきる？'],
        start: 'In my dream, I am …', words: ['I can see …', 'We are …', 'Then, we …'] },
      { icon: '🏞️', ja: 'まどの そとに なにが みえる？ くわしく！',
        en: 'What can you see from the window?', tips: ['なにが みえる？', 'どんな いろ？', 'だれが いる？'],
        start: 'I can see …', words: ['There are …', 'The sky is …', 'Someone is …'] },
      { icon: '💪', ja: 'むずかしかったけど がんばった こと',
        en: 'Tell me about something hard you did.', tips: ['なにを した？', 'どこが むずかしかった？', 'いまは どう？'],
        start: 'It was hard to …', words: ['I practiced …', 'At first, I …', 'Now, I can …'] },
      { icon: '🎁', ja: 'ともだちに プレゼントを あげるなら？',
        en: 'What present would you give a friend?', tips: ['だれに？', 'なにを あげる？', 'どうして それ？'],
        start: 'I would give … a …', words: ['because he likes …', 'because she likes …', 'I would say, “…”'] },
      { icon: '📅', ja: 'つぎの おやすみに なにを したい？',
        en: 'What do you want to do this weekend?', tips: ['どこへ いく？', 'だれと？', 'なにを する？'],
        start: 'This weekend, I want to …', words: ['I will go to …', 'I will go with …', 'I am excited because …'] },
      { icon: '🐾', ja: 'しばまるの いちにちを かんがえよう',
        en: 'Tell me about Shibamaru’s day.', tips: ['あさは なにを する？', 'ひるは？', 'よるは？'],
        start: 'In the morning, Shibamaru …', words: ['In the afternoon, he …', 'At night, he …', 'He is happy when …'] },
      { icon: '🗾', ja: 'がいこくの ひとに にほんを おしえよう',
        en: 'Tell me about Japan.', tips: ['どんな ところ？', 'なにが おいしい？', 'なにが みられる？'],
        start: 'I live in Japan. It is …', words: ['You can eat …', 'You can see …', 'Please come to Japan!'] }
    ],
    stickers: [
      '🍎 apple', '🐶 dog', '⭐ star', '🚗 car', '🌸 flower', '🍌 banana', '🦁 lion',
      '🐱 cat', '☀️ sun', '⚽ ball', '🐟 fish', '📖 book', '🍓 strawberry', '🦄 unicorn',
      '🐰 rabbit', '🌙 moon', '🚌 bus', '🍩 donut', '🐢 turtle', '🎩 hat', '👑 crown',
      '🐼 panda', '🍇 grapes', '✈️ airplane', '🐝 bee', '🎂 cake', '🌈 rainbow', '🐉 dragon',
      '🐘 elephant', '🍊 orange', '🚲 bike', '🦋 butterfly', '🌳 tree', '🎸 guitar', '🚀 rocket',
      '🐧 penguin', '🍞 bread', '☂️ umbrella', '🐸 frog', '🥕 carrot', '🎈 balloon', '💎 diamond',
      '🐵 monkey', '🍦 ice cream', '🚂 train', '🐴 horse', '🔑 key', '🥚 egg', '🏰 castle',
      '🐬 dolphin', '🍑 peach', '⛄ snowman', '🦉 owl', '🎹 piano', '🌍 earth', '🏆 trophy'
    ]
  },

  // しばまる（にわで くらす。なでる・ボール・ごはん・げい・きせかえ・さんぽ）
  pet: {
    fullAt: 4,                                   // 1日に ほね🦴 を この かずで おなか いっぱい
    yard: ['🎄', '⛄', '🎁', '🏠'],             // にわの かざり（月ごとに かえると きせつかんが でる）
    // げい：これまでの ★の ごうけいが at に なると おぼえる（id は かえない）
    tricks: [
      { id: 'sit',   name: 'おすわり', anim: 'sit',   at: 0 },
      { id: 'paw',   name: 'おて',     anim: 'paw',   at: 5 },
      { id: 'jump',  name: 'ジャンプ', anim: 'jump',  at: 15 },
      { id: 'spin',  name: 'くるりん', anim: 'spin',  at: 30 },
      { id: 'roll',  name: 'ごろーん', anim: 'roll',  at: 55 },
      { id: 'dance', name: 'ダンス',   anim: 'dance', at: 85 },
      { id: 'bang',  name: 'バーン！', anim: 'bang',  at: 120 }
    ],
    walks: [
      { emoji: '🌳', name: 'こうえん' },
      { emoji: '🌊', name: 'うみ' },
      { emoji: '⛰️', name: 'やま' },
      { emoji: '✨', name: 'イルミネーション' },
      { emoji: '🍰', name: 'ケーキ やさん' },
      { emoji: '⛩️', name: 'じんじゃ' }
    ]
  },

  // きせかえ アイテム（at ＝ これまでに あつめた ★の ごうけい。月を こえて たまる）
  // ⚠ id は かえない。あたらしい アイテムは したに たしていく
  items: [
    { id: 'cap',     emoji: '🧢', name: 'ぼうし',         at: 10 },
    { id: 'flower',  emoji: '🌸', name: 'はなかざり',     at: 25 },
    { id: 'glasses', emoji: '👓', name: 'めがね',         at: 45 },
    { id: 'scarf',   emoji: '🧣', name: 'マフラー',       at: 70 },
    { id: 'tophat',  emoji: '🎩', name: 'シルクハット',   at: 100 },
    { id: 'grad',    emoji: '🎓', name: 'はかせの ぼうし', at: 140 },
    { id: 'medal',   emoji: '🏅', name: 'メダル',         at: 190 },
    { id: 'star',    emoji: '🌟', name: 'ひかる ほし',     at: 250 },
    { id: 'santa',   emoji: '🎅', name: 'サンタの ぼうし', at: 260 }
  ],

  // ★の 累計で そだつ キャラクター（at = これまでに あつめた ★の ごうけい。月を こえて そだち、もどらない）
  // ⚠ これまでの だんかいは けさない。あたらしい だんかいは したに たしていく（at は だんだん おおきく）
  // 11月おわりの 累計は さいだい 120くらい。12月の よてい★：31日×4 ＝ 124 → 12月おわりは さいだい 245くらい
  character: {
    name: 'しばまる',
    stages: [
      // ― 11月 ―
      { at: 0,   emoji: '🐶', title: 'あかちゃん しばけん', size: 0.75 },
      { at: 18,  emoji: '🐶', title: 'こいぬ',             size: 0.9 },
      { at: 48,  emoji: '🐕', title: 'げんきな しばけん',   size: 1.0 },
      { at: 84,  emoji: '🐕', badge: '🎀', title: 'おしゃれ しばけん', size: 1.12 },
      { at: 115, emoji: '🐕', badge: '👑', title: 'しばけん キング',   size: 1.25 },
      // ― 12月 ―
      { at: 150, emoji: '🐕', badge: '🧣', title: 'ぬくぬく しばけん',   size: 1.3 },
      { at: 190, emoji: '🐕', badge: '⛄', title: 'ゆきあそび しばけん', size: 1.35 },
      { at: 235, emoji: '🐕', badge: '🎄', title: 'クリスマス しばけん', size: 1.4 }
    ]
  },

  // 1しゅうかんの もくひょう と ごほうび（1しゅうかんの よてい★：7日×4 ＝ 28）
  weeklyGoal: {
    stars: 24,
    reward: 'にちようびに すきな おやつを えらべる'
  },

  // できた！のときに ランダムで でる ことば
  cheers: ['すごい！', 'やったね！', 'かっこいい！', 'その ちょうし！', 'てんさい！', 'しばまるも しっぽ ふってるよ！', 'サンタさんも みてるよ！'],

  // 1日 ぜんぶ できたときの ことば
  allDoneMessage: 'きょうの ぶん ぜんぶ できた！',

  // 1日の おわりに えらぶ きもち
  moods: [
    { id: 'great', emoji: '😆', label: 'たのしかった' },
    { id: 'good',  emoji: '🙂', label: 'ふつう' },
    { id: 'hard',  emoji: '😣', label: 'むずかしかった' },
    { id: 'tired', emoji: '😪', label: 'つかれた' }
  ]
};

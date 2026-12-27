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
  //  stickers: はなした 日の かずだけ もらえる シール。⚠ じゅんばんを かえない（もらった シールが かわってしまう）。たすときは したに。7まいめごとに キラキラ
  english: {
    seconds: 30,                                 // ろくおんの ながさ（さいだい びょう。30より ながく しない）
    themes: [
      { icon: '🍎', ja: 'すきな たべものは なに？', en: 'What food do you like?', start: 'I like …', words: ['pizza', 'sushi', 'apples', 'curry'] },
      { icon: '🐶', ja: 'すきな どうぶつは なに？', en: 'What animal do you like?', start: 'I like …', words: ['dogs', 'cats', 'rabbits', 'pandas'] },
      { icon: '😊', ja: 'きょうの きぶんは どう？', en: 'How are you today?', start: 'I am …', words: ['happy', 'sleepy', 'hungry', 'great'] },
      { icon: '⚽', ja: 'なにを して あそびたい？', en: 'What do you want to play?', start: 'I want to play …', words: ['soccer', 'tag', 'cards', 'games'] },
      { icon: '🎨', ja: 'すきな いろは なに？', en: 'What color do you like?', start: 'I like …', words: ['red', 'blue', 'pink', 'green'] },
      { icon: '💪', ja: 'できる ことを おしえて！', en: 'What can you do?', start: 'I can …', words: ['swim', 'run fast', 'sing', 'jump'] },
      { icon: '🐕', ja: 'しばまるを しょうかい しよう', en: 'Tell me about Shibamaru.', start: 'Shibamaru is …', words: ['cute', 'fluffy', 'small', 'my friend'] },
      { icon: '🎁', ja: 'いま ほしい ものは なに？', en: 'What do you want?', start: 'I want …', words: ['a book', 'a ball', 'a toy', 'a cake'] },
      { icon: '☀️', ja: 'きょうの てんきは？', en: 'How is the weather?', start: 'It is …', words: ['sunny', 'rainy', 'cloudy', 'cold'] },
      { icon: '👋', ja: 'じこしょうかい しよう', en: 'Tell me about you.', start: 'Hello! I am …', words: ['seven', 'a boy', 'a girl', 'a student'] },
      { icon: '🍽️', ja: 'きょう なにを たべた？', en: 'What did you eat today?', start: 'I ate …', words: ['rice', 'bread', 'eggs', 'noodles'] },
      { icon: '👀', ja: 'いま なにが みえる？', en: 'What can you see?', start: 'I can see …', words: ['a chair', 'a window', 'a pencil', 'a clock'] },
      { icon: '✈️', ja: 'どこに いきたい？', en: 'Where do you want to go?', start: 'I want to go to …', words: ['the sea', 'the park', 'the zoo', 'space'] },
      { icon: '❤️', ja: 'だいすきな ひとは だれ？', en: 'Who do you love?', start: 'I love …', words: ['my mom', 'my dad', 'my friend', 'my family'] },
      { icon: '🦸', ja: 'なにに なりたい？', en: 'What do you want to be?', start: 'I want to be …', words: ['a doctor', 'a singer', 'a pilot', 'a chef'] },
      { icon: '🔢', ja: 'すきな かずは なに？', en: 'What number do you like?', start: 'I like …', words: ['one', 'three', 'seven', 'ten'] },
      { icon: '🍦', ja: 'すきな おやつは なに？', en: 'What snack do you like?', start: 'I like …', words: ['ice cream', 'cookies', 'chocolate', 'candy'] },
      { icon: '🌙', ja: 'ねる まえに なにを する？', en: 'What do you do at night?', start: 'I …', words: ['read', 'sleep', 'take a bath', 'brush my teeth'] },
      { icon: '🎵', ja: 'すきな ことは なに？', en: 'What do you like to do?', start: 'I like to …', words: ['sing', 'dance', 'draw', 'read'] },
      { icon: '🙏', ja: 'ありがとうを つたえよう', en: 'Say thank you!', start: 'Thank you for …', words: ['the food', 'your help', 'the gift', 'playing'] },
      { icon: '🐾', ja: 'しばまるに はなしかけよう', en: 'Talk to Shibamaru!', start: 'Shibamaru, …', words: ['sit', 'let\'s play', 'good boy', 'I like you'] }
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

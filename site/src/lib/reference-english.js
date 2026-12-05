// English grammar tables: irregular verbs, tenses with passive voice, direct and indirect speech. Pure data, no DOM.

const split = (text) => text.trim().split('\n').map((line) => line.split('|').map((cell) => cell.trim()));

/** Base form | past simple | past participle | Hindi meaning · UK/US notes. Where two forms are shown, both are correct. */
export const IRREGULAR_VERBS = split(`
arise|arose|arisen|उठना, उत्पन्न होना
awake|awoke|awoken|जागना
be|was / were|been|होना · am, is → was; are → were
bear|bore|borne|सहना, जन्म देना · born = जन्मा हुआ
beat|beat|beaten|मारना, हराना
become|became|become|बनना
begin|began|begun|शुरू करना
bend|bent|bent|झुकना, मोड़ना
bet|bet|bet|शर्त लगाना
bind|bound|bound|बाँधना
bite|bit|bitten|काटना
bleed|bled|bled|खून बहना
blow|blew|blown|फूँकना, हवा चलना
break|broke|broken|तोड़ना
bring|brought|brought|लाना
build|built|built|बनाना, निर्माण करना
burn|burnt / burned|burnt / burned|जलना, जलाना · UK burnt or burned; US burned
burst|burst|burst|फटना
buy|bought|bought|खरीदना
cast|cast|cast|फेंकना, ढालना
catch|caught|caught|पकड़ना
choose|chose|chosen|चुनना
come|came|come|आना
cost|cost|cost|कीमत होना, लागत आना
cut|cut|cut|काटना
deal|dealt|dealt|निपटना, व्यवहार करना
dig|dug|dug|खोदना
dive|dived / dove|dived|गोता लगाना · US also dove
do|did|done|करना
draw|drew|drawn|खींचना, चित्र बनाना
dream|dreamt / dreamed|dreamt / dreamed|सपना देखना · UK dreamt or dreamed; US dreamed
drink|drank|drunk|पीना
drive|drove|driven|चलाना (वाहन)
eat|ate|eaten|खाना
fall|fell|fallen|गिरना
feed|fed|fed|खिलाना
feel|felt|felt|महसूस करना
fight|fought|fought|लड़ना
find|found|found|ढूँढ़ना, पाना
flee|fled|fled|भाग जाना
fly|flew|flown|उड़ना
forbid|forbade|forbidden|मना करना
forget|forgot|forgotten|भूलना
forgive|forgave|forgiven|माफ़ करना
freeze|froze|frozen|जमना
get|got|got / gotten|पाना, मिलना · UK got; US gotten
give|gave|given|देना
go|went|gone|जाना · been = gone and come back
grow|grew|grown|बढ़ना, उगना
hang|hung|hung|लटकाना · hanged for execution
have|had|had|रखना, होना
hear|heard|heard|सुनना
hide|hid|hidden|छिपना, छिपाना
hit|hit|hit|मारना, टकराना
hold|held|held|पकड़ना, थामना
hurt|hurt|hurt|चोट पहुँचाना
keep|kept|kept|रखना
know|knew|known|जानना
lay|laid|laid|रखना, बिछाना · needs an object
lead|led|led|नेतृत्व करना, ले जाना
lean|leant / leaned|leant / leaned|झुकना · UK leant or leaned; US leaned
leap|leapt / leaped|leapt / leaped|कूदना · UK leapt or leaped; US leaped
learn|learnt / learned|learnt / learned|सीखना · UK learnt or learned; US learned
leave|left|left|छोड़ना, जाना
lend|lent|lent|उधार देना
let|let|let|देना, अनुमति देना
lie|lay|lain|लेटना · lie = tell a falsehood is regular: lied
light|lit / lighted|lit / lighted|जलाना
lose|lost|lost|खोना, हारना
make|made|made|बनाना
mean|meant|meant|अर्थ होना
meet|met|met|मिलना
mistake|mistook|mistaken|गलती करना, गलत समझना
overcome|overcame|overcome|पार पाना, जीतना
overtake|overtook|overtaken|आगे निकलना
pay|paid|paid|भुगतान करना, चुकाना
put|put|put|रखना
read|read|read|पढ़ना · V2 and V3 are said "red"
ride|rode|ridden|सवारी करना
ring|rang|rung|घंटी बजाना
rise|rose|risen|उठना, उगना
run|ran|run|दौड़ना
say|said|said|कहना
see|saw|seen|देखना
seek|sought|sought|खोजना
sell|sold|sold|बेचना
send|sent|sent|भेजना
set|set|set|रखना, तय करना
shake|shook|shaken|हिलाना, काँपना
shine|shone|shone|चमकना · shined when it takes an object
shoot|shot|shot|गोली चलाना
show|showed|shown / showed|दिखाना
shrink|shrank|shrunk|सिकुड़ना
shut|shut|shut|बंद करना
sing|sang|sung|गाना
sink|sank|sunk|डूबना
sit|sat|sat|बैठना
sleep|slept|slept|सोना
slide|slid|slid|फिसलना
smell|smelt / smelled|smelt / smelled|सूँघना · UK smelt or smelled; US smelled
speak|spoke|spoken|बोलना
spell|spelt / spelled|spelt / spelled|वर्तनी बताना · UK spelt or spelled; US spelled
spend|spent|spent|खर्च करना
spill|spilt / spilled|spilt / spilled|गिराना, छलकना · UK spilt or spilled; US spilled
spin|spun|spun|कातना, घूमना
split|split|split|चीरना, बाँटना
spoil|spoilt / spoiled|spoilt / spoiled|बिगाड़ना · UK spoilt or spoiled; US spoiled
spread|spread|spread|फैलाना
spring|sprang|sprung|उछलना
stand|stood|stood|खड़े होना
steal|stole|stolen|चुराना
stick|stuck|stuck|चिपकना, चिपकाना
sting|stung|stung|डंक मारना
strike|struck|struck|मारना, टकराना
swear|swore|sworn|कसम खाना
sweep|swept|swept|झाड़ू लगाना
swim|swam|swum|तैरना
swing|swung|swung|झूलना
take|took|taken|लेना
teach|taught|taught|पढ़ाना
tear|tore|torn|फाड़ना
tell|told|told|बताना
think|thought|thought|सोचना
throw|threw|thrown|फेंकना
undergo|underwent|undergone|से गुज़रना
understand|understood|understood|समझना
wake|woke|woken|जागना, जगाना
wear|wore|worn|पहनना
weep|wept|wept|रोना
win|won|won|जीतना
wind|wound|wound|लपेटना
withdraw|withdrew|withdrawn|वापस लेना
write|wrote|written|लिखना
`);

/** Tense or form | structure | use | active example | passive (structure · example). S = subject, V1 = base verb, V3 = past participle. */
export const TENSES = [
  ['Simple present', 'S + V1 (V1 + s/es for he, she, it)', 'Habits, facts, schedules', 'She writes a letter daily.', 'am/is/are + V3 · A letter is written by her daily.'],
  ['Present continuous', 'S + am/is/are + V-ing', 'Action happening now', 'She is writing a letter.', 'am/is/are + being + V3 · A letter is being written by her.'],
  ['Present perfect', 'S + has/have + V3', 'Finished action, result now', 'She has written a letter.', 'has/have + been + V3 · A letter has been written by her.'],
  ['Present perfect continuous', 'S + has/have + been + V-ing', 'Began earlier, still going on', 'She has been writing for an hour.', 'has/have + been + being + V3 · rarely used; rephrase'],
  ['Simple past', 'S + V2', 'Finished action at a past time', 'She wrote a letter yesterday.', 'was/were + V3 · A letter was written by her yesterday.'],
  ['Past continuous', 'S + was/were + V-ing', 'In progress at a past moment', 'She was writing a letter at five.', 'was/were + being + V3 · A letter was being written by her at five.'],
  ['Past perfect', 'S + had + V3', 'Earlier of two past actions', 'She had written the letter before he came.', 'had + been + V3 · The letter had been written before he came.'],
  ['Past perfect continuous', 'S + had + been + V-ing', 'Continued up to a past moment', 'She had been writing for two hours.', 'had + been + being + V3 · rarely used; rephrase'],
  ['Simple future', 'S + will/shall + V1', 'Decisions, promises, predictions', 'She will write a letter tomorrow.', 'will/shall + be + V3 · A letter will be written by her tomorrow.'],
  ['Future continuous', 'S + will/shall + be + V-ing', 'In progress at a future moment', 'She will be writing at five.', 'will/shall + be + being + V3 · rarely used; rephrase'],
  ['Future perfect', 'S + will/shall + have + V3', 'Finished before a future time', 'She will have written it by five.', 'will/shall + have been + V3 · It will have been written by five.'],
  ['Future perfect continuous', 'S + will/shall + have been + V-ing', 'Duration up to a future time', 'She will have been writing for two hours.', 'will/shall + have been + being + V3 · rarely used; rephrase'],
  ['Be going to', 'S + am/is/are + going to + V1', 'Plans and predictions from evidence', 'She is going to write a letter.', 'am/is/are + going to be + V3 · A letter is going to be written by her.'],
  ['Modal verbs (can, may, must, should…)', 'S + modal + V1', 'Ability, permission, possibility, duty, advice', 'She can write the letter.', 'modal + be + V3 · The letter can be written by her.'],
  ['Modal perfect', 'S + modal + have + V3', 'Deduction or regret about the past', 'She must have written the letter.', 'modal + have been + V3 · The letter must have been written by her.'],
  ['Have to, has to, had to', 'S + have/has/had + to + V1', 'Obligation', 'She has to write the letter.', 'have/has/had + to be + V3 · The letter has to be written by her.'],
  ['Used to', 'S + used to + V1', 'Past habit or state', 'People used to write letters by hand.', 'used to + be + V3 · Letters used to be written by hand.'],
  ['Imperative', 'V1 + object', 'Orders and requests', 'Open the door.', 'Let + object + be + V3 · Let the door be opened.'],
  ['Infinitive', 'to + V1', 'After want, need, hope, expect', 'I want her to write a letter.', 'to be + V3 · I want a letter to be written by her.'],
  ['Gerund', 'V-ing', 'After like, hate, enjoy, mind, avoid', 'She hates people laughing at her.', 'being + V3 · She hates being laughed at.'],
  ['Yes/no question', 'Aux + S + V…?', 'Asking whether something is true', 'Did she write the letter?', 'Aux + object + V3…? · Was the letter written by her?'],
  ['Wh- question', 'Wh- + aux + S + V…?', 'Asking for information', 'Who wrote the letter?', 'By whom + aux + object + V3? · By whom was the letter written?'],
  ['Two objects', 'S + V + indirect object + direct object', 'Verbs such as give, tell, send, show', 'She gave me a book.', 'Either object can lead · I was given a book. / A book was given to me.'],
];

/** Category | direct speech | indirect speech | example. Tense rules apply when the reporting verb is in the past. */
export const SPEECH_RULES = [
  ['Tense', 'Simple present (work)', 'Simple past (worked)', 'He said, "I work here." → He said that he worked there.'],
  ['Tense', 'Present continuous (am working)', 'Past continuous (was working)', 'She said, "I am reading." → She said that she was reading.'],
  ['Tense', 'Present perfect (have worked)', 'Past perfect (had worked)', 'He said, "I have finished." → He said that he had finished.'],
  ['Tense', 'Present perfect continuous (have been working)', 'Past perfect continuous (had been working)', 'She said, "I have been waiting." → She said that she had been waiting.'],
  ['Tense', 'Simple past (worked)', 'Past perfect (had worked)', 'He said, "I met her." → He said that he had met her.'],
  ['Tense', 'Past continuous (was working)', 'Past perfect continuous (often left unchanged)', 'He said, "I was sleeping." → He said that he had been sleeping.'],
  ['Tense', 'Past perfect (had worked)', 'No change', 'She said, "I had left early." → She said that she had left early.'],
  ['Tense', 'will, shall', 'would, should', 'He said, "I will go." → He said that he would go.'],
  ['Tense', 'will be + V-ing, will have + V3', 'would be + V-ing, would have + V3', 'He said, "I will have finished by noon." → He said that he would have finished by noon.'],
  ['Tense', 'can', 'could', 'She said, "I can swim." → She said that she could swim.'],
  ['Tense', 'may', 'might', 'He said, "I may come." → He said that he might come.'],
  ['Tense', 'must (duty)', 'had to', 'He said, "I must go." → He said that he had to go.'],
  ['Tense', 'would, could, should, might, ought to', 'No change', 'She said, "I should rest." → She said that she should rest.'],
  ['No change', 'Reporting verb in the present or future (says, will say)', 'Tense stays the same', 'He says, "I am busy." → He says that he is busy.'],
  ['No change', 'Universal truth or habit', 'Stays in the present tense', 'He said, "The earth moves round the sun." → He said that the earth moves round the sun.'],
  ['No change', 'Historical fact', 'Stays in the simple past', 'The teacher said, "Akbar was born in 1542." → The teacher said that Akbar was born in 1542.'],
  ['No change', 'Unreal condition (if I were …)', 'Stays unchanged', 'She said, "If I were rich, I would travel." → She said that if she were rich, she would travel.'],
  ['Pronoun', 'First person (I, we, my, our)', 'Changes to match the subject of the reporting verb', 'Ravi said, "I like my work." → Ravi said that he liked his work.'],
  ['Pronoun', 'Second person (you, your)', 'Changes to match the object of the reporting verb', 'He said to me, "You are late." → He told me that I was late.'],
  ['Pronoun', 'Third person (he, she, they, it)', 'No change', 'Sita said, "He is ill." → Sita said that he was ill.'],
  ['Time', 'now', 'then', 'He said, "I am busy now." → He said that he was busy then.'],
  ['Time', 'today, tonight', 'that day, that night', 'She said, "I will call today." → She said that she would call that day.'],
  ['Time', 'tomorrow', 'the next day, the following day', 'He said, "I will leave tomorrow." → He said that he would leave the next day.'],
  ['Time', 'yesterday', 'the previous day, the day before', 'She said, "I met him yesterday." → She said that she had met him the previous day.'],
  ['Time', 'last week, last month, last year', 'the previous week, month, year', 'He said, "I came last week." → He said that he had come the previous week.'],
  ['Time', 'next week, next month, next year', 'the following week, month, year', 'She said, "I will start next week." → She said that she would start the following week.'],
  ['Time', 'ago', 'before', 'He said, "I saw her two days ago." → He said that he had seen her two days before.'],
  ['Time', 'the day after tomorrow', 'in two days\' time, two days later', 'She said, "I will come the day after tomorrow." → She said that she would come in two days\' time.'],
  ['Time', 'the day before yesterday', 'two days before', 'He said, "I met her the day before yesterday." → He said that he had met her two days before.'],
  ['Place', 'here', 'there', 'He said, "I live here." → He said that he lived there.'],
  ['Place', 'this, these', 'that, those', 'She said, "I like this book." → She said that she liked that book.'],
  ['Place', 'come, bring', 'go, take (when the movement is away from the reporter)', 'He said to me, "Come here." → He told me to go there.'],
  ['Statement', 'said, said to', 'said that, told + person + that', 'He said to me, "I am ill." → He told me that he was ill.'],
  ['Wh- question', 'said to + wh- question', 'asked; wh- word kept; no question mark; statement order', 'She said to him, "Where do you live?" → She asked him where he lived.'],
  ['Yes/no question', 'said to + question with an auxiliary first', 'asked + if or whether; statement order', 'He said to me, "Do you like tea?" → He asked me if I liked tea.'],
  ['Command', 'said to + imperative', 'ordered, commanded, told + to-infinitive', 'He said to the boy, "Sit down." → He ordered the boy to sit down.'],
  ['Negative command', 'Don\'t + V1', 'told, ordered + not to + V1', 'The teacher said, "Don\'t make noise." → The teacher told them not to make noise.'],
  ['Request', 'Please + imperative', 'requested, begged + to-infinitive', 'He said to me, "Please help me." → He requested me to help him.'],
  ['Advice', 'should, ought to + V1', 'advised + to-infinitive', 'The doctor said to him, "You should rest." → The doctor advised him to rest.'],
  ['Suggestion', 'Let us + V1', 'suggested that + we should + V1', 'She said to me, "Let us go for a walk." → She suggested that we should go for a walk.'],
  ['Offer', 'Shall I + V1?', 'offered + to-infinitive', 'He said, "Shall I carry your bag?" → He offered to carry my bag.'],
  ['Exclamation', 'What a …! How …! Alas!', 'exclaimed with joy or sorrow + that; drop the !', 'She said, "What a lovely garden!" → She exclaimed with delight that it was a very lovely garden.'],
  ['Wish or prayer', 'May + subject + V1', 'wished, prayed + that + subject + might + V1', 'He said to me, "May you live long!" → He prayed that I might live long.'],
  ['Greeting', 'Good morning, Happy birthday', 'wished, greeted', 'He said to me, "Good morning." → He wished me good morning.'],
  ['Thanks', 'Thank you', 'thanked', 'She said to him, "Thank you." → She thanked him.'],
  ['Congratulation', 'Congratulations!', 'congratulated', 'He said to me, "Congratulations on your success!" → He congratulated me on my success.'],
  ['Promise', 'I will + V1', 'promised + to-infinitive', 'He said to me, "I will help you." → He promised to help me.'],
  ['Warning', 'Be careful!', 'warned + to-infinitive', 'He said to me, "Be careful!" → He warned me to be careful.'],
  ['Punctuation', 'Quotation marks, comma, capital letter', 'No quotation marks; that (optional); small letter', 'He said, "I am happy." → He said (that) he was happy.'],
];

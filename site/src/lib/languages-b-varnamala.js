// Hindi varnamala chart: swar, vyanjan by varg, matras, the barakhadi of every consonant and common conjuncts. Rows are generated from the small lists below.

const parse = (text) => text.normalize('NFC').trim().split('\n').map((line) => line.split('|').map((cell) => cell.trim()));
const example = (word, roman) => `${word} (${roman})`;

export const VARNAMALA_HEAD = ['Letter or sign', 'Sound (Roman; IAST in brackets)', 'Type', 'Example word', 'Meaning'];

// The 12 forms of a barakhadi row: the consonant alone (inherent a), then with each vowel sign, anusvar and visarga.
const BARAKHADI = [
  ['', 'a'], ['\u093E', 'aa'], ['\u093F', 'i'], ['\u0940', 'ee'], ['\u0941', 'u'], ['\u0942', 'oo'],
  ['\u0947', 'e'], ['\u0948', 'ai'], ['\u094B', 'o'], ['\u094C', 'au'], ['\u0902', 'am'], ['\u0903', 'ah'],
];

// letter | sound | type | example word | its Roman | meaning
const SWAR = parse(`
अ|a|Swar (vowel), short|अनार|anaar|pomegranate
आ|aa (ā)|Swar (vowel), long|आम|aam|mango
इ|i|Swar (vowel), short|इमली|imli|tamarind
ई|ee (ī)|Swar (vowel), long|ईख|eekh|sugarcane
उ|u|Swar (vowel), short|उल्लू|ullu|owl
ऊ|oo (ū)|Swar (vowel), long|ऊन|oon|wool
ऋ|ri (ṛ)|Swar (vowel), short|ऋषि|rishi|sage
ए|e|Swar (vowel), long|एक|ek|one
ऐ|ai|Swar (vowel), long|ऐनक|ainak|spectacles
ओ|o|Swar (vowel), long|ओखली|okhli|mortar for pounding grain
औ|au|Swar (vowel), long|औरत|aurat|woman
अं|am or an (aṃ)|Anusvar (nasal dot, with the swar)|अंगूर|angoor|grapes
अः|ah (aḥ)|Visarga (two dots, with the swar)|प्रातः|praatah|morning
ऑ|aw|Swar (vowel) borrowed from English|ऑफिस|office|office
`);

// letter | base for the barakhadi (empty: no barakhadi row, as for loan sounds) | sound | group | example word | its Roman | meaning
const VYANJAN = parse(`
क|k|ka|ka varg (guttural)|कमल|kamal|lotus
ख|kh|kha|ka varg (guttural)|खरगोश|khargosh|rabbit
ग|g|ga|ka varg (guttural)|गमला|gamla|flower pot
घ|gh|gha|ka varg (guttural)|घर|ghar|house
ङ|ng|nga (ṅa)|ka varg (guttural)|गङ्गा|gangaa|the river Ganga (ङ is heard only inside words)
च|ch|cha (ca)|cha varg (palatal)|चम्मच|chammach|spoon
छ|chh|chha (cha)|cha varg (palatal)|छतरी|chhatri|umbrella
ज|j|ja|cha varg (palatal)|जहाज|jahaaj|ship
झ|jh|jha|cha varg (palatal)|झंडा|jhandaa|flag
ञ|ny|nya (ña)|cha varg (palatal)|पञ्च|panch|five (ञ is heard only inside words)
ट|T|Ta (ṭa)|Ta varg (retroflex)|टमाटर|tamaatar|tomato
ठ|Th|Tha (ṭha)|Ta varg (retroflex)|ठेला|thelaa|handcart
ड|D|Da (ḍa)|Ta varg (retroflex)|डमरू|damroo|small drum
ढ|Dh|Dha (ḍha)|Ta varg (retroflex)|ढक्कन|dhakkan|lid
ण|N|Na (ṇa)|Ta varg (retroflex)|बाण|baan|arrow
त|t|ta|ta varg (dental)|तरबूज|tarbooz|watermelon
थ|th|tha|ta varg (dental)|थाली|thaali|plate
द|d|da|ta varg (dental)|दादी|daadi|grandmother
ध|dh|dha|ta varg (dental)|धनुष|dhanush|bow
न|n|na|ta varg (dental)|नल|nal|tap
प|p|pa|pa varg (labial)|पतंग|patang|kite
फ|ph|pha|pa varg (labial)|फल|phal|fruit
ब|b|ba|pa varg (labial)|बतख|batakh|duck
भ|bh|bha|pa varg (labial)|भालू|bhaaloo|bear
म|m|ma|pa varg (labial)|मछली|machhli|fish
य|y|ya|antastha (semivowel)|यमुना|yamunaa|the river Yamuna
र|r|ra|antastha (semivowel)|रथ|rath|chariot
ल|l|la|antastha (semivowel)|लट्टू|lattoo|spinning top
व|v|va|antastha (semivowel)|वन|van|forest
श|sh|sha (śa)|ushma (sibilant and aspirate)|शेर|sher|lion
ष|Sh|Sha (ṣa)|ushma (sibilant and aspirate)|षट्कोण|shatkon|hexagon
स|s|sa|ushma (sibilant and aspirate)|सेब|seb|apple
ह|h|ha|ushma (sibilant and aspirate)|हाथी|haathi|elephant
क्ष|ksh|ksha (kṣa)|sanyukt (conjunct of क and ष)|क्षमा|kshamaa|forgiveness
त्र|tr|tra|sanyukt (conjunct of त and र)|त्रिशूल|trishool|trident
ज्ञ|gy|gya (jña)|sanyukt (conjunct of ज and ञ)|ज्ञान|gyaan|knowledge
श्र|shr|shra (śra)|sanyukt (conjunct of श and र)|श्रमिक|shramik|worker
ड़|R|Ra (ṛa)|nukta letter (ड with a dot below), Hindi sound|पेड़|ped|tree
ढ़|Rh|Rha (ṛha)|nukta letter (ढ with a dot below), Hindi sound|पढ़ाई|padhaai|studies
क़||qa|nukta letter (क with a dot below), Urdu sound|क़लम|qalam|pen
ख़||kha (harder, from the throat)|nukta letter (ख with a dot below), Urdu sound|ख़ुशी|khushi|happiness
ग़||gha (harder, from the throat)|nukta letter (ग with a dot below), Urdu sound|ग़म|gham|sorrow
ज़||za|nukta letter (ज with a dot below), Urdu and English sound|ज़ू|zoo|zoo
फ़||fa|nukta letter (फ with a dot below), Urdu and English sound|फ़ोन|fon|phone
`);

// letter on क | sound | type | example word | its Roman | meaning
const SIGNS = parse(`
का|kaa (kā)|Matra ◌ा (vowel sign for आ)|काम|kaam|work
कि|ki|Matra ◌ि (vowel sign for इ)|किताब|kitaab|book
की|kee (kī)|Matra ◌ी (vowel sign for ई)|कीड़ा|keeda|insect
कु|ku|Matra ◌ु (vowel sign for उ)|कुआँ|kuaan|well
कू|koo (kū)|Matra ◌ू (vowel sign for ऊ)|दूध|doodh|milk
कृ|kri (kṛ)|Matra ◌ृ (vowel sign for ऋ)|कृषि|krishi|farming
के|ke|Matra ◌े (vowel sign for ए)|केला|kelaa|banana
कै|kai|Matra ◌ै (vowel sign for ऐ)|कैंची|kainchi|scissors
को|ko|Matra ◌ो (vowel sign for ओ)|कोयल|koyal|cuckoo
कौ|kau|Matra ◌ौ (vowel sign for औ)|कौआ|kauaa|crow
कॉ|kaw|Matra ◌ॉ (vowel sign for ऑ, English words)|कॉलेज|college|college
कं|kam (kaṃ)|Anusvar ◌ं (dot above the letter)|संतरा|santaraa|orange
कः|kah (kaḥ)|Visarga ◌ः (two dots after the letter)|दुःख|dukh|sorrow
कँ|ka (nasal, kã)|Chandrabindu ◌ँ (nasal sound through the nose)|चाँद|chaand|moon
क्|k (no vowel)|Halant ◌् (takes the vowel away and joins letters)|पक्का|pakka|ripe or firm
`);

// letter | sound | example word | its Roman | meaning
const CONJUNCTS = parse(`
क्क|kka|धक्का|dhakka|push
क्त|kta|भक्त|bhakt|devotee
क्र|kra|चक्र|chakra|wheel
ग्न|gna|अग्नि|agni|fire
ग्र|gra|ग्राम|graam|village
च्च|chcha|बच्चा|bachcha|child
च्छ|chchha|अच्छा|achchha|good
ज्य|jya|राज्य|raajya|state or kingdom
ट्ट|TTa (ṭṭa)|छुट्टी|chhutti|holiday
ड्ड|DDa (ḍḍa)|लड्डू|laddoo|a round sweet
त्त|tta|पत्ता|patta|leaf
त्थ|ttha|पत्थर|patthar|stone
त्य|tya|सत्य|satya|truth
द्ध|ddha|युद्ध|yuddh|war
द्य|dya|विद्या|vidyaa|knowledge
द्र|dra|समुद्र|samudra|sea
द्व|dva|द्वार|dvaar|door
ध्य|dhya|मध्य|madhya|middle
न्न|nna|अन्न|ann|grain or food
न्य|nya|अन्य|anya|other
न्द|nda|सुन्दर|sundar|beautiful
न्त|nta|अन्त|ant|end
प्त|pta|सप्ताह|saptaah|week
प्र|pra|प्रेम|prem|love
ब्द|bda|शब्द|shabd|word
ब्र|bra|ब्रश|brush|brush
म्म|mma|सम्मान|sammaan|respect
म्ब|mba|लम्बा|lambaa|long or tall
ल्ल|lla|बिल्ली|billi|cat
व्य|vya|व्यक्ति|vyakti|person
व्र|vra|व्रत|vrat|religious fast
श्व|shva|विश्वास|vishvaas|trust
ष्ट|shTa (ṣṭa)|कष्ट|kasht|hardship
ष्ण|shNa (ṣṇa)|कृष्ण|krishna|Krishna
स्क|ska|स्कूल|skool|school
स्त|sta|रास्ता|raastaa|road
स्थ|stha|स्थान|sthaan|place
स्न|sna|स्नान|snaan|bath
स्व|sva|स्वागत|svaagat|welcome
ण्ड|NDa (ṇḍa)|ठण्डा|thandaa|cold
र्म|rma|कर्म|karm|action or deed
`);

/** Every row of the chart in the order a child learns it: swar, vyanjan, matras, barakhadi, conjuncts. */
export function varnamalaRows() {
  const vyanjan = ([letter, , sound, group, word, roman, meaning]) => [letter, sound, `Vyanjan: ${group}`, example(word, roman), meaning];
  const barakhadi = ([letter, base, , , word, roman, meaning]) => [
    BARAKHADI.map(([sign]) => letter + sign).join(' '),
    BARAKHADI.map(([, vowel]) => base + vowel).join(' '),
    `Barakhadi: ${letter} with the 12 forms`,
    example(word, roman),
    meaning,
  ];
  const plain = ([letter, sound, type, word, roman, meaning]) => [letter, sound, type, example(word, roman), meaning];
  const conjunct = ([letter, sound, word, roman, meaning]) => [letter, sound, 'Sanyukt akshar (conjunct)', example(word, roman), meaning];
  return [
    ...SWAR.map(plain),
    ...VYANJAN.map(vyanjan),
    ...SIGNS.map(plain),
    ...VYANJAN.filter(([, base]) => base).map(barakhadi),
    ...CONJUNCTS.map(conjunct),
  ];
}

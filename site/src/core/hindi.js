// Hindi (Devanagari) search words and the English words the tools are indexed under.
// Loaded only when a query contains Devanagari; words that are not listed are ignored.

import { asciiDigits } from './expr.js';

const PAIRS = `
ब्याज=interest ब्याजदर=interest_rate सरल=simple चक्रवृद्धि=compound किस्त=emi ईएमआई=emi ऋण=loan लोन=loan कर्ज=loan बचत=savings
निवेश=investment आयकर=income_tax जीएसटी=gst कर=tax छूट=discount डिस्काउंट=discount लाभ=profit मुनाफा=profit हानि=loss नुकसान=loss
घाटा=loss वेतन=salary तनख्वाह=salary पेंशन=pension बीमा=insurance सोना=gold चांदी=silver मुद्रा=currency रुपया=rupee बैंक=bank
एफडी=fixed_deposit आरडी=recurring_deposit एसआईपी=sip पीपीएफ=ppf महंगाई=inflation बिल=bill कीमत=price दाम=price मूल्य=price
औसत=average प्रतिशत=percentage फीसदी=percentage अनुपात=ratio समानुपात=proportion
आयु=age उम्र=age जन्मदिन=birthday जन्म=birth तारीख=date दिनांक=date तिथि=date समय=time वक्त=time घंटा=hour मिनट=minute सेकंड=second
दिन=day सप्ताह=week हफ्ता=week महीना=month माह=month साल=year वर्ष=year कैलेंडर=calendar पंचांग=calendar घड़ी=clock टाइमर=timer
स्टॉपवॉच=stopwatch
क्षेत्रफल=area आयतन=volume लंबाई=length लम्बाई=length चौड़ाई=width ऊंचाई=height वजन=weight भार=weight द्रव्यमान=mass तापमान=temperature
गति=speed चाल=speed दूरी=distance दबाव=pressure ऊर्जा=energy शक्ति=power बल=force घनत्व=density कोण=angle आवृत्ति=frequency प्रकाश=light
ध्वनि=sound बिजली=electricity विद्युत=electric धारा=current प्रतिरोध=resistance वोल्ट=volt रूपांतरण=convert रूपान्तरण=convert
परिवर्तक=converter कन्वर्टर=converter कैलकुलेटर=calculator गणक=calculator गणना=calculator इकाई=unit माप=measurement
किलो=kg किलोग्राम=kg ग्राम=gram मिलीग्राम=mg क्विंटल=quintal टन=tonne लीटर=litre मिलीलीटर=ml मीटर=meter किलोमीटर=km सेंटीमीटर=cm
सेन्टीमीटर=cm सेमी=cm मिलीमीटर=mm मील=mile फुट=feet फीट=feet इंच=inch गज=yard एकड़=acre हेक्टेयर=hectare बीघा=bigha कट्ठा=katha
गुंठा=guntha वर्ग=square घन=cubic तोला=tola सेर=seer मन=maund डिग्री=degree सेल्सियस=celsius फारेनहाइट=fahrenheit किलोवाट=kw वाट=watt
हॉर्सपावर=hp
बीएमआई=bmi कैलोरी=calorie गर्भावस्था=pregnancy नींद=sleep पानी=water स्वास्थ्य=health रक्तचाप=blood_pressure शुगर=sugar मधुमेह=diabetes
अंक=marks ग्रेड=grade परीक्षा=exam सीजीपीए=cgpa भिन्न=fraction दशमलव=decimal वर्गमूल=square_root घनमूल=cube_root लघुगणक=logarithm
त्रिकोणमिति=trigonometry त्रिभुज=triangle वृत्त=circle आयत=rectangle गुणा=multiply भाग=divide जोड़=add घटाव=subtract महत्तम=hcf
लघुत्तम=lcm अभाज्य=prime सांख्यिकी=statistics संभाव्यता=probability समीकरण=equation मैट्रिक्स=matrix रसायन=chemistry भौतिकी=physics
भौतिक=physics जीवविज्ञान=biology गणित=maths अंकगणित=arithmetic
से=to में=in
`;

export const hasDevanagari = (s) => /[\u0900-\u097f]/.test(s);

/** Spelling variants collapse: composed nukta letters, joiners, chandrabindu and anusvara. */
const key = (s) => s.normalize('NFC').replace(/\u200c|\u200d|\u093c/g, '').replace(/\u0901/g, '\u0902');

const WORDS = new Map(PAIRS.trim().split(/\s+/).map((p) => {
  const [hi, en] = p.split('=');
  return [key(hi), en.replace(/_/g, ' ')];
}));

/** Plain form of an inflected word: a trailing vowel sign or plural ending is dropped, -े becomes -ा (घंटे → घंटा). */
function lookup(word) {
  const w = key(word);
  const tries = [w, w.replace(/े$/, 'ा'), w.replace(/(?:ों|ें|ियाँ|ियां)$/, ''), w.replace(/[\u093e-\u094c\u0902]$/, '')];
  for (const t of tries) if (WORDS.has(t)) return WORDS.get(t);
  return null;
}

/** English search words for a Hindi query: listed words are translated, numbers and Latin words pass through, the rest is dropped. */
export function translate(query) {
  const out = [];
  for (const piece of asciiDigits(query).split(/\s+/)) {
    const raw = piece.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\u0900-\u097f]+$/gu, '');
    if (!raw) continue;
    if (!hasDevanagari(raw)) out.push(raw);
    else {
      const en = lookup(raw);
      if (en) out.push(en);
    }
  }
  return out.join(' ');
}

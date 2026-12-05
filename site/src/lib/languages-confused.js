// Commonly confused words: word 1 | meaning | example | word 2 | meaning | example | kind. Sorted A to Z by word 1. Pure data, no DOM.
// Homophone: spoken alike (British English), spelled differently. Paronym: similar in sound or spelling, different in meaning. Usage: different words that are often swapped.

import { rows } from './languages-rows.js';

export const CONFUSED_HEAD = ['Word 1', 'Meaning 1', 'Example 1', 'Word 2', 'Meaning 2', 'Example 2', 'Kind'];

export const CONFUSED_KINDS = ['Homophone', 'Paronym', 'Usage'];

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export const CONFUSED = rows(`
accept|to receive or agree to|Please accept my apology.|except|apart from|Everyone except Ravi came.|Paronym
access|a way of getting in or of using something|Students have access to the library.|excess|more than is needed|Excess salt is harmful.|Paronym
adapt|to adjust to new conditions|Animals adapt to the cold.|adopt|to take as one's own|They adopted a puppy.|Paronym
adverse|harmful or unfavourable|Adverse weather delayed the flight.|averse|strongly disliking|He is averse to risk.|Paronym
advice|a recommendation (noun)|My teacher gave me good advice.|advise|to recommend (verb)|I advise you to rest.|Usage
aesthetic|concerned with beauty|The aesthetic design of the hall won praise.|ascetic|living a strict, self-denying life|The ascetic lived in a cave.|Paronym
affect|to influence (verb)|Noise can affect your sleep.|effect|a result (noun)|The medicine had a quick effect.|Paronym
affluent|wealthy|They live in an affluent neighbourhood.|effluent|liquid waste from a factory|Factory effluent polluted the river.|Paronym
aisle|a passage between rows of seats|She walked down the aisle of the train.|isle|a small island|We sailed to a quiet isle.|Homophone
allay|to calm or reduce|The doctor tried to allay her fears.|alley|a narrow lane|A cat sat in the alley.|Paronym
allusion|an indirect reference|He made an allusion to Gandhi in his speech.|illusion|a false idea or appearance|A mirage is an illusion.|Paronym
already|by this time|He has already left.|all ready|fully prepared|We are all ready to go.|Usage
altar|a holy table in a place of worship|Flowers were laid on the altar.|alter|to change|Please do not alter the date.|Homophone
alternate|every second one; to take turns|We meet on alternate days.|alternative|another possible choice|Is there an alternative plan?|Paronym
altogether|completely|I am altogether wrong about it.|all together|as one group|We stood all together for the photo.|Usage
ambiguous|having more than one meaning|His reply was ambiguous.|ambivalent|having mixed feelings|She is ambivalent about moving.|Paronym
amoral|having no sense of right and wrong|A machine is amoral.|immoral|against accepted morals|Stealing is immoral.|Paronym
amount|a quantity of something uncountable|The amount of sugar is small.|number|a count of things|The number of students is forty.|Usage
apposite|very suitable|It was an apposite remark.|opposite|facing or contrary|The bank is opposite the school.|Paronym
appraise|to judge the value of|An expert appraised the jewellery.|apprise|to inform|Please apprise me of any change.|Paronym
ascent|an upward climb|The ascent of the hill took two hours.|assent|agreement or approval|The committee gave its assent.|Homophone
assure|to promise or convince someone|I assure you it is safe.|ensure|to make certain|Ensure that the door is locked.|Paronym
bail|money paid to free an accused person until trial|The court granted him bail.|bale|a large bundle of cotton or hay|A bale of cotton fell off the truck.|Homophone
bare|uncovered or empty|The room had bare walls.|bear|to carry or put up with|I cannot bear this noise.|Homophone
bazaar|a market|We bought spices at the bazaar.|bizarre|very strange|He told a bizarre story.|Homophone
beside|next to|He sat beside me.|besides|in addition to|Besides Hindi, she knows French.|Paronym
biannual|twice a year|The college holds a biannual exam.|biennial|every two years|A biennial festival draws large crowds.|Paronym
born|brought into life|She was born in Jaipur.|borne|carried or endured|He has borne the loss bravely.|Homophone
borrow|to take something for a time|May I borrow your pen?|lend|to give something for a time|Can you lend me your pen?|Usage
brake|a device for stopping a vehicle|Press the brake gently.|break|to split, or a short rest|Let us take a short break.|Homophone
breath|air taken into the lungs (noun)|Take a deep breath.|breathe|to take air in and out (verb)|Breathe slowly.|Paronym
bridal|connected with a bride or wedding|She wore a red bridal dress.|bridle|the straps on a horse's head|He held the horse by its bridle.|Homophone
bring|to carry something towards the speaker|Bring me a glass of water.|take|to carry something away from the speaker|Take this letter to the office.|Usage
can|to be able to|I can swim.|may|to be allowed to|May I go out?|Usage
canvas|strong, coarse cloth|The tent is made of canvas.|canvass|to ask people for votes or opinions|They canvassed door to door.|Homophone
carat|a unit of weight for gems or of gold purity|It is a one-carat diamond.|carrot|an orange root vegetable|She made carrot halwa.|Homophone
ceiling|the upper surface of a room|A fan hangs from the ceiling.|sealing|closing tightly|He is sealing the envelope.|Homophone
censor|to remove objectionable parts|They censored the film.|censure|to criticise severely|The minister was censured by the committee.|Paronym
cereal|a grain crop or the food made from it|Rice is a cereal crop.|serial|happening in a series|The serial is shown every evening.|Homophone
cheque|a written order to a bank to pay money|I deposited the cheque.|check|to examine or verify|Check your answers.|Homophone
childish|silly, like a child (negative)|Stop this childish behaviour.|childlike|innocent, like a child (positive)|She looked at the sea with childlike wonder.|Paronym
classic|of the highest quality|It is a classic film.|classical|traditional, or of ancient Greece and Rome|She learns classical music.|Usage
coarse|rough, not fine|The cloth feels coarse.|course|a path, or a series of lessons|She joined a French course.|Homophone
complement|something that completes another thing|Rice is a good complement to dal.|compliment|a polite expression of praise|He paid me a compliment.|Homophone
comprise|to include as parts|The book comprises ten chapters.|compose|to make up|Ten chapters compose the book.|Usage
confidant|a person trusted with secrets|She is my closest confidant.|confident|sure of oneself|He felt confident before the test.|Paronym
conscience|the inner sense of right and wrong|His conscience troubled him.|conscious|awake and aware|The patient is conscious.|Paronym
continual|repeated again and again|Continual interruptions annoyed me.|continuous|without a break|A continuous line ran across the page.|Paronym
corps|a trained group of people|He joined the Army Medical Corps.|corpse|a dead body|A corpse was found in the river.|Paronym
council|an official group of people|The council met on Monday.|counsel|advice, or to advise|I sought his counsel.|Homophone
credible|believable|She gave a credible reason.|credulous|too ready to believe|Credulous people are easily fooled.|Paronym
creditable|deserving praise|It was a creditable performance.|credible|worthy of belief|The witness seemed credible.|Paronym
cymbal|a round brass musical plate|The drummer struck the cymbal.|symbol|a sign that stands for something|The dove is a symbol of peace.|Homophone
dairy|a place or products for milk|Milk is a dairy product.|diary|a daily record book|She writes in her diary.|Paronym
decent|proper and respectable|She earns a decent salary.|descent|a way down, or family origin|The descent was steep.|Paronym
defer|to postpone|We deferred the meeting.|differ|to be unlike, or to disagree|Our views differ.|Paronym
deprecate|to express disapproval of|He deprecated violence.|depreciate|to lose value|Cars depreciate quickly.|Paronym
descent|a going down|The plane began its descent.|dissent|disagreement|The judge wrote a note of dissent.|Paronym
desert|a dry, sandy region|The Thar is a desert.|dessert|a sweet dish after a meal|We had ice cream for dessert.|Paronym
device|a piece of equipment (noun)|This device charges phones.|devise|to invent or plan (verb)|Let us devise a plan.|Paronym
die|to stop living|Plants die without water.|dye|a colouring, or to colour|She will dye the cloth blue.|Homophone
discover|to find something that already exists|Scientists discovered a new frog in the forest.|invent|to create something new|She invented a game for long train journeys.|Usage
discreet|careful not to cause embarrassment|Be discreet about the news.|discrete|separate and distinct|The data fall into discrete groups.|Homophone
disburse|to pay out money|The bank will disburse the loan.|disperse|to scatter|The crowd dispersed quickly.|Paronym
disinterested|fair, with no personal gain|We need a disinterested judge.|uninterested|not interested|He is uninterested in sports.|Usage
dual|having two parts|The car has dual controls.|duel|a fight between two people|They fought a duel.|Homophone
e.g.|for example|Eat fruit, e.g. mangoes.|i.e.|that is|Take the red pen, i.e. the one on the left.|Usage
economic|relating to the economy|Economic growth has slowed.|economical|thrifty or cheap to run|This is an economical car.|Paronym
eligible|qualified to be chosen|She is eligible for the scholarship.|illegible|impossible to read|His handwriting is illegible.|Paronym
elicit|to draw out a response|The question elicited a laugh.|illicit|illegal|Illicit trade is a crime.|Paronym
eminent|famous and respected|An eminent scientist spoke.|imminent|about to happen|A storm is imminent.|Paronym
emigrate|to leave one's country to live elsewhere|Many families emigrated to Canada.|immigrate|to come to live in a new country|They immigrated to Australia.|Paronym
ensure|to make certain|Ensure that the gas is off.|insure|to cover with insurance|I insured my phone.|Paronym
envelop|to wrap up completely (verb)|Fog enveloped the city.|envelope|a paper cover for a letter|Put the letter in an envelope.|Paronym
everyday|ordinary (adjective)|Wear everyday clothes.|every day|each day|I walk every day.|Usage
expand|to grow bigger|The company plans to expand.|expend|to spend or use up|Do not expend all your energy.|Paronym
extant|still existing|Few extant copies remain.|extinct|no longer existing|Dinosaurs are extinct.|Paronym
faint|weak or dim; to lose consciousness|A faint light glowed in the window.|feint|a deceptive move|He made a feint to the left.|Homophone
fair|just, or a gathering with stalls|It was a fair decision.|fare|the price of a journey|The bus fare has gone up.|Homophone
farther|at a greater physical distance|The temple is farther away.|further|additional, or to a greater degree|Read further details online.|Usage
fewer|used with countable nouns|Fewer students came today.|less|used with uncountable nouns|Use less water.|Usage
flair|a natural talent|She has a flair for painting.|flare|a sudden bright blaze|A flare lit up the sky.|Homophone
flaunt|to show off|She flaunted her new car.|flout|to openly disobey|He flouted the rules.|Paronym
foreword|a short introduction to a book|The foreword was written by a teacher.|forward|ahead|Please step forward.|Paronym
formally|in an official way|He was formally introduced.|formerly|in the past|She was formerly a teacher.|Paronym
fortunate|lucky|We were fortunate to win.|fortuitous|happening by chance|It was a fortuitous meeting.|Paronym
gorilla|a large ape|The gorilla ate a banana.|guerrilla|a member of a small irregular fighting group|Guerrilla fighters hid in the hills.|Homophone
grate|to shred; a metal frame|Grate the carrot.|great|very large or very good|It was a great match.|Homophone
historic|important in history|It was a historic victory.|historical|connected with the past|He reads historical novels.|Usage
hoard|a secret store of things|They found a hoard of coins.|horde|a large crowd|A horde of tourists arrived.|Homophone
human|relating to people|Human beings need water.|humane|kind and merciful|The law demands humane treatment of animals.|Paronym
idle|not working|The machines lay idle.|idol|a statue that is worshipped, or a hero|He is a cricket idol.|Homophone
imply|to suggest without saying|His silence implies consent.|infer|to conclude from evidence|I infer that he is angry.|Usage
incite|to provoke|He incited the crowd to riot.|insight|deep understanding|The book is full of insight.|Paronym
ingenious|clever and inventive|She found an ingenious solution.|ingenuous|innocent and honest|He gave an ingenuous smile.|Paronym
immunity|protection from disease|Vaccines give immunity.|impunity|freedom from punishment|He acted with impunity.|Paronym
its|belonging to it|The dog wagged its tail.|it's|short for it is or it has|It's raining.|Homophone
later|after some time|See you later.|latter|the second of two|Of tea and coffee, I prefer the latter.|Paronym
lay|to put something down|Lay the book on the table.|lie|to rest flat|Lie down and rest.|Usage
lead|a heavy grey metal|Lead is a heavy metal.|led|past tense of lead|She led the team.|Homophone
learn|to gain knowledge|I learn English.|teach|to give knowledge|She teaches English.|Usage
lessen|to make or become less|Rest will lessen the pain.|lesson|a period of teaching, or something learned|Today's lesson was easy.|Homophone
let|to allow|Let me go.|leave|to go away from|Leave the room.|Usage
liable|legally responsible|The driver is liable for the damage.|libel|a false written statement that harms a name|The paper was sued for libel.|Paronym
lightening|making lighter|Lightening the bag helped.|lightning|a flash of electricity in the sky|Lightning struck the tree.|Paronym
loose|not tight|He wore a loose shirt.|lose|to fail to keep, or to be beaten|Do not lose your keys.|Paronym
luxurious|very comfortable and expensive|They stayed in a luxurious hotel.|luxuriant|growing thickly|She has luxuriant hair.|Paronym
manor|a large country house|The manor stands on a hill.|manner|a way of doing something|He spoke in a polite manner.|Homophone
maybe|perhaps|Maybe it will rain.|may be|a verb phrase meaning could be|It may be true.|Usage
medal|a metal award|She won a gold medal.|meddle|to interfere|Do not meddle in my affairs.|Homophone
minor|small, or not yet an adult|It is a minor problem.|miner|a person who works in a mine|A coal miner works underground.|Homophone
momentary|lasting a very short time|There was a momentary pause.|momentous|very important|It was a momentous decision.|Paronym
moral|concerned with right and wrong|The story has a moral.|morale|the confidence of a group|Team morale was high.|Paronym
oral|spoken|The oral test starts at ten.|aural|related to hearing|An aural test checks listening skills.|Paronym
ordinance|an official order|The state issued an ordinance.|ordnance|military weapons and supplies|The army stores ordnance in depots.|Paronym
palate|the roof of the mouth, or sense of taste|He has a refined palate.|palette|a board for mixing paints|She mixed colours on her palette.|Homophone
passed|went by, or succeeded in|She passed the exam.|past|the time before now|Forget the past.|Homophone
patience|the ability to wait calmly|Have patience.|patients|people receiving medical care|The doctor examined the patients.|Homophone
peace|freedom from war or noise|The country wants peace.|piece|a part of something|Have a piece of cake.|Homophone
peak|the top of a mountain|The peak was covered in snow.|peek|a quick look|He took a peek through the window.|Homophone
pedal|a foot lever|Press the pedal.|peddle|to sell goods door to door|He peddles toys in the street.|Homophone
perquisite|a benefit that comes with a job|A car is a perquisite of the post.|prerequisite|something required first|Maths is a prerequisite for physics.|Paronym
perspective|a point of view|She gave us a different perspective.|prospective|likely to be in the future|A prospective buyer called.|Paronym
personal|private, or of one person|This is a personal letter.|personnel|the staff of an organisation|Army personnel attended the function.|Paronym
practice|the noun|Practice makes perfect.|practise|the verb (British spelling)|Practise every day.|Usage
precede|to come before|Summer precedes the monsoon.|proceed|to go on|Please proceed to gate three.|Paronym
presence|being present|Your presence is required.|presents|gifts|The children opened their presents.|Paronym
prescribe|to order a medicine or a rule|The doctor prescribed rest.|proscribe|to forbid|The law proscribes child labour.|Paronym
prey|an animal hunted for food|The tiger chased its prey.|pray|to speak to God|They pray every evening.|Homophone
principal|chief, or the head of a school|The principal spoke to us.|principle|a basic rule or belief|Honesty is a good principle.|Homophone
profit|money gained|The shop made a profit.|prophet|a person who speaks for God|The prophet taught peace.|Homophone
prophecy|a prediction (noun)|The prophecy came true.|prophesy|to predict (verb)|He prophesied rain.|Paronym
quiet|silent|Keep quiet.|quite|fairly or completely|It is quite cold.|Paronym
raise|to lift or increase (needs an object)|Raise your hand.|rise|to go up (no object)|The sun rises in the east.|Usage
reign|the period a ruler is in power|The queen's reign was long.|rein|a strap for controlling a horse|He pulled the rein.|Homophone
respectfully|with respect|She bowed respectfully.|respectively|in the order mentioned|Ravi and Sita are twelve and fourteen respectively.|Paronym
root|the underground part of a plant|The root of the tree is deep.|route|the way taken to a place|Which route shall we take?|Homophone
say|to speak words|Please say your name aloud.|tell|to give information to someone|Tell me a story.|Usage
sceptic|a person who doubts claims|A sceptic asks for proof.|septic|infected with germs|A septic wound needs care.|Paronym
sensible|having good sense|It was a sensible decision.|sensitive|easily hurt or affected|She has sensitive skin.|Paronym
shear|to cut wool from a sheep|Farmers shear sheep in spring.|sheer|complete, or very thin|It was sheer luck.|Homophone
sight|the ability to see, or something seen|The sunrise was a beautiful sight.|site|a place where something is built|The building site is closed.|Homophone
sit|to take a seat|Sit on the chair.|set|to put in place|Set the cup on the table.|Usage
sole|the only one, or the bottom of the foot|He is the sole winner.|soul|the spirit of a person|Music feeds the soul.|Homophone
sometime|at an unspecified time|Come and see us sometime next week.|sometimes|occasionally|He sometimes visits us.|Usage
stationary|not moving|The car was stationary.|stationery|paper, pens and writing materials|She bought stationery for school.|Homophone
straight|not curved|Draw a straight line.|strait|a narrow sea passage|The ship passed through a narrow strait.|Homophone
suit|a set of clothes, or to be right for someone|The blue suit suits you.|suite|a set of rooms|The hotel suite has a balcony.|Paronym
taught|past tense of teach|She taught us English.|taut|stretched tight|Keep the rope taut.|Homophone
than|used to compare|She is taller than me.|then|at that time, or next|First wash, then dry.|Usage
their|belonging to them|Their house is big.|there|in that place|Put it over there.|Homophone
there|in that place|Sit there.|they're|short for they are|They're coming soon.|Homophone
threw|past tense of throw|He threw the ball.|through|from one end to the other|Walk through the door.|Homophone
throne|a king's seat|The king sat on the throne.|thrown|past participle of throw|The ball was thrown.|Homophone
to|towards, or used before a verb|Go to school.|too|also, or more than enough|It is too hot.|Homophone
tortuous|full of twists|A tortuous mountain road led up.|torturous|causing great pain|It was a torturous journey.|Paronym
troop|a group of soldiers or scouts|A troop of soldiers marched past.|troupe|a group of performers|A dance troupe performed.|Homophone
vain|proud of one's looks, or useless|He is vain about his hair.|vein|a blood vessel|Blood flows through a vein.|Homophone
venal|open to bribery|A venal official took the money.|venial|minor and forgivable|It was only a venial fault.|Paronym
waist|the middle of the body|A belt went around her waist.|waste|to use badly, or rubbish|Do not waste water.|Homophone
wave|to move the hand, or a ridge of water|She waved goodbye.|waive|to give up a right or rule|The bank waived the fee.|Homophone
weather|conditions of the atmosphere|The weather is fine.|whether|if|I wonder whether he will come.|Homophone
who|used for the subject|Who called you?|whom|used for the object (formal)|Whom did you call?|Usage
who's|short for who is|Who's at the door?|whose|belonging to whom|Whose book is this?|Homophone
wonder|to be curious|I wonder why he left.|wander|to walk without a goal|Let us wander in the garden.|Paronym
yoke|a wooden beam for a pair of oxen|The oxen wore a yoke.|yolk|the yellow part of an egg|Beat the yolk well.|Homophone
your|belonging to you|Is this your bag?|you're|short for you are|You're late.|Homophone
`).sort((a, b) => cmp(a[0], b[0]) || cmp(a[3], b[3]));

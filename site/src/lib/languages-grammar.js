// English grammar cheat sheet: topic | rule | example | common mistake (wrong form → right form). Pure data, no DOM.
// Tenses, passive voice, reported speech and irregular verbs live in their own tables.

import { rows } from './languages-rows.js';

export const GRAMMAR_HEAD = ['Topic', 'Rule', 'Example', 'Common mistake'];

export const GRAMMAR = rows(`
Articles|Use a before a consonant sound and an before a vowel sound; the sound matters, not the spelling|a university, a one-rupee coin, an hour, an MBA, a UFO|an university → a university; a hour → an hour
Articles|Use an before a silent h and a before a pronounced h|an honest man, an heir, a house, a hero|a honest man → an honest man; an house → a house
Articles|Use a or an when a singular countable noun is first mentioned or means any one; use the when it is already known or specific|I bought a pen. The pen is blue.|I bought a pen. A pen is blue. → I bought a pen. The pen is blue.
Articles|Use the with things that are unique|the sun, the moon, the sky, the Equator, the Constitution|Sun rises in the east → The sun rises in the east
Articles|Use the before superlatives and ordinal numbers|the tallest boy, the best answer, the first prize, the second chapter|He is tallest in the class → He is the tallest in the class
Articles|Use the before rivers, seas, oceans, mountain ranges, island groups, deserts and holy books|the Ganga, the Arabian Sea, the Himalayas, the Andamans, the Thar, the Gita|Ganga is a holy river → The Ganga is a holy river
Articles|Do not use the before continents, most countries, cities, single mountains and lakes; exceptions include the USA and the UK|Asia, India, Mumbai, Mount Everest, Lake Chilika|The India is a big country → India is a big country
Articles|Do not use an article before meals, languages, games and school subjects; musical instruments take the|have breakfast, speak Hindi, play cricket, study physics, play the guitar|He plays the cricket → He plays cricket
Articles|Use the before an adjective to mean a whole group of people|the poor, the rich, the blind, the young|Poor need our help → The poor need our help
Articles|Use a or an for rates and prices, and after such, what, quite and many|twice a day, ₹60 a kilo, such a pity, what a view, many a student|such nice a girl → such a nice girl
Determiners|Use much with uncountable nouns and many with plural countable nouns; in positive sentences prefer a lot of|How much water? How many books? We have a lot of time.|much books → many books; many water → much water
Determiners|A few and a little mean some; few and little mean hardly any; few goes with plural nouns and little with uncountable nouns|I have a few friends here. He has little money left.|He has few money → He has little money
Determiners|Use some in positive sentences, offers and requests; use any in negatives and questions|I have some books. I do not have any books. Would you like some tea?|I don't have some money → I don't have any money
Determiners|Use fewer with countable nouns and less with uncountable nouns|fewer mistakes, fewer students, less sugar, less traffic|less mistakes → fewer mistakes
Determiners|Each means one at a time and every means all without exception; each and every take a singular noun and verb|Each student has a book. Every child needs love.|Each of the boys have a book → Each of the boys has a book
Determiners|Either and neither are for two things; for more than two use any and none|Either road leads to the town. Neither answer is correct.|Neither of the three boys came → None of the three boys came
Determiners|Another means one more and goes with a singular noun; other goes with a plural noun; the other means the remaining one|another cup of tea, other people, the other day|another books → other books
Determiners|Enough comes before a noun but after an adjective or adverb|enough money, tall enough, early enough|He is enough tall → He is tall enough
Prepositions: time|Use at for clock times and short points of time|at 6 o'clock, at noon, at night, at midnight|in 6 o'clock → at 6 o'clock
Prepositions: time|Use on for days and dates|on Monday, on 15 August, on my birthday, on Sunday morning|in Monday → on Monday
Prepositions: time|Use in for months, years, seasons, centuries and parts of the day|in July, in 1947, in summer, in the 21st century, in the evening|on July → in July; at the morning → in the morning
Prepositions: time|Since gives the starting point and for gives the length of time; both go with perfect tenses|I have lived here since 2015. I have lived here for ten years.|I have lived here since ten years → I have lived here for ten years
Prepositions: time|By means not later than; until or till means up to that time|Submit it by Friday. I will wait until Friday.|I will wait by Friday → I will wait until Friday
Prepositions: time|During is followed by a noun; while is followed by a clause|during the holidays; while we were travelling|during I was reading → while I was reading
Prepositions: time|Within means before the end of a period; in means at the end of it|Reply within two days. The train leaves in two hours.|Pay the fee in 7 days (meaning by the 7th day) → within 7 days
Prepositions: time|On time means punctual; in time means early enough|The train came on time. We reached in time for the show.|We reached on time to catch the train → We reached in time to catch the train
Prepositions: place|Use at for a point or place of activity, in for enclosed spaces, cities and countries, and on for surfaces|at the bus stop, in the room, in Delhi, on the table, on the wall|He lives at Delhi → He lives in Delhi; the book is in the table → on the table
Prepositions: place|Between is for two (or separate) things; among is for a group of more than two|between you and me; among the students|among the two brothers → between the two brothers
Prepositions: place|Beside means next to; besides means in addition to|He sat beside me. Besides Hindi, she speaks French.|Besides me sat my friend (meaning next to me) → Beside me sat my friend
Prepositions: place|Use to for movement towards a place but no preposition with home; arrive at a small place and in a city or country|go to school, go home, arrive at the station, arrive in Mumbai|go to home → go home; arrived to Delhi → arrived in Delhi
Prepositions: fixed|Many adjectives take a fixed preposition: good at, weak in, interested in, keen on, fond of, afraid of, proud of, aware of, capable of|She is good at maths and fond of music.|good in maths → good at maths; afraid from dogs → afraid of dogs
Prepositions: fixed|Angry with a person, angry at or about a thing; pleased with, satisfied with, surprised at, disappointed with|He is angry with me. She was surprised at the result.|angry on me → angry with me
Prepositions: fixed|Different from, superior to, inferior to, senior to, junior to; prefer one thing to another|This is different from that. I prefer tea to coffee.|superior than → superior to; prefer tea than coffee → prefer tea to coffee
Prepositions: fixed|Many verbs take a fixed preposition: depend on, rely on, insist on, congratulate on, suffer from, apologise for, listen to, wait for, laugh at, believe in|We congratulate you on your success.|congratulate for → congratulate on; depend of → depend on
Prepositions: fixed|Discuss, enter, reach, marry, resemble, attend, approach and request take a direct object and no preposition|We discussed the plan. She married a doctor. He resembles his father.|discuss about the plan → discuss the plan; marry with him → marry him
Prepositions: fixed|Like shows similarity; as shows a role or function|She works as a nurse. She sings like a nightingale.|She works like a nurse → She works as a nurse
Prepositions: fixed|Because of is followed by a noun; because is followed by a clause|The match stopped because of the rain. The match stopped because it rained.|because of it rained → because it rained
Modal verbs|A modal verb is followed by the base verb: no -s, no to and no -ing|He can swim. She must go. They should leave.|He can swims → He can swim; She must to go → She must go
Modal verbs|Can shows ability and informal permission; could shows past ability and a polite request|I can swim. Could you help me?|I can able to swim → I can swim
Modal verbs|For one particular success in the past use was able to or managed to, not could|She was able to catch the train.|She could catch the train (on that day) → She was able to catch the train
Modal verbs|May asks for or gives formal permission and shows possibility; might shows a weaker possibility|May I come in? It may rain today. She might be late.|May I came in → May I come in
Modal verbs|Must shows strong obligation or certainty; must not shows prohibition; need not shows that something is unnecessary|You must wear a helmet. You must not smoke here. You need not come.|You must not come (meaning it is unnecessary) → You need not come
Modal verbs|Should and ought to give advice or state a duty; ought to keeps to, should does not|You should see a doctor. We ought to obey the law.|You should to see a doctor → You should see a doctor; He ought not go → He ought not to go
Modal verbs|Shall goes with I and we in offers and suggestions; will is used for promises and predictions|Shall I open the window? Shall we go? I will call you.|Will I open the window? → Shall I open the window?
Modal verbs|Would shows a polite request, a past habit or the result in a second conditional|Would you wait here? We would play cricket every evening.|When I was a child, I will play every evening → When I was a child, I would play every evening
Modal verbs|Used to + base verb shows a past habit or state that has ended; be used to + -ing means be accustomed to|I used to live in Pune. I am used to getting up early.|I am used to get up early → I am used to getting up early
Modal verbs|Had better and would rather are followed by the base verb without to|You had better leave now. I would rather stay.|You had better to leave → You had better leave
Modal verbs|Modal + have + past participle talks about the past: should have (regret), must have (strong guess), could have (missed chance)|You should have called. She must have missed the bus.|You should have went → You should have gone
Subject-verb agreement|Two singular subjects joined by and take a plural verb; if they name one thing, the verb is singular|Ram and Shyam are friends. Bread and butter is my breakfast.|Ram and Shyam is friends → Ram and Shyam are friends
Subject-verb agreement|Each, every, either, neither, everyone, someone, nobody and anybody take a singular verb|Everyone is present. Each of the girls has a pen.|Everyone are present → Everyone is present
Subject-verb agreement|With either...or, neither...nor and not only...but also, the verb agrees with the nearer subject|Neither the teacher nor the students were present. Either you or he is wrong.|Neither the boys nor the teacher were present → Neither the boys nor the teacher was present
Subject-verb agreement|With as well as, along with, together with, with and in addition to, the verb agrees with the first subject|The teacher, along with the students, is on the trip.|The captain with his men are here → The captain with his men is here
Subject-verb agreement|A collective noun (team, family, committee, jury) takes a singular verb when the group acts as one and a plural verb when its members act separately|The team is winning. The committee are divided in opinion.|The team is playing their best → The team is playing its best
Subject-verb agreement|Mathematics, physics, economics, politics, news, athletics and measles look plural but take a singular verb|Mathematics is my favourite subject. The news is good.|Mathematics are difficult → Mathematics is difficult
Subject-verb agreement|Scissors, trousers, spectacles, jeans, cattle, people and police take a plural verb; a pair of ... takes a singular verb|My trousers are new. A pair of scissors is on the desk.|My spectacles is broken → My spectacles are broken
Subject-verb agreement|A distance, sum of money, weight or period of time treated as one amount takes a singular verb|Ten kilometres is a long walk. Fifty rupees is enough.|Two years are a long time → Two years is a long time
Subject-verb agreement|A number of takes a plural verb; the number of takes a singular verb|A number of students are absent. The number of students is forty.|A number of students is absent → A number of students are absent
Subject-verb agreement|One of + a plural noun takes a singular verb|One of my friends is a doctor.|One of my friends are a doctor → One of my friends is a doctor
Subject-verb agreement|After one of the ... who or that the verb is plural; after the only one who it is singular|He is one of the boys who are late. She is the only one who is ready.|He is one of the boys who is late → He is one of the boys who are late
Subject-verb agreement|With fractions, percentages and half, most, some and all of, the verb agrees with the noun after of|Half of the cake is gone. Half of the students are absent.|Half of the students is absent → Half of the students are absent
Subject-verb agreement|In there is or there are, the verb agrees with the noun that follows|There is a book on the table. There are two books on the table.|There is two books on the table → There are two books on the table
Conditionals|Zero conditional: if + present simple, present simple states a general truth|If you heat ice, it melts.|If you will heat ice, it melts → If you heat ice, it melts
Conditionals|First conditional: if + present simple, will + base verb for a real future possibility|If it rains, we will stay at home.|If it will rain, we will stay at home → If it rains, we will stay at home
Conditionals|Second conditional: if + past simple, would + base verb for an unreal present or unlikely future; formal English uses were for every person|If I were a bird, I would fly. If I had a car, I would drive.|If I would have a car, I would drive → If I had a car, I would drive
Conditionals|Third conditional: if + past perfect, would have + past participle for an unreal past|If she had studied, she would have passed.|If she would have studied, she would have passed → If she had studied, she would have passed
Conditionals|Unless means if not; do not use a negative verb after unless|Unless you hurry, you will be late.|Unless you don't hurry, you will be late → Unless you hurry, you will be late
Conditionals|Provided that, providing that, as long as and on condition that mean only if; they take the present tense for the future|You may go provided that you return by nine.|provided that you will return → provided that you return
Conditionals|Wish and if only + past simple for a present regret; + past perfect for a past regret|I wish I knew the answer. I wish I had studied harder.|I wish I have a car → I wish I had a car
Conditionals|As if and as though take the past tense when the comparison is unreal|He talks as if he knew everything.|He talks as if he knows everything (he does not) → He talks as if he knew everything
Question tags|A positive statement takes a negative tag and a negative statement takes a positive tag|You like tea, don't you? You don't like tea, do you?|You like tea, do you? → You like tea, don't you?
Question tags|The tag repeats the auxiliary of the statement; if there is none, use do, does or did|She sings well, doesn't she? They left early, didn't they?|She sings well, isn't she? → She sings well, doesn't she?
Question tags|I am takes aren't I in the tag|I am late, aren't I?|I am late, amn't I? → I am late, aren't I?
Question tags|Let's takes shall we|Let's go, shall we?|Let's go, will we? → Let's go, shall we?
Question tags|An order or request takes will you; a negative order also takes will you|Close the door, will you? Don't be late, will you?|Close the door, don't you? → Close the door, will you?
Question tags|Never, nobody, nothing, hardly, seldom, scarcely and rarely are negative, so the tag is positive|Nobody called, did they? She hardly speaks, does she?|She hardly speaks, doesn't she? → She hardly speaks, does she?
Question tags|Everyone, someone, anybody and nobody take they in the tag|Everyone came, didn't they?|Everyone came, didn't he? → Everyone came, didn't they?
Question tags|There is or there are repeats there; this and that become it; these and those become they|There is a problem, isn't there? That is your bag, isn't it?|This is your pen, isn't this? → This is your pen, isn't it?
Punctuation|Use commas to separate items in a list and to mark off an introductory word or phrase|We bought rice, dal, oil and salt. However, he did not come.|We bought rice dal oil and salt → We bought rice, dal, oil and salt
Punctuation|A comma alone cannot join two complete sentences (comma splice); use a conjunction, a semicolon or a full stop|It was raining, so we stayed indoors.|It was raining, we stayed indoors → It was raining, so we stayed indoors
Punctuation|Commas mark off extra information about a noun; no commas are used when the clause identifies the noun|My brother, who lives in Pune, is a doctor. The boy who won the race is my cousin.|The boy, who won the race, is my cousin → The boy who won the race is my cousin
Punctuation|A semicolon joins two closely related complete sentences without a conjunction|It was late; we went home.|It was late; and we went home → It was late; we went home
Punctuation|A colon introduces a list, an explanation or a quotation after a complete statement|You need three things: a pen, paper and time.|You need: a pen, paper and time → You need a pen, paper and time
Punctuation|Its means belonging to it; it's means it is or it has; neither takes an apostrophe for possession|The dog wagged its tail. It's raining.|The dog wagged it's tail → The dog wagged its tail
Punctuation|Do not use an apostrophe to form a plural|bananas, CDs, the 1990s|banana's for sale → bananas for sale
Punctuation|Use a question mark after a direct question only|Where do you live? He asked where I lived.|He asked where I lived? → He asked where I lived.
Punctuation|A hyphen joins the words of a compound adjective before a noun and the numbers 21 to 99|a well-known author, a ten-year-old boy, twenty-one|a ten years old boy → a ten-year-old boy
Punctuation|In direct speech put the spoken words in quotation marks, with a comma before them and a capital letter at the start|She said, "I am tired."|She said "i am tired" → She said, "I am tired."
Capital letters|Capitalise the first word of a sentence and the pronoun I|I think he will come.|i think he will come → I think he will come
Capital letters|Capitalise names of people, places, days, months, languages, nationalities and festivals|Rahul, Kerala, Monday, March, Tamil, Diwali|on monday → on Monday
Capital letters|Do not capitalise seasons, directions or school subjects, except languages; capitalise a direction only when it names a region|summer, drive north, history, English, South India|We study History in Summer → We study history in summer
Capital letters|Capitalise a title when it goes with a name, not when it stands alone|Professor Rao, Dr Mehta; the professor arrived|The Doctor said → The doctor said
Gerund and infinitive|After a preposition use the -ing form|She is fond of singing. He left without saying goodbye.|fond of to sing → fond of singing
Gerund and infinitive|These verbs take the -ing form: enjoy, avoid, finish, mind, suggest, practise, deny, admit, consider, keep, postpone|I enjoy reading. Would you mind closing the window?|I enjoy to read → I enjoy reading
Gerund and infinitive|These verbs take to + base verb: want, hope, decide, plan, promise, refuse, manage, afford, agree, learn|She decided to leave. They refused to pay.|She decided leaving → She decided to leave
Gerund and infinitive|Stop, remember and forget change meaning: stop to do (pause in order to) and stop doing (give up); remember to do (a task) and remember doing (a memory)|He stopped to drink water. I remember meeting her last year.|I remember to meet her last year → I remember meeting her last year
Gerund and infinitive|After let, make, see, hear and watch use the base verb without to|Let him go. She made me laugh. I saw him leave.|She made me to laugh → She made me laugh
Gerund and infinitive|In look forward to, be used to, object to and in addition to, the word to is a preposition, so -ing follows|I look forward to meeting you.|I look forward to meet you → I look forward to meeting you
Gerund and infinitive|Too ... to and enough to are followed by the infinitive|He is too tired to walk. She is old enough to vote.|He is too tired for walking → He is too tired to walk
Pronouns|After a preposition use the object form (me, him, her, us, them)|between you and me, for him and her|between you and I → between you and me
Pronouns|Who is the subject form and whom the object form (formal); after a preposition use whom|The man who called is my uncle. To whom did you speak?|To who did you speak? → To whom did you speak?
Pronouns|A reflexive pronoun (myself, himself) names the same person as the subject; do not use it in place of me or I|I hurt myself. She did it herself.|Please contact myself → Please contact me
Pronouns|Possessive pronouns (mine, yours, his, hers, ours, theirs) take no apostrophe|This book is yours. The house is theirs.|your's, her's, their's → yours, hers, theirs
Adjectives and adverbs|Use the comparative for two things and the superlative for three or more; never double the degree|taller than, the tallest, better, the best|more better → better; most tallest → tallest
Adjectives and adverbs|Elder and eldest are for family seniority and are not followed by than; use older and oldest for age|my elder brother; he is older than me|He is elder than me → He is older than me
Adjectives and adverbs|Adjectives usually come in the order opinion, size, age, shape, colour, origin, material|a beautiful old brown wooden table|an old beautiful table → a beautiful old table
Adjectives and adverbs|An adjective describes a noun; an adverb, often ending in -ly, describes a verb, an adjective or another adverb|She sings beautifully. He is a careful driver.|She sings beautiful → She sings beautifully
Adjectives and adverbs|Fast, hard, late and early are both adjectives and adverbs; hardly and lately mean something different|He works hard. She came late. He hardly works (= very little).|He works hardly → He works hard
Adjectives and adverbs|Good is an adjective and well is an adverb; well also means healthy|She is a good singer. She sings well. I am well.|She sings good → She sings well
Adjectives and adverbs|Use very with a plain adjective or adverb and much with a comparative; too means more than needed, not very|very tired, much better, too hot to drink|very better → much better; I am too happy to see you → I am very happy to see you
Adjectives and adverbs|Hardly, scarcely, barely and rarely are already negative, so do not add not|I can hardly see. She had scarcely arrived when it rained.|I can't hardly see → I can hardly see
Nouns|Uncountable nouns have no plural and no a or an: advice, information, furniture, luggage, knowledge, homework, scenery; use a piece of|a piece of advice, some information|advices, informations, furnitures → advice, information, furniture
Nouns|Nouns ending in s, x, z, ch or sh add -es; consonant + y changes to -ies; many nouns ending in f or fe change to -ves|boxes, buses, babies, knives, leaves|babys → babies; leafs → leaves
Nouns|Some plurals are irregular: man–men, woman–women, child–children, foot–feet, tooth–teeth, mouse–mice, person–people|three children, two women, many people|childs → children; mans → men
Nouns|Some nouns have the same singular and plural: sheep, deer, fish, series, species, aircraft|one sheep, two sheep|sheeps → sheep
Nouns|Words from Latin and Greek keep their own plurals: criterion–criteria, phenomenon–phenomena, bacterium–bacteria, stimulus–stimuli, analysis–analyses, crisis–crises|one criterion, two criteria|criterias → criteria; phenomenas → phenomena
Nouns|In a compound noun the main word takes the plural: mothers-in-law, passers-by, commanders-in-chief|two mothers-in-law|mother-in-laws → mothers-in-law
Nouns|Possession: 's for a singular noun and for plurals not ending in s; s' for plurals ending in s; for joint ownership add 's to the last name only|the girl's bag, the girls' hostel, the children's park, Ram and Sita's house|the childrens' park → the children's park
Relative pronouns|Who is for people, which for things and animals, that for either in defining clauses; whose shows possession|The man who called is my uncle. The book that I bought is good.|The man which called is my uncle → The man who called is my uncle
Relative pronouns|Use which, not that, after a comma; that cannot begin a non-defining clause|My car, which is red, is new.|My car, that is red, is new → My car, which is red, is new
Conjunctions|Although and though are not followed by but or yet in the main clause|Although it rained, we played.|Although it rained, but we played → Although it rained, we played
Conjunctions|Because and so do not appear together in one sentence|Because he was ill, he stayed at home. He was ill, so he stayed at home.|Because he was ill, so he stayed at home → Because he was ill, he stayed at home
Conjunctions|No sooner takes than; hardly and scarcely take when; the auxiliary comes before the subject|No sooner had he left than it rained. Hardly had he left when it rained.|No sooner had he left when it rained → No sooner had he left than it rained
Conjunctions|Both ... and, either ... or, neither ... nor and not only ... but also must join words of the same grammatical form|He is both intelligent and hardworking. She is not only a singer but also a dancer.|He is both a doctor and works hard → He is both a doctor and a teacher
Conjunctions|So goes with an adjective or adverb and such with a noun: so + adjective + that, such + a + adjective + noun + that|He was so tired that he fell asleep. It was such a good film that I saw it twice.|He was such tired that he fell asleep → He was so tired that he fell asleep
Sentence structure|An indirect question keeps statement word order, with no do, does, did and no inversion|Do you know where he lives?|Do you know where does he live? → Do you know where he lives?
Sentence structure|After never, rarely, hardly and not only at the start of a sentence, the auxiliary comes before the subject|Never have I seen such a view.|Never I have seen such a view → Never have I seen such a view
Sentence structure|Items in a list or pair should have the same grammatical form (parallel structure)|She likes cooking, reading and swimming.|She likes cooking, to read and swimming → She likes cooking, reading and swimming
Sentence structure|A descriptive phrase at the start must describe the subject that follows it; otherwise it dangles|Walking down the road, I saw a dog.|Walking down the road, a dog bit me → While I was walking down the road, a dog bit me
Sentence structure|Do not use two negatives to make one negative idea|I do not have any money.|I don't have no money → I don't have any money
`);

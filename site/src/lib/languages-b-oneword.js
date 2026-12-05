// One-word substitutions for English vocabulary: a phrase, its one word and the part of speech. Phrases are written from Oxford and Collins dictionary senses, in original wording.

const section = (pos, text) => text.trim().split('\n').map((line) => {
  const [phrase, word, extra] = line.split('|').map((cell) => cell.trim());
  return [phrase, word, extra ? `${pos}; ${extra}` : pos];
});

export const ONE_WORD_HEAD = ['Phrase', 'One word', 'Notes (part of speech)'];

const PEOPLE = section('noun (person)', `
A person who loves mankind and works for its good|philanthropist
A person who hates mankind|misanthrope|also misanthropist
A person who hates women|misogynist
A person who loves books|bibliophile
A person who always hopes for the best|optimist
A person who always expects the worst|pessimist
A person who does not believe that God exists|atheist
A person who holds that the existence of God cannot be known|agnostic
A person who walks in his sleep|somnambulist|also sleepwalker
A person who cannot sleep|insomniac
A person who eats human flesh|cannibal
A person who is an expert judge of art, food or wine|connoisseur
A person who spends money carelessly|spendthrift
A person who hoards money and spends as little as possible|miser
A person who speaks many languages|polyglot
A person who pretends to have virtues he does not have|hypocrite
A person who pretends to be someone else in order to deceive|impostor|also imposter
A person who does something for pleasure, not for pay|amateur
A person who loves his country|patriot
A person who betrays his country|traitor
A person who leaves his country to settle in another|emigrant
A person who comes to a foreign country to settle there|immigrant
A person who flees from war or persecution to another country|refugee
A person forced to live away from his country as a punishment|exile
A soldier who fights for a foreign country for money|mercenary
A person who abandons his duty, post or army|deserter
A person who has no fixed home and moves from place to place|nomad
A ruler who uses power cruelly and unjustly|tyrant
A person who talks and thinks too much about himself|egotist
A person who murders an important person for political reasons|assassin
`);

const RULE = section('noun (government)', `
Government by the people, usually through elected representatives|democracy
Government by a single ruler with absolute power|autocracy
Government by a king or a queen|monarchy
Government by a small group of people|oligarchy
Government by the rich|plutocracy
Government by religious leaders in the name of God|theocracy
Government by officials rather than elected representatives|bureaucracy
Government by the nobility or the best-born|aristocracy
Rule by the mob|mobocracy
`);

const KILLING = section('noun (killing)', `
The killing of a king or a queen|regicide
The killing of one's father|patricide
The killing of one's mother|matricide
The killing of one's brother|fratricide
The killing of a baby or an infant|infanticide
The killing of oneself|suicide
The killing of one human being by another|homicide
The killing of a whole race or people|genocide
A substance that kills insects|insecticide
A substance that kills weeds|herbicide
`);

const FEAR = section('noun (fear)', `
Fear of water|hydrophobia
Fear of heights|acrophobia
Fear of closed or narrow spaces|claustrophobia
Fear of open or crowded public places|agoraphobia
Fear of foreigners or strangers|xenophobia
Fear of spiders|arachnophobia
`);

const STUDY = section('noun (study)', `
The study of birds|ornithology
The study of insects|entomology
The study of human beings, their societies and cultures|anthropology
The study of the mind and behaviour|psychology
The study of ancient remains and objects|archaeology
The study of the earth's rocks and structure|geology
The study of the weather and the atmosphere|meteorology
The study of fossils|palaeontology|US spelling paleontology
The study of the origin and history of words|etymology
The study of language|linguistics
The study of coins and medals|numismatics
The study of handwriting|graphology
The study of ancient inscriptions|epigraphy
The study of diseases|pathology
The study of heredity|genetics
The study of human society|sociology
The art of drawing maps|cartography
`);

const DOCTOR = section('noun (doctor)', `
A doctor who treats children|paediatrician|US spelling pediatrician
A doctor who treats skin diseases|dermatologist
A doctor who treats diseases of the heart|cardiologist
A doctor who treats diseases of the eye|ophthalmologist
A doctor who treats bones and joints|orthopaedist|US spelling orthopedist
A doctor who treats women's reproductive health|gynaecologist|US spelling gynecologist
A doctor who treats disorders of the nervous system|neurologist
A doctor who treats mental illness|psychiatrist
`);

const PLACE = section('noun (place)', `
A place where birds are kept|aviary
A place where bees are kept|apiary
A place where fish are kept|aquarium
A place where monks live|monastery
A place where nuns live|convent|also nunnery
A place where the dead are buried|cemetery
A place where dead bodies are kept before burial or a post-mortem|mortuary|also morgue
A place where the dead are cremated|crematorium
A place where weapons are stored|armoury|US spelling armory
A place where coins are made|mint
A place where grain is stored|granary
A place where aircraft are kept and repaired|hangar
A place where orphans are looked after|orphanage
A place from which stars and planets are observed|observatory
A place where fruit trees are grown|orchard
`);

const ADJECTIVE = section('adjective', `
That which cannot be seen|invisible
That which cannot be heard|inaudible
That which cannot be read|illegible
That which cannot be believed|incredible
That which cannot be avoided|inevitable
That which cannot be corrected|incorrigible
That which cannot be defeated|invincible
That which cannot be satisfied|insatiable
That which cannot be cured|incurable
That which cannot be touched or felt|intangible
That which cannot be explained|inexplicable
That which cannot be excused|inexcusable
That which can be easily broken|fragile
That which can be eaten|edible
That which lasts only a very short time|ephemeral|also transient
That which is no longer in use|obsolete
That which is done in secret|clandestine
That which is said or done without preparation|impromptu|also extempore
That which can be understood in two ways|ambiguous
That which is expressed in few words|concise
That which uses more words than are needed|verbose
That which is present everywhere|omnipresent
That which has unlimited power|omnipotent
That which knows everything|omniscient
That which eats both plants and animals|omnivorous
That which eats only plants|herbivorous
That which eats flesh|carnivorous
That which can live both on land and in water|amphibious
A person who can use both hands equally well|ambidextrous
A person who is easily deceived|gullible
`);

const WRITING = section('noun (writing and speech)', `
A list of books on a subject or by an author|bibliography
A list of items to be discussed at a meeting|agenda
A speech in praise of a person, especially after death|eulogy
A poem of mourning for the dead|elegy
A song sung to put a baby to sleep|lullaby
A speech made by an actor alone on the stage|soliloquy
A long speech by one person|monologue
A collection of poems or stories by various writers|anthology
A word that has the same meaning as another|synonym
A word that has the opposite meaning to another|antonym
A word that sounds like another but differs in meaning|homophone
`);

const OTHER = section('noun (other)', `
A medicine that works against poison|antidote
A remedy for all diseases|panacea
A fixed payment made to a retired person|pension
A payment made to a former wife or husband for support|alimony
Money demanded for the release of a prisoner|ransom
A fight between two persons with weapons, arranged beforehand|duel
A temporary stopping of fighting|truce|also ceasefire
A journey to a holy place|pilgrimage
The giving up of the throne|abdication
A statement accepted as true without proof|axiom
`);

export const ONE_WORD = [...PEOPLE, ...RULE, ...KILLING, ...FEAR, ...STUDY, ...DOCTOR, ...PLACE, ...ADJECTIVE, ...WRITING, ...OTHER];

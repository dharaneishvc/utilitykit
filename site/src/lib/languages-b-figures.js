// Figures of speech, sound devices, metre, verse forms, genres and critical terms for English literature. Definitions follow the standard glossaries (Abrams and Harpham; Cuddon); examples are original unless a work is named.

const section = (category, text) => text.trim().split('\n').map((line) => {
  const [term, definition, example] = line.split('|').map((cell) => cell.trim());
  return [term, category, definition, example];
});

export const FIGURES_HEAD = ['Term', 'Category', 'Definition', 'Example'];

const SPEECH = section('Figure of speech', `
Simile|A direct comparison of two unlike things using "like" or "as".|Her voice was as smooth as warm honey.
Metaphor|An implied comparison that says one thing is another, without "like" or "as".|The classroom was a zoo before the bell rang.
Personification|Giving human qualities or actions to an object, an animal or an idea.|The old clock coughed twice and gave up.
Hyperbole|Deliberate exaggeration used for emphasis and not meant literally.|I have told you a million times to shut the gate.
Understatement|Deliberately describing something as smaller or less serious than it really is (meiosis).|After the cyclone he called the wrecked house "a bit untidy".
Litotes|A form of understatement that affirms something by denying its opposite.|The marathon was no small achievement.
Oxymoron|Two contradictory words placed side by side to make one expression.|A deafening silence; bittersweet memories.
Paradox|A statement that seems self-contradictory but holds a truth on reflection.|The more you learn, the less you feel you know.
Verbal irony|The speaker says the opposite of what is meant, often to mock or to be humorous.|Standing in a downpour, she sighed, "Lovely weather for a picnic!"
Situational irony|The outcome is the opposite of what was expected or appropriate.|A fire station is destroyed by fire.
Dramatic irony|The audience knows something a character does not, so his words or actions carry a second meaning.|We see the thief behind the door as the hero walks in whistling.
Sarcasm|Bitter or mocking remarks, often ironic, meant to hurt or ridicule.|"Oh, brilliant! You have lost the keys again."
Apostrophe|Addressing an absent person, a thing or an idea as if it could hear.|"O Time, slow down for one more evening!"
Synecdoche|A part stands for the whole, or the whole for a part.|"All hands on deck"; "India won the match" (the team).
Metonymy|Naming a thing by something closely associated with it.|"The crown refused the request" (the king); "the pen is mightier than the sword".
Euphemism|A mild or indirect expression used in place of one that seems harsh or unpleasant.|"He passed away" for "he died".
Antithesis|Contrasting ideas placed in balanced words or phrases.|Speech is silver, but silence is golden.
Climax|Arranging ideas or words in rising order of importance or intensity.|She walked, she jogged, she ran, she flew past the finish line.
Anticlimax|A sudden fall from something grand to something trivial, often for comic effect (bathos when unintended).|He lost his job, his house, his savings and his umbrella.
Pun|A play on words that have more than one meaning or sound alike (paronomasia).|I used to be a banker, but I lost interest.
Zeugma|One word governs two or more others in different senses.|She lost her keys and her temper.
Chiasmus|Two phrases in which the second reverses the order of the first (AB, BA).|Never let a fool kiss you, or a kiss fool you.
Anaphora|Repeating a word or phrase at the start of successive clauses.|In every school, in every street, in every home, we will read.
Tautology|Saying the same thing twice in different words without adding anything.|A new innovation; a free gift.
Pleonasm|Using more words than are needed, often for emphasis.|I saw it with my own eyes.
Allusion|An indirect reference to a person, event, myth or text the audience is expected to know.|He played Karna to his friend's Duryodhana: loyal to the end.
Analogy|An extended comparison that explains one thing through its likeness to another.|A teacher is to a student what a gardener is to a seedling.
Conceit|An elaborate, surprising extended metaphor, typical of Metaphysical poetry.|Donne compares two parted lovers to the legs of a drawing compass.
Epic simile|A long, elaborate comparison that runs over several lines (Homeric simile).|Milton compares Satan's shield to the moon seen through a telescope.
Pathetic fallacy|Giving human feelings to nature, especially weather that matches the mood.|The sky wept as the funeral procession passed.
Transferred epithet|An adjective moved from the person it describes to a noun nearby (hypallage).|A sleepless night; a condemned cell.
Rhetorical question|A question asked for effect, not to get an answer.|Who does not want a peaceful life?
Asyndeton|Leaving out conjunctions between clauses for speed and force.|We ate, we laughed, we sang, we left.
Polysyndeton|Using many conjunctions close together, for a flowing or heavy effect.|We walked and talked and laughed and sang until the lights went out.
Synaesthesia|Describing one sense in terms of another.|A loud shirt; a velvety voice.
`);

const SOUND = section('Sound device', `
Alliteration|Repeating the same consonant sound at the start of nearby words.|Big brown bears bounded by the babbling brook.
Assonance|Repeating the same vowel sound in nearby words, not only at the start.|Go slow over the road.
Consonance|Repeating consonant sounds within or at the end of nearby words, with different vowels.|The pitter-patter of rain on the tin roof.
Onomatopoeia|A word that imitates the sound it names.|Buzz, hiss, thud, splash, cuckoo.
Rhyme|Matching sounds at the ends of words, usually at the ends of lines.|Day and play; light and night.
Internal rhyme|Rhyme between words inside one line, or between the middle and the end of a line.|"Once upon a midnight dreary, while I pondered, weak and weary" (Poe).
Slant rhyme|A near rhyme in which the sounds almost but not quite match (half rhyme).|Mine and mind; cup and cap.
Eye rhyme|Words spelt alike at the end but pronounced differently (sight rhyme).|Love and move; cough and bough.
Refrain|A line or phrase repeated at regular intervals, usually at the end of a stanza.|The chorus line repeated after each verse of a ballad.
Euphony|A pleasing, smooth and musical effect of sounds.|The lullaby of soft, slow rain on the lawn.
Cacophony|A harsh, jarring clash of sounds used for effect.|The crash and clatter of cracked crates.
`);

const METRE = section('Metre', `
Metre|The regular pattern of stressed and unstressed syllables in a line of verse.|Iambic pentameter has five da-DUM beats in a line.
Foot|The basic unit of metre: a group of two or three syllables with a set stress pattern.|An iamb (da-DUM) is one foot.
Iamb|A foot of one unstressed then one stressed syllable (u /).|Relax, above, delight.
Trochee|A foot of one stressed then one unstressed syllable (/ u).|Garden, happy, tiger.
Anapaest|A foot of two unstressed syllables then one stressed (u u /).|Understand, comprehend.
Dactyl|A foot of one stressed then two unstressed syllables (/ u u).|Poetry, merrily, carefully.
Spondee|A foot of two stressed syllables (/ /).|Heartbreak, football.
Iambic pentameter|A line of five iambs (ten syllables), the usual line of English blank verse and sonnets.|"Shall I compare thee to a summer's day?" (Shakespeare)
Line length|The number of feet in a line: monometer 1, dimeter 2, trimeter 3, tetrameter 4, pentameter 5, hexameter 6 (an iambic hexameter is an alexandrine), heptameter 7.|Blake's "Tyger Tyger, burning bright" is trochaic tetrameter, its last unstressed syllable dropped.
Caesura|A pause within a line of verse, often marked by punctuation.|"To err is human, // to forgive, divine." (Pope)
Enjambment|A sentence running on from one line into the next without a pause at the line end.|The light had gone / and left the hills in shadow.
Scansion|Marking the stresses and feet of a line to analyse its metre.|Writing u / u / u / u / u / over a line of iambic pentameter.
`);

const FORMS = section('Poetic form', `
Stanza|A group of lines forming a unit of a poem, like a paragraph in prose.|A four-line stanza is a quatrain.
Couplet|Two successive lines that rhyme.|The sun was low, the day was done; the children raced and had their fun.
Heroic couplet|A rhyming pair of iambic pentameter lines, the favourite form of Dryden and Pope.|Pope's An Essay on Criticism.
Quatrain|A stanza of four lines, rhymed abab, abba or aabb.|Gray's "Elegy Written in a Country Churchyard" is in abab quatrains.
Terza rima|Three-line stanzas with interlocking rhyme (aba bcb cdc), used by Dante.|Dante's Divine Comedy; Shelley's "Ode to the West Wind".
Rhyme scheme|The pattern of rhymes at line ends, marked with letters.|abab cdcd efef gg.
Sonnet|A 14-line poem in iambic pentameter with a fixed rhyme scheme.|Shakespeare's Sonnet 18, "Shall I compare thee to a summer's day?"
Petrarchan sonnet|An octave (abbaabba) and a sestet (cdecde or cdcdcd), with a turn (volta) after line 8.|Milton's "When I consider how my light is spent".
Shakespearean sonnet|Three quatrains and a couplet, rhymed abab cdcd efef gg; the turn often comes at the couplet.|Shakespeare's Sonnet 130.
Volta|The turn in thought or argument in a sonnet.|The shift from problem to answer after the octave of a Petrarchan sonnet.
Ode|A long, formal lyric addressed to a person, thing or idea in a lofty tone.|Keats's "Ode to a Nightingale".
Elegy|A poem of mourning for the dead or of thoughtful sadness.|Gray's "Elegy Written in a Country Churchyard"; Tennyson's In Memoriam.
Ballad|A narrative poem or song in short stanzas, often with a refrain, from oral tradition.|"Sir Patrick Spens"; Coleridge's "The Rime of the Ancient Mariner" (a literary ballad).
Epic|A long narrative poem in a lofty style about the deeds of a heroic figure and the fate of a people.|Homer's Iliad; Valmiki's Ramayana; Milton's Paradise Lost.
Mock epic|A poem that uses the grand epic style for a trivial subject, to make fun of it.|Pope's The Rape of the Lock.
Lyric|A short poem expressing a single speaker's personal feeling, once sung to a lyre.|Shelley's "To a Skylark"; Wordsworth's "I wandered lonely as a cloud".
Dramatic monologue|A poem spoken by one character to a silent listener, revealing his own character.|Browning's "My Last Duchess".
Pastoral|Poetry that presents country life and shepherds in an ideal light.|Spenser's The Shepheardes Calender; Milton's "Lycidas" (a pastoral elegy).
Limerick|A five-line comic poem rhymed aabba.|Edward Lear's nonsense limericks.
Haiku|A Japanese poem of three short lines, in English often of 5, 7 and 5 syllables.|Basho's poem of the old pond and the frog.
Villanelle|A 19-line poem of five tercets and a quatrain, built on two refrains and two rhymes.|Dylan Thomas's "Do not go gentle into that good night".
Free verse|Poetry without regular metre or rhyme scheme, following the rhythm of speech.|Whitman's "Song of Myself".
Blank verse|Unrhymed lines of iambic pentameter.|Shakespeare's plays; Milton's Paradise Lost.
Ghazal|A poem of self-contained couplets, each closing on the same refrain after a rhyme (radif, qafia); from Arabic and Persian, loved in Urdu.|Ghalib's ghazals; Agha Shahid Ali's English ghazals.
`);

const GENRES = section('Genre', `
Tragedy|A serious drama in which a central figure falls through a flaw or error, arousing pity and fear.|Shakespeare's Hamlet, Othello and Macbeth.
Comedy|A light work that ends happily, usually in reconciliation or marriage.|Shakespeare's A Midsummer Night's Dream.
Tragicomedy|A work mixing tragic and comic elements, with a happy ending after real danger.|Shakespeare's The Winter's Tale.
Farce|Comedy built on absurd situations, mistaken identities and rough physical humour.|Shakespeare's The Comedy of Errors.
Comedy of manners|Comedy that satirises the fashions and conduct of a social class through witty dialogue.|Wilde's The Importance of Being Earnest; Sheridan's The School for Scandal.
Satire|Writing that ridicules vice or folly to expose it or bring about reform.|Swift's A Modest Proposal; Gulliver's Travels.
Morality play|A medieval allegorical play in which the characters stand for virtues and vices.|Everyman.
Revenge tragedy|A Renaissance tragedy of a hero avenging a murder, with ghosts, madness and bloodshed.|Kyd's The Spanish Tragedy; Shakespeare's Hamlet.
Theatre of the absurd|Mid-20th-century drama that shows life as meaningless through illogical action and talk.|Beckett's Waiting for Godot.
Epistolary novel|A novel told through letters or other documents.|Richardson's Pamela; Bram Stoker's Dracula (partly).
Picaresque novel|An episodic story of a rogue hero's adventures among ordinary people.|Lazarillo de Tormes; Smollett's Roderick Random.
Bildungsroman|A novel about the moral and mental growth of a young hero or heroine.|Dickens's Great Expectations; Charlotte Bronte's Jane Eyre.
Gothic novel|Fiction of mystery, terror and the supernatural in gloomy settings.|Walpole's The Castle of Otranto; Mary Shelley's Frankenstein.
Utopia|An imagined ideal society.|More's Utopia (1516).
Dystopia|An imagined society of fear, control and suffering, written as a warning.|Orwell's Nineteen Eighty-Four.
Allegory|A story whose characters and events stand for deeper moral, religious or political ideas.|Bunyan's The Pilgrim's Progress; Orwell's Animal Farm.
Fable|A short tale, often about animals, that ends in a moral.|Aesop's fables; the Panchatantra.
Romance|A medieval or later tale of chivalry, adventure and love, set far from ordinary life.|Sir Gawain and the Green Knight.
Magic realism|Realistic fiction in which magical events are treated as ordinary.|Garcia Marquez's One Hundred Years of Solitude; Rushdie's Midnight's Children.
Autobiography|A person's own account of his or her life.|Gandhi's The Story of My Experiments with Truth.
Biography|An account of a person's life written by someone else.|Boswell's Life of Samuel Johnson.
Essay|A short prose piece on one subject, formal or personal in tone.|Bacon's Essays; Lamb's Essays of Elia.
`);

const DRAMA = section('Dramatic term', `
Hamartia|The error of judgement or flaw that brings down a tragic hero (Aristotle).|Macbeth's ambition; Othello's jealousy.
Hubris|Excessive pride that makes a hero overstep human limits and invites his fall.|Doctor Faustus's wish to know everything.
Catharsis|The purging of pity and fear that Aristotle says tragedy brings about in the audience.|The release the audience feels at the end of Oedipus Rex.
Peripeteia|A sudden reversal of fortune in the plot (Aristotle).|In Oedipus Rex the messenger's good news turns to horror.
Anagnorisis|The moment of recognition when a character discovers the truth (Aristotle).|Oedipus learns that he killed his own father.
Tragic hero|A person of high standing who falls through a flaw or mistake and still wins our sympathy.|Oedipus, Hamlet, Macbeth.
Soliloquy|A speech in which a character alone on the stage speaks his thoughts aloud.|Hamlet's "To be, or not to be".
Aside|A remark a character makes to the audience, unheard by the others on stage.|A character whispers to the audience, "He thinks I am his friend."
Chorus|A group of speakers (or one) who comment on the action: citizens in Greek drama, a narrator in later plays.|The Chorus in Sophocles' Antigone and in Shakespeare's Henry V.
Deus ex machina|An unlikely outside event or person, often a god, that neatly ends a plot problem.|A god appears at the end of a Greek tragedy, as in Euripides, to settle the plot.
Three unities|The classical rule that a play should have one action, in one place, within one day.|Shakespeare's The Tempest roughly keeps them.
Comic relief|A funny scene or character that lightens a serious play.|The drunken Porter in Macbeth.
`);

const NARRATIVE = section('Narrative technique', `
Stream of consciousness|Narration that follows the unbroken flow of a character's thoughts, feelings and impressions.|Joyce's Ulysses; Woolf's Mrs Dalloway.
Unreliable narrator|A narrator whose account the reader cannot fully trust.|Stevens in Ishiguro's The Remains of the Day.
Omniscient narrator|A third-person narrator who knows everything about the characters and events.|George Eliot's Middlemarch.
Point of view|The position from which a story is told: first person, third person limited or omniscient.|"I" in Jane Eyre; "she" in a close third-person story.
Free indirect discourse|Narration that slips into a character's thoughts without quotation marks or "she thought".|She would be late again. How tiresome the whole day was!
Flashback|A scene that jumps back to an earlier time (analepsis).|A hero's memory of his childhood interrupts the main story.
Foreshadowing|Hints early in a story about what will happen later.|A gun shown in Act 1 is fired in Act 3 (Chekhov's gun).
In medias res|Beginning a story in the middle of the action, not at the start.|Homer's Odyssey; Milton's Paradise Lost.
Frame narrative|A story within a story, where an outer tale holds the inner ones.|Chaucer's The Canterbury Tales; the Panchatantra.
Epiphany|A sudden moment of insight in which a character sees something clearly.|The narrator's realisation at the end of Joyce's "Araby".
Symbol|An object, person or action that stands for a larger idea.|The green light in Fitzgerald's The Great Gatsby.
Motif|A recurring image, idea or object that helps build the theme.|Blood in Macbeth.
Imagery|Language that appeals to the senses to paint pictures in the mind.|The smell of wet earth after the first rain.
Theme|The central idea or message of a work.|The destructive power of ambition in Macbeth.
Tone|The writer's attitude to the subject or the reader, shown through word choice.|Solemn, ironic, playful or bitter.
Mood|The feeling a work creates in the reader.|An eerie mood from a foggy, empty street.
Foil|A character who contrasts with another to bring out his qualities.|Laertes and Fortinbras as foils to Hamlet.
`);

const MOVEMENTS = section('Movement', `
Renaissance|The revival of learning and art in Europe from the 14th to the 17th century, with humanism at its core.|Shakespeare, Marlowe, Spenser.
Metaphysical poetry|Witty 17th-century poetry that uses conceits and intellectual argument on love and religion.|Donne, Herbert, Marvell.
Neoclassicism|An 18th-century taste for order, reason and balance, and for imitating the ancients (the Augustan age).|Pope, Dryden, Swift.
Romanticism|A movement valuing emotion, imagination, nature and the individual, from the late 18th century.|Wordsworth and Coleridge's Lyrical Ballads (1798); Keats; Shelley.
Realism|Writing that shows ordinary life and society as they truly are.|George Eliot, Flaubert, Tolstoy.
Naturalism|Realism that treats people as shaped by heredity and environment, in a scientific spirit.|Zola, Dreiser.
Symbolism|A late-19th-century movement that uses symbols to suggest feeling and ideas rather than state them.|Baudelaire, Mallarme; W. B. Yeats.
Modernism|An early 20th-century break with tradition through new forms, fragmentation and inner experience.|Eliot's The Waste Land; Joyce's Ulysses; Woolf.
Imagism|An early 20th-century poetry movement that wanted clear, hard images and plain words.|Ezra Pound, H. D.
Postmodernism|Late 20th-century writing that mixes styles, plays with form and doubts any single truth.|Pynchon, Calvino, Rushdie.
`);

const CRITICAL = section('Critical term', `
Structuralism|Criticism that treats literature as a system of signs and looks for the structures that give it meaning.|Saussure's theory of the sign; Propp's Morphology of the Folktale.
Post-structuralism|Criticism that questions fixed structures and says meaning is unstable.|Derrida; Barthes's "The Death of the Author"; Foucault.
Deconstruction|A way of reading that shows how a text undermines its own claims and how meanings slip.|Derrida's Of Grammatology.
New Criticism|Close reading of the text itself, setting aside the author's life and the reader's reaction.|I. A. Richards; Cleanth Brooks's The Well Wrought Urn.
Russian formalism|Criticism that studies the devices that make language literary.|Shklovsky's "Art as Technique".
Defamiliarisation|Presenting the familiar in a strange way so that we see it afresh (Shklovsky).|Gulliver sees human society through the eyes of a giant and of a tiny man.
Marxist criticism|Reads literature in terms of class, economic power and ideology.|Georg Lukacs; Terry Eagleton.
Feminist criticism|Examines how literature shows and shapes gender and the roles of women.|Woolf's A Room of One's Own; Simone de Beauvoir.
Psychoanalytic criticism|Reads literature through unconscious desires and conflicts, after Freud.|Freud on Hamlet and the Oedipus complex.
Reader-response criticism|Holds that meaning is made in the act of reading, so the reader matters as much as the text.|Stanley Fish; Wolfgang Iser.
New historicism|Reads a text alongside the history and power relations of its time.|Stephen Greenblatt on Shakespeare.
Postcolonialism|Studies the literature of colonised peoples and the lasting effects of empire.|Said's Orientalism; Achebe's Things Fall Apart.
Orientalism|Edward Said's term for the West's stereotyped, patronising image of the East.|Said, Orientalism (1978).
Subaltern|A person or group of low rank, outside the power of the ruling or colonial elite.|Spivak's "Can the Subaltern Speak?"; the Subaltern Studies group.
Intertextuality|The way every text echoes, answers or borrows from other texts (a term of Julia Kristeva).|Eliot's The Waste Land alludes to dozens of earlier works.
`);

export const FIGURES = [...SPEECH, ...SOUND, ...METRE, ...FORMS, ...GENRES, ...DRAMA, ...NARRATIVE, ...MOVEMENTS, ...CRITICAL];

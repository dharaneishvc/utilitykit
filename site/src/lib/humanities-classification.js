// Library classification and cataloguing outline for the study table.
// Each line: Scheme | Code | Class or term | Meaning or note. Stable outlines only: main classes and divisions, never edition-level schedule detail.

export const SCHEMES = ['DDC', 'UDC', 'Colon', 'LCC', 'Laws and canons', 'Classification terms', 'Cataloguing terms'];

export const CLASSIFICATION = `
DDC|Overview|Dewey Decimal Classification|Devised by Melvil Dewey in 1876 and now kept up by OCLC: ten main classes by discipline, each split into ten divisions and ten sections, with a decimal point after three digits
DDC|000|Computer science, information and general works|Main class 0: computing (004–006), libraries and information science (020), reference works and serials
DDC|010|Bibliographies|Lists of books and documents: general, by author, place or subject
DDC|020|Library and information sciences|Libraries and their operations, including cataloguing and classification (025)
DDC|030|Encyclopedias and books of facts|General encyclopaedic works, arranged by language
DDC|040|Unassigned|Not in use in current editions (formerly biographies, now at 920)
DDC|050|Magazines, journals and serials|General periodicals, arranged by language
DDC|060|Associations, organisations and museums|General organisations; museum science (069)
DDC|070|News media, journalism and publishing|Newspapers, journalism and publishing
DDC|080|Quotations|General collections of quotations and sayings
DDC|090|Manuscripts and rare books|Manuscripts, early printed books and books notable for rarity or origin
DDC|100|Philosophy and psychology|Main class 1: metaphysics, knowledge, mind, logic and ethics
DDC|110|Metaphysics|Ontology, cosmology, space, time and similar basic concepts
DDC|120|Epistemology|Theory of knowledge, causation, the self and human nature
DDC|130|Parapsychology and occultism|Paranormal and occult topics, dreams and divination
DDC|140|Philosophical schools of thought|Idealism, humanism, naturalism and other specific viewpoints
DDC|150|Psychology|Perception, learning, emotion, personality and intelligence
DDC|160|Philosophical logic|Logic and reasoning
DDC|170|Ethics|Moral philosophy and applied ethics
DDC|180|Ancient, medieval and Eastern philosophy|Philosophy before the modern West, including Indian and Chinese thought
DDC|190|Modern Western philosophy|Western philosophy of recent centuries, arranged by country
DDC|200|Religion|Main class 2: religions of the world, with Christianity given most of the room
DDC|210|Philosophy and theory of religion|Natural theology and the philosophy of religion
DDC|220|The Bible|The Bible and its parts
DDC|230|Christianity|Christian theology and doctrine
DDC|240|Christian practice and observance|Christian moral and devotional life
DDC|250|Christian orders and local church|Pastoral work, parishes and religious orders
DDC|260|Social and ecclesiastical theology|The church and society; public worship
DDC|270|History of Christianity|Church history
DDC|280|Christian denominations|Denominations and sects
DDC|290|Other religions|Religions of Indic origin in 294 (Hinduism, Buddhism, Jainism, Sikhism), Judaism in 296, Islam in 297
DDC|300|Social sciences|Main class 3: society, politics, economics, law, education and customs
DDC|310|Statistics|General statistics by region (314–319); statistical methods are in mathematics
DDC|320|Political science|Politics and government
DDC|330|Economics|Economics, labour, finance and banking
DDC|340|Law|Law in general and its branches, such as constitutional (342), criminal (345) and private law (346)
DDC|350|Public administration and military science|Government administration and the armed forces
DDC|360|Social problems and social services|Welfare, crime, insurance and associations
DDC|370|Education|Schools, teaching and higher education
DDC|380|Commerce, communications and transportation|Trade, postal and telecommunication services, and transport
DDC|390|Customs, etiquette and folklore|Customs, dress, ceremonies and folklore
DDC|400|Language|Main class 4: linguistics and the individual languages
DDC|410|Linguistics|Language in general; the language tables give x1 writing and sounds, x2 etymology, x3 dictionaries, x5 grammar, x8 usage
DDC|420|English and Old English languages|The English language
DDC|430|German and related languages|German and the other Germanic languages
DDC|440|French and related languages|French, Occitan and Catalan
DDC|450|Italian, Romanian and related languages|Italian, Romanian and related languages
DDC|460|Spanish, Portuguese and Galician|Spanish, Portuguese and Galician languages
DDC|470|Latin and Italic languages|Latin and the other Italic languages
DDC|480|Classical and modern Greek languages|Greek
DDC|490|Other languages|Includes the Indian languages: Indo-Aryan languages in 491 and Dravidian languages in 494
DDC|500|Science|Main class 5: mathematics and the natural sciences
DDC|510|Mathematics|Algebra (512), arithmetic (513), analysis (515), geometry (516), probability and applied mathematics (519)
DDC|520|Astronomy|Astronomy and allied sciences
DDC|530|Physics|Mechanics, heat, light, sound, electricity and modern physics
DDC|540|Chemistry|Chemistry and allied sciences, including mineralogy
DDC|550|Earth sciences and geology|Geology, meteorology and hydrology
DDC|560|Fossils and prehistoric life|Palaeontology
DDC|570|Biology|Life sciences: cells, genetics, evolution, ecology and microbiology
DDC|580|Plants|Botany
DDC|590|Animals|Zoology
DDC|600|Technology|Main class 6: applied sciences
DDC|610|Medicine and health|Medical sciences: public health (614), pharmacology (615), diseases (616)
DDC|620|Engineering|Engineering and allied operations, including mechanical and electrical engineering
DDC|630|Agriculture|Farming, field crops (633), animal husbandry (636) and related technologies
DDC|640|Home and family management|Food and drink (641), housekeeping, child rearing and family life
DDC|650|Management and public relations|Business management, accounting (657), advertising and public relations (659)
DDC|660|Chemical engineering|Industrial chemistry and chemical technology, including food technology
DDC|670|Manufacturing|Industrial manufacture: metals, wood, paper, textiles and plastics
DDC|680|Manufacture for specific uses|Specific products such as precision instruments, furniture, leather goods, printing (686) and clothing
DDC|690|Construction of buildings|Building materials, methods and trades
DDC|700|Arts and recreation|Main class 7: fine and decorative arts, music, sports and the performing arts
DDC|710|Area planning and landscape architecture|Civic and landscape art
DDC|720|Architecture|Architecture and its history
DDC|730|Sculpture, ceramics and metalwork|Plastic arts, pottery and metalwork
DDC|740|Graphic arts and decorative arts|Drawing (741), design, crafts and interior decoration (747)
DDC|750|Painting|Paintings and painters
DDC|760|Printmaking and prints|Engraving, lithography and other prints
DDC|770|Photography, computer art, film, video|Photography and other image-making
DDC|780|Music|Vocal music (782), instruments (784–788) and musical forms
DDC|790|Sports, games and entertainment|Films and the stage (791–792), indoor games (793), sports and outdoor games (796)
DDC|800|Literature|Main class 8: literature arranged by language, then by form (poetry, drama, fiction, essays, speeches, letters, humour)
DDC|810|American literature in English|Literature of the United States in English
DDC|820|English and Old English literatures|English literature
DDC|830|German and related literatures|German and other Germanic literatures
DDC|840|French and related literatures|French, Occitan and Catalan literatures
DDC|850|Italian, Romanian and related literatures|Italian, Romanian and related literatures
DDC|860|Spanish, Portuguese and Galician literatures|Spanish, Portuguese and Galician literatures
DDC|870|Latin and Italic literatures|Latin and other Italic literatures
DDC|880|Classical and modern Greek literatures|Greek literature
DDC|890|Other literatures|Includes literatures of the Indian languages: Indo-Aryan literatures in 891 and Dravidian literatures in 894
DDC|900|History and geography|Main class 9: history, geography, travel, biography and genealogy
DDC|910|Geography and travel|Geography of and travel in each region (915 for Asia)
DDC|920|Biography and genealogy|Biographies and family histories
DDC|930|History of the ancient world|Ancient history to about 499 CE
DDC|940|History of Europe|Europe
DDC|950|History of Asia|Asia, with India and its neighbours in 954
DDC|960|History of Africa|Africa
DDC|970|History of North America|North America
DDC|980|History of South America|South America
DDC|990|History of other areas|Australasia, the Pacific, Atlantic and Arctic islands, and Antarctica
UDC|Overview|Universal Decimal Classification|Built by Paul Otlet and Henri La Fontaine from the 1890s on the Dewey scheme, with signs that combine numbers; now managed by the UDC Consortium
UDC|0|Science and knowledge. Organisation. Computer science. Information science. Documentation. Librarianship. Institutions. Publications|Generalities, including computing, information science and libraries
UDC|1|Philosophy. Psychology|Metaphysics, logic, ethics and psychology
UDC|2|Religion. Theology|Religions and theology
UDC|3|Social sciences|Demography, sociology and statistics (31), politics (32), economics (33), law (34), administration (35), education (37)
UDC|4|Vacant|Left free when linguistics moved to class 8 in the 1960s, to make room for future growth
UDC|5|Mathematics. Natural sciences|Mathematics (51), astronomy (52), physics (53), chemistry (54), earth sciences (55), biology (57), botany (58), zoology (59)
UDC|6|Applied sciences. Medicine. Technology|Medicine (61), engineering (62), agriculture (63), management (65), chemical industry (66), building (69)
UDC|7|The arts. Entertainment. Sport|Planning and architecture (71–72), painting (75), music (78), recreation and sport (79)
UDC|8|Language. Linguistics. Literature|Linguistics and languages (81) and literature (82)
UDC|9|Geography. Biography. History|Geography (91), biography (929) and history (93/94)
UDC|=…|Language|Common auxiliary: =111 is English, so 51(075)=111 means mathematics textbooks in English
UDC|(0…)|Form|Common auxiliary for the form of a document: (075) is a textbook
UDC|(1/9)|Place|Common auxiliary for place: (485) is Sweden
UDC|(=…)|Ethnic grouping and nationality|Common auxiliary for peoples and nationalities
UDC|"…"|Time|Common auxiliary for dates, periods and centuries
UDC|-02 to -05|Special auxiliaries|-02 properties, -03 materials, -04 relations, processes and operations, -05 persons
UDC|+|Coordination (plus)|Joins separate numbers: 59+636 is zoology and animal breeding
UDC|/|Consecutive extension (stroke)|Covers a run of numbers: 592/599 is systematic zoology
UDC|:|Simple relation (colon)|Relates two subjects: 17:7 is the relation of ethics to art
UDC|[ ]|Subgrouping (square brackets)|Treats combined numbers as one unit: 311:[622+669](485) is statistics of mining and metallurgy in Sweden
UDC|*|Non-UDC notation (asterisk)|Introduces a number from another scheme: 523.4*433 is the minor planet Eros
UDC|A/Z|Alphabetical extension|Adds letters directly: 821.133.1MOL is French literature, works of Molière
Colon|Overview|Colon Classification|Devised by S. R. Ranganathan (first edition 1933, seventh edition 1987): a main class symbol is followed by facets, each introduced by its own punctuation mark
Colon|z|Generalia|General works that belong to no single subject; the lower-case z is not the Z of Law
Colon|1|Universe of knowledge|Works on knowledge as a whole
Colon|2|Library science|Libraries and librarianship
Colon|3|Book science|Books, printing and publishing
Colon|4|Journalism|Newspapers and journalism
Colon|A|Natural science|Natural science in general
Colon|B|Mathematics|Main class
Colon|C|Physics|Main class
Colon|D|Engineering|Main class
Colon|E|Chemistry|Main class
Colon|F|Technology|Main class
Colon|G|Biology|Main class
Colon|H|Geology|Main class
Colon|I|Botany|Main class
Colon|J|Agriculture|Main class
Colon|K|Zoology|Main class
Colon|L|Medicine|Main class
Colon|M|Useful arts|Useful arts such as printing and textiles
Colon|Δ|Spiritual experience and mysticism|Written with the Greek capital letter delta
Colon|N|Fine arts|Main class
Colon|O|Literature|Main class
Colon|P|Linguistics|Main class
Colon|Q|Religion|Main class
Colon|R|Philosophy|Main class
Colon|S|Psychology|Main class
Colon|T|Education|Main class
Colon|U|Geography|Main class
Colon|V|History|Main class
Colon|W|Political science|Main class
Colon|X|Economics|Main class
Colon|Y|Sociology|Main class
Colon|Z|Law|Main class
Colon|, (comma)|Personality (P)|The focal subject or thing: in medicine, an organ such as the lungs
Colon|; (semicolon)|Matter (M)|The material or property of the subject: tuberculosis as a property of the lungs, or X-ray as the material used
Colon|: (colon)|Energy (E)|The action, process or problem: treatment, research
Colon|. (full stop)|Space (S)|The place, such as a country
Colon|' (apostrophe)|Time (T)|The period or date
Colon|PMEST|Order of the facets|Cited in the fixed order Personality, Matter, Energy, Space, Time, as in Medicine,Lungs;Tuberculosis:Treatment;X-ray:Research.India'1950
LCC|Overview|Library of Congress Classification|Begun in 1897 for the Library of Congress: 21 main classes, each a letter, with number ranges inside; enumerative and used by many large academic libraries
LCC|A|General works|Encyclopaedias, general periodicals and collections
LCC|B|Philosophy, psychology, religion|Philosophy (B), psychology (BF), religions (BL–BX)
LCC|C|Auxiliary sciences of history|Archaeology, genealogy, biography and related fields
LCC|D|World history|General history and the history of Europe, Asia (DS), Africa and Australia
LCC|E|History of the Americas|General history of the Americas and of the United States
LCC|F|History of the Americas, local|United States local history, Canada and Latin America
LCC|G|Geography, anthropology, recreation|Geography and maps, anthropology, folklore, manners and customs, sports
LCC|H|Social sciences|Statistics, economics, commerce, sociology, family, criminology, social welfare
LCC|J|Political science|Political theory, government and international relations
LCC|K|Law|Law in general and the law of each jurisdiction, with its own schedules
LCC|L|Education|Theory and history of education, schools and universities
LCC|M|Music|Scores (M), books on music (ML) and music instruction (MT)
LCC|N|Fine arts|Visual arts, architecture (NA), sculpture (NB), drawing (NC), painting (ND), prints (NE), decorative arts (NK)
LCC|P|Language and literature|Linguistics, languages and literatures: English literature (PR), American literature (PS)
LCC|Q|Science|Mathematics (QA), astronomy (QB), physics (QC), chemistry (QD), geology (QE), biology (QH), botany (QK), zoology (QL)
LCC|R|Medicine|Medicine and its branches, pharmacy (RS) and nursing (RT)
LCC|S|Agriculture|Plant culture (SB), forestry (SD), animal culture (SF), fisheries and hunting (SH, SK)
LCC|T|Technology|Engineering (TA), mechanical (TJ) and electrical engineering (TK), chemical technology (TP), manufactures (TS), home economics (TX)
LCC|U|Military science|Armies, strategy and military life
LCC|V|Naval science|Navies, seafaring and shipbuilding
LCC|Z|Bibliography, library science, information resources|Books and writing, the book trade, library science and bibliography
LCC|I, O, W, X, Y|Not used|Unassigned as main classes, which leaves room for growth; the National Library of Medicine scheme uses W
Laws and canons|Overview|Five laws of library science|Proposed by S. R. Ranganathan in 1931 as the basic principles of library service
Laws and canons|Law 1|Books are for use|Libraries exist to be used, not merely to store books, so access, hours and location should favour readers
Laws and canons|Law 2|Every reader his or her book|Every person has a right to library service and to the books that person needs
Laws and canons|Law 3|Every book its reader|Every book has a reader somewhere; open shelves, displays and promotion help books find them
Laws and canons|Law 4|Save the time of the reader|Good classification, cataloguing, shelving and service let readers find things quickly
Laws and canons|Law 5|The library is a growing organism|A library keeps growing and changing, so space, staff, collections and classification must allow for growth
Laws and canons|Characteristics|Canon of differentiation|A characteristic used to divide a class must divide it into at least two parts
Laws and canons|Characteristics|Canon of concomitance|Two characteristics that always go together must not both be used, or they would give the same classes
Laws and canons|Characteristics|Canon of relevance|The characteristic must be relevant to the purpose of the classification
Laws and canons|Characteristics|Canon of ascertainability|The characteristic must be definite and possible to determine
Laws and canons|Characteristics|Canon of permanence|The characteristic must not change, so that a class keeps its place
Laws and canons|Array|Canon of exhaustiveness|The classes in an array must together cover the whole of the class that was divided
Laws and canons|Array|Canon of exclusiveness|The classes in an array must not overlap
Laws and canons|Array|Canon of helpful sequence|The classes in an array must be arranged in the order most helpful to the user
Laws and canons|Array|Canon of consistent sequence|The same order must be followed in every array of the scheme
Laws and canons|Chain|Canon of decreasing extension|Each class in a chain must cover fewer things than the class before it
Laws and canons|Chain|Canon of modulation|The scheme must provide every class of a chain, so that no step between a general and a specific class is missing
Laws and canons|Cataloguing|Canon of ascertainability|The facts needed for an entry must be ascertainable from the document itself, such as its title page
Laws and canons|Cataloguing|Canon of prescription|The catalogue code prescribes the form of entry and the choice of headings, so entries are uniform
Laws and canons|Cataloguing|Canon of sought heading|The heading should be the name or term a reader is most likely to look up
Laws and canons|Cataloguing|Canon of consistency|The same rules are applied to all entries, so like things are treated alike
Laws and canons|Cataloguing|Canon of permanence|Headings and rules are not changed without good reason, so that entries stay findable
Laws and canons|Cataloguing|Canon of currency|Terms in headings follow the usage current among readers
Laws and canons|Cataloguing|Canon of local variation|A library may vary the catalogue to suit its own needs, within the code
Laws and canons|Cataloguing|Canon of individualisation|Each heading must point to one individual person, body or title, not to several
Classification terms|Type|Enumerative classification|The schedules list every subject, including compound ones, ready made; DDC and LCC work mostly this way
Classification terms|Type|Analytico-synthetic classification|A subject is analysed into parts and the class number is built (synthesised) from them; Colon Classification is the model
Classification terms|Type|Faceted classification|Each subject is described by facets, or aspects, cited in a fixed order; Colon Classification and UDC use facets
Classification terms|Unit|Facet|A group of terms in a subject field that share one fundamental category, such as all the places or all the processes
Classification terms|Unit|Isolate|A single idea or term within a facet
Classification terms|Unit|Array|A set of classes of the same rank made by dividing a class by one characteristic
Classification terms|Unit|Chain|Classes in order from the most general to the most specific, each included in the one before
Classification terms|Notation|Notation|The symbols (numbers, letters, signs) that stand for classes and fix their order
Classification terms|Notation|Pure and mixed notation|Pure notation uses one kind of symbol, as DDC does with numerals; mixed notation uses more, as LCC does with letters and numbers
Classification terms|Notation|Hospitality|The ability of a notation or scheme to admit new subjects without upsetting the existing order
Classification terms|Notation|Mnemonics|The same symbol always stands for the same idea, which helps memory
Classification terms|Shelf mark|Call number|The shelf address of a book: class number plus book number (and a collection number where used)
Classification terms|Shelf mark|Book number|The part of the call number that places a book within its class
Classification terms|Shelf mark|Cutter number|An author mark built from Charles Ammi Cutter’s tables, used in LCC call numbers
Cataloguing terms|Rules|AACR2|Anglo-American Cataloguing Rules, second edition (1978): the main code for descriptive cataloguing until RDA replaced it
Cataloguing terms|Rules|RDA|Resource Description and Access (2010): the successor to AACR2, built on the FRBR ideas of works and users’ tasks
Cataloguing terms|Format|MARC 21|Machine-readable cataloguing format for exchanging records, with numeric tags such as 100 main entry (person), 245 title, 650 topical subject and 082 Dewey number
Cataloguing terms|Standard|ISBD|International Standard Bibliographic Description (IFLA): a fixed order of eight areas of description, with prescribed punctuation
Cataloguing terms|Standard|Dublin Core|A simple metadata set of fifteen elements (such as title, creator, subject and date) for describing resources, mostly digital ones
Cataloguing terms|Model|FRBR|Functional Requirements for Bibliographic Records (IFLA, 1998): the entities Work, Expression, Manifestation and Item, and the user tasks find, identify, select and obtain
Cataloguing terms|Principle|Paris Principles|Statement of Principles adopted in Paris in 1961 as the basis for choosing main entries and headings
Cataloguing terms|Entry|Main entry|The complete record under the principal heading, usually the author
Cataloguing terms|Entry|Added entry|An extra entry under another heading, such as the title, a joint author, an editor, the subject or a series
Cataloguing terms|Entry|Cross-reference|A “see” or “see also” entry that links related or variant headings
Cataloguing terms|Record|Authority file|A record of the approved form of each name or subject heading, so that all works on a person or subject are found together
Cataloguing terms|Record|Accession register|A chronological record of every item added to the library, giving each an accession number
Cataloguing terms|Record|Accession number|A unique serial number given to each item in the order it is received
Cataloguing terms|Record|Shelf list|A record of the books in the order they stand on the shelves, arranged by call number
Cataloguing terms|Catalogue|Classified catalogue|Entries arranged by class number, with an alphabetical index; Ranganathan’s Classified Catalogue Code appeared in 1934
Cataloguing terms|Catalogue|Dictionary catalogue|Author, title and subject entries filed together in one alphabetical order; Cutter’s dictionary catalogue rules first appeared in 1876
Cataloguing terms|Catalogue|Union catalogue|A combined catalogue of several libraries that shows which of them holds each item
Cataloguing terms|Catalogue|OPAC|Online public access catalogue: a computer catalogue that readers search themselves
Cataloguing terms|Catalogue|Card catalogue|Entries on standard 7.5 × 12.5 cm cards filed in drawers
Cataloguing terms|Catalogue|Sheaf catalogue|Entries on loose slips held in a binder, so new entries can be inserted
Cataloguing terms|Catalogue|Book-form catalogue|Entries printed in a book: easy to carry and copy but out of date soon after printing
Cataloguing terms|Identifier|ISBN|International Standard Book Number: a unique 13-digit number for an edition of a book (10 digits before 2007)
Cataloguing terms|Identifier|ISSN|International Standard Serial Number: a unique eight-digit number for a serial
Cataloguing terms|Method|CIP|Cataloguing in Publication: catalogue data prepared before publication and printed in the book
Cataloguing terms|Vocabulary|Subject headings lists|Controlled words for subject entries, such as Library of Congress Subject Headings and the Sears List of Subject Headings (Minnie Earl Sears, 1923)
Cataloguing terms|Vocabulary|Thesaurus|A controlled vocabulary of preferred terms linked by broader (BT), narrower (NT) and related (RT) relations
Cataloguing terms|Method|Chain procedure|Ranganathan’s way of drawing subject headings from the class number, step by step down its chain
Cataloguing terms|Method|PRECIS|Preserved Context Index System, devised by Derek Austin for the British National Bibliography in the 1970s
Cataloguing terms|Method|POPSI|Postulate-based Permuted Subject Indexing, devised by G. Bhattacharyya in India in the 1970s
Cataloguing terms|Method|KWIC index|Keyword in Context: each keyword of a title is shown in its title, an indexing method devised by H. P. Luhn in the late 1950s
`;

// Subject metadata. Tool definitions live in ./tools/<id>.js (one module per subject).
// A subject belongs to an area, and its tools are grouped into the topics listed here, in this order.
// Every tool's `group` must be one of its subject's topics (tests/unit/categories.test.js enforces it).
// Topics name what a tool is about, never who it is for: no classes, exams or college majors.

/** Subject areas in display order; they group the subjects in the menu and on the home page. */
export const AREAS = [
  'Measurement & time', 'Mathematics & statistics', 'Natural sciences', 'Computing & engineering',
  'Business & economics', 'Health, sports & agriculture', 'Language, humanities & learning', 'Everyday life',
];

export const CATEGORIES = [
  {
    id: 'units', area: 'Measurement & time', name: 'Unit converters', icon: '📏',
    desc: 'Convert length, mass, time, heat, pressure, electricity, light, data, cooking and traditional units.',
    topics: [
      'Length, area and volume', 'Mass, density and concentration', 'Time, speed and motion', 'Force and mechanics',
      'Pressure and fluids', 'Temperature and heat', 'Energy, power and fuel', 'Electricity', 'Magnetism',
      'Light and radiation', 'Sound', 'Data and digital media', 'Cooking', 'Textiles', 'Traditional Indian units',
    ],
  },
  {
    id: 'sizes', area: 'Measurement & time', name: 'Size & standard charts', icon: '👟',
    desc: 'Standard sizes and gauges for paper, screens, clothing, sports gear, hardware and batteries.',
    topics: [
      'Paper, print and screens', 'Clothing and accessories', 'Sports equipment', 'Hardware and metalwork',
      'Electrical and automotive parts', 'Home and furniture', 'Sewing and crafts',
    ],
  },
  {
    id: 'datetime', area: 'Measurement & time', name: 'Date & time', icon: '📅',
    desc: 'Date arithmetic, time and time zones, timestamps, calendars, sky events and timers.',
    topics: [
      'Date arithmetic', 'Time and time zones', 'Work hours and timesheets', 'Timestamps', 'Calendars',
      'Sun, moon and sky', 'Timers and stopwatches',
    ],
  },
  {
    id: 'math', area: 'Mathematics & statistics', name: 'Mathematics', icon: '➗',
    desc: 'Arithmetic, number theory, algebra, sequences, combinatorics, matrices, complex numbers and calculus.',
    topics: [
      'Arithmetic', 'Number theory', 'Fractions and percentages', 'Ratio, proportion and averages',
      'Time, work, distance and clocks', 'Exponents, roots and logarithms', 'Equations and inequalities',
      'Polynomials', 'Sets and combinatorics', 'Functions and graphs', 'Sequences and series', 'Trigonometry',
      'Complex numbers', 'Linear algebra', 'Abstract algebra', 'Calculus',
    ],
  },
  {
    id: 'geometry', area: 'Mathematics & statistics', name: 'Geometry & trigonometry', icon: '📐',
    desc: 'Plane and solid figures, triangles, circles, trigonometry, coordinate geometry, conics and 3D geometry.',
    topics: [
      'Lines, angles and polygons', 'Triangles', 'Circles', 'Trigonometry', 'Solid figures', 'Coordinate geometry',
      'Conic sections', 'Vector algebra', 'Three-dimensional geometry',
    ],
  },
  {
    id: 'engmath', area: 'Mathematics & statistics', name: 'Applied mathematics', icon: '∫',
    desc: 'Numerical methods, differential equations, transforms, vector calculus, operations research, discrete maths.',
    topics: [
      'Multivariable calculus', 'Differential equations', 'Transforms and signals', 'Root finding', 'Linear systems',
      'Matrices and eigenvalues', 'Interpolation and curve fitting', 'Numerical calculus', 'Operations research',
      'Discrete mathematics',
    ],
  },
  {
    id: 'stats', area: 'Mathematics & statistics', name: 'Statistics & probability', icon: '📊',
    desc: 'Descriptive statistics, probability, distributions, estimation, hypothesis tests and regression.',
    topics: [
      'Descriptive statistics', 'Frequency distributions', 'Probability and counting', 'Distributions',
      'Sampling and estimation', 'Hypothesis tests', 'Effect size and power', 'Correlation and regression',
      'Time series', 'Survival and reliability', 'Multivariate statistics', 'Quality control', 'Research methods',
      'Random generators',
    ],
  },
  {
    id: 'numbers', area: 'Mathematics & statistics', name: 'Numbers & notation', icon: '🔢',
    desc: 'Number bases, Roman and Egyptian numerals, numbers in words, large-number names, number formats and rounding.',
    topics: [
      'Numeral systems and bases', 'Number-to-words conversion', 'Large numbers and scale',
      'Fractions and number formats', 'Rounding and precision',
    ],
  },
  {
    id: 'physics', area: 'Natural sciences', name: 'Physics', icon: '⚛️',
    desc: 'Mechanics, solids and fluids, heat, waves, optics, electricity, magnetism and modern physics.',
    topics: [
      'Units, measurement and errors', 'Kinematics', 'Dynamics', 'Work, energy and power',
      'Circular and rotational motion', 'Gravitation', 'Elasticity', 'Fluid mechanics', 'Heat and thermodynamics',
      'Oscillations and waves', 'Ray optics and instruments', 'Wave optics', 'Electrostatics', 'Current electricity',
      'Magnetism and induction', 'Modern physics',
    ],
  },
  {
    id: 'chemistry', area: 'Natural sciences', name: 'Chemistry', icon: '🧪',
    desc: 'Stoichiometry, solutions, gases, thermodynamics, kinetics, equilibrium, electrochemistry, organic and analysis.',
    topics: [
      'Mole concept and stoichiometry', 'Atomic structure', 'Bonding and molecular structure', 'States of matter',
      'Concentration and dilution', 'Properties of solutions', 'Chemical thermodynamics', 'Chemical kinetics',
      'Chemical equilibrium', 'Acids and bases', 'Redox and electrochemistry', 'Inorganic chemistry',
      'Organic chemistry', 'Analytical chemistry', 'Chemical process engineering',
    ],
  },
  {
    id: 'biology', area: 'Natural sciences', name: 'Biology', icon: '🧬',
    desc: 'Genetics, biochemistry, molecular biology, ecology and laboratory counting methods.',
    topics: [
      'Biochemistry', 'Genetics', 'Molecular biology', 'Human physiology', 'Classification and diversity', 'Ecology',
      'Laboratory methods',
    ],
  },
  {
    id: 'science', area: 'Natural sciences', name: 'Earth, space & environment', icon: '🌍',
    desc: 'Maps and coordinates, weather, earthquakes, rocks and minerals, astronomy, air and water quality, and population.',
    topics: [
      'Maps and coordinates', 'Geography', 'Weather and atmosphere', 'Seismology and ocean waves',
      'Rocks, minerals and geologic time', 'Solar system and orbits', 'Observational astronomy', 'Stars and cosmology', 'Environment and pollution',
      'Population and demography',
    ],
  },
  {
    id: 'cs', area: 'Computing & engineering', name: 'Computer science', icon: '💻',
    desc: 'Data formats, algorithms, architecture, networks, databases, theory, machine learning and security.',
    topics: [
      'Data representation', 'Algorithms and data structures', 'Computer architecture', 'Operating systems',
      'Computer networks', 'Databases', 'Theory of computation', 'Compiler design', 'AI and machine learning',
      'Software engineering', 'Error detection and correction', 'Entropy and data compression', 'Cryptography',
    ],
  },
  {
    id: 'electrical', area: 'Computing & engineering', name: 'Electrical & electronics', icon: '⚡',
    desc: 'Circuits, power, machines, wiring, batteries, electronics, digital logic, communication and control.',
    topics: [
      'DC circuit analysis', 'Capacitors and inductors', 'AC circuit analysis', 'Power systems',
      'Electrical machines', 'Power electronics', 'Wiring and installation', 'Energy use and tariffs',
      'Batteries and solar PV', 'Components and PCB design', 'Analog electronics', 'Digital logic',
      'Microcontrollers and embedded', 'Communication systems', 'Antennas and transmission lines', 'Control systems',
      'Instrumentation',
    ],
  },
  {
    id: 'engineering', area: 'Computing & engineering', name: 'Mechanical & civil', icon: '🏗️',
    desc: 'Strength of materials, structures, fluids, heat, machines, manufacturing, construction, surveying and geotechnics.',
    topics: [
      'Strength of materials', 'Structural analysis', 'Reinforced concrete design', 'Fluid mechanics',
      'Open-channel flow', 'Hydrology', 'Gas dynamics and aerospace', 'Thermodynamics and heat transfer',
      'Refrigeration and air conditioning', 'Machine design', 'Theory of machines', 'Materials science',
      'Manufacturing', 'Workshop practice', 'Surveying', 'Building materials', 'Building construction',
      'Building services', 'Architecture and planning', 'Quantity estimating', 'Earthwork and road materials',
      'Geotechnical engineering', 'Transportation engineering', 'Environmental engineering',
    ],
  },
  {
    id: 'finance', area: 'Business & economics', name: 'Finance', icon: '💰',
    desc: 'Interest and loans, savings and investments, trading, planning, pay, tax and business finance.',
    note: 'You enter every rate, so results never depend on changing data. Not financial advice.',
    topics: [
      'Time value of money', 'Investment returns', 'Loans and debt', 'Savings and deposits', 'Mutual funds and SIP',
      'Stock and bond valuation', 'Trading and technical analysis', 'Financial planning', 'Salary and pay',
      'Shopping and discounts', 'Tax computation', 'Profit, margins and break-even', 'Depreciation',
      'Liquidity and solvency',
    ],
  },
  {
    id: 'accounting', area: 'Business & economics', name: 'Accounting', icon: '🧾',
    desc: 'Bookkeeping, partnership and company accounts, costing, statement analysis and corporate finance.',
    note: 'You enter every figure, so results never depend on changing data. Not financial advice.',
    topics: [
      'Financial accounting', 'Partnership accounts', 'Company accounts', 'Not-for-profit accounts',
      'Financial statement analysis', 'Cost accounting', 'Management accounting', 'Working capital',
      'Capital budgeting', 'Cost of capital and leverage', 'Investment analysis', 'Derivatives',
    ],
  },
  {
    id: 'economics', area: 'Business & economics', name: 'Economics', icon: '📈',
    desc: 'Demand and supply, costs, market structures, national income, money, inflation, trade and growth.',
    note: 'You enter every figure, so results never depend on changing data.',
    topics: [
      'Demand and supply', 'Consumer theory', 'Production, cost and revenue', 'Market structures', 'National income',
      'Inflation and unemployment', 'Money and banking', 'Multipliers and fiscal policy', 'International economics',
      'Growth and development',
    ],
  },
  {
    id: 'business', area: 'Business & economics', name: 'Business management', icon: '💼',
    desc: 'Invoicing, marketing analytics, operations and supply chain, project planning and startup finance.',
    topics: [
      'Invoicing and billing', 'E-commerce and retail', 'Marketing analytics', 'Operations and supply chain',
      'Project and team planning', 'Food and hospitality', 'Startup finance',
    ],
  },
  {
    id: 'health', area: 'Health, sports & agriculture', name: 'Health & fitness', icon: '❤️',
    desc: 'Body composition, nutrition, exercise and training, sleep, alcohol and tobacco, and reproductive and child health.',
    note: 'For information only. This is not medical advice; consult a qualified professional.',
    topics: [
      'Body composition', 'Nutrition', 'Exercise and training', 'Sleep and wellbeing', 'Alcohol and tobacco',
      'Reproductive and child health',
    ],
  },
  {
    id: 'clinical', area: 'Health, sports & agriculture', name: 'Clinical & pharmacy', icon: '🩺',
    desc: 'Drug doses and infusions, fluids, lab values, clinical scores, epidemiology, dental, imaging and vision.',
    note: 'For study and quick checks only. Not medical advice; verify against your protocol and a qualified clinician.',
    topics: [
      'Dosing and infusion', 'Fluids and electrolytes', 'Pharmacy and pharmacokinetics', 'Lab values and reports',
      'Blood gases and respiration', 'Cardiovascular and vital signs', 'Clinical scores',
      'Paediatrics and obstetrics', 'Public health and epidemiology', 'Dental and oral health',
      'Rehabilitation and physiotherapy', 'Imaging and vision',
    ],
  },
  {
    id: 'sports', area: 'Health, sports & agriculture', name: 'Sports & games', icon: '🏏',
    desc: 'Cricket run rates and statistics, tournament tables and rankings, running paces, trekking and ground sizes.',
    topics: [
      'Cricket', 'Tournaments and rankings', 'Grounds and equipment', 'Running and trekking',
      'Fitness testing and training load',
    ],
  },
  {
    id: 'agriculture', area: 'Health, sports & agriculture', name: 'Agriculture', icon: '🌾',
    desc: 'Soil fertility, irrigation, crop production, livestock, dairy and fish farming.',
    topics: [
      'Soil fertility and fertilizers', 'Irrigation and water management', 'Crop production and protection',
      'Crop growth and agronomy', 'Animal husbandry and fisheries', 'Post-harvest handling', 'Farm economics',
    ],
  },
  {
    id: 'languages', area: 'Language, humanities & learning', name: 'Languages & scripts', icon: '🔤',
    desc: 'English grammar and vocabulary, Hindi and Sanskrit, Indian scripts, Morse code, Braille and the NATO alphabet.',
    topics: [
      'English grammar', 'English vocabulary', 'Hindi and Sanskrit', 'Scripts and codes',
    ],
  },
  {
    id: 'humanities', area: 'Language, humanities & learning', name: 'Humanities & social sciences', icon: '🏛️',
    desc: 'History, political science, law, logic, psychology, sociology, media and library studies.',
    note: 'Study summaries only. Nothing here is legal advice.',
    topics: [
      'History', 'Political science', 'Law', 'Logic and philosophy', 'Psychology and sociology',
      'Media and communication', 'Library and research',
    ],
  },
  {
    id: 'education', area: 'Language, humanities & learning', name: 'Education & exams', icon: '🎓',
    desc: 'Grades and GPA, exam scoring, attendance, study planning, skill practice and formula references.',
    topics: [
      'Grades and marks', 'Exam scoring', 'Testing and assessment', 'Teaching and learning', 'Aptitude and reasoning',
      'Attendance', 'Study planning', 'Skill practice', 'Formula references',
    ],
  },
  {
    id: 'home', area: 'Everyday life', name: 'Home, DIY & garden', icon: '🏠',
    desc: 'Property and rent, interiors, appliances, utilities, gardens, pools and pets.',
    topics: [
      'Property and renting', 'Interiors and furnishing', 'Appliances and utilities', 'Garden and lawn',
      'Pool and pet care', 'Sewing and crafts', 'DIY and workshop',
    ],
  },
  {
    id: 'vehicles', area: 'Everyday life', name: 'Vehicles & travel', icon: '🚗',
    desc: 'Engines, tyres, braking, fuel economy, running costs, EVs and trip planning.',
    topics: [
      'Engines and drivetrain', 'Vehicle dynamics', 'Fuel economy and running costs', 'Electric vehicles',
      'Trip planning',
    ],
  },
  {
    id: 'everyday', area: 'Everyday life', name: 'Everyday utilities', icon: '🧰',
    desc: 'Cash counting and bill splitting, passwords, QR codes, party quantities, counters and gaming settings.',
    topics: [
      'Cash and shared expenses', 'Passwords and QR codes', 'Food and party planning', 'Counters and random picks',
      'PC gaming',
    ],
  },
  {
    id: 'text', area: 'Everyday life', name: 'Text tools', icon: '📝',
    desc: 'Count, clean, sort, find and replace, change case, and word play such as anagrams and fancy text.',
    topics: [
      'Text processing', 'Word play',
    ],
  },
  {
    id: 'creative', area: 'Everyday life', name: 'Music, photo & colour', icon: '🎵',
    desc: 'Music theory and tempo, photographic exposure and optics, colour conversion and design.',
    topics: [
      'Music theory and tempo', 'Exposure', 'Photographic optics', 'Colour, design and print',
    ],
  },
  {
    id: 'validators', area: 'Everyday life', name: 'Format validators', icon: '✅',
    desc: 'Format and checksum validation for government, banking and product identification numbers.',
    note: 'Checks format and checksum only; it cannot confirm that an ID was actually issued.',
    topics: [
      'Government and tax IDs', 'Banking and payment codes', 'Product and device codes',
    ],
  },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

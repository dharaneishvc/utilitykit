// Endocrine glands and hormones with target, action and disorders. Pure data, no DOM.
// NCERT Biology (Class 11 ch. 22 Chemical Coordination and Integration; Class 10 Control and Coordination), Guyton and Hall, Medical Physiology.
// "—" means no standard named disorder at textbook level.

const PEP = 'Peptide';
const GLYCO = 'Peptide (glycoprotein)';
const STE = 'Steroid';
const AMI = 'Amine';
const THYROID_LOW = 'Cretinism (children), myxoedema (adults), goitre from iodine deficiency';
const THYROID_HIGH = 'Hyperthyroidism: Graves\' disease (exophthalmic goitre), weight loss, rapid heartbeat, tremor';
const PHAEO = 'Phaeochromocytoma (tumour): high blood pressure, palpitations, sweating, headache';

// Gland | hormone | chemical class | target | main action | hyposecretion disorder | hypersecretion disorder
export const HORMONES = [
  ['Hypothalamus', 'Thyrotropin-releasing hormone (TRH)', PEP, 'Anterior pituitary', 'Stimulates release of TSH (and prolactin)', 'Central hypothyroidism (rare)', '—'],
  ['Hypothalamus', 'Gonadotropin-releasing hormone (GnRH)', PEP, 'Anterior pituitary', 'Stimulates release of FSH and LH', 'Delayed or absent puberty (Kallmann syndrome)', 'Early (central) precocious puberty'],
  ['Hypothalamus', 'Corticotropin-releasing hormone (CRH)', PEP, 'Anterior pituitary', 'Stimulates release of ACTH', 'Tertiary adrenal insufficiency (rare)', '—'],
  ['Hypothalamus', 'Growth hormone-releasing hormone (GHRH)', PEP, 'Anterior pituitary', 'Stimulates release of growth hormone', 'Short stature from growth hormone deficiency', 'Acromegaly or gigantism (rare GHRH-secreting tumours)'],
  ['Hypothalamus', 'Somatostatin (GHIH)', PEP, 'Anterior pituitary, pancreas, gut', 'Inhibits release of growth hormone and TSH; also insulin and glucagon', '—', 'Somatostatinoma (rare tumour): diabetes, gallstones, diarrhoea'],
  ['Hypothalamus', 'Dopamine (prolactin-inhibiting hormone)', AMI, 'Anterior pituitary', 'Inhibits release of prolactin', 'Raised prolactin (see prolactin)', '—'],
  ['Anterior pituitary', 'Growth hormone (GH, somatotropin)', PEP, 'Bones, muscles, liver, most tissues', 'Promotes growth and protein synthesis, breaks down fat, raises blood glucose', 'Pituitary dwarfism (children), growth hormone deficiency (adults)', 'Gigantism (children), acromegaly (adults)'],
  ['Anterior pituitary', 'Thyroid-stimulating hormone (TSH, thyrotropin)', GLYCO, 'Thyroid gland', 'Stimulates making and release of T3 and T4', 'Secondary hypothyroidism', 'Secondary hyperthyroidism (rare TSH-secreting tumour)'],
  ['Anterior pituitary', 'Adrenocorticotropic hormone (ACTH)', PEP, 'Adrenal cortex', 'Stimulates release of cortisol', 'Secondary adrenal insufficiency', 'Cushing\'s disease (pituitary tumour)'],
  ['Anterior pituitary', 'Follicle-stimulating hormone (FSH)', GLYCO, 'Ovary, testis', 'Growth of ovarian follicles and oestrogen release (females); sperm production (males)', 'Infertility, delayed puberty', '—'],
  ['Anterior pituitary', 'Luteinising hormone (LH)', GLYCO, 'Ovary, testis', 'Triggers ovulation and corpus luteum formation; testosterone release by Leydig cells', 'Infertility, failure of ovulation, low testosterone', 'Precocious puberty; raised LH to FSH ratio in PCOS'],
  ['Anterior pituitary', 'Prolactin (PRL)', PEP, 'Mammary glands', 'Milk production after childbirth', 'Poor milk production (lactation failure)', 'Hyperprolactinaemia: milk flow without pregnancy (galactorrhoea), irregular periods, infertility'],
  ['Pituitary (pars intermedia)', 'Melanocyte-stimulating hormone (MSH)', PEP, 'Skin melanocytes', 'Increases skin pigmentation (melanin)', '—', 'Darkening of the skin (as in Addison\'s disease)'],
  ['Posterior pituitary', 'Antidiuretic hormone (ADH, vasopressin)', PEP, 'Kidney (collecting duct), blood vessels', 'Reabsorbs water so urine is concentrated; raises blood pressure', 'Diabetes insipidus: large volumes of dilute urine, constant thirst', 'SIADH: water retention and low blood sodium'],
  ['Posterior pituitary', 'Oxytocin', PEP, 'Uterus, mammary glands', 'Contracts the uterus in childbirth; milk ejection during suckling', 'Slow labour, poor milk let-down', '—'],
  ['Thyroid', 'Thyroxine (T4)', `${AMI} (iodinated tyrosine)`, 'Almost all body cells', 'Raises basal metabolic rate and heat production; needed for growth and brain development', THYROID_LOW, THYROID_HIGH],
  ['Thyroid', 'Triiodothyronine (T3)', `${AMI} (iodinated tyrosine)`, 'Almost all body cells', 'The more active thyroid hormone; same actions as T4', THYROID_LOW, THYROID_HIGH],
  ['Thyroid', 'Calcitonin (TCT)', PEP, 'Bone', 'Lowers blood calcium by slowing bone breakdown', '—', 'Raised in medullary thyroid cancer (tumour marker)'],
  ['Parathyroid', 'Parathyroid hormone (PTH, parathormone)', PEP, 'Bone, kidney, intestine', 'Raises blood calcium: releases calcium from bone, reabsorbs it in the kidney, activates vitamin D', 'Hypoparathyroidism: low blood calcium, tetany (muscle spasms)', 'Hyperparathyroidism: bone loss (osteoporosis), kidney stones, high blood calcium'],
  ['Pancreas (beta cells)', 'Insulin', PEP, 'Liver, muscle, fat cells', 'Lowers blood glucose: glucose uptake and glycogen formation', 'Diabetes mellitus: high blood glucose, glucose in urine, thirst', 'Hypoglycaemia: sweating, confusion, coma (insulinoma or overdose)'],
  ['Pancreas (alpha cells)', 'Glucagon', PEP, 'Liver', 'Raises blood glucose: glycogen breakdown and gluconeogenesis', 'Hypoglycaemia (rare)', 'Hyperglycaemia (glucagonoma, rare)'],
  ['Adrenal cortex', 'Cortisol (glucocorticoid)', STE, 'Liver, muscle, fat, immune cells', 'Raises blood glucose, stress response, reduces inflammation and immunity', 'Addison\'s disease: weakness, low blood pressure, weight loss, dark skin', 'Cushing\'s syndrome: moon face, central obesity, high blood pressure and glucose'],
  ['Adrenal cortex', 'Aldosterone (mineralocorticoid)', STE, 'Kidney (distal tubule)', 'Retains sodium and water and excretes potassium; maintains blood pressure', 'Addison\'s disease: low sodium, high potassium, low blood pressure', 'Conn\'s syndrome: high blood pressure, low potassium, muscle weakness'],
  ['Adrenal cortex', 'Adrenal androgens (e.g. DHEA)', STE, 'Hair follicles, skin', 'Pubic and underarm hair growth at puberty; weak male-hormone effect', 'Sparse pubic and underarm hair in women', 'Adrenogenital syndrome: male features in girls, early puberty in boys'],
  ['Adrenal medulla', 'Adrenaline (epinephrine)', `${AMI} (catecholamine)`, 'Heart, blood vessels, liver, airways', '"Fight or flight": faster heartbeat, higher blood pressure and glucose, wider airways', '—', PHAEO],
  ['Adrenal medulla', 'Noradrenaline (norepinephrine)', `${AMI} (catecholamine)`, 'Blood vessels, heart', 'Narrows blood vessels and raises blood pressure; alertness', '—', PHAEO],
  ['Testis (Leydig cells)', 'Testosterone', `${STE} (androgen)`, 'Reproductive organs, muscle, bone, hair follicles', 'Male sex characters, sperm production, muscle and bone growth, sex drive', 'Hypogonadism: delayed puberty, low sperm count; eunuchism if lost before puberty', 'Precocious puberty in boys; acne, aggression; masculinisation (hirsutism) in women'],
  ['Testis and ovary', 'Inhibin', GLYCO, 'Anterior pituitary', 'Inhibits release of FSH (negative feedback)', '—', '—'],
  ['Ovary (follicles)', 'Oestrogen (estradiol)', STE, 'Uterus, breast, bone', 'Female sex characters, growth of the uterine lining and breast, bone strength', 'Delayed puberty, absent periods; osteoporosis and hot flushes after menopause', 'Early puberty, heavy periods; breast enlargement (gynaecomastia) in men'],
  ['Ovary (corpus luteum), placenta', 'Progesterone', STE, 'Uterus, breast', 'Prepares and maintains the uterine lining for pregnancy; milk-gland growth', 'Irregular cycles, miscarriage', '—'],
  ['Pineal gland', 'Melatonin', `${AMI} (from serotonin)`, 'Hypothalamus, whole body', 'Controls the sleep–wake (body clock) rhythm', 'Insomnia, sleep disturbance, jet lag', '—'],
  ['Thymus', 'Thymosin', PEP, 'T-lymphocytes', 'Matures T-lymphocytes for cell-mediated immunity', 'Weak immunity: as the thymus shrinks in old age, and in thymic hypoplasia (DiGeorge syndrome)', '—'],
  ['Stomach', 'Gastrin', PEP, 'Stomach (parietal cells)', 'Stimulates secretion of hydrochloric acid and pepsinogen', 'Low stomach acid (achlorhydria)', 'Zollinger–Ellison syndrome: excess acid, peptic ulcers'],
  ['Stomach', 'Ghrelin', PEP, 'Hypothalamus', 'Stimulates hunger ("hunger hormone") and growth hormone release', '—', 'Prader–Willi syndrome: constant hunger and obesity'],
  ['Duodenum', 'Secretin', PEP, 'Pancreas, liver', 'Stimulates bicarbonate-rich pancreatic juice and bile to neutralise stomach acid', '—', '—'],
  ['Duodenum', 'Cholecystokinin (CCK)', PEP, 'Gallbladder, pancreas', 'Contracts the gallbladder and stimulates pancreatic enzymes for fat and protein digestion', '—', '—'],
  ['Duodenum', 'Gastric inhibitory peptide (GIP; glucose-dependent insulinotropic peptide)', PEP, 'Stomach, pancreas', 'Slows gastric emptying and acid secretion; boosts insulin release after meals', '—', '—'],
  ['Liver', 'Insulin-like growth factor 1 (IGF-1)', PEP, 'Bones, muscles', 'Mediates the growth-promoting effects of growth hormone', 'Laron syndrome (insensitivity to growth hormone): short stature', 'Raised in acromegaly'],
  ['Kidney', 'Erythropoietin (EPO)', GLYCO, 'Red bone marrow', 'Stimulates red blood cell production', 'Anaemia of chronic kidney disease', 'Polycythaemia (too many red cells)'],
  ['Kidney', 'Renin', `${PEP} (enzyme)`, 'Angiotensinogen in blood', 'Starts the renin–angiotensin system: angiotensin II raises blood pressure and triggers aldosterone release', 'Low blood pressure (rare)', 'Narrowed kidney artery or renin-secreting tumour: high blood pressure'],
  ['Kidney', 'Calcitriol (active vitamin D)', `${STE} (secosteroid)`, 'Intestine, bone, kidney', 'Raises absorption of calcium and phosphate from the gut', 'Rickets, osteomalacia, kidney bone disease', 'High blood calcium, kidney stones'],
  ['Heart (atria)', 'Atrial natriuretic peptide (ANP)', PEP, 'Kidney, blood vessels', 'Widens blood vessels and increases salt and water loss in urine, lowering blood pressure', '—', '—'],
  ['Placenta', 'Human chorionic gonadotropin (hCG)', GLYCO, 'Corpus luteum', 'Maintains the corpus luteum and progesterone in early pregnancy; basis of pregnancy tests', '—', '—'],
  ['Fat tissue', 'Leptin', PEP, 'Hypothalamus', 'Signals fullness: reduces appetite and body fat', 'Severe early-onset obesity (rare leptin deficiency)', 'Leptin resistance in common obesity (high leptin, weak response)'],
];

// Valid argument forms, logical equivalences and fallacies for the study table.
// Each line: Type | Name | Pattern or definition | Example. P, Q, R, S are statements; A, B, M, S, P in syllogisms are classes.

export const LOGIC_TYPES = ['Valid form', 'Equivalence', 'Formal fallacy', 'Informal fallacy'];

export const LOGIC_ROWS = `
Valid form|Modus ponens (affirming the antecedent)|P → Q; P; ∴ Q|If the power is on, the fan runs. The power is on. So the fan runs.
Valid form|Modus tollens (denying the consequent)|P → Q; ¬Q; ∴ ¬P|If the power is on, the fan runs. The fan is not running. So the power is not on.
Valid form|Hypothetical syllogism|P → Q; Q → R; ∴ P → R|If I revise, I will pass; if I pass, I will get a seat; so if I revise, I will get a seat.
Valid form|Disjunctive syllogism|P ∨ Q; ¬P; ∴ Q|The key is in the bag or on the desk. It is not in the bag. So it is on the desk.
Valid form|Constructive dilemma|P → Q; R → S; P ∨ R; ∴ Q ∨ S|If I take the bus I arrive late; if I walk I arrive tired; I take the bus or walk; so I arrive late or tired.
Valid form|Destructive dilemma|P → Q; R → S; ¬Q ∨ ¬S; ∴ ¬P ∨ ¬R|If the shop is open I can buy rice; if the market is open I can buy dal; I cannot buy rice or I cannot buy dal; so the shop or the market is closed.
Valid form|Simplification|P ∧ Q; ∴ P|The exam is long and difficult. So the exam is long.
Valid form|Conjunction|P; Q; ∴ P ∧ Q|The bus is late. The road is blocked. So the bus is late and the road is blocked.
Valid form|Addition (disjunction introduction)|P; ∴ P ∨ Q|It is raining. So it is raining or the match is cancelled.
Valid form|Resolution|P ∨ Q; ¬P ∨ R; ∴ Q ∨ R|It is a holiday or the office is open; it is not a holiday or the bank is shut; so the office is open or the bank is shut.
Valid form|Proof by cases (disjunction elimination)|P ∨ Q; P → R; Q → R; ∴ R|I will go by train or by bus; by either I reach before noon; so I reach before noon.
Valid form|Reductio ad absurdum (proof by contradiction)|Assume P; derive a contradiction; ∴ ¬P|Assume there is a largest even number; doubling it gives a larger one, a contradiction; so there is no largest even number.
Valid form|Universal instantiation|All S are P; a is an S; ∴ a is P|All metals conduct electricity; copper is a metal; so copper conducts electricity.
Valid form|Law of excluded middle|P ∨ ¬P is true for every statement P|The lamp is on or it is not on.
Valid form|Law of non-contradiction|¬(P ∧ ¬P) is true for every statement P|The lamp cannot be on and not on at the same time.
Valid form|Law of identity|P → P is true for every statement P|If the gate is closed, then the gate is closed.
Valid form|Barbara (AAA-1 syllogism)|All M are P; all S are M; ∴ all S are P|All mammals are warm-blooded; all dogs are mammals; so all dogs are warm-blooded.
Valid form|Celarent (EAE-1 syllogism)|No M are P; all S are M; ∴ no S are P|No reptiles are warm-blooded; all snakes are reptiles; so no snakes are warm-blooded.
Valid form|Darii (AII-1 syllogism)|All M are P; some S are M; ∴ some S are P|All metals expand on heating; some rods are metals; so some rods expand on heating.
Valid form|Ferio (EIO-1 syllogism)|No M are P; some S are M; ∴ some S are not P|No planets are stars; some bright lights are planets; so some bright lights are not stars.
Equivalence|De Morgan’s law for “and”|¬(P ∧ Q) ≡ ¬P ∨ ¬Q|“It is not true that I am tired and hungry” means “I am not tired or I am not hungry”.
Equivalence|De Morgan’s law for “or”|¬(P ∨ Q) ≡ ¬P ∧ ¬Q|“I will not take tea or coffee” means “I will not take tea and I will not take coffee”.
Equivalence|Double negation|¬¬P ≡ P|“It is not true that the gate is not closed” means the gate is closed.
Equivalence|Contraposition|P → Q ≡ ¬Q → ¬P|“If it is a square, it is a rectangle” says the same as “If it is not a rectangle, it is not a square”.
Equivalence|Material implication|P → Q ≡ ¬P ∨ Q|“If you leave, I stay” says the same as “You do not leave, or I stay”.
Equivalence|Exportation|(P ∧ Q) → R ≡ P → (Q → R)|“If it is cold and wet, wear a coat” says the same as “If it is cold, then if it is wet, wear a coat”.
Equivalence|Negation of a conditional|¬(P → Q) ≡ P ∧ ¬Q|“It is false that if you study you pass” means “You study and you do not pass”.
Equivalence|Distribution of “and” over “or”|P ∧ (Q ∨ R) ≡ (P ∧ Q) ∨ (P ∧ R)|“Sunny and (warm or windy)” is the same as “(sunny and warm) or (sunny and windy)”.
Equivalence|Distribution of “or” over “and”|P ∨ (Q ∧ R) ≡ (P ∨ Q) ∧ (P ∨ R)|“Rice or (dal and curd)” is the same as “(rice or dal) and (rice or curd)”.
Equivalence|Commutation|P ∧ Q ≡ Q ∧ P; P ∨ Q ≡ Q ∨ P|“Tea and biscuits” is the same as “biscuits and tea”.
Equivalence|Association|(P ∧ Q) ∧ R ≡ P ∧ (Q ∧ R); the same for ∨|Grouping three conditions with “and” in either way gives the same result.
Equivalence|Idempotence|P ∧ P ≡ P; P ∨ P ≡ P|“It is late and it is late” says no more than “It is late”.
Equivalence|Absorption|P ∧ (P ∨ Q) ≡ P; P ∨ (P ∧ Q) ≡ P|“It is Monday, and it is Monday or raining” just says it is Monday.
Equivalence|Biconditional as two conditionals|P ↔ Q ≡ (P → Q) ∧ (Q → P)|“A number is even if and only if it is divisible by 2” means both directions hold.
Equivalence|Biconditional as same truth value|P ↔ Q ≡ (P ∧ Q) ∨ (¬P ∧ ¬Q)|“The match is on if and only if it is dry” holds when both are true or both are false.
Formal fallacy|Affirming the consequent|P → Q; Q; ∴ P|If it rains, the road is wet. The road is wet. So it rained. (A tanker may have washed it.)
Formal fallacy|Denying the antecedent|P → Q; ¬P; ∴ ¬Q|If it rains, the road is wet. It did not rain. So the road is dry. (A tanker may have washed it.)
Formal fallacy|Affirming a disjunct|P ∨ Q; P; ∴ ¬Q (wrong when “or” is inclusive)|You may pay by cash or card. I paid by cash, so I did not pay by card.
Formal fallacy|Illicit conversion|All A are B; ∴ all B are A|All doctors are graduates, so all graduates are doctors.
Formal fallacy|Undistributed middle|All P are M; all S are M; ∴ all S are P|All dogs are animals; all cats are animals; so all cats are dogs.
Formal fallacy|Illicit major|All M are P; no S is M; ∴ no S is P (the major term is distributed only in the conclusion)|All dogs are mammals; no cats are dogs; so no cats are mammals.
Formal fallacy|Illicit minor|All M are P; all M are S; ∴ all S are P (the minor term is distributed only in the conclusion)|All cats are mammals; all cats are pets; so all pets are mammals.
Formal fallacy|Four terms (quaternio terminorum)|A syllogism that really uses four terms because one word has two meanings|A bat is a mammal; a cricket bat is a bat; so a cricket bat is a mammal.
Formal fallacy|Exclusive premises|Two negative premises: no conclusion follows|No cats are fish; no fish are mammals; so no cats are mammals.
Formal fallacy|Affirmative conclusion from a negative premise|No M are P; all S are M; ∴ all S are P|No cats are dogs; all lions are cats; so all lions are dogs.
Formal fallacy|Existential fallacy|All M are P; all S are M; ∴ some S are P (invalid in modern logic if there may be no S)|All dragons breathe fire; all fire-breathers are dangerous; so some dragons are dangerous.
Formal fallacy|Quantifier shift|For every x there is a y with R(x, y); ∴ there is one y with R(x, y) for every x|Everyone has a mother, so there is one woman who is everyone’s mother.
Formal fallacy|Non sequitur (“it does not follow”)|The conclusion does not follow from the premises|The roads are crowded, so the economy must be growing fast.
Formal fallacy|Conjunction fallacy|Judging “P and Q” more probable than P alone, although it can never be|Asha is outspoken and cares about the environment, so “Asha is a bank clerk and an activist” seems likelier than “Asha is a bank clerk”.
Informal fallacy|Ad hominem (abusive)|Attacking the person who makes a claim instead of the claim|“Ignore her budget figures; she failed maths at school.”
Informal fallacy|Ad hominem (circumstantial)|Dismissing a claim because of the speaker’s situation or interests, not its merits|“You only want a metro line because you live near the route.”
Informal fallacy|Tu quoque (“you too”)|Rejecting a criticism by pointing out that the critic does the same|“You tell me to save money, but you shop all the time.”
Informal fallacy|Poisoning the well|Discrediting a source in advance so that nothing it says is heard|“Do not listen to him; he is a known liar.”
Informal fallacy|Guilt by association|Rejecting an idea because of the people who hold it|“That theory was praised by a dictator, so it is wrong.”
Informal fallacy|Genetic fallacy|Judging a claim by where it came from rather than by its merits|“This advice began on social media, so it must be false.”
Informal fallacy|Appeal to authority (argumentum ad verecundiam)|Accepting a claim only because an authority, often outside his field, asserted it|“A famous actor says this juice cures colds, so it does.”
Informal fallacy|Appeal to ignorance (argumentum ad ignorantiam)|Arguing that a claim is true because it has not been disproved, or false because it has not been proved|“No one has proved that ghosts do not exist, so they exist.”
Informal fallacy|Appeal to emotion (argumentum ad passiones)|Using feelings in place of reasons|An advertisement shows a crying child and gives no facts about the product.
Informal fallacy|Appeal to pity (argumentum ad misericordiam)|Asking for a decision on grounds of sympathy rather than merit|“Pass me, sir; my family will be heartbroken if I fail.”
Informal fallacy|Appeal to fear (argumentum ad metum)|Persuading by raising fear instead of giving reasons|“Support this law, or criminals will take over the city.”
Informal fallacy|Appeal to force (argumentum ad baculum)|Using a threat in place of a reason|“Agree with my plan, or you will lose your job.”
Informal fallacy|Appeal to tradition (argumentum ad antiquitatem)|Claiming that something is right because it has always been done|“We have always held the fair in May, so May is the best month.”
Informal fallacy|Appeal to novelty (argumentum ad novitatem)|Claiming that something is better because it is new|“This is the newest phone, so it is the best for you.”
Informal fallacy|Appeal to popularity (bandwagon, argumentum ad populum)|Claiming that something is true or good because many people believe or do it|“Millions use this app, so it must be safe.”
Informal fallacy|Appeal to nature|Claiming that something is good because it is natural, or bad because it is not|“It is a natural herb, so it cannot harm you.”
Informal fallacy|Appeal to consequences (argumentum ad consequentiam)|Judging a claim true or false by whether its consequences are welcome|“The bridge cannot be unsafe; closing it would cause too much trouble.”
Informal fallacy|Straw man|Misrepresenting an opponent’s position so that it is easier to refute|“She wants some limits on loudspeakers, so she wants to ban all festivals.”
Informal fallacy|Red herring|Introducing an irrelevant topic to divert attention from the issue|Asked about the missing funds, the manager talks about the team’s winning record in sports.
Informal fallacy|Irrelevant conclusion (ignoratio elenchi)|Arguing well for a point other than the one at issue|A lawyer stresses how terrible murder is, to show that the accused committed it.
Informal fallacy|Begging the question (petitio principii)|The conclusion is already assumed in the premises|“This book is true because it says that every word in it is true.”
Informal fallacy|Circular reasoning|Premises and conclusion support each other in a loop|“He is honest because he says so, and we can believe him because he is honest.”
Informal fallacy|Loaded question (complex question)|A question that contains an unproved assumption|“Have you stopped copying in exams?”
Informal fallacy|False dilemma (false dichotomy, either-or)|Presenting two options as the only ones when others exist|“Either you join our group or you are against us.”
Informal fallacy|Slippery slope|Claiming that one step will lead to an extreme result, with no evidence for the chain|“If we waive one late fee, soon nobody will pay on time.”
Informal fallacy|No true Scotsman|Changing a definition to rule out counter-examples|“No true cricket fan leaves early.” “Raj did.” “Then he is no true fan.”
Informal fallacy|Special pleading|Applying a rule to others but exempting oneself without a good reason|A manager demands punctuality from staff but says the rule does not apply to him because he is busy.
Informal fallacy|Burden of proof (shifting the burden)|Demanding that others disprove a claim that the claimant must support|“Prove that no teapot orbits the Sun, and then I will drop my claim.”
Informal fallacy|Moving the goalposts|Changing the standard of proof after it has been met|After each piece of evidence is produced, the critic says, “That is not enough,” and asks for more.
Informal fallacy|False cause (non causa pro causa)|Treating something as the cause without good evidence|“The new principal arrived and the roof leaked, so she caused the leak.”
Informal fallacy|Post hoc ergo propter hoc (“after this, therefore because of this”)|Assuming that because B followed A, A caused B|“I wore my lucky shirt and we won, so the shirt won the match.”
Informal fallacy|Cum hoc ergo propter hoc (“with this, therefore because of this”)|Assuming that two things that occur together are linked as cause and effect|“Ice-cream sales and drownings rise together, so ice cream causes drowning.” (Hot weather causes both.)
Informal fallacy|Oversimplified cause|Blaming one cause for something that has many|“The team lost because of the captain.”
Informal fallacy|Hasty generalisation|Drawing a broad conclusion from too few or unrepresentative cases|“I met two rude waiters, so all waiters are rude.”
Informal fallacy|Sweeping generalisation (dicto simpliciter, accident)|Applying a general rule to a case where an exception matters|“Exercise is healthy, so a patient with a broken leg should run daily.”
Informal fallacy|Anecdotal evidence|Using a personal story in place of systematic evidence|“My uncle smoked for fifty years and is fine, so smoking is safe.”
Informal fallacy|Cherry picking (suppressed evidence)|Citing only the evidence that supports a view and ignoring the rest|A seller quotes the one review that praises the product and hides the other ninety-nine.
Informal fallacy|Fallacy of composition|Assuming that what is true of the parts is true of the whole|“Each brick is light, so the wall is light.”
Informal fallacy|Fallacy of division|Assuming that what is true of the whole is true of its parts|“This is a rich school, so every student in it is rich.”
Informal fallacy|Equivocation|Using a word in two different senses within one argument|“A feather is light, and what is light cannot be dark, so a feather cannot be dark.” (light = not heavy, then light = not dark)
Informal fallacy|Amphiboly|An argument that depends on grammar that can be read in two ways|A notice says “Visiting relatives can be boring”, read one way in the premise and the other way in the conclusion.
Informal fallacy|Accent|Changing the meaning by stressing a different word|“We should not speak ill of our friends” is taken to permit speaking ill of others.
Informal fallacy|False analogy (weak analogy)|Comparing things that are alike in some ways but differ in the respect that matters|“A country is like a household, so it must never borrow.”
Informal fallacy|False equivalence|Treating two things as equal when they differ greatly in degree|“A stolen pencil and stolen millions are both theft, so they are equally bad.”
Informal fallacy|Gambler’s fallacy|Believing that past random results change the odds of the next one|“The coin has landed heads five times, so tails is due.”
Informal fallacy|Middle ground (argument to moderation)|Assuming that the truth must lie between two extremes|One doctor says the dose is 10 mg and another says 100 mg, so 55 mg must be right.
Informal fallacy|Argument from incredulity|Concluding that a claim is false because one cannot imagine it being true|“I cannot see how a magnet works, so it must be a trick.”
Informal fallacy|Fallacy fallacy (argument from fallacy)|Concluding that a claim is false because the argument for it is flawed|“Your reasoning is faulty, so your conclusion must be wrong.”
Informal fallacy|Continuum fallacy (sorites)|Rejecting a distinction because the boundary is blurred|“No single grain makes a heap, so there are no heaps.”
Informal fallacy|Sunk cost fallacy|Continuing because of what has already been spent, not because of future value|“We have spent ten lakh on this road, so we must spend ten more.”
Informal fallacy|Base rate fallacy|Ignoring how common something is when judging a probability|A 99% accurate test for a very rare disease is positive; because the disease is so rare, the result is still probably false.
Informal fallacy|Naturalistic fallacy|Deriving what ought to be from what is, or defining “good” by a natural property|“Many animals attack weaker rivals, so it is right for us to do the same.”
Informal fallacy|Argument from silence|Treating the absence of a mention as proof that something did not exist|“The chronicle does not mention the festival, so it was never held.”
Informal fallacy|Ipse dixit (dogmatic assertion)|Asserting something on one’s own say-so alone|“It is so because I say it is.”
`;

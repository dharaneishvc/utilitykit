// Legal maxims and Latin terms for the study table. Each line: Maxim | Meaning | Area | Plain example.
// Meanings are general and timeless: no section numbers, penalties or case holdings that change.

export const MAXIM_AREAS = ['Constitutional', 'Criminal', 'Contract', 'Tort', 'Evidence', 'Procedure', 'Property', 'Equity', 'Interpretation', 'General'];

export const MAXIMS = `
ab initio|From the beginning; treated as true or in force from the very start|General|A marriage declared void ab initio is treated as if it never took place.
ad hoc|For this particular purpose only|General|The ministry formed an ad hoc committee to look into one complaint.
a fortiori|With even stronger reason|General|If a minor cannot make a binding contract, a fortiori a child of five cannot.
bona fide|In good faith, honestly and without intent to deceive|General|A bona fide buyer pays a fair price without knowing of any defect in the seller's title.
mala fide|In bad faith, with a dishonest or improper motive|General|Transferring an officer only to punish him for a complaint is a mala fide act.
de facto|In fact, whether or not the law recognises it|General|He was the de facto manager although no one had formally appointed him.
de jure|By right, as the law recognises it|General|The lawfully elected chairperson is the de jure head of the society.
de minimis non curat lex|The law does not concern itself with trifles|General|A court will not hear a claim over damage worth a few paise.
ex gratia|As a favour, without any legal duty to pay|General|The government paid ex gratia relief to families hit by the flood.
ex officio|By virtue of holding an office|General|The Vice-President of India is ex officio Chairman of the Rajya Sabha.
inter alia|Among other things|General|The order directs, inter alia, that a report be filed within a month.
inter se|Among or between themselves|General|The partners settled their shares inter se without going to court.
in toto|Completely, as a whole|General|The High Court upheld the order in toto.
ipso facto|By that very fact|General|The lease ends ipso facto when its fixed term expires.
ipso jure|By operation of the law itself|General|On a person's death, rights of succession pass ipso jure to the legal heirs.
per se|By itself, in itself|General|Being late is not per se a breach if time was not of the essence.
pro bono|For the public good; legal work done free of charge|General|An advocate took the villagers' case pro bono because they could not pay.
pro rata|In proportion|General|The creditors shared the remaining money pro rata to what each was owed.
pari passu|On an equal footing, at the same rate|General|Creditors of the same class are paid pari passu.
sine qua non|An indispensable condition, without which nothing can happen|General|A lawful offer and its acceptance are a sine qua non of a contract.
sui generis|Of its own kind; unique|General|A tribunal with its own special powers is a sui generis body.
status quo|The existing state of affairs|General|The court ordered both sides to maintain the status quo until the next hearing.
mutatis mutandis|With the necessary changes|General|The rules for appeals apply mutatis mutandis to revisions.
in loco parentis|In the place of a parent|General|A teacher on a school trip stands in loco parentis to the pupils.
jus cogens|Compelling law: basic norms of international law from which no state may depart|General|The ban on genocide is treated as jus cogens.
ubi jus ibi remedium|Where there is a right there is a remedy|General|A person whose legal right is violated can go to a court for relief.
lex non cogit ad impossibilia|The law does not compel the impossible|General|A person is not liable for failing to do what became impossible through no fault of his own.
audi alteram partem|Hear the other side; no one should be condemned unheard|Constitutional|An employee must be heard before being dismissed for misconduct.
nemo judex in causa sua|No one may be a judge in his own cause|Constitutional|A judge who holds shares in a company must not decide its case.
ultra vires|Beyond the legal powers of a person or body|Constitutional|A rule that goes beyond what the parent Act allows is ultra vires and void.
intra vires|Within the legal powers of a person or body|Constitutional|A State law on a subject in the State List is intra vires the legislature.
mandamus|"We command": a writ ordering a public authority to perform a public duty|Constitutional|A writ of mandamus can compel an office to decide a pending application as the law requires.
habeas corpus|"You may have the body": a writ requiring a detained person to be produced before the court|Constitutional|A family files a habeas corpus petition to test whether a detention is lawful.
certiorari|"To be informed": a writ that quashes the order of a lower body that acted without jurisdiction|Constitutional|The High Court issues certiorari to set aside a tribunal order made without jurisdiction.
prohibition|A writ forbidding a lower court or tribunal from going beyond its jurisdiction|Constitutional|A writ of prohibition stops a tribunal from hearing a case outside its powers.
quo warranto|"By what warrant": a writ testing a person's right to hold a public office|Constitutional|A petition asks by what authority a person holds a university post for which he is not qualified.
locus standi|Standing: the right of a person to bring a case before a court|Constitutional|A stranger to a dispute may lack locus standi, although public interest litigation relaxes the rule.
salus populi suprema lex|The welfare of the people is the highest law|Constitutional|The State may restrict the use of private land for a public purpose on this principle.
delegatus non potest delegare|A delegate cannot delegate further|Constitutional|An officer given a statutory power cannot hand it to a junior unless the Act allows it.
nemo est supra leges|No one is above the law|Constitutional|Even a minister must obey a court order.
parens patriae|Parent of the nation: the State as guardian of those who cannot protect themselves|Constitutional|A court acts as parens patriae when it decides the welfare of an orphaned child.
quando aliquid prohibetur ex directo, prohibetur et per obliquum|What cannot be done directly cannot be done indirectly|Constitutional|A legislature cannot achieve through a disguised law what the Constitution forbids it to do openly.
stare decisis|To stand by what has been decided: courts follow earlier rulings|Procedure|A High Court follows a Supreme Court ruling on the same legal question.
ratio decidendi|The reason for the decision: the legal principle that binds later courts|Procedure|Lawyers cite the ratio of a judgment, not every remark in it.
obiter dictum|A remark made in passing, not essential to the decision and not binding|Procedure|A judge's comment on a point that was not argued is an obiter dictum.
per curiam|By the court: a judgment of the whole bench rather than of one judge|Procedure|A short per curiam order records the unanimous view of the bench.
per incuriam|Through lack of care: a decision given without noticing a binding law or precedent|Procedure|A ruling that overlooked a binding Act is per incuriam and need not be followed.
sub judice|Under judicial consideration, not yet decided|Procedure|Comments that could prejudice a sub judice case may amount to contempt of court.
res judicata|A matter already decided between the same parties cannot be tried again|Procedure|A fresh suit on a claim already finally decided is barred.
functus officio|Having done one's duty: authority ends once the task is complete|Procedure|A court cannot rewrite its final judgment, being functus officio, except to correct clerical slips.
sub silentio|In silence: a point decided without being argued or discussed|Procedure|A decision made sub silentio carries little weight as a precedent.
amicus curiae|Friend of the court: an adviser who assists the judges|Procedure|The court appointed a senior lawyer as amicus curiae to help with a technical issue.
dominus litis|Master of the suit: the party who controls the case|Procedure|The plaintiff is dominus litis and decides whom to sue.
in camera|In private, in chambers or a closed court|Procedure|A trial for a sexual offence may be held in camera to protect the victim.
in limine|At the very start, before the main hearing|Procedure|Counsel raised an objection in limine that the court had no jurisdiction.
ex parte|On behalf of one side only, in the absence of the other|Procedure|An ex parte order is passed when the defendant does not appear.
inter partes|Between the parties, with both sides heard|Procedure|The interim order was later reviewed inter partes.
suo motu|On its own motion|Procedure|The Supreme Court took suo motu notice of a newspaper report.
sine die|Without fixing a day for the next meeting|Procedure|The House was adjourned sine die at the end of the session.
pendente lite|While the case is pending|Procedure|The court ordered maintenance to be paid pendente lite.
de novo|Afresh, from the beginning|Procedure|The appeal court ordered the trial to begin de novo.
forum non conveniens|A court may decline a case when another forum is clearly more suitable|Procedure|A court may refuse a dispute that is better tried where all the witnesses live.
lex fori|The law of the court where the case is heard|Procedure|Rules of court procedure are governed by the lex fori.
actus curiae neminem gravabit|An act of the court shall prejudice no one|Procedure|A litigant should not suffer because of the court's own mistake or delay.
interest reipublicae ut sit finis litium|It is in the public interest that litigation should come to an end|Procedure|This is why final judgments cannot be reopened again and again.
nemo debet bis vexari pro una et eadem causa|No one should be troubled twice for the same cause|Procedure|A person cannot be sued again on a claim already decided against the claimant.
ex debito justitiae|As a debt of justice; as of right|Procedure|A court corrects a plainly illegal order ex debito justitiae even if no one has pressed the point.
in re|In the matter of|Procedure|"In re Sharma" means the proceeding concerns Sharma's affairs.
subpoena|"Under penalty": a summons to attend court or produce documents (Indian courts usually say summons)|Procedure|A witness who ignores a subpoena may be punished.
ejusdem generis|Of the same kind: general words after a list are read like the items listed|Interpretation|In "cars, buses, trucks and other vehicles", the last words mean road vehicles, not aeroplanes.
noscitur a sociis|A word is known by the company it keeps|Interpretation|In "tea, coffee, cocoa and sugar", each word is read as a food item.
expressio unius est exclusio alterius|Express mention of one thing excludes others|Interpretation|An Act that lists the vehicles it covers is read as leaving out those not listed.
reddendo singula singulis|Render each to each: match each word to its own object|Interpretation|A will giving "my cars and houses to A and B respectively" gives the cars to A and the houses to B.
generalia specialibus non derogant|General provisions do not override special ones|Interpretation|A later general Act does not displace a special Act on the same subject unless it says so.
lex specialis derogat legi generali|A special law prevails over a general law on the same point|Interpretation|A rule written for banks prevails over a general rule for all companies.
lex posterior derogat priori|A later law overrides an earlier inconsistent law|Interpretation|When two Acts conflict, the later one prevails to the extent of the conflict.
contemporanea expositio est optima et fortissima in lege|The best guide to a law's meaning is how it was understood when it was made|Interpretation|Long-standing practice under an old Act helps explain its unclear words.
ut res magis valeat quam pereat|It is better for a thing to have effect than to fail|Interpretation|A court reads a doubtful clause so that it works rather than is void.
cessante ratione legis cessat ipsa lex|When the reason for a law ends, the law itself ends|Interpretation|A rule meant to meet a particular danger need not be stretched once the danger has gone.
in pari materia|On the same subject: related laws are read together|Interpretation|Two tax Acts on the same subject are read together to avoid conflict.
verba legis non est recedendum|Do not depart from the words of the law|Interpretation|If the words are clear, the court applies them even when the result is harsh.
casus omissus pro omisso habendus est|A case left out is treated as deliberately left out|Interpretation|A court will not add words to cover a situation the legislature did not mention.
expressum facit cessare tacitum|What is expressed makes what is implied cease|Interpretation|A contract that fixes the notice period leaves no room to imply a different one.
omne majus continet in se minus|The greater includes the less|Interpretation|A person allowed to sell all his land may sell a part of it.
falsa demonstratio non nocet|A false description does not harm when the thing meant is clear|Interpretation|A gift of "my house, number 12" is valid if the donor has only one house, even if the number is wrong.
judicis est jus dicere, non dare|A judge's task is to declare the law, not to make it|Interpretation|Courts interpret a statute; they do not rewrite it.
dura lex sed lex|The law is harsh, but it is the law|Interpretation|A judge applies a severe penalty fixed by statute while regretting its harshness.
generalia verba sunt generaliter intelligenda|General words are to be understood generally|Interpretation|"Any person" in an Act covers everyone unless the Act limits it.
mens rea|Guilty mind: the mental element of an offence|Criminal|Theft needs dishonest intention; taking an identical bag by honest mistake lacks it.
actus reus|Guilty act: the physical element of an offence|Criminal|Striking a person is the act; the offence also needs the required state of mind.
actus non facit reum nisi mens sit rea|An act does not make a person guilty unless the mind is also guilty|Criminal|A person who injures another in a genuine accident lacks the intention needed for the offence.
ignorantia juris non excusat|Ignorance of the law is no excuse|Criminal|Not knowing that an act is an offence does not save the offender.
ignorantia facti excusat|Ignorance of a fact may excuse|Criminal|A person who honestly believes a fact that would make his act lawful may escape guilt.
nullum crimen sine lege|No crime without a law|Criminal|A person cannot be punished for an act that was not an offence when it was done.
nulla poena sine lege|No punishment without a law|Criminal|A court cannot impose a penalty that the law does not prescribe.
ex post facto|After the fact: a law that operates on acts already done|Criminal|The Constitution bars convicting a person under a criminal law made after the act.
non bis in idem|Not twice for the same thing|Criminal|A person acquitted of an offence cannot be tried again for the same offence.
nemo tenetur se ipsum accusare|No one is bound to incriminate himself|Criminal|An accused person cannot be forced to be a witness against himself.
doli incapax|Incapable of crime: too young to form criminal intent|Criminal|The law treats a very young child as doli incapax.
corpus delicti|The body of the offence: proof that a crime was actually committed|Criminal|In a murder case the corpus delicti is proof that a person died by an unlawful act.
nolle prosequi|"Will not prosecute": the prosecution drops a case|Criminal|The public prosecutor withdrew the case with the court's consent.
locus poenitentiae|A chance to repent: the point before an offence is complete when one may withdraw|Criminal|Someone who abandons a plan at the stage of mere preparation commits no attempt.
in dubio pro reo|When in doubt, favour the accused|Criminal|If the evidence leaves a reasonable doubt, the accused gets its benefit.
in flagrante delicto|Caught in the very act of the offence|Criminal|The guard caught the thief in flagrante delicto.
modus operandi|Manner of operating: an offender's habitual method|Criminal|Police linked the burglaries through a common modus operandi.
alibi|Elsewhere: a plea that the accused was at another place at the time|Criminal|He showed that he was in another city on the day of the offence.
actus me invito factus non est meus actus|An act done against my will is not my act|Criminal|A person physically pushed onto another cannot be blamed for the fall.
lex talionis|Law of retaliation: an eye for an eye|Criminal|Ancient codes imposed on the offender the same harm he caused; modern law has moved away from it.
caveat emptor|Let the buyer beware: the buyer must check what he buys|Contract|A buyer who inspects a second-hand scooter cannot later complain of faults he could have seen.
caveat venditor|Let the seller beware: the seller carries the risk of defects|Contract|Consumer law makes a seller answerable for defective goods.
caveat subscriptor|Let the signer beware|Contract|A person who signs without reading is usually bound by the terms.
uberrima fides|Utmost good faith: full disclosure of every material fact|Contract|A person buying health insurance must state his medical history truthfully.
quantum meruit|As much as he has earned: payment for work done when no price was fixed|Contract|A contractor whose contract ends midway can claim the value of the work already done.
quid pro quo|Something for something: the exchange that supports a contract|Contract|The price paid is the quid pro quo for the goods delivered.
nudum pactum|A bare promise with nothing given in return|Contract|A promise to give a friend money for nothing in return is a nudum pactum.
consensus ad idem|Meeting of minds: the parties agree on the same thing in the same sense|Contract|If one party means a 2019 model and the other a 2020 model, there is no consensus ad idem.
ad idem|Of the same mind|Contract|The parties must be ad idem on the price, otherwise there is no agreement.
contra proferentem|Against the one who put the words forward: an unclear term is read against its author|Contract|A vague clause in an insurer's printed form is read in favour of the policyholder.
non est factum|"It is not my deed": the signer did not understand what he signed|Contract|A person tricked into signing a loan paper believing it a receipt may plead non est factum.
pacta sunt servanda|Agreements must be kept|Contract|Parties are bound by a valid contract as they signed it.
vis major|Superior force: an irresistible natural event that excuses performance|Contract|A flood that destroys the warehouse may excuse a delay in delivery.
restitutio in integrum|Restoration to the original position|Contract|When a contract is cancelled for fraud, each side returns what it received.
rebus sic stantibus|Things standing thus: a promise holds only while the basic circumstances stay the same|Contract|It is argued that a radical change of circumstances ends the obligation.
ex contractu|Arising from a contract|Contract|A claim for an unpaid price is a claim ex contractu.
ex turpi causa non oritur actio|No action arises from a dishonest or illegal cause|Contract|A person cannot sue to recover his share of the profit from a smuggling deal.
in pari delicto potior est conditio defendentis|Where both sides are equally at fault, the defendant's position is stronger|Contract|Neither party to an illegal agreement can recover from the other; the loss stays where it falls.
res ipsa loquitur|The thing speaks for itself: the accident itself points to negligence|Tort|A barrel falling from a warehouse window onto a passer-by suggests carelessness without further proof.
volenti non fit injuria|No wrong is done to one who consents to the risk|Tort|A boxer cannot sue over the blows of a fair fight.
damnum sine injuria|Loss without a legal wrong: no right to sue|Tort|A shopkeeper who loses customers to a fair new competitor has no claim.
injuria sine damno|A legal wrong without actual loss: still actionable|Tort|A voter wrongly refused a vote can sue even if the result did not change.
novus actus interveniens|A new intervening act that breaks the chain of cause|Tort|A fresh, independent and unforeseeable act may relieve the first wrongdoer of liability for the final harm.
respondeat superior|Let the master answer: an employer is liable for employees' wrongs in the course of work|Tort|A company is responsible for a driver's careless driving while he is on his delivery round.
qui facit per alium facit per se|He who acts through another acts himself|Tort|A principal is responsible for the acts of an agent he has authorised.
sic utere tuo ut alienum non laedas|Use your own property so as not to harm another's|Tort|A factory must not let fumes poison the neighbouring houses.
actio personalis moritur cum persona|A personal action dies with the person|Tort|Under the old rule, a claim for a purely personal wrong such as defamation ended with the death of a party.
trespass ab initio|One who abuses a lawful entry becomes a trespasser from the start|Tort|An officer enters under a warrant and then smashes the furniture; the doctrine is now narrow.
causa proxima non remota spectatur|The immediate cause, not the remote one, is considered|Tort|If a ship is wrecked by a storm, the storm and not an earlier minor delay is the cause.
ex delicto|Arising from a wrong|Tort|A claim for damages after a road accident is a claim ex delicto.
res nullius|A thing that belongs to no one|Property|A wild animal in the forest is res nullius until someone captures it.
res communis|Things common to all, such as the open sea and the air|Property|No one can own the open sea; it is res communis.
res extra commercium|Things outside commerce: not open to private ownership or sale|Property|A public road cannot be sold to a private buyer.
quicquid plantatur solo, solo cedit|Whatever is fixed to the land becomes part of the land|Property|A house built on a plot goes with the plot when it is sold.
cujus est solum, ejus est usque ad coelum et ad inferos|Whoever owns the soil owns up to the sky and down to the depths|Property|A landowner has rights in the air above and the ground below the plot, subject to law.
nemo dat quod non habet|No one gives what he does not have|Property|A thief cannot pass a good title to a buyer, subject to a few exceptions.
jus in rem|A right against the world in respect of a thing|Property|Ownership of a house is a right in rem.
jus in personam|A right against a particular person|Property|A creditor's right to be paid by a debtor is a right in personam.
usufruct|The right to use another's property and enjoy its fruits without owning it|Property|A widow has the lifetime usufruct of a farm; her children own it.
animus possidendi|The intention to possess|Property|A finder who keeps a lost purse shows animus possidendi.
corpus possessionis|Physical control of a thing|Property|Living in a house and holding its keys shows corpus possessionis.
inter vivos|Between living persons: made during a person's lifetime|Property|A gift made by deed while the donor is alive is a transfer inter vivos.
donatio mortis causa|A gift made in expectation of death|Property|A man in his last illness hands his watch to a friend to keep if he dies.
per stirpes|By branches: each family branch inherits one share|Property|A dead son's share passes to his children as a group.
per capita|By heads: each person takes an equal share|Property|Heirs of the same degree divide the estate equally, per capita.
lis pendens|A pending suit: a transfer of the disputed property during the case is bound by the result|Property|A buyer of a plot in dispute takes it subject to the court's final decision.
bona vacantia|Ownerless goods, which pass to the State|Property|The estate of a person who dies with no heir goes to the government.
nec vi, nec clam, nec precario|Without force, secrecy or permission: how a right of use must be exercised to be gained by long use|Property|Open and uninterrupted use of a path for many years may create a right of way.
jus accrescendi|The right of survivorship|Property|When one joint owner dies, his share passes to the surviving joint owners.
Equity follows the law|Equity respects the law and does not override it, except to prevent injustice|Equity|A court of equity follows a statute that fixes a time limit rather than invent a different one.
He who seeks equity must do equity|A claimant must act fairly towards the other side|Equity|A buyer who asks for specific performance must be ready to pay the price.
He who comes to equity must come with clean hands|A claimant guilty of unfair conduct in the matter is refused relief|Equity|A person who got a contract by lying cannot ask a court to enforce it for him.
Equity looks to the intent rather than the form|Substance matters more than the form of the transaction|Equity|A deed called a sale but meant as security for a loan is treated as a mortgage.
Equity regards as done that which ought to be done|A binding duty is treated as already performed|Equity|A binding promise to settle money in trust is treated as if the trust had already been made.
Equity abhors a forfeiture|Equity relieves against harsh forfeitures|Equity|A court may relieve a tenant who is a few days late with rent and pays the arrears with interest.
Equity will not suffer a wrong to be without a remedy|Where the law offers no remedy, equity may supply one|Equity|Courts developed the trust to protect beneficiaries who had no remedy at common law.
Equity acts in personam|Equity orders bind the person, not the property directly|Equity|A court can order a defendant to convey land and punish him for contempt if he refuses.
Equity will not assist a volunteer|Equity does not help someone who gave nothing in return|Equity|A person promised a gift cannot force the giver to complete it.
Equity will not allow a trust to fail for want of a trustee|The court will appoint a trustee if none is willing or able to act|Equity|When the named trustee dies, the court names a new one so that the trust continues.
Equity is equality|Where claims are equal, equity divides equally|Equity|Two equal claimants to a small fund share it equally.
Where the equities are equal, the first in time prevails|Of two equal equitable claims over the same property, the earlier one is preferred|Equity|If the same land is promised twice in equity, the earlier claimant is preferred.
Delay defeats equity (vigilantibus non dormientibus jura subveniunt)|The law helps the vigilant, not those who sleep over their rights|Equity|A claimant who waits many years before seeking relief against a known wrong may lose it.
onus probandi|The burden of proof|Evidence|The person who asserts a fact must generally prove it.
prima facie|At first sight: enough evidence to stand unless it is answered|Evidence|A prima facie case succeeds unless the other side offers a satisfactory reply.
res gestae|Things done: facts so closely linked to the event that they form part of it|Evidence|A bystander's cry during an attack can be admitted as part of the res gestae.
nemo moriturus praesumitur mentiri|A dying person is presumed not to lie|Evidence|This is the reason a dying declaration is accepted as evidence.
falsus in uno, falsus in omnibus|False in one thing, false in everything|Evidence|Courts do not apply it mechanically; they sift the true part of a witness's story from the false.
affirmanti, non neganti, incumbit probatio|The burden of proof lies on the one who asserts, not on the one who denies|Evidence|A claimant who says a debt is unpaid must prove it; the other side need not prove a negative.
omnia praesumuntur rite et solemniter esse acta|All official acts are presumed to have been done correctly and in due form|Evidence|A court presumes that a registered document was properly executed until shown otherwise.
res inter alios acta alteri nocere non debet|A transaction between others should not harm a third person|Evidence|An admission made by A in a dealing with B is not evidence against C.
cui bono|For whose benefit? Who gained from it|Evidence|Investigators ask cui bono when searching for the motive of a crime.
allegans contraria non est audiendus|A person who alleges contradictory things is not to be heard|Evidence|A person who told a buyer he owned the shop cannot later deny ownership; this is estoppel.
omnia praesumuntur contra spoliatorem|Everything is presumed against one who destroys evidence|Evidence|If a party burns the account books, the court may presume they would have hurt him.
semper praesumitur pro legitimatione puerorum|The law always presumes in favour of the legitimacy of children|Evidence|A child born during a valid marriage is presumed legitimate unless the contrary is proved.
factum probandum, factum probans|The fact to be proved and the fact that proves it|Evidence|Murder is the factum probandum; a blood-stained knife may be the factum probans.
ipse dixit|He himself said it: an assertion resting on authority alone|Evidence|An expert opinion given with no reasons is a mere ipse dixit.
locus in quo|The place in which: the scene of the event|Evidence|The court visited the locus in quo to see the layout of the junction.
viva voce|By the living voice: oral evidence|Evidence|A witness gives evidence viva voce in open court.
testis unus testis nullus|One witness is no witness|Evidence|An old rule; Indian courts weigh the quality of a witness's evidence, not a fixed number of witnesses.
`;

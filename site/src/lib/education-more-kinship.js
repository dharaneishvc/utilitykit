// Blood relation reference rows: Relation described | Standard term | Hindi term | Notes (gender known or not).
// English terms follow the conventions of reasoning books (R.S. Aggarwal, "Blood Relations"); Hindi terms are the common ones and vary by region.

export const BLOOD_RELATIONS = [
  // Parents and grandparents
  ['Mother’s husband', 'Father', 'पिता (pita), पापा (papa)', 'Male. Puzzles treat the mother’s husband as the father'],
  ['Father’s wife', 'Mother', 'माता (mata), माँ (maa)', 'Female. Puzzles treat the father’s wife as the mother'],
  ['Father’s father', 'Paternal grandfather', 'दादा (dada)', 'Male; father’s side'],
  ['Father’s mother', 'Paternal grandmother', 'दादी (dadi)', 'Female; father’s side'],
  ['Mother’s father', 'Maternal grandfather', 'नाना (nana)', 'Male; mother’s side'],
  ['Mother’s mother', 'Maternal grandmother', 'नानी (nani)', 'Female; mother’s side'],
  ['Grandfather’s father', 'Great-grandfather', 'परदादा (pardada), परनाना (parnana)', 'Male; परदादा on the father’s side, परनाना on the mother’s side'],

  // Uncles and aunts
  ['Father’s elder brother', 'Paternal uncle', 'ताऊ (tau), बड़े पापा (bade papa)', 'Male'],
  ['Father’s younger brother', 'Paternal uncle', 'चाचा (chacha)', 'Male'],
  ['Father’s brother’s wife', 'Aunt (paternal uncle’s wife)', 'चाची (chachi); ताई (tai) for the elder brother’s wife', 'Female'],
  ['Father’s sister', 'Paternal aunt', 'बुआ (bua), फूफी (phuphi)', 'Female'],
  ['Father’s sister’s husband', 'Uncle (paternal aunt’s husband)', 'फूफा (phupha)', 'Male'],
  ['Mother’s brother', 'Maternal uncle', 'मामा (mama)', 'Male'],
  ['Mother’s brother’s wife', 'Aunt (maternal uncle’s wife)', 'मामी (mami)', 'Female'],
  ['Mother’s sister', 'Maternal aunt', 'मौसी (mausi)', 'Female'],
  ['Mother’s sister’s husband', 'Uncle (maternal aunt’s husband)', 'मौसा (mausa)', 'Male'],

  // Brothers and sisters
  ['Mother’s son or father’s son (not the speaker)', 'Brother', 'भाई (bhai)', 'Male. Puzzles assume the same parents, so the mother’s son is a brother'],
  ['Mother’s daughter or father’s daughter (not the speaker)', 'Sister', 'बहन (behen)', 'Female'],
  ['Mother’s only son', 'The speaker if male, otherwise the speaker’s brother', 'मैं खुद या भाई (main khud ya bhai)', 'Male. "Only" means there is no other son, so the speaker’s sex decides'],
  ['Mother’s only daughter', 'The speaker if female, otherwise the speaker’s sister', 'मैं खुद या बहन (main khud ya behen)', 'Female. "Only" means there is no other daughter, so the speaker’s sex decides'],
  ['Brother or sister older than the speaker', 'Elder brother or elder sister', 'बड़ा भाई (bada bhai), भैया (bhaiya); बड़ी बहन (badi behen), दीदी (didi)', 'Male or female as the word shows; puzzles say "elder" only when it is given'],
  ['Brother’s wife', 'Sister-in-law', 'भाभी (bhabhi)', 'Female'],
  ['Sister’s husband', 'Brother-in-law', 'जीजा (jija), बहनोई (bahnoi)', 'Male'],

  // Cousins
  ['Father’s brother’s son or daughter', 'Cousin (paternal uncle’s child)', 'चचेरा भाई (chachera bhai), चचेरी बहन (chacheri behen)', 'Gender not known in puzzles unless "son" or "daughter" is stated'],
  ['Father’s sister’s son or daughter', 'Cousin (paternal aunt’s child)', 'फुफेरा भाई (phuphera bhai), फुफेरी बहन (phupheri behen)', 'Gender not known in puzzles unless "son" or "daughter" is stated'],
  ['Mother’s brother’s son or daughter', 'Cousin (maternal uncle’s child)', 'ममेरा भाई (mamera bhai), ममेरी बहन (mameri behen)', 'Gender not known in puzzles unless "son" or "daughter" is stated'],
  ['Mother’s sister’s son or daughter', 'Cousin (maternal aunt’s child)', 'मौसेरा भाई (mausera bhai), मौसेरी बहन (mauseri behen)', 'Gender not known in puzzles unless "son" or "daughter" is stated'],
  ['Uncle’s or aunt’s child', 'Cousin', 'चचेरा, फुफेरा, ममेरा या मौसेरा भाई-बहन (cousin brother-sister)', 'Gender not known: the English word "cousin" does not show sex'],

  // Nephews and nieces
  ['Brother’s son', 'Nephew', 'भतीजा (bhatija)', 'Male'],
  ['Brother’s daughter', 'Niece', 'भतीजी (bhatiji)', 'Female'],
  ['Sister’s son', 'Nephew', 'भांजा (bhanja)', 'Male'],
  ['Sister’s daughter', 'Niece', 'भांजी (bhanji)', 'Female'],

  // Children and grandchildren
  ['Son’s wife', 'Daughter-in-law', 'बहू (bahu)', 'Female'],
  ['Daughter’s husband', 'Son-in-law', 'दामाद (damad), जमाई (jamai)', 'Male'],
  ['Son’s son', 'Grandson', 'पोता (pota)', 'Male'],
  ['Son’s daughter', 'Granddaughter', 'पोती (poti)', 'Female'],
  ['Daughter’s son', 'Grandson', 'नाती (nati)', 'Male'],
  ['Daughter’s daughter', 'Granddaughter', 'नातिन (natin)', 'Female'],

  // In-laws
  ['Husband’s or wife’s father', 'Father-in-law', 'ससुर (sasur)', 'Male'],
  ['Husband’s or wife’s mother', 'Mother-in-law', 'सास (saas)', 'Female'],
  ['Wife’s brother', 'Brother-in-law', 'साला (sala)', 'Male; in casual speech the word is also used as a mild abuse'],
  ['Wife’s sister', 'Sister-in-law', 'साली (sali)', 'Female'],
  ['Wife’s sister’s husband', 'Brother-in-law (co-brother)', 'साढ़ू (sadhu)', 'Male'],
  ['Husband’s elder brother', 'Brother-in-law', 'जेठ (jeth)', 'Male; the husband’s side is seen from the wife'],
  ['Husband’s younger brother', 'Brother-in-law', 'देवर (devar)', 'Male'],
  ['Husband’s sister', 'Sister-in-law', 'ननद (nanad)', 'Female'],
  ['Husband’s sister’s husband', 'Brother-in-law', 'ननदोई (nandoi)', 'Male'],
  ['Husband’s brother’s wife', 'Sister-in-law (co-sister)', 'जेठानी (jethani) for the elder brother’s wife, देवरानी (devrani) for the younger', 'Female'],
  ['Son’s or daughter’s father-in-law or mother-in-law', 'Co-parent-in-law', 'समधी (samdhi), समधन (samdhan)', 'Male (samdhi) or female (samdhan)'],

  // Spouse and step-relations
  ['Husband or wife', 'Spouse', 'पति (pati), पत्नी (patni)', 'Gender not known from the word spouse; husband is male and wife is female'],
  ['Father’s second wife (not the speaker’s mother)', 'Step-mother', 'सौतेली माँ (sauteli maa), विमाता (vimata)', 'Female'],
  ['Mother’s second husband (not the speaker’s father)', 'Step-father', 'सौतेला पिता (sautela pita)', 'Male'],
  ['Step-parent’s child by another marriage', 'Step-brother or step-sister', 'सौतेला भाई (sautela bhai), सौतेली बहन (sauteli behen)', 'Male or female as the word shows'],

  // Shortcuts that puzzles rely on
  ['Father’s father’s only son', 'Father', 'पिता (pita)', 'Male. The paternal grandfather’s only son is the speaker’s father'],
  ['Mother’s mother’s only daughter', 'Mother', 'माता (mata)', 'Female. The maternal grandmother’s only daughter is the speaker’s mother'],
  ['Brother’s or sister’s father or mother', 'Father or mother', 'पिता (pita) या माता (mata)', 'Male (father) or female (mother): a full brother or sister shares the speaker’s parents'],
];

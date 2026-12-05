// Typical IR absorption bands and ¹H / ¹³C NMR chemical shifts of organic functional groups. Pure data, no DOM.
// Ranges follow Silverstein et al., Spectrometric Identification of Organic Compounds, and Pavia et al., Introduction to Spectroscopy.

const split = (text) => text.trim().split('\n').map((line) => line.split('|').map((cell) => cell.trim()));

// Group | range (cm⁻¹), high to low | appearance
const IR = split(`
O–H, alcohol or phenol (free)|3650–3600|Sharp, medium; dilute solution only
O–H, alcohol or phenol (H-bonded)|3550–3200|Strong, broad
N–H, primary amine (–NH₂)|3500–3300|Two bands (asymmetric and symmetric)
N–H, amide|3350–3180|Medium; a primary amide shows two bands
N–H, secondary amine (>N–H)|3350–3310|One weak to medium band
≡C–H, terminal alkyne|3330–3270|Strong, sharp
O–H, carboxylic acid|3300–2500|Very broad; overlaps the C–H region
=C–H, alkene|3100–3000|Medium
C–H, aromatic|3100–3000|Medium to weak
C–H, alkane|3000–2850|Strong
C–H, aldehyde|2850–2700|Two weak bands near 2820 and 2720
S–H, thiol|2600–2550|Weak
N=C=O, isocyanate|2275–2250|Strong, broad
C≡N, nitrile|2260–2220|Medium, sharp
C≡C, alkyne|2260–2100|Weak; absent if the alkyne is symmetrical
Aromatic overtones|2000–1650|Weak; the pattern shows the ring substitution
C=O, anhydride|1830–1800 and 1775–1740|Two strong bands
C=O, acid chloride|1815–1785|Strong
C=O, ester|1750–1735|Strong
C=O, aldehyde|1740–1720|Strong
C=O, ketone|1725–1705|Strong
C=O, carboxylic acid|1725–1700|Strong
C=O, conjugated or aryl ketone|1695–1665|Strong; conjugation lowers C=O by 20–30 cm⁻¹
C=O, amide|1690–1630|Strong (amide I band)
C=N, imine|1690–1640|Variable
C=C, alkene|1680–1620|Variable
N–H bend, amine|1650–1580|Medium
COO⁻, carboxylate|1610–1550|Strong (asymmetric stretch)
C=C, aromatic ring|1600–1450|Medium to weak; bands near 1600, 1580, 1500 and 1450
N–O, nitro compound|1570–1490 and 1390–1300|Two strong bands
C–H bend, alkane|1480–1350|CH₂ near 1465, CH₃ near 1375
C–F|1400–1000|Strong
C–O, alcohol, ether, ester, acid|1300–1000|Strong
C–N, amine|1250–1020|Medium
S=O, sulfoxide|1070–1030|Strong
=C–H bend, alkene (out of plane)|1000–650|Strong; vinyl near 990 and 910, trans near 965, cis near 700
C–H bend, aromatic (out of plane)|900–675|Strong; the pattern shows the ring substitution
C–Cl|785–540|Strong
C–Br|650–510|Strong
C–I|600–485|Strong
`);

// Group | shift (δ, ppm) | note
const H1 = split(`
TMS (reference)|0.00|Internal standard, defined as zero
R–CH₃, alkyl methyl|0.7–1.3|Usually near 0.9
R–CH₂–R, alkyl methylene|1.2–1.5|Usually near 1.3
R₃C–H, alkyl methine|1.4–1.8|Usually near 1.5
C=C–CH, allylic|1.6–2.6|Allylic CH₃ near 1.7
C≡C–H, terminal alkyne|1.7–3.1|Alkyl alkynes near 1.9; aryl alkynes near 3.1
H–C–C=O, α to a carbonyl|2.0–2.7|Acetyl CH₃ near 2.1
Ar–CH, benzylic|2.2–3.0|Ar–CH₃ near 2.3
H–C–N, α to nitrogen|2.2–3.0|N–CH₃ of amines near 2.3
R–CH₂–I|3.1–3.4|
R–CH₂–Br|3.3–3.7|
R–CH₂–Cl|3.4–3.9|
CH₃–O, methoxy|3.3–3.9|3H singlet; near 3.3 for ethers, 3.7–3.8 for esters and aryl ethers
H–C–O, alcohol or ether|3.3–4.0|
H–C–O–C=O, ester alkoxy|3.7–4.3|Ethyl ester O–CH₂ near 4.1
C=C–H, vinyl|4.5–6.5|Terminal =CH₂ near 4.6–5.0
Ar–H, aromatic|6.5–8.0|Benzene 7.27; higher next to electron-withdrawing groups
R–CHO, aldehyde|9.0–10.0|Often a singlet near 9.5–10
R–COOH, carboxylic acid|10–13|Broad; disappears on a D₂O shake
R–OH, alcohol|0.5–5.0|Broad, variable; exchanges with D₂O
Ar–OH, phenol|4.0–7.0|Broad; exchanges with D₂O
R–NH₂ or R₂N–H, amine|0.5–5.0|Broad, variable; exchanges with D₂O
R–CO–NH, amide|5.0–9.0|Broad; exchanges with D₂O
`);

// Group | shift (δ, ppm) | note
const C13 = split(`
TMS (reference)|0|Internal standard, defined as zero
R–CH₃, alkyl methyl|5–30|
R–CH₂–R, alkyl methylene|15–55|
R₃C–H, alkyl methine|20–60|
CH₃–C=O, acetyl methyl|20–32|Acetone 30.8
Ar–CH₃, aryl methyl|19–22|Toluene 21.4
C–Br|10–45|Heavy halogens shift the carbon upfield
C–Cl|25–65|
C–N, amine|25–65|Methylamine 28; triethylamine CH₂ 46
C–O, alcohol or ether|40–90|Methanol 50; epoxides 40–55; tertiary alcohols near 70
CH₃–O, methoxy|50–60|Methyl esters near 51; aryl methyl ethers near 55
C≡C, alkyne|65–90|Acetylene 72
=CH₂, terminal alkene|105–120|
C=C, alkene|100–150|Ethene 123
Ar–C, aromatic|110–160|Benzene 128.5; most ring carbons 120–150
C≡N, nitrile|110–125|Acetonitrile 118
C=O, ester|165–175|Ethyl acetate 171
C=O, amide|160–175|
C=O, acid chloride or anhydride|160–180|
C=O, carboxylic acid|170–185|Acetic acid 178
C=O, aldehyde|190–205|Acetaldehyde 200
C=O, ketone|200–220|Acetone 207; conjugated ketones about 190–200
`);

const tag = (technique, rows) => rows.map(([group, range, note]) => [technique, group, range, note]);

/** Technique | functional group or environment | range (cm⁻¹ or ppm) | intensity or note. */
export const SPECTRA = [...tag('IR', IR), ...tag('¹H NMR', H1), ...tag('¹³C NMR', C13)];

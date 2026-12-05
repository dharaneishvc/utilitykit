// Mohs scale and the properties of 40 common minerals (Klein and Dutrow, Manual of Mineral Science). Static data.
// Columns: mineral, formula, Mohs hardness, specific gravity, lustre, streak, cleavage or fracture, crystal system.
// A hardness or gravity given as a range is a string; "none" for cleavage means the mineral breaks without a flat face.

export const MINERAL_HEAD = ['Mineral', 'Formula', 'Mohs hardness', 'Specific gravity', 'Lustre', 'Streak', 'Cleavage or fracture', 'Crystal system'];

// The ten reference minerals of the Mohs scale come first, from 1 to 10.
export const MOHS_SCALE = ['Talc', 'Gypsum', 'Calcite', 'Fluorite', 'Apatite', 'Orthoclase', 'Quartz', 'Topaz', 'Corundum', 'Diamond'];

export const MINERALS = [
  ['Talc', 'Mg₃Si₄O₁₀(OH)₂', 1, '2.7–2.8', 'Pearly to greasy', 'White', 'Perfect in one direction', 'Monoclinic or triclinic'],
  ['Gypsum', 'CaSO₄·2H₂O', 2, 2.3, 'Vitreous, silky or pearly', 'White', 'Perfect in one direction', 'Monoclinic'],
  ['Calcite', 'CaCO₃', 3, 2.71, 'Vitreous', 'White', 'Perfect in three directions (rhombohedral)', 'Trigonal'],
  ['Fluorite', 'CaF₂', 4, 3.18, 'Vitreous', 'White', 'Perfect in four directions (octahedral)', 'Isometric'],
  ['Apatite', 'Ca₅(PO₄)₃(F,Cl,OH)', 5, '3.1–3.2', 'Vitreous to subresinous', 'White', 'Poor; conchoidal fracture', 'Hexagonal'],
  ['Orthoclase', 'KAlSi₃O₈', 6, 2.56, 'Vitreous to pearly', 'White', 'Two good cleavages at 90°', 'Monoclinic'],
  ['Quartz', 'SiO₂', 7, 2.65, 'Vitreous', 'White', 'None; conchoidal fracture', 'Trigonal'],
  ['Topaz', 'Al₂SiO₄(F,OH)₂', 8, '3.4–3.6', 'Vitreous', 'White', 'Perfect in one direction', 'Orthorhombic'],
  ['Corundum', 'Al₂O₃', 9, '4.0–4.1', 'Adamantine to vitreous', 'White', 'None; parting', 'Trigonal'],
  ['Diamond', 'C', 10, 3.52, 'Adamantine', 'Colourless', 'Perfect in four directions (octahedral)', 'Isometric'],
  ['Halite (rock salt)', 'NaCl', '2–2.5', 2.17, 'Vitreous', 'White', 'Perfect in three directions (cubic)', 'Isometric'],
  ['Graphite', 'C', '1–2', '2.1–2.2', 'Metallic to earthy', 'Black', 'Perfect in one direction', 'Hexagonal'],
  ['Sulphur', 'S', '1.5–2.5', 2.07, 'Resinous to greasy', 'White to pale yellow', 'Poor; conchoidal fracture', 'Orthorhombic'],
  ['Stibnite', 'Sb₂S₃', 2, 4.6, 'Metallic', 'Lead grey', 'Perfect in one direction', 'Orthorhombic'],
  ['Cinnabar', 'HgS', '2–2.5', 8.1, 'Adamantine to dull', 'Scarlet', 'Perfect in three directions (prismatic)', 'Trigonal'],
  ['Kaolinite', 'Al₂Si₂O₅(OH)₄', '2–2.5', 2.6, 'Earthy to dull', 'White', 'Perfect in one direction', 'Triclinic'],
  ['Muscovite (white mica)', 'KAl₂(AlSi₃O₁₀)(OH)₂', '2–2.5', '2.8–2.9', 'Vitreous to pearly', 'White', 'Perfect in one direction', 'Monoclinic'],
  ['Biotite (black mica)', 'K(Mg,Fe)₃(AlSi₃O₁₀)(OH)₂', '2.5–3', '2.7–3.3', 'Vitreous to pearly', 'White to grey', 'Perfect in one direction', 'Monoclinic'],
  ['Native copper', 'Cu', '2.5–3', 8.9, 'Metallic', 'Copper red', 'None; hackly fracture', 'Isometric'],
  ['Native silver', 'Ag', '2.5–3', 10.5, 'Metallic', 'Silver white', 'None; hackly fracture', 'Isometric'],
  ['Native gold', 'Au', '2.5–3', '15–19.3', 'Metallic', 'Golden yellow', 'None; hackly fracture', 'Isometric'],
  ['Galena', 'PbS', 2.5, '7.4–7.6', 'Metallic', 'Lead grey', 'Perfect in three directions (cubic)', 'Isometric'],
  ['Barite', 'BaSO₄', '3–3.5', 4.5, 'Vitreous', 'White', 'Perfect in one direction, good in two', 'Orthorhombic'],
  ['Dolomite', 'CaMg(CO₃)₂', '3.5–4', 2.85, 'Vitreous to pearly', 'White', 'Perfect in three directions (rhombohedral)', 'Trigonal'],
  ['Aragonite', 'CaCO₃', '3.5–4', 2.95, 'Vitreous', 'White', 'Distinct in one direction', 'Orthorhombic'],
  ['Chalcopyrite', 'CuFeS₂', '3.5–4', '4.1–4.3', 'Metallic', 'Greenish black', 'Poor; uneven fracture', 'Tetragonal'],
  ['Sphalerite', 'ZnS', '3.5–4', '3.9–4.1', 'Resinous to adamantine', 'White to yellow brown', 'Perfect in six directions (dodecahedral)', 'Isometric'],
  ['Malachite', 'Cu₂CO₃(OH)₂', '3.5–4', '3.6–4.0', 'Silky to vitreous', 'Pale green', 'Perfect in one direction (rarely seen)', 'Monoclinic'],
  ['Azurite', 'Cu₃(CO₃)₂(OH)₂', '3.5–4', 3.77, 'Vitreous', 'Light blue', 'Perfect in one direction', 'Monoclinic'],
  ['Hornblende (amphibole)', 'Ca₂(Mg,Fe,Al)₅(Al,Si)₈O₂₂(OH)₂', '5–6', '3.0–3.5', 'Vitreous', 'White to grey green', 'Two good cleavages at 56° and 124°', 'Monoclinic'],
  ['Augite (pyroxene)', '(Ca,Mg,Fe)₂Si₂O₆', '5.5–6', '3.2–3.6', 'Vitreous', 'White to grey green', 'Two good cleavages at about 87° and 93°', 'Monoclinic'],
  ['Magnetite', 'Fe₃O₄', '5.5–6.5', 5.18, 'Metallic', 'Black', 'None; parting', 'Isometric'],
  ['Hematite', 'Fe₂O₃', '5–6.5', 5.26, 'Metallic to earthy', 'Red to red brown', 'None; parting', 'Trigonal'],
  ['Albite (plagioclase)', 'NaAlSi₃O₈', '6–6.5', 2.62, 'Vitreous to pearly', 'White', 'Two good cleavages at about 86°', 'Triclinic'],
  ['Pyrite', 'FeS₂', '6–6.5', 5.02, 'Metallic', 'Greenish to brownish black', 'None; uneven fracture', 'Isometric'],
  ['Cassiterite', 'SnO₂', '6–7', '6.8–7.1', 'Adamantine to metallic', 'White to pale brown', 'Poor', 'Tetragonal'],
  ['Olivine', '(Mg,Fe)₂SiO₄', '6.5–7', '3.2–4.4', 'Vitreous', 'White', 'Poor; conchoidal fracture', 'Orthorhombic'],
  ['Garnet (almandine)', 'Fe₃Al₂(SiO₄)₃', '7–7.5', 4.3, 'Vitreous', 'White', 'None; conchoidal fracture', 'Isometric'],
  ['Tourmaline (schorl)', 'NaFe₃Al₆(BO₃)₃Si₆O₁₈(OH)₄', '7–7.5', '3.0–3.3', 'Vitreous', 'White', 'Poor; uneven fracture', 'Trigonal'],
  ['Beryl', 'Be₃Al₂Si₆O₁₈', '7.5–8', '2.6–2.9', 'Vitreous', 'White', 'Poor; one imperfect direction', 'Hexagonal'],
];

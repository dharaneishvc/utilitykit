// Typical room-temperature properties of common engineering materials. Pure data, no DOM.
// Callister (Materials Science and Engineering), Shigley (Appendix A), Cengel (Heat Transfer property tables), ASM and CRC handbooks,
// IS 2062, IS 1570, IS 1786, IS 1865, IS 210 and IS 456. Values are rounded to 2-3 digits.
// Composites: G is the in-plane shear modulus and the Poisson's ratio is the major one, both along the fibres.

const NA = '—';

// Material | class | density kg/m³ | E GPa | G GPa | ν | yield MPa | UTS MPa | α 10⁻⁶/K | k W/m·K | cp J/kg·K | condition
export const MATERIALS = [
  ['Mild steel, IS 2062 E250', 'Alloy', 7850, 200, 77, 0.30, 250, 410, 11.7, 50, 490, 'Hot rolled, up to 20 mm thick; yield and UTS are IS 2062 minimum values'],
  ['Structural steel, IS 2062 E350', 'Alloy', 7850, 200, 77, 0.30, 350, 490, 11.7, 50, 490, 'Hot rolled, up to 20 mm thick; IS 2062 minimum values'],
  ['Reinforcement steel, Fe 500D (IS 1786)', 'Alloy', 7850, 200, 77, 0.30, 500, 565, 11.7, 50, 490, 'TMT bar; IS 1786 minimum values; IS 456 takes E = 200 GPa'],
  ['Medium-carbon steel, C45 (45C8)', 'Alloy', 7850, 205, 80, 0.29, 340, 620, 11.9, 50, 486, 'Normalised, sections up to 16 mm; EN 10083-2 minimum values'],
  ['Alloy steel, 4340 (EN24)', 'Alloy', 7850, 205, 80, 0.29, 470, 745, 12.3, 44.5, 475, 'Annealed; quenched and tempered grades reach 1000 MPa and more'],
  ['Stainless steel 304', 'Alloy', 8000, 193, 75, 0.29, 215, 505, 17.3, 16.2, 500, 'Annealed austenitic grade'],
  ['Stainless steel 316', 'Alloy', 8000, 193, 75, 0.29, 205, 515, 16.0, 16.3, 500, 'Annealed austenitic grade'],
  ['Grey cast iron, FG 260 (IS 210)', 'Alloy', 7200, 110, 44, 0.26, NA, 260, 10.5, 50, 460, 'As cast; no yield point; compressive strength is about 3 to 4 times the tensile strength'],
  ['Ductile iron, SG 500/7 (IS 1865)', 'Alloy', 7100, 169, 66, 0.28, 320, 500, 11.0, 36, 460, 'As cast; yield is the 0.2 % proof stress; IS 1865 minimum values'],
  ['Aluminium 1100-O', 'Metal', 2710, 69, 26, 0.33, 35, 90, 23.6, 222, 904, 'Commercially pure (99 % Al), annealed'],
  ['Aluminium alloy 6061-T6', 'Alloy', 2700, 69, 26, 0.33, 276, 310, 23.6, 167, 896, 'T6 temper (solution heat-treated and artificially aged)'],
  ['Aluminium alloy 6063-T6', 'Alloy', 2700, 69, 26, 0.33, 214, 241, 23.4, 201, 900, 'T6 temper; common for extruded sections'],
  ['Aluminium alloy 2024-T4', 'Alloy', 2780, 73, 28, 0.33, 325, 470, 23.2, 121, 875, 'T4 temper (solution heat-treated and naturally aged)'],
  ['Aluminium alloy 7075-T6', 'Alloy', 2810, 72, 27, 0.33, 503, 572, 23.6, 130, 960, 'T6 temper (solution heat-treated and artificially aged)'],
  ['Copper', 'Metal', 8960, 117, 44, 0.34, 70, 220, 16.5, 401, 385, 'Annealed, high purity; cold work raises the strength'],
  ['Brass, 70/30 (cartridge brass)', 'Alloy', 8530, 110, 41, 0.34, 75, 300, 20.0, 120, 375, 'Annealed'],
  ['Phosphor bronze, 5 % Sn (C51000)', 'Alloy', 8860, 110, 41, 0.33, 130, 325, 17.8, 69, 380, 'Annealed'],
  ['Titanium alloy Ti-6Al-4V', 'Alloy', 4430, 114, 44, 0.34, 880, 950, 8.6, 6.7, 526, 'Grade 5, annealed'],
  ['Magnesium alloy AZ31B', 'Alloy', 1770, 45, 17, 0.35, 150, 255, 26.0, 96, 1000, 'Annealed sheet (O temper)'],
  ['Nickel 200', 'Metal', 8890, 204, 78, 0.31, 148, 462, 13.3, 70, 456, 'Commercially pure (99.6 % Ni), annealed'],
  ['Zinc', 'Metal', 7140, 108, 43, 0.25, NA, NA, 30.2, 116, 388, 'Soft; strength depends on purity and working (see alloy data sheets)'],
  ['Lead', 'Metal', 11340, 16, 5.6, 0.44, NA, NA, 28.9, 35, 129, 'Very soft; creeps even at room temperature'],
  ['Tungsten', 'Metal', 19250, 411, 161, 0.28, NA, NA, 4.5, 173, 132, 'Brittle at room temperature; strength depends strongly on processing'],
  ['Concrete, M25', 'Composite', 2400, 25, 10, 0.20, NA, NA, 10, 1.4, 880, 'Compressive strength 25 MPa (28-day cube); flexural tensile strength about 3.5 MPa; E = 5000√fck (IS 456); no yield point'],
  ['Granite', 'Ceramic', 2700, 60, 24, 0.25, NA, NA, 8, 2.8, 790, 'Brittle; compressive strength about 100 to 250 MPa, tensile strength 7 to 25 MPa'],
  ['Soda-lime glass', 'Ceramic', 2500, 70, 28, 0.23, NA, NA, 9.0, 1.0, 840, 'Brittle; tensile strength is set by surface flaws (characteristic bending strength of annealed glass is about 45 MPa in European practice)'],
  ['PVC, rigid (uPVC)', 'Polymer', 1380, 3.0, 1.1, 0.38, 45, 50, 70, 0.19, 900, 'Unplasticised; plasticised PVC is far softer'],
  ['HDPE', 'Polymer', 950, 1.1, 0.4, 0.42, 26, 30, 150, 0.5, 1900, 'Moulding grade; properties vary with grade and loading rate'],
  ['Nylon 6/6 (polyamide)', 'Polymer', 1140, 3.0, 1.1, 0.39, 80, 82, 80, 0.25, 1670, 'Dry as moulded; moisture absorption lowers strength and stiffness'],
  ['PTFE (Teflon)', 'Polymer', 2200, 0.5, 0.17, 0.46, 14, 25, 120, 0.25, 1050, 'Virgin, unfilled'],
  ['Polycarbonate', 'Polymer', 1200, 2.4, 0.88, 0.37, 62, 65, 65, 0.20, 1200, 'Unfilled'],
  ['Epoxy resin', 'Polymer', 1200, 3.0, 1.1, 0.35, NA, 60, 60, 0.20, 1100, 'Cured, unfilled; brittle with no clear yield point'],
  ['Natural rubber', 'Polymer', 930, 0.005, 0.0017, 0.50, NA, 20, 220, 0.14, 1900, 'Vulcanised, unfilled, about 60 to 70 Shore A; filled (compounded) rubber is denser, about 1100 kg/m³; stiffness changes with hardness and strain'],
  ['CFRP, unidirectional (along the fibres)', 'Composite', 1600, 135, 5, 0.28, NA, 1500, NA, NA, NA, 'Carbon/epoxy, about 60 % fibre by volume; across the fibres only about 10 GPa and 40 MPa; expansion along the fibres is close to zero'],
  ['GFRP, unidirectional (along the fibres)', 'Composite', 2000, 45, 4.5, 0.28, NA, 1000, NA, NA, NA, 'E-glass/epoxy, about 60 % fibre by volume; across the fibres only about 12 GPa and 40 MPa'],
];

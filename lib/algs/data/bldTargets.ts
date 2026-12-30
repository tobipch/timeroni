/* M2 targets (speedsolving.com wiki, further ones from BLDDB (Copyright (C) 2022-2026 Zixing Wang, GPL-3.0)), without the M2 that ends a pair;
 * the two twists of Orozco from BLDDB (Copyright (C) 2022-2026 Zixing Wang, GPL-3.0).
 * Written by scripts/gen-algs/bld.ts; do not edit by hand. */
export const S_M2 = `UR=R' U R U' M2 U R' U' R
UL=L U' L' U M2 U' L U L'
RU=x' U' R U M2 U' R' U x
LU=x' U L' U' M2 U L U' x
FR=U R U' M2 U R' U'
FL=U' L' U M2 U' L U
RF=x' U' R2 U M2 U' R2 U x
LF=x' U L2 U' M2 U L2 U' x
BR=U R' U' M2 U R U'
BL=U' L U M2 U' L' U
RB=x' R' U' R U M2 U' R' U R x|u R u' M2 u R' u'
LB=x' L U L' U' M2 U L U' L' x|u R' u' M2 u R u'
DR=U R2 U' M2 U R2 U'
DL=U' L2 U M2 U' L2 U
RD=x' U' R' U M2 U' R U x
LD=x' U L U' M2 U L' U' x
UF=U2 M' U2 M'
DB=M U2 M U2
FU=D M' U R2 U' M U R2 U' D' M2
BU=U B' R U' B M2 B' U R' B U'|B' U R' B U' M2 U B' R U' B|F' D R' F D' M2 D F' R D' F
BD=M2 D U R2 U' M' U R2 U' M D'|M2 B' U' R' U M' U' R U M B|D2 F2 U M' U' F2 D2 U' M' U|M2 D R' U R' U' M' U R U' M R D'`;
export const A_OROZCO_TWISTS: readonly (readonly [string, string])[] = [
  [
    "RUB",
    "[U,R' D R D' R' D R]|[R' D' R D R' D' R,U]|[R D R' D' R D R',U']|[U',R D' R' D R D' R']"
  ],
  [
    "BUR",
    "[R' D R D' R' D R,U]|[U,R' D' R D R' D' R]|[U',R D R' D' R D R']|[R D' R' D R D' R',U']"
  ]
];

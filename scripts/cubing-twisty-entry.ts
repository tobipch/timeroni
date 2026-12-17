// Bundled by scripts/build-cubing.mjs into public/vendor/cubing/ (see CLAUDE.md).
export { TwistyPlayer } from "cubing/twisty";

import { ExperimentalSVGAnimator } from "cubing/twisty";
import { puzzles } from "cubing/puzzles";

/**
 * The 2D scramble drawing as SVG markup ("Share Solve" image). The TwistyPlayer keeps its drawing in a
 * closed shadow root, so the image draws its own copy with the same puzzle SVG.
 */
export async function scrambleSvg(sPuzzle: string, sScramble: string): Promise<string | null> {
  const loader = puzzles[sPuzzle];
  if (!loader?.svg) return null;
  const [kpuzzle, sSource] = await Promise.all([loader.kpuzzle(), loader.svg()]);
  const animator = new ExperimentalSVGAnimator(kpuzzle, sSource);
  animator.draw(kpuzzle.defaultPattern().applyAlg(sScramble));
  return new XMLSerializer().serializeToString(animator.svgElement);
}

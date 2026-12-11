import type { ReactNode } from "react";
import { shade, type Look } from "../../lib/avatar.ts";
import { cx } from "../../ui/cx.ts";
import s from "./office.module.css";

// A staff member drawn in SVG, from the waist up, in the workstation's 160 × 150 frame: the desk
// edge at y 90, the head drawn larger than the body (scaled 1.16 about its chin) so faces read from
// across the room. Redrawn for Kontor from docs/v2/mock/art.js; original art, no outside assets.

export type Pose = "typing" | "rest" | "holding" | "clipboard" | "raised" | "slumped";

/** Where the head's centre lands in the frame, after its scaling. */
export const FIGURE_HEAD = { x: 70, y: 41.4, r: 16 * 1.16 } as const;

interface FigureProps {
  look: Look;
  pose: Pose;
  talking?: boolean;
  /** A worried mouth, for a failed run or someone stuck without access. */
  frown?: boolean;
  /** A temporary worker's lanyard, in their supervisor's colour. */
  lanyard?: string;
  /** No breathing or blinking, for faces in lists. */
  still?: boolean;
}

const INK = "#2a2230";

export function Figure({ look, pose, talking = false, frown = false, lanyard, still = false }: FigureProps) {
  return (
    <g className={cx(s.figure, still && s.still)} data-pose={pose}>
      <g className={s.body}>
        <Torso look={look} />
        <rect x={65} y={56} width={10} height={12} rx={3} fill={look.skinShade} />
        <NeckAccessory look={look} />
        {lanyard && <Lanyard color={lanyard} />}
        {pose === "holding" && <Paper />}
        {pose === "clipboard" && <Clipboard />}
        <g className={s.head}>
          <g transform="translate(70 60) scale(1.16) translate(-70 -60)">
            <HairBack look={look} />
            <circle cx={54} cy={46} r={3.6} fill={look.skinShade} />
            <circle cx={86} cy={46} r={3.6} fill={look.skinShade} />
            {look.accessory === "earrings" && (
              <>
                <circle cx={54} cy={51} r={1.6} fill={look.accent} />
                <circle cx={86} cy={51} r={1.6} fill={look.accent} />
              </>
            )}
            <circle cx={70} cy={44} r={16} fill={look.skin} />
            <Face look={look} talking={talking} frown={frown} />
            <HairFront look={look} />
            <HeadAccessory look={look} />
          </g>
        </g>
        <Arms look={look} pose={pose} />
      </g>
    </g>
  );
}

function Face({ look, talking, frown }: { look: Look; talking: boolean; frown: boolean }) {
  const brow = shade(look.hair, 0.1);
  return (
    <g>
      <circle cx={60} cy={50.5} r={2.8} fill="#ff7a8a" opacity={0.3} />
      <circle cx={80} cy={50.5} r={2.8} fill="#ff7a8a" opacity={0.3} />
      <path d="M61.3 41 Q64 39.6 66.7 41" stroke={brow} strokeWidth={1.3} fill="none" strokeLinecap="round" />
      <path d="M73.3 41 Q76 39.6 78.7 41" stroke={brow} strokeWidth={1.3} fill="none" strokeLinecap="round" />
      <g className={s.eyes}>
        <ellipse cx={64} cy={46} rx={2.1} ry={2.6} fill={INK} />
        <ellipse cx={76} cy={46} rx={2.1} ry={2.6} fill={INK} />
        <circle cx={64.7} cy={45.1} r={0.75} fill="#fff" />
        <circle cx={76.7} cy={45.1} r={0.75} fill="#fff" />
      </g>
      {look.mark === "freckles" && (
        <g fill={shade(look.skin, 0.3)} opacity={0.7}>
          {[
            [60, 48.6],
            [62, 49.8],
            [59.4, 50.6],
            [80, 48.6],
            [78, 49.8],
            [80.6, 50.6],
          ].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={0.55} />
          ))}
        </g>
      )}
      {look.mark === "mole" && <circle cx={76.5} cy={53.5} r={0.8} fill={shade(look.skin, 0.45)} />}
      {talking ? (
        <ellipse className={s.mouthTalk} cx={70} cy={53.6} rx={2.7} ry={2} fill="#6b2f3a" />
      ) : frown ? (
        <path d="M66.5 54.5 Q70 51.8 73.5 54.5" stroke="#6b3a3a" strokeWidth={1.3} fill="none" strokeLinecap="round" />
      ) : (
        <path d="M66.3 52.2 Q70 56 73.7 52.2" stroke="#6b3a3a" strokeWidth={1.4} fill="none" strokeLinecap="round" />
      )}
    </g>
  );
}

function Torso({ look }: { look: Look }) {
  const { clothing, clothingShade, skin, accent } = look;
  let details: ReactNode = null;
  switch (look.outfit) {
    case "tee":
      details = <path d="M63 67 Q70 74.5 77 67 Z" fill={skin} />;
      break;
    case "collar":
      details = (
        <>
          <path d="M63 67 Q70 73 77 67 Z" fill={skin} />
          <path d="M61.5 66.5 L70 74 L65 78.5 Z" fill="#f6f7fb" />
          <path d="M78.5 66.5 L70 74 L75 78.5 Z" fill="#f6f7fb" />
          <circle cx={70} cy={84} r={0.9} fill={clothingShade} />
        </>
      );
      break;
    case "hoodie":
      details = (
        <>
          <path d="M57 69 Q70 61 83 69 Q78 75.5 70 75.5 Q62 75.5 57 69 Z" fill={clothingShade} />
          <path d="M66.5 75 L66 86 M73.5 75 L74 86" stroke="#f1f1f1" strokeWidth={1} strokeLinecap="round" />
        </>
      );
      break;
    case "blazer":
      details = (
        <>
          <path d="M63.5 67 L70 80 L76.5 67 Z" fill="#f4f4f6" />
          <path d="M62 66.5 L70 83 L61 102 L55 80 Z" fill={clothingShade} />
          <path d="M78 66.5 L70 83 L79 102 L85 80 Z" fill={clothingShade} />
          <rect x={80} y={84} width={6} height={1.6} rx={0.8} fill={accent} opacity={0.9} />
        </>
      );
      break;
    case "sweater":
      details = (
        <>
          <path d="M62 67 Q70 73 78 67" stroke={clothingShade} strokeWidth={3} fill="none" strokeLinecap="round" />
          <path d="M51 88 L89 88" stroke={accent} strokeWidth={3} opacity={0.75} />
        </>
      );
      break;
  }
  return (
    <g>
      <path d="M47 106 L49.5 80 Q51 68.5 62 67 L78 67 Q89 68.5 90.5 80 L93 106 Z" fill={clothing} />
      {details}
    </g>
  );
}

function Arms({ look, pose }: { look: Look; pose: Pose }) {
  const sleeve = { stroke: look.clothingShade, strokeWidth: 7, fill: "none", strokeLinecap: "round" as const };
  const hand = (cx: number, cy: number) => <circle cx={cx} cy={cy} r={4.2} fill={look.skin} />;
  switch (pose) {
    case "typing":
      return (
        <g>
          <path d="M54 73 Q46 87 59 94" {...sleeve} />
          <path d="M86 73 Q94 87 81 94" {...sleeve} />
        </g>
      );
    case "holding":
    case "clipboard":
      return (
        <g>
          <path d="M54 73 Q45 86 58 86" {...sleeve} />
          <path d="M86 73 Q95 86 82 86" {...sleeve} />
          {hand(58.5, 85.5)}
          {hand(81.5, 85.5)}
        </g>
      );
    case "raised":
      return (
        <g>
          <path d="M54 73 Q46 87 57 95" {...sleeve} />
          {hand(58, 95.5)}
          <g className={s.raisedArm}>
            <path d="M86 73 Q98 60 97 38" {...sleeve} />
            {hand(97, 33)}
          </g>
        </g>
      );
    case "slumped":
      return (
        <g>
          <path d="M54 75 Q50 90 62 95" {...sleeve} />
          <path d="M86 75 Q90 90 78 95" {...sleeve} />
          {hand(63, 95.5)}
          {hand(77, 95.5)}
        </g>
      );
    default:
      return (
        <g>
          <path d="M54 73 Q47 88 55 96" {...sleeve} />
          <path d="M86 73 Q93 88 85 96" {...sleeve} />
          {hand(55.5, 96.5)}
          {hand(84.5, 96.5)}
        </g>
      );
  }
}

/** Typing hands, drawn by the workstation over the desk's edge so they sit on the keyboard. */
export function TypingHands({ look }: { look: Look }) {
  return (
    <g>
      <circle className={s.handLeft} cx={56.4} cy={94.6} r={5.2} fill={look.skin} />
      <circle className={s.handRight} cx={83.6} cy={94.6} r={5.2} fill={look.skin} />
    </g>
  );
}

/** A temporary worker's badge on a strap, in their supervisor's colour. */
function Lanyard({ color }: { color: string }) {
  return (
    <g>
      <path d="M62.5 67.5 L67 79 M77.5 67.5 L73 79" stroke={color} strokeWidth={1.7} strokeLinecap="round" fill="none" />
      <rect x={65} y={78} width={10} height={11.5} rx={1.6} fill="#f8fafc" stroke={color} strokeWidth={0.9} />
      <rect x={65} y={78} width={10} height={3.2} rx={1.2} fill={color} />
    </g>
  );
}

function Paper() {
  return (
    <g className={s.held}>
      <rect x={56} y={68} width={28} height={20} rx={1.5} fill="#fbfbf7" stroke="#d6d3c4" strokeWidth={0.6} />
      <path d="M60 73 H80 M60 76.5 H78 M60 80 H80 M60 83.5 H72" stroke="#9aa3b2" strokeWidth={0.9} />
    </g>
  );
}

function Clipboard() {
  return (
    <g className={s.held}>
      <rect x={57} y={67} width={26} height={21} rx={2} fill="#9a6b40" />
      <rect x={59} y={69.5} width={22} height={17} rx={1} fill="#fbfbf7" />
      <rect x={66} y={65.5} width={8} height={4} rx={1} fill="#6b7280" />
      <path d="M61 73.5 l1.5 1.5 l3 -3 M61 79 l1.5 1.5 l3 -3" stroke="#22a35a" strokeWidth={1.1} fill="none" />
      <path d="M68 74 H78 M68 79.5 H76" stroke="#9aa3b2" strokeWidth={0.9} />
    </g>
  );
}

function HairBack({ look }: { look: Look }) {
  const fill = look.hair;
  switch (look.hairStyle) {
    case "bob":
      return <path d="M51 46 C49 27 60 22.5 70 22.5 C80 22.5 91 27 89 46 L90 61 Q86 64 82 61 L58 61 Q54 64 50 61 Z" fill={shade(fill, 0.08)} />;
    case "long":
      return <path d="M50 46 C48 25 60 21.5 70 21.5 C80 21.5 92 25 90 46 L94 86 Q70 92 46 86 Z" fill={shade(fill, 0.1)} />;
    case "ponytail":
      return <path d="M84 34 Q101 40 96 70 Q93 72 91 69 Q94 52 82 42 Z" fill={shade(fill, 0.06)} />;
    case "afro":
      return <circle cx={70} cy={39} r={24} fill={fill} />;
    case "bun":
      return (
        <>
          <circle cx={70} cy={23.5} r={7.5} fill={fill} />
          <rect x={64.5} y={28} width={11} height={2.6} rx={1.3} fill={look.accent} />
        </>
      );
    default:
      return null;
  }
}

function HairFront({ look }: { look: Look }) {
  const fill = look.hair;
  const shine = <path d="M60 31 Q66 27.5 73 28" stroke="#fff" strokeOpacity={0.22} strokeWidth={1.6} fill="none" strokeLinecap="round" />;
  switch (look.hairStyle) {
    case "short":
      return (
        <g>
          <path d="M54 46 C52 30 62 25 71 25 C81 25 89 31 86 46 C84 39 80 35 74 34 C68 37 60 37 56.5 40.5 C55.4 42 54.6 44 54 46 Z" fill={fill} />
          {shine}
        </g>
      );
    case "buzz":
      return <path d="M54.5 42 C55 31 63 27 70 27 C78 27 85 31 85.5 42 C80 36.5 75 34.5 70 34.5 C65 34.5 59.5 36.5 54.5 42 Z" fill={fill} opacity={0.85} />;
    case "bob":
      return (
        <g fill={fill}>
          <path d="M54 44 C53 31 61 26 70 26 C79 26 87 31 86 44 C83 38.5 78 36.5 73 36.5 L70 33.5 L67 36.5 C62 36.5 57 38.5 54 44 Z" />
          <path d="M54.5 40 Q52 52 54.5 60 L58 60 Q56.5 50 57.5 42 Z" />
          <path d="M85.5 40 Q88 52 85.5 60 L82 60 Q83.5 50 82.5 42 Z" />
          {shine}
        </g>
      );
    case "long":
      return (
        <g fill={fill}>
          <path d="M54 44 C53 30 61 25 70 25 C79 25 87 30 86 44 C80 36 74 32.5 70 31.5 C66 32.5 60 36 54 44 Z" />
          <path d="M54.5 40 Q50 60 53 82 L59 82 Q56.5 60 57.5 44 Z" />
          <path d="M85.5 40 Q90 60 87 82 L81 82 Q83.5 60 82.5 44 Z" />
          {shine}
        </g>
      );
    case "bun":
      return <path d="M54.5 43 C54.5 31 62 27 70 27 C78 27 85.5 31 85.5 43 C81 37 76 35 70 35 C64 35 59 37 54.5 43 Z" fill={fill} />;
    case "curly":
      return (
        <g fill={fill}>
          {CURLS.map(([cx, cy, r]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
          ))}
        </g>
      );
    case "ponytail":
      return (
        <g>
          <path d="M54 44 C53 30 61 25.5 70 25.5 C79 25.5 87 30 86 44 C83 37.5 78 34.5 70 34.5 C62 34.5 57 37.5 54 44 Z" fill={fill} />
          <circle cx={86.5} cy={38} r={2} fill={look.accent} />
          {shine}
        </g>
      );
    case "spiky":
      return <path d="M54 44 L54.5 33 L59 36 L60.5 25.5 L65 31.5 L69 22.5 L72.5 31 L77.5 24.5 L79 33 L84.5 28.5 L85 37 L86 44 C82 38 76 35 70 35 C63 35 58 38 54 44 Z" fill={fill} />;
    case "afro":
      return <path d="M54 42 C56 33 63 30 70 30 C77 30 84 33 86 42 C80 37.5 75 36.5 70 36.5 C65 36.5 60 37.5 54 42 Z" fill={shade(fill, 0.1)} />;
    case "sidepart":
      return (
        <g>
          <path d="M54 46 C52 30 62 24.5 72 24.5 C82 24.5 89 31 86 46 C85 40 82.5 36.5 78.5 35 C71 38.5 61 40.5 54 46 Z" fill={fill} />
          <path d="M62 30 Q70 33 78.5 35" stroke={shade(fill, 0.25)} strokeWidth={0.9} fill="none" />
          {shine}
        </g>
      );
    case "bald":
      return (
        <g>
          <path d="M54.3 40 Q53.2 47 55.5 51 L57 43 Z" fill={fill} />
          <path d="M85.7 40 Q86.8 47 84.5 51 L83 43 Z" fill={fill} />
          <ellipse cx={63} cy={33} rx={4.5} ry={2.4} fill="#fff" opacity={0.25} transform="rotate(-25 63 33)" />
        </g>
      );
  }
}

const CURLS: ReadonlyArray<readonly [number, number, number]> = [
  [55, 40, 5.4],
  [58, 33, 5.8],
  [64, 28.5, 6],
  [71, 27, 6.2],
  [78, 29, 6],
  [83.5, 34, 5.8],
  [86, 41, 5.2],
  [61, 36, 4.2],
  [70, 34, 4.4],
  [79, 36, 4.2],
];

function HeadAccessory({ look }: { look: Look }) {
  switch (look.accessory) {
    case "round_glasses":
      return (
        <g stroke="#1f2430" strokeWidth={1.25} fill="#ffffff" fillOpacity={0.14}>
          <circle cx={64} cy={46} r={4.6} />
          <circle cx={76} cy={46} r={4.6} />
          <path d="M68.6 45.6 Q70 44.6 71.4 45.6" fill="none" />
        </g>
      );
    case "square_glasses":
      return (
        <g stroke="#1f2430" strokeWidth={1.3} fill="#ffffff" fillOpacity={0.14}>
          <rect x={59} y={42.3} width={9.6} height={7.4} rx={1.8} />
          <rect x={71.4} y={42.3} width={9.6} height={7.4} rx={1.8} />
          <path d="M68.6 45.4 H71.4" fill="none" />
        </g>
      );
    case "headphones":
      return (
        <g>
          <path d="M52.5 46 C50 22 90 22 87.5 46" stroke="#2d3340" strokeWidth={3.2} fill="none" strokeLinecap="round" />
          <rect x={48.5} y={40} width={7} height={12} rx={2.6} fill={look.accent} />
          <rect x={84.5} y={40} width={7} height={12} rx={2.6} fill={look.accent} />
        </g>
      );
    case "beanie":
      return (
        <g>
          <path d="M53 40 C52.5 22 87.5 22 87 40 Z" fill={look.accent} />
          <rect x={52} y={35.5} width={36} height={6.5} rx={3.2} fill={shade(look.accent, 0.2)} />
          <circle cx={70} cy={22.5} r={3.6} fill={shade(look.accent, 0.1)} />
        </g>
      );
    case "hairclip":
      return <rect x={77} y={30} width={7} height={3} rx={1.5} fill={look.accent} transform="rotate(-20 80.5 31.5)" />;
    default:
      return null;
  }
}

function NeckAccessory({ look }: { look: Look }) {
  switch (look.accessory) {
    case "tie":
      return <path d="M68 68 L72 68 L73.2 72 L71.4 88 L70 90.5 L68.6 88 L66.8 72 Z" fill={look.accent} />;
    case "scarf":
      return (
        <g>
          <path d="M57.5 65.5 Q70 74 82.5 65.5 L83.5 71 Q70 80 56.5 71 Z" fill={look.accent} />
          <path d="M74.5 72.5 L79.5 88 L74 88.5 L71.5 74 Z" fill={shade(look.accent, 0.12)} />
        </g>
      );
    default:
      return null;
  }
}

/** The standing figure's frame: viewBox "30 4 80 134". */
export const STANDING = { x: 30, y: 4, w: 80, h: 134 } as const;

/**
 * A staff member on their feet, walking out, over to a colleague, or in: the seated figure with
 * legs and shoes, in the standing frame.
 */
export function WalkingFigure({ look, lanyard }: { look: Look; lanyard?: string }) {
  const trousers = shade(look.clothingShade, 0.35);
  return (
    <svg className={s.walkingFigure} viewBox={`${STANDING.x} ${STANDING.y} ${STANDING.w} ${STANDING.h}`} width="100%" height="100%" aria-hidden="true" focusable="false">
      <ellipse cx={70} cy={133.5} rx={21} ry={4} fill="#000" style={{ opacity: "var(--k-shade)" }} />
      <g className={s.legLeft}>
        <rect x={56.5} y={98} width={12} height={33} rx={5} fill={trousers} />
        <ellipse cx={61.5} cy={131.5} rx={8} ry={3.8} fill={INK} />
      </g>
      <g className={s.legRight}>
        <rect x={71.5} y={98} width={12} height={33} rx={5} fill={trousers} />
        <ellipse cx={78.5} cy={131.5} rx={8} ry={3.8} fill={INK} />
      </g>
      <Figure look={look} pose="rest" lanyard={lanyard} />
    </svg>
  );
}

/** A head-and-shoulders portrait in a circle, for the 1.0 screens that still use one. New screens use ui/Face. */
export function Portrait({ look, size = 96, label, animated = true }: { look: Look; size?: number; label?: string; animated?: boolean }) {
  return (
    <svg className={s.portrait} viewBox="35 8 70 70" width={size} height={size} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      <circle cx={70} cy={43} r={35} fill={look.clothing} opacity={0.22} />
      <Figure look={look} pose="rest" still={!animated} />
    </svg>
  );
}

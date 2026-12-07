import { renderToStaticMarkup } from "react-dom/server";
import { Figure, WalkingFigure, Portrait } from "@web/components/office/Figure.tsx";
import { Workstation, SpareDesk } from "@web/components/office/Station.tsx";
import { FloorPlan } from "@web/components/office/FloorPlan.tsx";
import { lookFor, shade } from "@web/lib/avatar.ts";

let counter = 0;
/** Gives the gradient and clip ids of one rendered workstation a suffix of their own. */
function unique(html: string): string {
  const tag = `u${counter++}`;
  return html
    .replace(/id="(glow|lamp|screen)-[^"]+"/g, (_m, kind) => `id="${kind}-${tag}"`)
    .replace(/url\(#(glow|lamp|screen)-[^)]+\)/g, (_m, kind) => `url(#${kind}-${tag})`);
}

const Art = {
  lookFor,
  shade,
  workstation(props: any): string {
    return unique(renderToStaticMarkup(<Workstation {...props} />));
  },
  seated(look: any, pose: any, talking: boolean): string {
    return renderToStaticMarkup(
      <svg viewBox="20 20 100 100" width="100%" height="100%" style={{ overflow: "visible", display: "block" }}>
        <Figure look={look} pose={pose} talking={talking} />
      </svg>,
    );
  },
  walking(look: any, lanyard?: string): string {
    return renderToStaticMarkup(<WalkingFigure look={look} lanyard={lanyard} />);
  },
  portrait(look: any, size: number): string {
    return renderToStaticMarkup(<Portrait look={look} size={size} animated={false} />);
  },
  spare(): string {
    return renderToStaticMarkup(
      <svg viewBox="0 0 160 150" width="100%" height="100%" style={{ overflow: "visible", display: "block" }}>
        <SpareDesk />
      </svg>,
    );
  },
  floor(layout: any, phase: string, light: number, tag: string): string {
    const html = renderToStaticMarkup(
      <FloorPlan layout={layout} daylight={{ phase, light, hour: 9, sunrise: 7, sunset: 17 } as any} podColors={{}} chiefColor="#b388ff" clock={{ hour: 7, minute: 0 }} />,
    );
    return html
      .replace(/id="(planks|carpet|tiles|sky|sunbeam)"/g, (_m, id) => `id="${id}-${tag}"`)
      .replace(/url\(#(planks|carpet|tiles|sky|sunbeam)\)/g, (_m, id) => `url(#${id}-${tag})`);
  },
};
(globalThis as any).Art = Art;

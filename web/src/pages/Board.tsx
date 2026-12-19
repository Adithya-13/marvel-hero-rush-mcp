import type { ComponentChildren, RefObject } from "preact";

export const Board = ({ panel, children }: { panel: RefObject<HTMLDivElement>; children: ComponentChildren }) => (
  <div data-panel="main" class="play" ref={panel}>
    <div class="mat" id="table" />
    <div class="turnbar" id="bar" aria-live="polite" />
    <div class="side">
      <div class="box" id="focus" />
      <div class="box recent">
        <h3>Baru terjadi</h3>
        <div id="events" />
      </div>
      <p class="cap">{children}</p>
    </div>
    <div class="bubble" id="bubble" hidden />
    <div class="tray" id="tray" role="group" hidden />
    <svg class="aim" id="aim" aria-hidden="true">
      <defs>
        <marker id="tip" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto">
          <path d="M0 0 10 5 0 10z" fill="#ffd34d" />
        </marker>
      </defs>
      <path id="shot" marker-end="url(#tip)" />
    </svg>
  </div>
);

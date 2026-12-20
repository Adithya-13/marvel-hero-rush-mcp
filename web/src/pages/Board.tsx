import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useState } from "preact/hooks";
import { SoundButton } from "./SoundButton.js";

type Props = { panel: RefObject<HTMLDivElement>; urgent?: boolean; children: ComponentChildren };

export const Board = ({ panel, urgent = false, children }: Props) => {
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (urgent) setOpened(true);
  }, [urgent]);
  return (
    <div data-panel="main" class="play" ref={panel}>
      <button class="more" aria-expanded={opened} aria-controls="side" onClick={() => setOpened(!opened)}>
        {opened ? "Tutup" : "Riwayat"}
      </button>
      <SoundButton className="more sound" />
      <div class="mat" id="table" />
      <div class="turnbar" id="bar" aria-live="polite" />
      <div class={`side ${opened ? "opened" : ""}`} id="side">
        <div class="box" id="focus" />
        <div class="box recent">
          <div class="row between">
            <h3>Baru terjadi</h3>
            <SoundButton className="btn sound-side" />
          </div>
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
};

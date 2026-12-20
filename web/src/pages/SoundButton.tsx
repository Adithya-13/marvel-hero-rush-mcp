import { useState } from "preact/hooks";
import { chooseSound, soundChoice, wakeSound, type SoundChoice } from "../play/sound.js";
import { Dialog } from "./Dialog.js";

const LABELS: Record<keyof SoundChoice, string> = { effects: "Efek suara", music: "Musik latar" };

export const SoundButton = ({ className }: { className: string }) => {
  const [opened, setOpened] = useState(false);
  const [choice, setChoice] = useState(soundChoice);
  const flip = (key: keyof SoundChoice): void => {
    const next = { ...choice, [key]: !choice[key] };
    setChoice(next);
    chooseSound(next);
    wakeSound();
  };
  const open = (): void => {
    setChoice(soundChoice());
    setOpened(true);
  };
  return (
    <>
      <button class={className} aria-label="Atur suara" onClick={open}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
          <path d="M4 9v6h4l5 4V5L8 9z" />
          {choice.effects || choice.music ? <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /> : <path d="m17 9.5 5 5m0-5-5 5" />}
        </svg>
      </button>
      {opened && (
        <Dialog title="Suara" onClose={() => setOpened(false)}>
          {(["effects", "music"] as const).map((key) => (
            <button key={key} class={`btn ${choice[key] ? "main" : ""}`} aria-pressed={choice[key]} onClick={() => flip(key)}>
              {LABELS[key]}: {choice[key] ? "nyala" : "mati"}
            </button>
          ))}
        </Dialog>
      )}
    </>
  );
};

"use client";

import { useEffect, useState } from "react";
import { CARD_VOICES, getCardVoice, setCardVoice, type CardVoice } from "./pregones";

export default function CardVoiceSelect({ disabled = false }: { disabled?: boolean }) {
  const [mode, setMode] = useState<CardVoice>("pregon-mujer");
  useEffect(() => setMode(getCardVoice()), []);
  return (
    <label>
      Tipo de canto{" "}
      <select disabled={disabled} value={mode} onChange={(event) => {
        const next = event.target.value as CardVoice;
        setMode(next);
        setCardVoice(next);
      }}>
        {Object.entries(CARD_VOICES).map(([key, label]) => (
          <option key={key} value={key}>{label}</option>
        ))}
      </select>
    </label>
  );
}

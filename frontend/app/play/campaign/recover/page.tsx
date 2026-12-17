"use client";

import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { useState } from "react";
import { API_BASE } from "@/lib/api";
import CampaignLogin from "@/components/campaign/CampaignLogin";
import { useCampaignAuth } from "@/components/campaign/CampaignAuthProvider";

function LegacyProof() {
  const old = usePrivy();
  const current = useCampaignAuth();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function link() {
    setBusy(true); setMessage("");
    try {
      const token = await current.getAccessToken();
      const legacy = await old.getAccessToken();
      if (!token || !legacy) throw new Error("Necesitamos verificar ambos accesos.");
      const response = await fetch(`${API_BASE}/campaign-auth/link-legacy`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ privy_token: legacy }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "No se pudo vincular.");
      setMessage("Cuenta recuperada. Tu colección está conservada.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "No se pudo recuperar la cuenta."); }
    finally { setBusy(false); }
  }
  return <><p>Ahora confirma que también controlas tu acceso anterior. Nunca unimos cuentas únicamente por su correo.</p>{old.authenticated ? <button disabled={busy} onClick={link}>Vincular mi cuenta anterior</button> : <button disabled={!old.ready} onClick={old.login}>Verificar acceso anterior</button>}<p role="status">{message}</p></>;
}

export default function RecoverCampaignAccount() {
  const auth = useCampaignAuth();
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;
  return <main style={{ maxWidth: 600, margin: "4rem auto", padding: 24 }}><h1>Recuperar mi cuenta anterior</h1>
    <p>Conservaremos tus Axolotitos, tablas y progreso. Vincula antes de crear un perfil nuevo de campaña.</p>
    {!auth.authenticated ? <CampaignLogin /> : appId ? <PrivyProvider appId={appId} config={{ loginMethods: ["email", "google"], embeddedWallets: { ethereum: { createOnLogin: "off" } } }}><LegacyProof /></PrivyProvider> : <p>La recuperación del acceso anterior no está configurada. Contacta al administrador; tu colección no ha sido modificada.</p>}
    <a href="/play/campaign">Volver a la campaña</a></main>;
}

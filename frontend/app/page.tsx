import type { Metadata } from "next";
import Festival from "@/components/festival/Festival";
import "@/components/festival/festival.css";

const title = "Axolotto · Una aventura de lotería mexicana";
const description = "Canta ¡Buenas! junto a tu Axolotito. Prueba una ronda gratis desde tu navegador, sin registro.";
const images = ["https://axolot.to/brand/axolotto-social-carta01.jpg"];
export const metadata: Metadata = {
  title, description, alternates: { canonical: "https://axolot.to/" },
  openGraph: { title, description, images, url: "https://axolot.to/", locale: "es_MX", type: "website" },
  twitter: { card: "summary_large_image", title, description, images },
};

export default function Home() {
  return <Festival />;
}

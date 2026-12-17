import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/play", "/legacy-home", "/api/"] }, sitemap: "https://axolot.to/sitemap.xml" };
}

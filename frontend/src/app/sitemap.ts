import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://aamantra.example").replace(/\/$/, "");
  const routes = ["/", "/features", "/events", "/how-it-works", "/pricing", "/faq", "/contact", "/privacy", "/terms", "/signup"];
  return routes.map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: "weekly",
    priority: route === "/" ? 1 : 0.7,
  }));
}
